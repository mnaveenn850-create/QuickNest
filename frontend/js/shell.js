/* =====================================================================
   App shell — auth guard, role-based navigation, shared UI helpers.
   Include after api.js on every protected page.

   Desktop: left rail + top bar.  Mobile: top bar + bottom tab bar with a
   "More" sheet.  Navigation is defined per role below; the server still
   enforces every permission, this only decides what each role is shown.
   ===================================================================== */

const ICONS = {
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="9" y1="22" x2="9" y2="18"/><line x1="15" y1="22" x2="15" y2="18"/><line x1="8" y1="6" x2="8.01" y2="6"/><line x1="12" y1="6" x2="12.01" y2="6"/><line x1="16" y1="6" x2="16.01" y2="6"/><line x1="8" y1="10" x2="8.01" y2="10"/><line x1="12" y1="10" x2="12.01" y2="10"/><line x1="16" y1="10" x2="16.01" y2="10"/><line x1="8" y1="14" x2="8.01" y2="14"/><line x1="12" y1="14" x2="12.01" y2="14"/><line x1="16" y1="14" x2="16.01" y2="14"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  'plus-circle': '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  package: '<line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  'user-check': '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 11 19 13 23 9"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>',
  megaphone: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>',
  chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  video: '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
  play: '<polygon points="5 3 19 12 5 21 5 3"/>',
  pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  chevron: '<polyline points="9 18 15 12 9 6"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 0V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  droplet: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  car: '<path d="M5 17h14M5 17a2 2 0 1 0 4 0m6 0a2 2 0 1 0 4 0M3 13l2-6a2 2 0 0 1 2-1.4h10A2 2 0 0 1 19 7l2 6v4h-2M3 13v4h2"/>',
  arrowup: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>',
  spray: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  tree: '<path d="M12 22v-7"/><path d="M12 15a6 6 0 1 0-5.2-9A5 5 0 0 0 7 15z"/>',
  dots: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  mail: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><polyline points="22,6 12,13 2,6"/>',
};

