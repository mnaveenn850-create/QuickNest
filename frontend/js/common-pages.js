/* =====================================================================
   Pages shared by every role: notification centre, announcements,
   notification preferences and profile. Each takes the signed-in user
   and the #view element to render into.
   ===================================================================== */

const NOTIF_GROUPS = {
  complaints: ['complaint_submitted', 'status_changed', 'priority_changed', 'complaint_assigned', 'evidence_uploaded',
    'complaint_reopened', 'complaint_confirmed', 'complaint_rated', 'complaint_overdue', 'complaint_reassigned'],
  maintenance: ['work_started', 'maintenance_notice'],
  announcements: ['announcement'],
  recovery: ['recovery_submitted', 'recovery_verification', 'recovery_item_found', 'recovery_item_not_found', 'recovery_delivery_chosen', 'recovery_delivered'],
  payments: ['recovery_payment_required', 'recovery_payment_success', 'recovery_dispatched', 'recovery_tracking'],
};

function notifGroupOf(type) {
  const found = Object.entries(NOTIF_GROUPS).find(([, types]) => types.includes(type));
  return found ? found[0] : 'account';
}

const NOTIF_ICON = { complaints: 'clipboard', maintenance: 'wrench', announcements: 'megaphone', recovery: 'package', payments: 'package', account: 'user' };

function notifHref(n, role) {
  const base = role === 'resident' ? '/resident' : role === 'admin' ? '/admin' : '/staff';
  if (n.recovery_request_id && role !== 'maintenance_staff') return `${base}/recovery-detail.html?id=${n.recovery_request_id}`;
  if (n.complaint_id) return `${base}/complaint-detail.html?id=${n.complaint_id}`;
  if (n.notification_type === 'announcement' || n.notification_type === 'maintenance_notice') return ANNOUNCEMENTS_PAGE[role];
  return null;
}

function dayBucket(iso) {
  const d = new Date(iso);
  const today = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return 'This week';
  return 'Earlier';
}

