const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const { apiLimiter } = require('./middleware/rateLimiter');
const errorHandler = require('./middleware/errorHandler');
const routes = require('./routes');
const ApiError = require('./utils/ApiError');
const requestId = require('./middleware/requestId');
const { pathOnly } = require('./utils/logger');

const app = express();
const frontendDir = path.join(__dirname, '../frontend');

// In production this app typically sits behind a reverse proxy (nginx, a
// load balancer, etc.) that terminates TLS. Without this, Express sees
// every request as plain HTTP from the proxy's IP — which breaks
// req.secure / req.ip and makes the rate limiter key on the proxy's
// address instead of the real client. Harmless in local dev with no proxy.
app.set('trust proxy', 1);

app.use(requestId);

// Optional production HTTP -> HTTPS redirect. It only runs when the deployment says so
// (FORCE_HTTPS=true AND NODE_ENV=production), so local development and plain-HTTP
// testing are untouched. Behind a reverse proxy, "trust proxy" above makes req.secure
// reflect the proxy's X-Forwarded-Proto. /health stays reachable for load balancers.
if (process.env.NODE_ENV === 'production' && process.env.FORCE_HTTPS === 'true') {
  app.use((req, res, next) => {
    if (req.secure || req.path === '/health') return next();
    return res.redirect(308, `https://${req.headers.host}${req.originalUrl}`);
  });
}

app.use(helmet({
  // Extends (never replaces) helmet's own defaults. The one addition is
  // `blob:` on img-src/media-src — the "New complaint" evidence uploader
  // previews picked photos/videos client-side via URL.createObjectURL()
  // before they're ever sent to the server, and that produces a blob: URL.
  contentSecurityPolicy: {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      'img-src': ["'self'", 'data:', 'blob:'],
      'media-src': ["'self'", 'blob:'],
    },
  },
}));
app.use(cors({
  // Deliberately locked-down allowlist (see API_AUDIT_REPORT.md bug #6:
  // `origin:'*'` + `credentials:true` was a real misconfiguration). In
  // development we additionally accept any localhost/local-IP origin and the
  // `null` origin of a page opened straight from disk (file://). Without
  // that, a browser silently rejects the cross-origin request and the
  // frontend shows the generic "Could not reach the server" network error
  // even though the API itself is up — which is exactly the confusion this
  // block prevents. Production behavior is unchanged: only the allowlist.
  //
  // Note the IPv6 forms below: on IPv6-first machines (common on Windows)
  // `localhost` resolves to `::1`, and browsers/tools can present the page
  // as `http://[::1]:5000` — a DIFFERENT origin string from
  // `http://localhost:5000`. Without recognizing those literal forms here,
  // such a page is silently CORS-blocked while the server is perfectly
  // healthy. Matched case-insensitively ([::1] hex letters).
  origin(origin, callback) {
    if (!origin) return callback(null, true); // same-origin SPA, curl, health checks

    const allowed = (process.env.CORS_ORIGIN || process.env.FRONTEND_URL || 'http://localhost:3000')
      .split(',')
      .map((s) => s.trim());

    if (allowed.includes(origin)) return callback(null, true);

    const isDev = process.env.NODE_ENV === 'development';
    const isLocalHost =
      /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|\[0:0:0:0:0:0:0:1\])(:\d+)?$/i.test(origin);
    if (isDev && (isLocalHost || origin === 'null')) return callback(null, true);

    return callback(new Error('Origin not allowed by CORS'));
  },
  // No cookie-based auth in this app, so CORS "credentials" mode (which
  // governs cookies/HTTP auth, not the Authorization header) isn't needed —
  // and leaving it on is exactly what turns a wildcard origin into a real
  // CSRF risk. Keep it off.
  credentials: false,
  exposedHeaders: ['X-Request-Id'],
}));
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging. Query strings, bodies and headers are never logged.
morgan.token('rid', (req) => req.id);
morgan.token('path', (req) => pathOnly(req));
morgan.token('uid', (req) => (req.user && req.user.user_id) || '-');
const accessFormat = ':rid :method :path :status :response-time ms user=:uid';
if (process.env.NODE_ENV === 'development') {
  app.use(morgan(accessFormat));
} else if (process.env.REQUEST_LOG !== 'off') {
  app.use(morgan(accessFormat, { skip: (req, res) => res.statusCode < 400 }));
}

// Public sign-up no longer exists; anyone with the old link lands on the login page.
app.get('/register.html', (req, res) => res.redirect(302, '/login.html'));

// Uploaded photos/videos are private. The folder is NOT served statically any more:
// files are fetched through GET /api/files/:name, which checks the caller's login AND
// their right to the complaint / recovery request the file belongs to.
app.use('/uploads', (req, res, next) => next(new ApiError(
  403, 'Files are only available to signed-in users through the application.', null, 'FILE_DIRECT_ACCESS_DISABLED',
)));
app.use(express.static(frontendDir));
// API responses carry personal data, so they are not stored by browsers or proxies.
// Endpoints that are safe to cache (e.g. the category list) set their own header.
app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use('/api', apiLimiter, routes);

app.get('/', (req, res) => {
  res.sendFile(path.join(frontendDir, 'index.html'));
});

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.get(/^(?!\/api|\/uploads|\/health).*/, (req, res) => {
  const normalizedPath = req.path === '/' ? 'index.html' : req.path.replace(/^\/+/, '');
  const filePath = path.join(frontendDir, normalizedPath);

  res.sendFile(filePath, (err) => {
    if (err) {
      res.sendFile(path.join(frontendDir, 'index.html'));
    }
  });
});

app.use((req, res, next) => next(new ApiError(404, 'Route not found')));
app.use(errorHandler);

module.exports = app;
