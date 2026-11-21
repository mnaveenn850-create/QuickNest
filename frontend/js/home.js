/* =====================================================================
   Home page logic. If a visitor already has a session, swap the sign-in
   prompts for a direct link into their dashboard instead of asking them
   to sign in again.
   ===================================================================== */

(function () {
  const DASHBOARD_BY_ROLE = {
    resident: '/resident/dashboard.html',
    maintenance_staff: '/staff/dashboard.html',
    admin: '/admin/dashboard.html',
  };

  if (!Session.isLoggedIn()) return;

  const user = Session.user();
  const dashboardHref = (user && DASHBOARD_BY_ROLE[user.role]) || '/login.html';

  const navActions = document.getElementById('nav-actions');
  if (navActions) {
    navActions.innerHTML = `<a href="${dashboardHref}" class="btn btn-primary l-login">Dashboard</a>`;
  }

  const heroPrimary = document.getElementById('hero-primary-cta');
  if (heroPrimary) {
    heroPrimary.href = dashboardHref;
    heroPrimary.textContent = 'Go to your dashboard';
  }

  const ctaActions = document.getElementById('cta-actions');
  if (ctaActions) {
    ctaActions.innerHTML = `<a href="${dashboardHref}" class="btn btn-light btn-lg">Go to dashboard</a>`;
  }

  // Role-aware targets: residents go to the resident page, admins to the admin
  // page when one is given (data-admin-href), everyone else to their dashboard.
  document.querySelectorAll('[data-quick-link]').forEach((link) => {
    const role = user && user.role;
    if (role === 'resident' && link.dataset.residentHref) link.href = link.dataset.residentHref;
    else if (role === 'admin' && link.dataset.adminHref) link.href = link.dataset.adminHref;
    else link.href = dashboardHref;
  });

  // Help page: signed-in residents also get a pointer to their in-app Support page.
  const helpHint = document.getElementById('help-signed-in');
  if (helpHint && user && user.role === 'resident') helpHint.hidden = false;
})();