async function pageNotificationCenter(user, view) {
  view.innerHTML = `
    <div class="page-head"><div><h1>Notifications</h1><p class="sub">Everything that needs your attention, in one place.</p></div>
      <div class="actions"><button type="button" class="btn btn-outline-ink" id="nc-readall">${icon('check')} Mark all as read</button></div></div>
    ${notifTabs(user.role, 'activity')}
    <div class="tabs" id="nc-filters" role="tablist"></div>
    <div id="nc-list">${skeletonCards(4)}</div>`;

  let items = [];
  let filter = 'all';
  const FILTERS = [['all', 'All'], ['unread', 'Unread'], ['complaints', 'Complaints'], ['maintenance', 'Maintenance'],
    ['announcements', 'Announcements'], ['recovery', 'Item recovery'], ['payments', 'Payments & courier']];

  const render = () => {
    const counts = Object.fromEntries(FILTERS.map(([k]) => [k, items.filter((n) => (k === 'all' ? true : k === 'unread' ? !n.is_read : notifGroupOf(n.notification_type) === k)).length]));
    document.getElementById('nc-filters').innerHTML = FILTERS
      .filter(([k]) => k === 'all' || k === 'unread' || counts[k] > 0)
      .map(([k, l]) => `<button type="button" role="tab" class="${k === filter ? 'on' : ''}" data-f="${k}" aria-selected="${k === filter}">${l}<span class="n">${counts[k]}</span></button>`).join('');
    const rows = items.filter((n) => (filter === 'all' ? true : filter === 'unread' ? !n.is_read : notifGroupOf(n.notification_type) === filter));
    const list = document.getElementById('nc-list');
    if (!rows.length) {
      list.innerHTML = emptyState({ icon: 'bell', title: filter === 'unread' ? 'You are all caught up' : 'Nothing here yet', text: 'New updates will appear here as they happen.' });
      return;
    }
    const buckets = {};
    rows.forEach((n) => { (buckets[dayBucket(n.created_at)] = buckets[dayBucket(n.created_at)] || []).push(n); });
    list.innerHTML = ['Today', 'Yesterday', 'This week', 'Earlier'].filter((b) => buckets[b]).map((b) => `
      <div class="section-title" style="margin-top:1.2rem"><h2 style="font-size:.85rem;text-transform:uppercase;letter-spacing:.05em;color:var(--text-soft)">${b}</h2></div>
      <div class="stack">${buckets[b].map((n) => {
        const g = notifGroupOf(n.notification_type);
        const code = n.Complaint ? n.Complaint.complaint_code : n.RecoveryRequest ? n.RecoveryRequest.request_id : '';
        return `<button type="button" class="c-card" style="text-align:left;width:100%;${n.is_read ? '' : 'background:#fffaf1;border-color:var(--accent-line);'}" data-id="${n.notification_id}">
          <div class="top"><div style="display:flex;gap:.8rem;align-items:flex-start;min-width:0">
            <span class="a-ic" style="flex:none;width:38px;height:38px;border-radius:12px;background:var(--primary-soft);color:var(--primary);display:grid;place-items:center">${icon(NOTIF_ICON[g])}</span>
            <div style="min-width:0"><div class="code">${escapeHtml(NOTIF_TYPE_LABEL[n.notification_type] || n.notification_type)}${code ? ` · <span class="mono">${escapeHtml(code)}</span>` : ''}</div>
              <h3>${escapeHtml(n.title)}</h3></div></div>
            <span class="muted small" title="${escapeHtml(formatDate(n.created_at))}">${timeAgo(n.created_at)}${n.is_read ? '' : ' <span class="chip warn" style="margin-left:.4rem">New</span>'}</span></div>
          <p class="muted small" style="margin:.5rem 0 0 0;padding-left:3.1rem">${escapeHtml(n.message)}</p>
        </button>`;
      }).join('')}</div>`).join('');
    list.querySelectorAll('[data-id]').forEach((el) => el.addEventListener('click', async () => {
      const n = items.find((x) => String(x.notification_id) === el.dataset.id);
      if (n && !n.is_read) { n.is_read = true; try { await Api.markNotificationRead(n.notification_id); } catch (e) { /* not critical */ } }
      const href = n && notifHref(n, user.role);
      if (href) window.location.href = href; else render();
    }));
  };

  document.getElementById('nc-filters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (b) { filter = b.dataset.f; render(); }
  });
  document.getElementById('nc-readall').addEventListener('click', (e) => runBusy(e.currentTarget, async () => {
    await Api.markAllNotificationsRead();
    items.forEach((n) => { n.is_read = true; });
    render();
    toast('All notifications marked as read');
  }));

  try {
    const data = await Api.listNotifications('?limit=100');
    items = data.notifications;
    render();
  } catch (err) {
    document.getElementById('nc-list').innerHTML = errorState(err.message);
  }
}

