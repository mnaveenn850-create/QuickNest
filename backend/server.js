const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const { validateEnv } = require('./config/env');
const log = require('./utils/logger');

// Fail fast, before anything listens: a missing or placeholder setting should stop
// the process now rather than break the first request. Only names are printed.
const { errors, warnings } = validateEnv();
warnings.forEach((w) => log.warn(`Configuration warning: ${w}`));
if (errors.length) {
  console.error('\nThe server cannot start because of configuration problems in backend/.env:');
  errors.forEach((e) => console.error(`  - ${e}`));
  console.error('See backend/.env.example for the expected settings.\n');
  process.exit(1);
}

const app = require('./app');
const { sequelize } = require('./models');

const PORT = process.env.PORT || 5000;

// Serious faults must not disappear silently. A rejected promise is logged and the
// server keeps running; an uncaught exception leaves the process in an unknown
// state, so it is logged and the process exits (a process manager restarts it).
process.on('unhandledRejection', (reason) => {
  log.error('Unhandled promise rejection', { error: log.mask(reason && reason.stack ? reason.stack : reason).slice(0, 1500) });
});
process.on('uncaughtException', (err) => {
  log.error('Uncaught exception — shutting down', { error: log.mask(err && err.stack ? err.stack : err).slice(0, 1500) });
  process.exit(1);
});

async function start() {
  try {
    await sequelize.authenticate();
    console.log('Database connected');

    if (process.env.NODE_ENV === 'development' && process.env.AUTO_SYNC_DB === 'true') {
      await sequelize.sync({ alter: true });
    }

    const server = app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Open http://localhost:${PORT}`);
    });
    // Slow-client protection: don't let a request hang a connection forever.
    server.requestTimeout = Number(process.env.REQUEST_TIMEOUT_MS) || 60000;
    server.headersTimeout = 30000;
  } catch (err) {
    const detail = {
      name: err && err.name,
      code: err && err.code,
      errno: err && err.errno,
      message: err && err.message,
      address: err && err.address,
      port: err && err.port,
    };
    log.error('Failed to start server', { error: log.mask(JSON.stringify(detail)) });
    process.exit(1);
  }
}

start();
