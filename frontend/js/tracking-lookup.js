/* =====================================================================
   "Track a complaint by its ID" box on the Home page.

   Complaints are private, so this uses the existing, authenticated list
   endpoints for the signed-in user's own role — no new API and nothing is
   shown to anonymous visitors. A resident can only ever find their own
   complaints; a technician only their assigned ones; an admin any.
   ===================================================================== */
(function () {
  const form = document.getElementById('track-form');
  if (!form) return;
  const input = document.getElementById('track-id');
  const msg = document.getElementById('track-msg');
  const button = form.querySelector('button[type="submit"]');
  const ID_FORMAT = /^CMP-\d{4}-\d{3,8}$/;
  const PAGE_SIZE = 100;

  // role -> where the detail page lives and how to list that role's complaints
  const ROLES = {
    resident: {
      detail: '/resident/complaint-detail.html',
      list: (page) => Api.listComplaints(`?limit=${PAGE_SIZE}&page=${page}&sort=newest`),
    },
    maintenance_staff: {
      detail: '/staff/complaint-detail.html',
      list: (page) => Api.staffComplaints(`?limit=${PAGE_SIZE}&page=${page}`),
    },
    admin: {
      detail: '/admin/complaint-detail.html',
      list: (page) => Api.adminListComplaints(`?limit=${PAGE_SIZE}&page=${page}&sort=newest`),
    },
  };

  // Text is always set with textContent (the ID is user input).
  function say(text, kind, link) {
    msg.className = `track-msg${kind ? ` ${kind}` : ''}`;
    msg.textContent = text;
    if (link) {
      msg.append(' ');
      const a = document.createElement('a');
      a.href = link.href;
      a.textContent = link.label;
      msg.append(a);
    }
  }

  async function findByCode(role, code) {
    for (let page = 1; page <= 10; page += 1) {
      // eslint-disable-next-line no-await-in-loop
      const result = await ROLES[role].list(page);
      const hit = result.complaints.find((c) => c.complaint_code === code);
      if (hit) return hit;
      if (result.complaints.length < PAGE_SIZE) break;
    }
    return null;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = input.value.trim().toUpperCase();
    input.value = code;

    if (!ID_FORMAT.test(code)) {
      say('Enter your Complaint ID, for example CMP-2026-123456.', 'err');
      input.focus();
      return;
    }
    if (!Session.isLoggedIn()) {
      say(`Complaint details are private, so please log in to track ${code}.`, '', { href: '/login.html', label: 'Login' });
      return;
    }
    const user = Session.user();
    if (!user || !ROLES[user.role]) {
      say('Please log in again to track a complaint.', 'err', { href: '/login.html', label: 'Login' });
      return;
    }

    button.disabled = true;
    say('Looking it up…');
    try {
      const hit = await findByCode(user.role, code);
      if (!hit) {
        say(user.role === 'resident'
          ? `We could not find ${code} in your account. Check the ID and try again.`
          : `${code} is not available to your account.`, 'err');
        return;
      }
      window.location.href = `${ROLES[user.role].detail}?id=${hit.complaint_id}`;
    } catch (err) {
      say(err.message, 'err');
    } finally {
      button.disabled = false;
    }
  });
})();