async function pageAnnouncements(user, view) {
  view.innerHTML = `
    <div class="page-head"><div><h1>Announcements</h1><p class="sub">Notices from the apartment management.</p></div>
      <div class="actions"><button type="button" class="btn btn-outline-ink" id="an-readall">${icon('check')} Mark all as read</button></div></div>
    ${notifTabs(user.role, 'announcements')}
    <div id="an-list">${skeletonCards(3)}</div>`;
  let items = [];
  const render = () => {
    const list = document.getElementById('an-list');
    if (!items.length) { list.innerHTML = emptyState({ icon: 'megaphone', title: 'No announcements yet', text: 'When management posts a notice, it will show up here.' }); return; }
    list.innerHTML = items.map((a) => `
      <article class="ann ${a.is_read ? '' : 'unread'}" data-id="${a.announcement_id}">
        <span class="a-ic">${icon('megaphone')}</span>
        <div><div class="a-title">${escapeHtml(a.title)}</div>
          <div class="a-meta">${escapeHtml(a.admin ? a.admin.full_name : 'Management')} · ${formatDate(a.created_at)}${a.updated_at ? ' · edited' : ''}${a.audience !== 'all' ? ` · for ${a.audience === 'resident' ? 'residents' : 'maintenance staff'}` : ''}</div>
          <div class="a-body">${escapeHtml(a.message)}</div>
          ${a.is_read ? '' : `<button type="button" class="btn btn-soft btn-sm mt-2" data-read="${a.announcement_id}">${icon('check')} Mark as read</button>`}</div>
      </article>`).join('');
    list.querySelectorAll('[data-read]').forEach((b) => b.addEventListener('click', () => runBusy(b, async () => {
      await Api.announcementRead(b.dataset.read);
      items.find((a) => String(a.announcement_id) === b.dataset.read).is_read = true;
      const dot = document.getElementById('ann-dot'); if (dot && !items.some((a) => !a.is_read)) dot.hidden = true;
      render();
    })));
  };
  document.getElementById('an-readall').addEventListener('click', (e) => runBusy(e.currentTarget, async () => {
    await Api.announcementReadAll();
    items.forEach((a) => { a.is_read = true; });
    const dot = document.getElementById('ann-dot'); if (dot) dot.hidden = true;
    render();
    toast('All announcements marked as read');
  }));
  try { items = await Api.announcements(); render(); } catch (err) { document.getElementById('an-list').innerHTML = errorState(err.message); }
}

async function pageNotificationSettings(user, view) {
  view.innerHTML = `
    <div class="page-head"><div><h1>Notification preferences</h1><p class="sub">Choose how you want to hear from us.</p></div></div>
    ${notifTabs(user.role, 'settings')}
    <div class="ds-card" id="pref-card">${skeletonCards(1)}</div>`;
  try {
    const prefs = await Api.getPreferences();
    document.getElementById('pref-card').innerHTML = `
      <div class="pref"><div><b>Email notifications</b><span class="d">Get an email whenever something changes on your complaints, requests and announcements.</span></div>
        <label class="switch" aria-label="Email notifications"><input type="checkbox" id="pref-email" ${prefs.email_enabled !== false ? 'checked' : ''}><span class="slider"></span></label></div>
      <div class="pref"><div><b>In-app notifications</b><span class="d">Shown in the bell and Notifications page. These are always on so you never miss an update.</span></div>
        <span class="chip primary">Always on</span></div>
      <p class="hint" style="margin-top:1rem">Emails are sent to <b>${escapeHtml((await Api.getProfile()).email)}</b>.</p>`;
    document.getElementById('pref-email').addEventListener('change', async (e) => {
      const box = e.target;
      box.disabled = true;
      try {
        await Api.updatePreferences({ email_enabled: box.checked });
        toast(box.checked ? 'Email notifications turned on' : 'Email notifications turned off');
      } catch (err) {
        box.checked = !box.checked;
        toast(err.message, 'err');
      } finally { box.disabled = false; }
    });
  } catch (err) {
    document.getElementById('pref-card').innerHTML = errorState(err.message);
  }
}

