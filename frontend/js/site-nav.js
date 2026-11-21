/* =====================================================================
   Public site navigation (Home + Help pages): mobile hamburger menu and
   the highlighted "current section" link. No external dependencies.
   ===================================================================== */
(function () {
  const nav = document.getElementById('site-nav');
  const burger = document.getElementById('nav-burger');
  if (!nav || !burger) return;

  // ---- hamburger ----------------------------------------------------
  const setOpen = (open) => {
    nav.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  burger.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  document.addEventListener('click', (e) => {
    if (nav.classList.contains('open') && !e.target.closest('#site-nav') && !e.target.closest('#nav-burger')) setOpen(false);
  });
  window.matchMedia('(min-width: 992px)').addEventListener('change', (m) => { if (m.matches) setOpen(false); });

  // ---- current link ---------------------------------------------------
  const links = [...nav.querySelectorAll('a[data-nav]')];
  const mark = (key) => links.forEach((a) => {
    const on = a.dataset.nav === key;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });

  const path = window.location.pathname;
  if (/\/help\.html$/.test(path)) { mark('help'); return; }

  // Home page: "Home" scrolls to the top instead of reloading the page.
  mark('home');
  const homeLink = nav.querySelector('a[data-nav="home"]');
  if (homeLink) {
    homeLink.addEventListener('click', (e) => {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.history.replaceState(null, '', '/');
      mark('home');
    });
  }

  // Highlight the section currently crossing the upper part of the screen.
  if (!('IntersectionObserver' in window)) return;
  const sections = ['home', 'services', 'tracking', 'maintenance', 'recovery']
    .map((id) => document.getElementById(id)).filter(Boolean);
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => { if (entry.isIntersecting) mark(entry.target.id); });
  }, { rootMargin: '-30% 0px -60% 0px' });
  sections.forEach((s) => observer.observe(s));
})();