/** Inline SVG icon (stroke style, inherits currentColor). */
function icon(name, cls = 'ic') {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>`;
}

const ROLE_LABEL = {
  resident: 'Resident',
  maintenance_staff: 'Maintenance staff',
  admin: 'Administrator',
};

// tab: shown in the mobile bottom bar.  cta: the raised centre action.
const NAV_BY_ROLE = {
  resident: [
    { href: '/resident/dashboard.html', label: 'Home', icon: 'home', tab: true },
    { href: '/resident/apartment.html', label: 'My Apartment', icon: 'building' },
    { href: '/resident/new-complaint.html', label: 'Report Issue', icon: 'plus', cta: true },
    { href: '/resident/complaints.html', label: 'My Complaints', short: 'Complaints', icon: 'list', tab: true },
    { href: '/resident/recovery.html', label: 'Item Recovery', short: 'Recovery', icon: 'package', tab: true },
    { href: '/resident/notifications.html', label: 'Notifications', icon: 'bell' },
    { href: '/resident/profile.html', label: 'Profile', icon: 'user' },
    { href: '/resident/support.html', label: 'Support', icon: 'help' },
  ],
  maintenance_staff: [
    { href: '/staff/dashboard.html', label: 'Dashboard', icon: 'grid', tab: true },
    { href: '/staff/complaints.html', label: 'My Tasks', icon: 'wrench', tab: true },
    { href: '/staff/queue.html', label: 'Work Queue', icon: 'inbox', tab: true },
    { href: '/staff/evidence.html', label: 'Evidence', icon: 'image' },
    { href: '/staff/notifications.html', label: 'Notifications', icon: 'bell', tab: true },
    { href: '/staff/profile.html', label: 'Profile', icon: 'user' },
  ],
  admin: [
    { href: '/admin/dashboard.html', label: 'Dashboard', icon: 'grid', tab: true },
    { href: '/admin/users.html', label: 'Residents', icon: 'users' },
    { href: '/admin/apartments.html', label: 'Apartments', icon: 'building' },
    { href: '/admin/complaints.html', label: 'Complaints', icon: 'clipboard', tab: true },
    { href: '/admin/assignments.html', label: 'Assignments', icon: 'user-check', tab: true },
    { href: '/admin/recovery.html', label: 'Item Recovery', short: 'Recovery', icon: 'package', tab: true },
    { href: '/admin/announcements.html', label: 'Announcements', icon: 'megaphone' },
    { href: '/admin/notifications.html', label: 'Notifications', icon: 'bell' },
    { href: '/admin/reports.html', label: 'Reports', icon: 'chart' },
    { href: '/admin/audit.html', label: 'Audit Logs', icon: 'shield' },
    { href: '/admin/settings.html', label: 'Settings', icon: 'sliders' },
  ],
};

// Pages that belong under another menu item (so the right one stays lit).
const NAV_ALIASES = {
  '/resident/complaint-detail.html': '/resident/complaints.html',
  '/resident/recovery-new.html': '/resident/recovery.html',
  '/resident/recovery-detail.html': '/resident/recovery.html',
  '/resident/announcements.html': '/resident/notifications.html',
  '/resident/notification-settings.html': '/resident/notifications.html',
  '/staff/complaint-detail.html': '/staff/complaints.html',
  '/staff/announcements.html': '/staff/notifications.html',
  '/staff/notification-settings.html': '/staff/notifications.html',
  '/admin/complaint-detail.html': '/admin/complaints.html',
  '/admin/recovery-detail.html': '/admin/recovery.html',
  '/admin/notification-settings.html': '/admin/notifications.html',
};

const ANNOUNCEMENTS_PAGE = {
  resident: '/resident/announcements.html',
  maintenance_staff: '/staff/announcements.html',
  admin: '/admin/announcements.html',
};

/**
 * Call at the top of every protected page. Redirects to login if there's
 * no session, or if the session's role doesn't match what the page needs.
 * Returns the cached user object on success.
 */
function requireRole(...allowedRoles) {
  if (!Session.isLoggedIn()) {
    window.location.href = '/login.html';
    return null;
  }
  const user = Session.user();
  if (!user || (allowedRoles.length && !allowedRoles.includes(user.role))) {
    window.location.href = '/login.html';
    return null;
  }
  return user;
}

function initials(name) {
  return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}

/** Builds the rail, top bar, bottom tab bar and More sheet for the current role. */
function renderSidebar(user, activeHref) {
  const root = document.getElementById('sidebar-root');
  if (!root) return;

  const items = NAV_BY_ROLE[user.role] || [];
  const path = (activeHref || window.location.pathname).replace(/^\/?/, '/');
  const active = NAV_ALIASES[path] || path;

  const link = (item) =>
    `<a class="rail-link${item.href === active ? ' active' : ''}" href="${item.href}"${item.href === active ? ' aria-current="page"' : ''}>${icon(item.icon)}<span>${item.label}</span></a>`;
  const home = items[0].href;
  const brand = `<a class="brand" href="${home}"><span class="brand-mark">${icon('building')}</span><span class="brand-name">Smart Apartment<small>${ROLE_LABEL[user.role] || ''}</small></span></a>`;

  root.className = 'sidebar rail';
  root.innerHTML = `
    ${brand}
    <nav class="rail-nav" aria-label="Main">${items.filter((i) => !i.cta).map(link).join('')}</nav>
    ${items.some((i) => i.cta) ? `<a class="btn btn-primary mt-3" href="${items.find((i) => i.cta).href}">${icon('plus')} ${items.find((i) => i.cta).label}</a>` : ''}
    <div class="rail-foot">
      <div class="user-chip"><span class="avatar">${escapeHtml(initials(user.full_name))}</span><div class="who"><b>${escapeHtml(user.full_name)}</b><span>${ROLE_LABEL[user.role] || ''}</span></div></div>
      <button type="button" class="btn btn-ghost btn-sm signout" data-signout>${icon('logout')} Sign out</button>
    </div>`;

  // Rail "Report Issue" is a button on desktop; the nav list skips it.
  const main = document.querySelector('.main-pane');
  if (main && !main.querySelector(':scope > .topbar')) {
    const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const bar = document.createElement('header');
    bar.className = 'topbar';
    bar.innerHTML = `
      <div class="tb-left">
        <a class="brand" href="${home}"><span class="brand-mark">${icon('building')}</span><span class="brand-name">Smart Apartment</span></a>
        <span class="tb-date">${escapeHtml(today)}</span>
      </div>
      <div class="tb-right">
        <a class="icon-btn" id="ann-link" href="${ANNOUNCEMENTS_PAGE[user.role]}" aria-label="Announcements" title="Announcements">${icon('megaphone')}<span class="dot" id="ann-dot" hidden></span></a>
        <div class="notif-wrap">
          <button type="button" class="notif-bell" id="notif-bell-btn" aria-label="Notifications" aria-haspopup="true" aria-expanded="false">${icon('bell')}<span class="notif-badge" id="notif-badge" hidden>0</span></button>
          <div class="notif-dropdown" id="notif-dropdown" hidden>
            <div class="notif-dropdown-header"><span>Notifications</span><button type="button" id="notif-mark-all">Mark all read</button></div>
            <div id="notif-list"><div class="notif-empty">Loading…</div></div>
            <a class="notif-view-all" id="notif-view-all" href="${NOTIF_LIST_PAGE[user.role] || '#'}">View all notifications</a>
          </div>
        </div>
        <a class="icon-btn" href="${NAV_BY_ROLE[user.role].find((i) => /profile/.test(i.href)) ? NAV_BY_ROLE[user.role].find((i) => /profile/.test(i.href)).href : (user.role === 'admin' ? '/admin/profile.html' : '#')}" aria-label="My profile" title="My profile"><span class="avatar" style="width:30px;height:30px;font-size:.72rem;">${escapeHtml(initials(user.full_name))}</span></a>
      </div>`;
    main.prepend(bar);
    window.addEventListener('scroll', () => bar.classList.toggle('scrolled', window.scrollY > 4), { passive: true });
  }

  // Bottom tab bar + More sheet (mobile)
  document.querySelectorAll('.tabbar, .sheet, .sheet-backdrop').forEach((n) => n.remove());
  const tabs = items.filter((i) => i.tab || i.cta);
  const tabHtml = tabs.map((i) => (i.cta
    ? `<a class="tab cta" href="${i.href}" aria-label="${i.label}"><span class="fab">${icon(i.icon)}</span><span>${i.label}</span></a>`
    : `<a class="tab${i.href === active ? ' active' : ''}" href="${i.href}">${icon(i.icon)}<span>${i.short || i.label}</span></a>`)).join('');
  const inBar = new Set(tabs.map((i) => i.href));
  const more = items.filter((i) => !inBar.has(i.href));
  // Keep the centre action in the middle for residents (2 tabs, CTA, 2 tabs).
  document.body.insertAdjacentHTML('beforeend', `
    <nav class="tabbar" aria-label="Primary">${tabHtml}<button type="button" class="tab" id="more-btn" aria-haspopup="dialog">${icon('more')}<span>More</span></button></nav>
    <div class="sheet-backdrop" id="sheet-backdrop"></div>
    <div class="sheet" id="more-sheet" role="dialog" aria-label="More" aria-modal="true">
      <div class="grab"></div>
      <div class="user-chip mb-2"><span class="avatar">${escapeHtml(initials(user.full_name))}</span><div class="who"><b>${escapeHtml(user.full_name)}</b><span>${ROLE_LABEL[user.role] || ''}</span></div></div>
      <nav class="rail-nav">${more.map(link).join('')}</nav>
      <button type="button" class="btn btn-outline-ink btn-block mt-3" data-signout>${icon('logout')} Sign out</button>
    </div>`);
  const sheet = document.getElementById('more-sheet');
  const backdrop = document.getElementById('sheet-backdrop');
  const toggleSheet = (open) => { sheet.classList.toggle('open', open); backdrop.classList.toggle('open', open); };
  document.getElementById('more-btn').addEventListener('click', () => toggleSheet(true));
  backdrop.addEventListener('click', () => toggleSheet(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleSheet(false); });

  document.querySelectorAll('[data-signout]').forEach((btn) => btn.addEventListener('click', async () => {
    try { await Api.logout(); } catch (err) { /* proceed regardless */ }
    Session.clear();
    window.location.href = '/login.html';
  }));

  initNotificationBell(user);

  // Unread announcements dot
  if (typeof Api.announcementUnread === 'function') {
    Api.announcementUnread().then((r) => { const d = document.getElementById('ann-dot'); if (d) d.hidden = !r.unread; }).catch(() => {});
  }
}

const NOTIF_DETAIL_PATH = {
  resident: '/resident/complaint-detail.html',
  maintenance_staff: '/staff/complaint-detail.html',
  admin: '/admin/complaint-detail.html',
};
const NOTIF_RECOVERY_PATH = {
  resident: '/resident/recovery-detail.html',
  admin: '/admin/recovery-detail.html',
};
const NOTIF_LIST_PAGE = {
  resident: '/resident/notifications.html',
  maintenance_staff: '/staff/notifications.html',
  admin: '/admin/notifications.html',
};
const NOTIF_TYPE_LABEL = {
  account_created: 'Account',
  complaint_submitted: 'New complaint',
  status_changed: 'Status update',
  priority_changed: 'Priority',
  complaint_assigned: 'Assignment',
  evidence_uploaded: 'Evidence',
  complaint_reopened: 'Reopened',
  complaint_confirmed: 'Confirmed',
  complaint_rated: 'Feedback',
  complaint_overdue: 'Needs attention',
  announcement: 'Announcement',
  maintenance_notice: 'Maintenance notice',
  password_reset_requested: 'Security',
  password_changed: 'Security',
  work_started: 'Work started',
  complaint_reassigned: 'Reassigned',
  recovery_submitted: 'Item recovery',
  recovery_verification: 'Item recovery',
  recovery_item_found: 'Item found',
  recovery_item_not_found: 'Item recovery',
  recovery_delivery_chosen: 'Item recovery',
  recovery_payment_required: 'Payment due',
  recovery_payment_success: 'Payment',
  recovery_dispatched: 'Courier',
  recovery_tracking: 'Courier',
  recovery_delivered: 'Delivery',
};
const NOTIF_POLL_MS = 60 * 1000;

/** Wires the sidebar's notification bell: unread badge, dropdown list, mark-read. */
function initNotificationBell(user) {
  const bellBtn = document.getElementById('notif-bell-btn');
  const dropdown = document.getElementById('notif-dropdown');
  const badge = document.getElementById('notif-badge');
  const list = document.getElementById('notif-list');
  const markAllBtn = document.getElementById('notif-mark-all');
  if (!bellBtn || !dropdown || !badge || !list) return;

  let isOpen = false;
  let loaded = false;

  function setBadge(count) {
    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  async function refreshBadge() {
    try {
      const unread = await Api.unreadNotifications();
      setBadge(unread.length);
    } catch (err) {
      // Silent — a failed badge refresh shouldn't interrupt whatever page this is.
    }
  }

  function timeAgo(iso) {
    const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return formatDate(iso);
  }

  function renderList(notifications) {
    if (!notifications.length) {
      list.innerHTML = '<div class="notif-empty">No notifications yet.</div>';
      return;
    }
    list.innerHTML = notifications.map((n) => {
      const code = n.Complaint ? n.Complaint.complaint_code : (n.RecoveryRequest ? n.RecoveryRequest.request_id : null);
      const typeLabel = NOTIF_TYPE_LABEL[n.notification_type] || n.notification_type;
      return `
      <button type="button" class="notif-item ${n.is_read ? '' : 'is-unread'}" data-id="${n.notification_id}" ${n.complaint_id ? `data-complaint-id="${n.complaint_id}"` : ''} ${n.recovery_request_id ? `data-recovery-id="${n.recovery_request_id}"` : ''}>
        <div class="notif-item-meta-row">
          <span class="notif-item-type">${escapeHtml(typeLabel)}</span>
          ${code ? `<span class="notif-item-code mono">${escapeHtml(code)}</span>` : ''}
        </div>
        <div class="notif-item-title">${escapeHtml(n.title)}</div>
        <div class="notif-item-message">${escapeHtml(n.message)}</div>
        <div class="notif-item-time" title="${escapeHtml(formatDate(n.created_at))}">${timeAgo(n.created_at)}</div>
      </button>
    `;
    }).join('');

    list.querySelectorAll('.notif-item').forEach((item) => {
      item.addEventListener('click', async () => {
        const id = item.dataset.id;
        const complaintId = item.dataset.complaintId;
        const recoveryId = item.dataset.recoveryId;
        if (item.classList.contains('is-unread')) {
          item.classList.remove('is-unread');
          try { await Api.markNotificationRead(id); } catch (err) { /* not critical */ }
          refreshBadge();
        }
        if (recoveryId) {
          const rpath = NOTIF_RECOVERY_PATH[user.role];
          if (rpath) window.location.href = `${rpath}?id=${recoveryId}`;
        } else if (complaintId) {
          const path = NOTIF_DETAIL_PATH[user.role];
          if (path) window.location.href = `${path}?id=${complaintId}`;
        }
      });
    });
  }

  async function loadList() {
    list.innerHTML = '<div class="notif-empty">Loading…</div>';
    try {
      const { notifications } = await Api.listNotifications('?limit=20');
      renderList(notifications);
    } catch (err) {
      list.innerHTML = `<div class="notif-empty">${escapeHtml(err.message)}</div>`;
    }
  }

  function closeDropdown() {
    isOpen = false;
    dropdown.hidden = true;
    bellBtn.setAttribute('aria-expanded', 'false');
  }

  bellBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    isOpen = !isOpen;
    dropdown.hidden = !isOpen;
    bellBtn.setAttribute('aria-expanded', String(isOpen));
    if (isOpen && !loaded) {
      loaded = true;
      loadList();
    } else if (isOpen) {
      loadList(); // cheap enough to refresh every open, keeps read-state current
    }
  });

  document.addEventListener('click', (e) => {
    if (isOpen && !dropdown.contains(e.target) && e.target !== bellBtn) closeDropdown();
  });

  if (markAllBtn) {
    markAllBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        await Api.markAllNotificationsRead();
        loadList();
        setBadge(0);
      } catch (err) { /* not critical */ }
    });
  }

  refreshBadge();
  setInterval(refreshBadge, NOTIF_POLL_MS);
}

/**
 * Full "View all notifications" page — call on any page with a
 * #notifications-list element. Independent of the sidebar bell (own
 * pagination, own mark-read wiring) but shares the same click/mark-read
 * behavior and role-based complaint link.
 */
function initNotificationsPage(user) {
  const list = document.getElementById('notifications-list');
  if (!list) return;

  const PAGE_SIZE = 20;
  let currentPage = 1;

  function timeAgo(iso) {
    const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return formatDate(iso);
  }

  async function loadPage(page = currentPage) {
    currentPage = page;
    list.innerHTML = '<div class="notif-empty">Loading…</div>';
    try {
      const { notifications, total } = await Api.listNotifications(`?page=${page}&limit=${PAGE_SIZE}`);
      if (!notifications.length) {
        list.innerHTML = '<div class="notif-empty"><div class="title" style="color:var(--text);font-weight:600;margin-bottom:0.3rem;">No notifications yet</div>Anything sent to you will show up here.</div>';
        renderPagination('notifications-pagination', { page, limit: PAGE_SIZE, total }, loadPage);
        return;
      }

      list.innerHTML = notifications.map((n) => {
        const code = n.Complaint ? n.Complaint.complaint_code : (n.RecoveryRequest ? n.RecoveryRequest.request_id : null);
        const typeLabel = NOTIF_TYPE_LABEL[n.notification_type] || n.notification_type;
        return `
        <div class="notif-item notif-page-item ${n.is_read ? '' : 'is-unread'}" data-id="${n.notification_id}" ${n.complaint_id ? `data-complaint-id="${n.complaint_id}"` : ''} ${n.recovery_request_id ? `data-recovery-id="${n.recovery_request_id}"` : ''} role="button" tabindex="0">
          <div class="notif-item-meta-row">
            <span class="notif-item-type">${escapeHtml(typeLabel)}</span>
            ${code ? `<span class="notif-item-code mono">${escapeHtml(code)}</span>` : ''}
            ${n.is_read ? '' : '<span class="tag tag-status-assigned" style="margin-left:auto;">Unread</span>'}
          </div>
          <div class="notif-item-title">${escapeHtml(n.title)}</div>
          <div class="notif-item-message">${escapeHtml(n.message)}</div>
          <div class="notif-item-time" title="${escapeHtml(formatDate(n.created_at))}">${timeAgo(n.created_at)} · ${formatDate(n.created_at)}</div>
        </div>
      `;
      }).join('');

      list.querySelectorAll('.notif-page-item').forEach((item) => {
        const open = async () => {
          const id = item.dataset.id;
          const complaintId = item.dataset.complaintId;
          const recoveryId = item.dataset.recoveryId;
          if (item.classList.contains('is-unread')) {
            try { await Api.markNotificationRead(id); } catch (err) { /* not critical */ }
          }
          if (recoveryId && NOTIF_RECOVERY_PATH[user.role]) {
            window.location.href = `${NOTIF_RECOVERY_PATH[user.role]}?id=${recoveryId}`;
          } else if (complaintId) {
            const path = NOTIF_DETAIL_PATH[user.role];
            if (path) window.location.href = `${path}?id=${complaintId}`;
          } else {
            loadPage();
          }
        };
        item.addEventListener('click', open);
        item.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
      });

      renderPagination('notifications-pagination', { page, limit: PAGE_SIZE, total }, loadPage);
    } catch (err) {
      list.innerHTML = `<div class="notif-empty">${escapeHtml(err.message)}</div>`;
    }
  }

  const markAllBtn = document.getElementById('notifications-mark-all');
  if (markAllBtn) {
    markAllBtn.addEventListener('click', async () => {
      markAllBtn.disabled = true;
      try {
        await Api.markAllNotificationsRead();
        loadPage(1);
      } catch (err) {
        showFlash('flash', err.message);
      } finally {
        markAllBtn.disabled = false;
      }
    });
  }

  loadPage(1);
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function statusTagClass(status) {
  const map = {
    Submitted: 'tag-status-submitted',
    Verified: 'tag-status-verified',
    Assigned: 'tag-status-assigned',
    'In Progress': 'tag-status-inprogress',
    Resolved: 'tag-status-resolved',
    'Resident Confirmed': 'tag-status-confirmed',
    Closed: 'tag-status-closed',
  };
  return map[status] || 'tag-status-submitted';
}

function priorityTagClass(priority) {
  const map = {
    Low: 'tag-priority-low',
    Medium: 'tag-priority-medium',
    High: 'tag-priority-high',
    Emergency: 'tag-priority-emergency',
  };
  return map[priority] || 'tag-priority-low';
}

/** Puts a visible "Loading…" row in a ledger while its data is in flight. */
function renderLedgerLoading(containerId) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const head = el.querySelector('.head');
  el.innerHTML = head ? head.outerHTML : '';
  el.insertAdjacentHTML('beforeend', '<div class="ledger-empty"><div class="title">Loading…</div>Fetching the latest data.</div>');
}

/**
 * Renders "Showing X–Y of Z" plus Previous/Next controls for a paginated
 * list, and wires them to call onChange(newPage). Call after each load so
 * the summary reflects the data actually on screen.
 */
function renderPagination(containerId, { page, limit, total }, onChange) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!total) {
    el.innerHTML = '';
    return;
  }

  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);
  const hasPrev = page > 1;
  const hasNext = end < total;

  el.innerHTML = `
    <div class="pagination-bar">
      <span class="pagination-summary">Showing ${start}–${end} of ${total}</span>
      <div class="pagination-controls">
        <button type="button" class="btn btn-outline-ink btn-sm" id="${containerId}-prev" ${hasPrev ? '' : 'disabled'}>Previous</button>
        <button type="button" class="btn btn-outline-ink btn-sm" id="${containerId}-next" ${hasNext ? '' : 'disabled'}>Next</button>
      </div>
    </div>`;

  if (hasPrev) document.getElementById(`${containerId}-prev`).addEventListener('click', () => onChange(page - 1));
  if (hasNext) document.getElementById(`${containerId}-next`).addEventListener('click', () => onChange(page + 1));
}

function showFlash(containerId, message, type = 'error') {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = `<div class="flash flash-${type}">${escapeHtml(message)}</div>`;
}

function clearFlash(containerId) {
  const el = document.getElementById(containerId);
  if (el) el.innerHTML = '';
}

/** Renders a ComplaintHistory[] array (oldest first, as returned by the API) as a vertical timeline. */
function renderTimeline(containerId, history) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!history || !history.length) {
    el.innerHTML = '<p class="skeleton-text">No history yet.</p>';
    return;
  }
  el.innerHTML = `<ul class="timeline">${history
    .map((h) => `
      <li>
        <div class="step-status">${escapeHtml(h.new_status)}</div>
        <div class="step-meta">${formatDate(h.created_at)}${h.updater ? ' · ' + escapeHtml(h.updater.full_name) : ''}</div>
        ${h.remarks ? `<div class="step-remarks">${escapeHtml(h.remarks)}</div>` : ''}
      </li>
    `)
    .join('')}</ul>`;
}

/** Renders a ComplaintEvidence[] array as a thumbnail grid. */
function renderEvidence(containerId, evidence) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!evidence || !evidence.length) {
    el.innerHTML = '<p class="skeleton-text">No evidence uploaded yet.</p>';
    return;
  }
  el.innerHTML = `<div class="evidence-grid">${evidence
    .map((ev) => {
      const isImage = (ev.file_type || '').startsWith('image/');
      const path = escapeHtml(ev.file_path || '');
      return `
        <a class="evidence-item" href="#" data-secure-open="${path}">
          <div class="thumb">${isImage ? `<img data-secure-src="${path}" alt="${escapeHtml(ev.file_name)}" style="width:100%;height:100%;object-fit:cover;">` : 'VIDEO'}</div>
          <div class="meta">${escapeHtml(ev.evidence_stage)}</div>
        </a>
      `;
    })
    .join('')}</div>`;
}

/* =====================================================================
   Shared UI helpers used by the redesigned pages
   ===================================================================== */

function timeAgo(iso) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

function fmtDay(value) {
  if (!value) return '—';
  const d = new Date(String(value).length <= 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtClock(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** 5400000 -> "1h 30m"; under a minute -> seconds. */
function fmtDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  if (total < 60) return `${total}s`;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

/** Live clock format for the running timer: 01:35:08 */
function fmtClockDuration(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function firstName(name) {
  return (name || '').split(/\s+/)[0] || '';
}

function statusBadge(status) {
  return `<span class="tag ${statusTagClass(status)}">${escapeHtml(status)}</span>`;
}

function priorityBadge(priority) {
  return `<span class="tag ${priorityTagClass(priority)}">${escapeHtml(priority)}</span>`;
}

function emptyState({ icon: ic = 'inbox', title, text = '', href = '', label = '' }) {
  return `<div class="empty-state"><div class="ill">${icon(ic)}</div><h3>${escapeHtml(title)}</h3>${text ? `<p>${escapeHtml(text)}</p>` : ''}${href ? `<a class="btn btn-primary" href="${href}">${escapeHtml(label)}</a>` : ''}</div>`;
}

function skeletonCards(n = 3) {
  return Array.from({ length: n }, () => '<div class="skel skel-card"></div>').join('');
}

document.addEventListener('click', (e) => { if (e.target.closest('[data-reload]')) window.location.reload(); });

function errorState(message) {
  return `<div class="error-state">${icon('alert')}<p>${escapeHtml(message)}</p><button type="button" class="btn btn-outline-ink btn-sm" data-reload>Try again</button></div>`;
}

function starsHtml(n) {
  return `<span class="stars ro" aria-label="${n} out of 5">${[1, 2, 3, 4, 5].map((i) => `<span class="${i <= n ? 'on' : ''}" style="color:${i <= n ? 'var(--accent)' : 'var(--line-strong)'}">${icon('star').replace('class="ic"', 'class="ic" style="fill:currentColor"')}</span>`).join('')}</span>`;
}

function toast(message, type = 'ok') {
  let wrap = document.querySelector('.toast-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'toast-wrap';
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-live', 'polite');
    document.body.appendChild(wrap);
  }
  const el = document.createElement('div');
  el.className = `toast-item ${type === 'err' ? 'err' : 'ok'}`;
  el.innerHTML = `${icon(type === 'err' ? 'alert' : 'check')}<span>${escapeHtml(message)}</span>`;
  wrap.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 200ms'; setTimeout(() => el.remove(), 220); }, type === 'err' ? 5200 : 3200);
}

/**
 * Modal dialog. Resolves with whatever `collect(dialogEl)` returns when the
 * user confirms, or null if they cancel. `collect` may return
 * `{ error: 'message' }` to keep the dialog open and show the message.
 */
function openDialog({ title, bodyHtml = '', okLabel = 'Save', cancelLabel = 'Cancel', danger = false, collect = () => true, onOpen = null }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'ds-dialog';
    dlg.innerHTML = `
      <form method="dialog" novalidate>
        <div class="dlg-body"><h3>${escapeHtml(title)}</h3>${bodyHtml}<div class="field-error" data-dlg-error></div></div>
        <div class="dlg-foot">
          <button type="button" class="btn btn-outline-ink" data-cancel>${escapeHtml(cancelLabel)}</button>
          <button type="submit" class="btn ${danger ? 'btn-danger-rust' : 'btn-primary'}">${escapeHtml(okLabel)}</button>
        </div>
      </form>`;
    document.body.appendChild(dlg);
    let settled = false;
    const finish = (value) => { if (settled) return; settled = true; dlg.close(); dlg.remove(); resolve(value); };
    dlg.querySelector('[data-cancel]').addEventListener('click', () => finish(null));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    dlg.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const result = collect(dlg);
      if (result && result.error) { dlg.querySelector('[data-dlg-error]').textContent = result.error; return; }
      finish(result === undefined ? true : result);
    });
    dlg.showModal();
    if (onOpen) onOpen(dlg);
    const first = dlg.querySelector('textarea, input, select');
    if (first) first.focus();
  });
}

async function askConfirm(message, { title = 'Are you sure?', okLabel = 'Confirm', danger = false } = {}) {
  const r = await openDialog({ title, bodyHtml: `<p class="muted">${escapeHtml(message)}</p>`, okLabel, danger });
  return r !== null;
}

/** Disables a button while an async task runs; reports failures as a toast. */
async function runBusy(button, task, { error = true } = {}) {
  if (button) { button.disabled = true; button.dataset.label = button.innerHTML; }
  try {
    return await task();
  } catch (err) {
    if (!err.aborted && error) {
      const extra = err.details && err.details.length ? ` ${err.details.map((d) => d.message).join(', ')}` : '';
      toast((err.details && err.details.length ? '' : err.message) + extra, 'err');
    }
    return undefined;
  } finally {
    if (button) button.disabled = false;
  }
}

// ----- complaint helpers ---------------------------------------------

// Keep in step with backend/utils/overdue.js
const OVERDUE_HOURS = { Emergency: 4, High: 24, Medium: 72, Low: 168 };
const ACTIVE_COMPLAINT = ['Submitted', 'Verified', 'Assigned', 'In Progress'];

function isOverdue(c) {
  if (!ACTIVE_COMPLAINT.includes(c.status)) return false;
  const hours = OVERDUE_HOURS[c.priority] || 168;
  return Date.now() - new Date(c.created_at).getTime() > hours * 3600 * 1000;
}

function isRejected(c) {
  return c.status === 'Closed' && !c.verified_at;
}

const PROGRESS_STEPS = ['Filed', 'Verified', 'Assigned', 'Working', 'Resolved', 'Done'];
function progressIndex(c) {
  const idx = { Submitted: 0, Verified: 1, Assigned: 2, 'In Progress': 3, Resolved: 4, 'Resident Confirmed': 5, Closed: 5 };
  return idx[c.status] ?? 0;
}

function progressBar(c) {
  if (isRejected(c)) return `<div class="pbar" aria-label="Rejected">${PROGRESS_STEPS.map(() => '<i></i>').join('')}</div><div class="pbar-labels"><span style="color:var(--danger)">Not accepted</span></div>`;
  const cur = progressIndex(c);
  return `<div class="pbar" role="img" aria-label="Progress: ${PROGRESS_STEPS[cur]}">${PROGRESS_STEPS.map((_, i) => `<i class="${i < cur ? 'on' : i === cur ? (cur === 5 ? 'on' : 'cur') : ''}"></i>`).join('')}</div>
    <div class="pbar-labels"><span>${PROGRESS_STEPS[0]}</span>${cur > 0 && cur < 5 ? `<span style="color:var(--primary);font-weight:700">${PROGRESS_STEPS[cur]}</span>` : ''}<span>${PROGRESS_STEPS[5]}</span></div>`;
}

const AREA_ICON = { Bathroom: 'droplet', Kitchen: 'spray', Bedroom: 'home', 'Living Room': 'home', Balcony: 'tree', Corridor: 'arrowup', Parking: 'car', Lift: 'arrowup', 'Common Area': 'users', Other: 'dots' };

function unitLabel(c) {
  return c.Apartment ? `${c.Apartment.block}-${c.Apartment.flat_number}` : '—';
}

function placeLabel(c) {
  const bits = [];
  if (c.location_area) bits.push(c.location_area);
  if (c.location && c.location !== c.location_area) bits.push(c.location);
  return bits.join(' · ') || '—';
}

const STAGE_GROUP = {
  issue: { key: 'before', label: 'Before repair' },
  verification: { key: 'before', label: 'Before repair' },
  repair: { key: 'during', label: 'During repair' },
  completion: { key: 'after', label: 'After repair' },
};

const ROLE_NOUN = { resident: 'Resident', maintenance_staff: 'Maintenance staff', admin: 'Admin' };

/** Compact thumbnail tile for one evidence record. */
function evidenceTile(ev, { canDelete = false, uploaderName = '' } = {}) {
  const isImage = (ev.file_type || '').startsWith('image/');
  const path = escapeHtml(ev.file_path || '');
  const by = uploaderName || ROLE_NOUN[ev.user_role] || '';
  return `<div class="ev" data-evidence="${ev.evidence_id}">
    <a href="#" data-secure-open="${path}" class="thumb" aria-label="Open ${escapeHtml(ev.file_name)}">${isImage ? `<img data-secure-src="${path}" alt="${escapeHtml(ev.file_name)}" loading="lazy">` : icon('video')}</a>
    <div class="cap"><b>${escapeHtml(by)}</b>${fmtDay(ev.uploaded_at)} · ${fmtClock(ev.uploaded_at)}<br>${isImage ? 'Photo' : 'Video'}</div>
    ${canDelete ? `<button type="button" class="rm" data-delete-evidence="${ev.evidence_id}" aria-label="Delete this evidence">${icon('trash')}</button>` : ''}
  </div>`;
}

/**
 * Evidence grouped Before / During / After repair.
 * opts.canDelete(ev) decides which tiles get a delete button;
 * opts.nameFor(ev) supplies the uploader's name.
 */
function evidenceGroupsHtml(list, opts = {}) {
  if (!list || !list.length) return `<p class="muted small">No evidence uploaded yet.</p>`;
  const groups = { before: [], during: [], after: [] };
  list.forEach((ev) => groups[(STAGE_GROUP[ev.evidence_stage] || STAGE_GROUP.issue).key].push(ev));
  const labels = { before: 'Before repair', during: 'During repair', after: 'After repair' };
  return ['before', 'during', 'after'].filter((k) => groups[k].length).map((k) => `
    <div class="ev-group"><h4>${labels[k]} <span class="n">${groups[k].length}</span></h4>
    <div class="ev-grid">${groups[k].map((ev) => evidenceTile(ev, { canDelete: opts.canDelete ? opts.canDelete(ev) : false, uploaderName: opts.nameFor ? opts.nameFor(ev) : '' })).join('')}</div></div>`).join('');
}

/** Binds the delete buttons rendered by evidenceTile(); calls onDone() after. */
function bindEvidenceDelete(root, onDone) {
  root.querySelectorAll('[data-delete-evidence]').forEach((btn) => btn.addEventListener('click', async () => {
    if (!(await askConfirm('This photo or video will be removed from the complaint.', { title: 'Delete evidence?', okLabel: 'Delete', danger: true }))) return;
    await runBusy(btn, async () => {
      await Api.deleteEvidence(btn.dataset.deleteEvidence);
      toast('Evidence deleted');
      await onDone();
    });
  }));
}

/** Notification area tab strip (Activity · Announcements · Preferences). */
function notifTabs(role, active) {
  const base = role === 'resident' ? '/resident' : role === 'admin' ? '/admin' : '/staff';
  const tabs = [['activity', 'Activity', `${base}/notifications.html`]];
  if (role !== 'admin') tabs.push(['announcements', 'Announcements', `${base}/announcements.html`]);
  tabs.push(['settings', 'Preferences', `${base}/notification-settings.html`]);
  return `<nav class="tabs" aria-label="Notification sections">${tabs.map(([k, l, h]) => `<a href="${h}" class="${k === active ? 'active' : ''}">${l}</a>`).join('')}</nav>`;
}

/** Fetches a protected file (e.g. CSV) with the auth header and saves it. */
async function downloadWithAuth(path, filename) {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: { Authorization: `Bearer ${Session.token()}` } });
  if (!res.ok) {
    let msg = 'Download failed';
    try { msg = (await res.json()).message || msg; } catch (e) { /* not json */ }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Collapses a work-log summary into the labelled numbers shown on screen. */
function workSummaryHtml(work) {
  if (!work || work.summary.state === 'not_started') {
    return '<p class="muted small">Work has not been started yet.</p>';
  }
  const s = work.summary;
  const events = work.logs;
  const last = (a) => { const e = [...events].reverse().find((x) => x.action === a); return e ? fmtClock(e.created_at) : '—'; };
  const stateLabel = { working: 'Working now', paused: 'Paused', completed: 'Completed' }[s.state];
  return `
    <div class="worktime">
      <div class="wt ${s.state === 'working' ? 'live' : s.state === 'paused' ? 'paused' : ''}"><span>Status</span><b>${stateLabel}</b></div>
      <div class="wt"><span>Started</span><b>${s.startedAt ? fmtClock(s.startedAt) : '—'}</b></div>
      <div class="wt"><span>Active work time</span><b data-live="${s.state === 'working' ? s.activeMs : ''}" data-base="${s.activeMs}" data-at="${Date.now()}">${fmtDuration(s.activeMs)}</b></div>
      <div class="wt"><span>Paused for</span><b>${fmtDuration(s.pausedMs)}</b></div>
      ${s.completedAt ? `<div class="wt"><span>Completed</span><b>${fmtClock(s.completedAt)}</b></div>` : ''}
    </div>
    <ul class="worklog">${events.map((e) => `<li><span class="wl-time">${fmtClock(e.created_at)}</span><span class="wl-act">${{ start: 'Started', pause: 'Paused', resume: 'Resumed', complete: 'Completed' }[e.action]}</span>${e.reason ? `<span class="wl-note">— ${escapeHtml(e.reason)}</span>` : ''}${e.staff ? `<span class="wl-note">(${escapeHtml(e.staff.full_name)})</span>` : ''}</li>`).join('')}</ul>`;
}

/** Ticks any live "active work time" figures once a second. */
function startLiveTimers(root = document) {
  if (window.__liveTimer) clearInterval(window.__liveTimer);
  window.__liveTimer = setInterval(() => {
    root.querySelectorAll('[data-live]').forEach((el) => {
      if (el.dataset.live === '') return;
      const ms = Number(el.dataset.base) + (Date.now() - Number(el.dataset.at));
      el.textContent = el.dataset.clock ? fmtClockDuration(ms) : fmtDuration(ms);
    });
  }, 1000);
}