async function pageProfile(user, view) {
  view.innerHTML = `<div class="page-head"><div><h1>My profile</h1><p class="sub">Your account details and security.</p></div></div><div id="pf">${skeletonCards(2)}</div>`;
  let p;
  try { p = await Api.getProfile(); } catch (err) { document.getElementById('pf').innerHTML = errorState(err.message); return; }

  const roleRows = {
    resident: [['Apartment', p.apartment ? `Block ${escapeHtml(p.apartment.block)} · Flat ${escapeHtml(p.apartment.flat_number)}${p.apartment.floor ? ` · Floor ${escapeHtml(p.apartment.floor)}` : ''}` : 'Not assigned yet']],
    maintenance_staff: [['Staff ID', escapeHtml(p.staff_code || '—')], ['Department', escapeHtml(p.staff_category || 'General maintenance')]],
    admin: [['Access', 'Administrator']],
  }[p.role] || [];

  document.getElementById('pf').innerHTML = `
    <div class="split">
      <div>
        <div class="ds-card">
          <div class="row-between" style="justify-content:flex-start;gap:1rem;margin-bottom:1rem">
            <span class="avatar" style="width:64px;height:64px;font-size:1.3rem">${escapeHtml(initials(p.full_name))}</span>
            <div><h2 style="margin:0">${escapeHtml(p.full_name)}</h2><span class="chip primary">${ROLE_LABEL[p.role]}</span></div>
          </div>
          <dl class="kv">${roleRows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}<dt>Email</dt><dd>${escapeHtml(p.email)}</dd></dl>
        </div>
        <form class="ds-card" id="pf-form" novalidate>
          <div class="ds-card-head"><h3>Contact details</h3></div>
          <div class="field"><label for="pf-name">Full name</label><input class="form-control" id="pf-name" maxlength="120" value="${escapeHtml(p.full_name)}" required><div class="field-error" data-e="name"></div></div>
          <div class="field"><label for="pf-email">Email address</label><input class="form-control" id="pf-email" value="${escapeHtml(p.email)}" disabled><div class="hint">Email cannot be changed here. Contact an administrator if it is wrong.</div></div>
          <div class="field"><label for="pf-phone">Phone number</label><input class="form-control" id="pf-phone" type="tel" inputmode="tel" maxlength="20" value="${escapeHtml(p.phone)}" required><div class="field-error" data-e="phone"></div></div>
          <button type="submit" class="btn btn-primary">Save changes</button>
        </form>
      </div>
      <form class="ds-card" id="pw-form" novalidate>
        <div class="ds-card-head"><h3>Change password</h3></div>
        <div class="field"><label for="pw-cur">Current password</label><input class="form-control" id="pw-cur" type="password" autocomplete="current-password" required></div>
        <div class="field"><label for="pw-new">New password</label><input class="form-control" id="pw-new" type="password" autocomplete="new-password" required><div class="hint">At least 8 characters, with a capital letter and a number.</div></div>
        <div class="field"><label for="pw-conf">Confirm new password</label><input class="form-control" id="pw-conf" type="password" autocomplete="new-password" required><div class="field-error" data-e="pw"></div></div>
        <button type="submit" class="btn btn-outline-ink">Update password</button>
      </form>
    </div>`;

  const val = (id) => document.getElementById(id).value;
  document.getElementById('pf-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = val('pf-name').trim();
    const phone = val('pf-phone').trim();
    const form = e.currentTarget;
    form.querySelector('[data-e="name"]').textContent = name ? '' : 'Name is required';
    form.querySelector('[data-e="phone"]').textContent = /^[0-9+\-\s]{7,20}$/.test(phone) ? '' : 'Enter a valid phone number';
    if (!name || !/^[0-9+\-\s]{7,20}$/.test(phone)) return;
    runBusy(form.querySelector('button[type=submit]'), async () => {
      await Api.updateProfile({ full_name: name, phone });
      const session = Session.user();
      Session.save(Session.token(), { ...session, full_name: name });
      toast('Profile updated');
    });
  });
  document.getElementById('pw-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const err = form.querySelector('[data-e="pw"]');
    const next = val('pw-new');
    err.textContent = '';
    if (!val('pw-cur')) { err.textContent = 'Enter your current password'; return; }
    if (next.length < 8 || !/[A-Z]/.test(next) || !/[0-9]/.test(next)) { err.textContent = 'New password needs 8+ characters, a capital letter and a number'; return; }
    if (next !== val('pw-conf')) { err.textContent = 'The two new passwords do not match'; return; }
    runBusy(form.querySelector('button[type=submit]'), async () => {
      await Api.changePassword({ current_password: val('pw-cur'), new_password: next });
      form.reset();
      toast('Password updated');
    });
  });
}
