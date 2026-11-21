/* =====================================================================
   Resident pages. The page is chosen by <body data-page="...">.
   ===================================================================== */

const user = requireRole('resident');
if (user) renderSidebar(user, window.location.pathname);
const view = document.getElementById('view');
const qs = new URLSearchParams(window.location.search);

// ---------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------
async function pageHome() {
  view.innerHTML = `<div class="skel" style="height:170px;border-radius:20px;margin-bottom:1rem"></div>${skeletonCards(3)}`;
  const [pr, cr, rr, nr, ar] = await Promise.allSettled([
    Api.getProfile(), Api.listComplaints('?limit=50&sort=newest'), Api.recoveryMine(),
    Api.listNotifications('?limit=6'), Api.announcements(),
  ]);
  const profile = pr.status === 'fulfilled' ? pr.value : null;
  const complaints = cr.status === 'fulfilled' ? cr.value.complaints : [];
  const recoveries = rr.status === 'fulfilled' ? rr.value : [];
  const notes = nr.status === 'fulfilled' ? nr.value.notifications : [];
  const anns = ar.status === 'fulfilled' ? ar.value : [];

  const active = complaints.filter((c) => ACTIVE_COMPLAINT.includes(c.status) || c.status === 'Resolved');
  const apt = profile && profile.apartment;

  // Things that need the resident to act.
  const todo = [];
  complaints.filter((c) => c.status === 'Resolved').forEach((c) => todo.push({
    icon: 'check', tone: 'warm', title: `Is "${c.title}" fixed?`, text: 'The repair is marked complete. Please check and confirm.',
    href: `/resident/complaint-detail.html?id=${c.complaint_id}`, cta: 'Review repair',
  }));
  complaints.filter((c) => ['Resident Confirmed', 'Closed'].includes(c.status) && c.rating == null && !isRejected(c)).slice(0, 2).forEach((c) => todo.push({
    icon: 'star', tone: '', title: `Rate the service for ${c.complaint_code}`, text: 'Your feedback helps us improve.',
    href: `/resident/complaint-detail.html?id=${c.complaint_id}`, cta: 'Rate service',
  }));
  const recAction = { 'Item Found': ['Choose how to receive your item', 'Choose Delivery'], 'Courier Requested': ['Enter your delivery address', 'Continue'],
    'Payment Pending': ['Courier charge is waiting for payment', 'View payment details'], Shipped: ['Your item is on its way', 'Track Delivery'],
    'Awaiting Resident Confirmation': ['Confirm that your item arrived', 'Confirm Received'] };
  recoveries.filter((r) => recAction[r.status]).forEach((r) => todo.push({
    icon: 'package', tone: 'warm', title: `${r.item_name}: ${recAction[r.status][0].toLowerCase()}`, text: r.request_id,
    href: `/resident/recovery-detail.html?id=${r.id}`, cta: recAction[r.status][1],
  }));
  const unreadAnn = anns.filter((a) => !a.is_read).length;
  if (unreadAnn) todo.push({ icon: 'megaphone', tone: '', title: `${unreadAnn} new announcement${unreadAnn > 1 ? 's' : ''}`, text: 'Notices from management.', href: '/resident/announcements.html', cta: 'Read now' });

  const latestRec = recoveries[0];
  const recCard = latestRec
    ? `<a class="c-card" href="/resident/recovery-detail.html?id=${latestRec.id}"><div class="top"><div><div class="code mono">${escapeHtml(latestRec.request_id)}</div><h3>${escapeHtml(latestRec.item_name)}</h3></div>${statusBadge(latestRec.status)}</div>
        <div class="meta"><span>${icon('calendar')}${fmtDay(latestRec.created_at)}</span></div></a>
       <a class="btn btn-outline-ink btn-sm mt-2" href="/resident/recovery.html">All requests</a>`
    : `<div class="empty-state" style="padding:1rem"><div class="ill">${icon('package')}</div><p class="muted small">Left something behind after check-out? We will help you get it back.</p><a class="btn btn-soft btn-sm" href="/resident/recovery-new.html">Report missing item</a></div>`;

  view.innerHTML = `
    <section class="hero">
      <div>
        <h1>${greeting()}, ${escapeHtml(firstName(user.full_name))}</h1>
        <p>${active.length ? `You have ${active.length} open ${active.length === 1 ? 'complaint' : 'complaints'}.` : 'Everything is running smoothly at home.'}</p>
        <div class="chips">
          <span class="chip">${icon('building')}${apt ? `Block ${escapeHtml(apt.block)} · Flat ${escapeHtml(apt.flat_number)}${apt.floor ? ` · Floor ${escapeHtml(apt.floor)}` : ''}` : 'No flat assigned yet'}</span>
          ${todo.length ? `<span class="chip">${icon('alert')}${todo.length} need${todo.length === 1 ? 's' : ''} your attention</span>` : ''}
        </div>
      </div>
      <div class="cta-col">
        <a class="btn btn-primary btn-lg" href="/resident/new-complaint.html">${icon('plus')} Report an issue</a>
        <a class="btn btn-ghost-light" href="/resident/recovery-new.html">${icon('package')} Missing an item?</a>
      </div>
    </section>

    ${todo.length ? `<div class="section-title"><h2>Needs your attention</h2></div>
      <div class="stack">${todo.slice(0, 4).map((t) => `<a class="c-card ${t.tone === 'warm' ? 'urgent' : ''}" href="${t.href}"><div class="top"><div style="display:flex;gap:.8rem;align-items:center"><span class="a-ic" style="width:40px;height:40px;border-radius:12px;background:var(--accent-soft);color:var(--accent);display:grid;place-items:center;flex:none">${icon(t.icon)}</span><div><h3 style="margin:0">${escapeHtml(t.title)}</h3><div class="muted small">${escapeHtml(t.text)}</div></div></div><span class="btn btn-soft btn-sm">${escapeHtml(t.cta)}</span></div></a>`).join('')}</div>` : ''}

    <div class="section-title"><h2>Active complaints</h2><a href="/resident/complaints.html">View all</a></div>
    ${active.length ? `<div class="c-list">${active.slice(0, 3).map((c) => complaintCard(c, '/resident/complaint-detail.html')).join('')}</div>`
      : emptyState({ icon: 'check', title: 'No open complaints', text: 'Something not right? Tell us and we will sort it out.', href: '/resident/new-complaint.html', label: 'Report an issue' })}

    <div class="split" style="margin-top:1.8rem">
      <div>
        <div class="ds-card">
          <div class="ds-card-head"><h3>Recent updates</h3><a href="/resident/notifications.html" class="small">See all</a></div>
          ${notes.length ? `<div class="stack">${notes.map((n) => {
            const href = notifHref(n, 'resident');
            return `<${href ? `a href="${href}"` : 'div'} style="display:flex;gap:.7rem;align-items:flex-start;color:inherit;text-decoration:none"><span class="a-ic" style="flex:none;width:34px;height:34px;border-radius:10px;background:${n.is_read ? 'var(--neutral-soft)' : 'var(--accent-soft)'};color:${n.is_read ? 'var(--neutral)' : 'var(--accent)'};display:grid;place-items:center">${icon(NOTIF_ICON[notifGroupOf(n.notification_type)])}</span>
              <div style="min-width:0"><div style="font-weight:700;font-size:.9rem">${escapeHtml(n.title)}</div><div class="muted small" style="overflow-wrap:anywhere">${escapeHtml(n.message)}</div><div class="muted small">${timeAgo(n.created_at)}</div></div></${href ? 'a' : 'div'}>`;
          }).join('')}</div>` : '<p class="muted small">No updates yet.</p>'}
        </div>
        <div class="ds-card" id="home-timeline"></div>
      </div>
      <div>
        <div class="ds-card"><div class="ds-card-head"><h3>Announcements</h3><a href="/resident/announcements.html" class="small">View all</a></div>
          ${anns.length ? anns.slice(0, 2).map((a) => `<article class="ann ${a.is_read ? '' : 'unread'}" style="box-shadow:none"><span class="a-ic">${icon('megaphone')}</span><div><div class="a-title">${escapeHtml(a.title)}</div><div class="a-meta">${timeAgo(a.created_at)}</div><div class="a-body">${escapeHtml(a.message.length > 140 ? a.message.slice(0, 140) + '…' : a.message)}</div></div></article>`).join('') : '<p class="muted small">No announcements right now.</p>'}
        </div>
        <div class="ds-card"><div class="ds-card-head"><h3>Item recovery</h3></div>${recCard}</div>
      </div>
    </div>`;

  // Compact timeline of the most recent open complaint
  const latest = active[0] || complaints[0];
  const box = document.getElementById('home-timeline');
  if (!latest) { box.remove(); return; }
  box.innerHTML = `<div class="ds-card-head"><h3>Latest activity</h3><a href="/resident/complaint-detail.html?id=${latest.complaint_id}" class="small">${escapeHtml(latest.complaint_code)}</a></div><div class="skel skel-line"></div>`;
  try {
    const [history, work] = await Promise.all([Api.getHistory(latest.complaint_id), Api.getWorkLog(latest.complaint_id)]);
    const items = activityItems(latest, history, work, []).slice(-4);
    box.innerHTML = `<div class="ds-card-head"><h3>Latest activity</h3><a href="/resident/complaint-detail.html?id=${latest.complaint_id}" class="small">${escapeHtml(latest.complaint_code)}</a></div>${activityHtml(items)}`;
  } catch (e) { box.remove(); }
}

// ---------------------------------------------------------------------
// My Apartment
// ---------------------------------------------------------------------
async function pageApartment() {
  view.innerHTML = `<div class="page-head"><div><h1>My Apartment</h1><p class="sub">Your home and everything reported about it.</p></div></div><div id="ap">${skeletonCards(2)}</div>`;
  let profile; let complaints = [];
  try {
    [profile, complaints] = await Promise.all([Api.getProfile(), Api.listComplaints('?limit=100&sort=newest').then((r) => r.complaints)]);
  } catch (err) { document.getElementById('ap').innerHTML = errorState(err.message); return; }
  const apt = profile.apartment;
  if (!apt) {
    document.getElementById('ap').innerHTML = emptyState({ icon: 'building', title: 'No flat assigned yet', text: 'Please ask the apartment office to link your account to your flat. You can report issues once that is done.' });
    return;
  }
  const open = complaints.filter((c) => ACTIVE_COMPLAINT.includes(c.status) || c.status === 'Resolved').length;
  const done = complaints.filter((c) => ['Resident Confirmed', 'Closed'].includes(c.status)).length;
  document.getElementById('ap').innerHTML = `
    <section class="hero"><div><h1>Flat ${escapeHtml(apt.flat_number)}</h1><p>Block ${escapeHtml(apt.block)}${apt.floor ? ` · Floor ${escapeHtml(apt.floor)}` : ''}</p>
      <div class="chips"><span class="chip">${icon('user')}${escapeHtml(user.full_name)}</span><span class="chip">${icon('check')}${apt.occupancy_status === 'occupied' ? 'Occupied' : 'Vacant'}</span></div></div>
      <div class="cta-col"><a class="btn btn-primary btn-lg" href="/resident/new-complaint.html">${icon('plus')} Report an issue</a></div></section>
    <div class="kpis" style="margin-top:1.1rem">
      <div class="kpi"><span class="n">${complaints.length}</span><div class="l">Complaints filed</div></div>
      <div class="kpi ${open ? 'warm' : ''}"><span class="n">${open}</span><div class="l">Open now</div></div>
      <div class="kpi good"><span class="n">${done}</span><div class="l">Resolved</div></div>
    </div>
    <div class="section-title"><h2>Recent in this flat</h2><a href="/resident/complaints.html">View all</a></div>
    ${complaints.length ? `<div class="c-list">${complaints.slice(0, 4).map((c) => complaintCard(c, '/resident/complaint-detail.html')).join('')}</div>` : emptyState({ icon: 'clipboard', title: 'Nothing reported yet', text: 'Your complaint history will show up here.' })}`;
}

// ---------------------------------------------------------------------
// My Complaints
// ---------------------------------------------------------------------
async function pageComplaints() {
  view.innerHTML = `
    <div class="page-head"><div><h1>My Complaints</h1><p class="sub">Everything you have reported, and where it stands.</p></div>
      <div class="actions"><a class="btn btn-primary" href="/resident/new-complaint.html">${icon('plus')} Report an issue</a></div></div>
    <div class="tabs" id="cm-tabs" role="tablist"></div>
    <div class="toolbar"><div class="search grow">${icon('search')}<input id="cm-search" class="form-control" type="search" placeholder="Search by ID or title" aria-label="Search complaints"></div>
      <select id="cm-sort" class="form-select" aria-label="Sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></div>
    <div id="cm-list" class="c-list">${skeletonCards(3)}</div><div id="cm-more"></div>`;
  let all = [];
  let tab = 'active';
  let shown = 8;
  const TABS = [['active', 'Active', (c) => ACTIVE_COMPLAINT.includes(c.status)], ['review', 'Needs your review', (c) => c.status === 'Resolved'],
    ['done', 'Completed', (c) => ['Resident Confirmed', 'Closed'].includes(c.status)], ['all', 'All', () => true]];
  const render = () => {
    const q = document.getElementById('cm-search').value.trim().toLowerCase();
    const sortNew = document.getElementById('cm-sort').value === 'newest';
    document.getElementById('cm-tabs').innerHTML = TABS.map(([k, l, f]) => `<button type="button" role="tab" class="${k === tab ? 'on' : ''}" data-t="${k}" aria-selected="${k === tab}">${l}<span class="n">${all.filter(f).length}</span></button>`).join('');
    const fn = TABS.find((t) => t[0] === tab)[2];
    let rows = all.filter(fn).filter((c) => !q || c.title.toLowerCase().includes(q) || c.complaint_code.toLowerCase().includes(q));
    rows = rows.sort((a, b) => (sortNew ? 1 : -1) * (new Date(b.created_at) - new Date(a.created_at)));
    const list = document.getElementById('cm-list');
    if (!rows.length) {
      list.innerHTML = emptyState({ icon: 'clipboard', title: all.length ? 'No complaints here' : 'You have not reported anything yet', text: all.length ? 'Try another tab or clear the search.' : 'When something needs fixing, tell us and track it here.', href: all.length ? '' : '/resident/new-complaint.html', label: 'Report an issue' });
      document.getElementById('cm-more').innerHTML = '';
      return;
    }
    list.innerHTML = rows.slice(0, shown).map((c) => complaintCard(c, '/resident/complaint-detail.html')).join('');
    document.getElementById('cm-more').innerHTML = rows.length > shown ? `<button type="button" class="btn btn-outline-ink btn-block mt-3" id="cm-showmore">Show more (${rows.length - shown} left)</button>` : '';
    const more = document.getElementById('cm-showmore');
    if (more) more.addEventListener('click', () => { shown += 8; render(); });
  };
  document.getElementById('cm-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; shown = 8; render(); } });
  document.getElementById('cm-search').addEventListener('input', () => { shown = 8; render(); });
  document.getElementById('cm-sort').addEventListener('change', render);
  try {
    all = (await Api.listComplaints('?limit=100&sort=newest')).complaints;
    if (!all.some((c) => ACTIVE_COMPLAINT.includes(c.status))) tab = all.some((c) => c.status === 'Resolved') ? 'review' : 'all';
    render();
  } catch (err) { document.getElementById('cm-list').innerHTML = errorState(err.message); }
}

// ---------------------------------------------------------------------
// Complaint tracking
// ---------------------------------------------------------------------
async function pageComplaintDetail() {
  const id = qs.get('id');
  if (!id) { view.innerHTML = emptyState({ icon: 'clipboard', title: 'No complaint selected', href: '/resident/complaints.html', label: 'My complaints' }); return; }
  view.innerHTML = `<div class="skel" style="height:70px;margin-bottom:1rem"></div><div class="skel" style="height:110px;margin-bottom:1rem"></div>${skeletonCards(2)}`;
  let c; let history; let work;
  const load = async () => {
    [c, history, work] = await Promise.all([Api.getComplaint(id), Api.getHistory(id), Api.getWorkLog(id)]);
  };
  try { await load(); } catch (err) {
    view.innerHTML = `<div class="page-head"><h1>Complaint</h1></div>${err.status === 403 || err.status === 404 ? emptyState({ icon: 'lock', title: 'Complaint not found', text: 'It may not exist, or it belongs to someone else.', href: '/resident/complaints.html', label: 'My complaints' }) : errorState(err.message)}`;
    return;
  }

  const render = () => {
    const rejected = isRejected(c);
    const locked = ['Resident Confirmed', 'Closed'].includes(c.status);
    const staffName = c.assignedStaff ? c.assignedStaff.full_name : '';
    const rejectNote = rejected ? ((history.find((h) => /^Rejected/.test(h.remarks || '')) || {}).remarks || '').replace(/^Rejected:\s*/, '') : '';

    let action = '';
    if (c.status === 'Resolved') {
      action = `<div class="ds-card" style="border-color:var(--accent-line);background:var(--accent-soft)"><div class="ds-card-head"><h3>Is the problem fixed?</h3></div>
        <p class="muted" style="margin-top:-.3rem">${escapeHtml(staffName || 'The team')} marked the repair as complete. Please check, then confirm — or reopen if it is not right.</p>
        <div class="rec-actions"><button class="btn btn-primary" id="d-confirm">${icon('check')} Confirm resolution</button><button class="btn btn-outline-ink" id="d-reopen">${icon('refresh')} Reopen complaint</button></div></div>`;
    } else if (locked && !rejected && c.rating == null) {
      action = `<div class="ds-card"><div class="ds-card-head"><h3>How was the service?</h3></div>
        <div class="stars" id="d-stars" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-v="${i}" role="radio" aria-checked="false" aria-label="${i} star${i > 1 ? 's' : ''}">${icon('star')}</button>`).join('')}</div>
        <div class="field mt-2"><textarea class="form-control" id="d-feedback" rows="2" maxlength="1000" placeholder="Anything you would like to add? (optional)"></textarea></div>
        <button class="btn btn-primary" id="d-rate" disabled>Submit rating</button></div>`;
    } else if (c.rating != null) {
      action = `<div class="ds-card"><div class="row-between"><div><div class="lbl">Your rating</div>${starsHtml(c.rating)}</div></div>${c.feedback ? `<p class="muted mt-2" style="margin:0">${escapeHtml(c.feedback)}</p>` : ''}</div>`;
    } else if (rejected) {
      action = `<div class="rec-callout bad"><b>This complaint was not accepted.</b>${rejectNote ? ` Reason: ${escapeHtml(rejectNote)}` : ''} You can report it again with more detail.</div>`;
    }

    const items = activityItems(c, history, work, c.evidence || []);
    view.innerHTML = `
      <div class="page-head"><div><div class="code mono muted">${escapeHtml(c.complaint_code)}</div><h1>${escapeHtml(c.title)}</h1>
        <div style="display:flex;gap:.45rem;flex-wrap:wrap;margin-top:.6rem">${statusBadge(c.status)}${priorityBadge(c.priority)}${isOverdue(c) ? '<span class="chip danger">Taking longer than usual</span>' : ''}<span class="chip">${icon(categoryIcon(c.category && c.category.name))}${escapeHtml(c.category ? c.category.name : '')}</span></div></div>
        <div class="actions"><a class="btn btn-outline-ink" href="/resident/complaints.html">${icon('chevron').replace('<svg', '<svg style="transform:rotate(180deg)"')} All complaints</a></div></div>
      ${action}
      ${journeyHtml(journeySteps(c, work))}
      <div class="split" style="margin-top:1.25rem">
        <div>
          <div class="ds-card"><div class="ds-card-head"><h3>Activity</h3></div>${activityHtml(items)}</div>
          <div class="ds-card"><div class="ds-card-head"><h3>Photos &amp; videos</h3>${locked ? '' : `<div class="rec-actions" style="margin:0"><button class="btn btn-soft btn-sm" id="d-cam">${icon('camera')} Take photo</button><button class="btn btn-outline-ink btn-sm" id="d-pick">${icon('image')} Add files</button></div>`}</div>
            <input type="file" id="d-file-cam" accept="image/*" capture="environment" hidden><input type="file" id="d-file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple hidden>
            <div id="d-ev">${evidenceGroupsHtml(c.evidence, { canDelete: (e) => !locked && e.uploaded_by === user.user_id, nameFor: (e) => (e.user_role === 'resident' ? 'You' : e.user_role === 'maintenance_staff' ? staffName || 'Maintenance staff' : 'Admin') })}</div></div>
          ${locked ? '' : `<form class="ds-card" id="d-remark"><div class="ds-card-head"><h3>Add a comment</h3></div><textarea class="form-control mb-2" id="d-remark-text" rows="2" maxlength="1000" placeholder="Add detail or a question for the team" required></textarea><button class="btn btn-outline-ink btn-sm" type="submit">Post comment</button></form>`}
        </div>
        <div>
          <div class="ds-card"><div class="ds-card-head"><h3>Details</h3></div>${complaintDetailsHtml(c)}</div>
          <div class="ds-card"><div class="ds-card-head"><h3>Assigned to</h3></div>${staffName ? `<div class="user-chip" style="border:0;padding:0;background:none"><span class="avatar">${escapeHtml(initials(staffName))}</span><div class="who"><b>${escapeHtml(staffName)}</b><span>Maintenance staff</span></div></div>` : '<p class="muted small" style="margin:0">A technician has not been assigned yet.</p>'}</div>
          <div class="ds-card"><div class="ds-card-head"><h3>Work time</h3></div>${workSummaryHtml(work)}</div>
        </div>
      </div>`;
    bind();
    startLiveTimers(view);
  };

  const refresh = async () => { await load(); render(); };

  function bind() {
    const confirmBtn = document.getElementById('d-confirm');
    if (confirmBtn) confirmBtn.addEventListener('click', () => runBusy(confirmBtn, async () => {
      await Api.confirmComplaint(id); toast('Thanks for confirming'); await refresh(); window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    const reopenBtn = document.getElementById('d-reopen');
    if (reopenBtn) reopenBtn.addEventListener('click', async () => {
      const reason = await openDialog({
        title: 'Reopen this complaint', okLabel: 'Reopen',
        bodyHtml: '<p class="muted">Tell us what is still wrong so the technician can come back.</p><textarea class="form-control" id="rp-reason" rows="3" maxlength="500" placeholder="What is still not right?"></textarea>',
        collect: (d) => { const v = d.querySelector('#rp-reason').value.trim(); return v ? v : { error: 'Please say what is still wrong' }; },
      });
      if (!reason) return;
      await runBusy(reopenBtn, async () => { await Api.reopenComplaint(id, { reason }); toast('Complaint reopened'); await refresh(); });
    });
    const stars = document.getElementById('d-stars');
    if (stars) {
      let val = 0;
      stars.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        val = Number(b.dataset.v);
        stars.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', Number(x.dataset.v) <= val); x.setAttribute('aria-checked', String(Number(x.dataset.v) === val)); });
        document.getElementById('d-rate').disabled = false;
      });
      document.getElementById('d-rate').addEventListener('click', (e) => runBusy(e.currentTarget, async () => {
        await Api.rateComplaint(id, { rating: val, feedback: document.getElementById('d-feedback').value.trim() });
        toast('Thank you for your feedback'); await refresh();
      }));
    }
    const remark = document.getElementById('d-remark');
    if (remark) remark.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = document.getElementById('d-remark-text').value.trim();
      if (!text) return;
      runBusy(remark.querySelector('button'), async () => { await Api.addRemark(id, { remarks: text }); toast('Comment posted'); await refresh(); });
    });
    const uploadFrom = async (input) => {
      const files = [...input.files];
      input.value = '';
      if (!files.length) return;
      const bad = files.map(evidenceProblem).filter(Boolean);
      if (bad.length) { toast(bad[0], 'err'); return; }
      toast(`Uploading ${files.length} file${files.length > 1 ? 's' : ''}…`);
      const failed = await uploadEvidenceFiles(id, files, 'issue');
      if (failed.length) toast(failed[0], 'err'); else toast('Uploaded');
      await refresh();
    };
    const cam = document.getElementById('d-cam');
    if (cam) {
      cam.addEventListener('click', () => document.getElementById('d-file-cam').click());
      document.getElementById('d-pick').addEventListener('click', () => document.getElementById('d-file').click());
      document.getElementById('d-file-cam').addEventListener('change', (e) => uploadFrom(e.target));
      document.getElementById('d-file').addEventListener('change', (e) => uploadFrom(e.target));
    }
    bindEvidenceDelete(view, refresh);
  }
  render();
}

// ---------------------------------------------------------------------
// Report an issue — guided 7-step wizard
// ---------------------------------------------------------------------
async function pageNewComplaint() {
  const AREAS = [['Bathroom', 'droplet'], ['Kitchen', 'spray'], ['Bedroom', 'home'], ['Living Room', 'home'], ['Balcony', 'tree'], ['Corridor', 'arrowup'],
    ['Parking', 'car'], ['Lift', 'arrowup'], ['Common Area', 'users'], ['Other', 'dots']];
  const SHARED = ['Corridor', 'Parking', 'Lift', 'Common Area'];
  const ACCESS = ['Anytime', 'Morning (8am-12pm)', 'Afternoon (12pm-5pm)', 'Evening (5pm-8pm)', 'Only when I am home'];
  const URGENCY = [['Low', 'Can wait', 'Not urgent, a few days is fine'], ['Medium', 'Soon', 'Affects daily life'], ['High', 'Urgent', 'Needs attention today'], ['Emergency', 'Emergency', 'Safety risk, flooding, sparks, no power']];
  const STEPS = ['Help', 'Where', 'Describe', 'Evidence', 'Details', 'Review'];
  const MAX_FILES = 10;

  view.innerHTML = `<div class="skel" style="height:300px"></div>`;
  let categories = []; let profile = null; let blocks = [];
  try {
    [categories, profile] = await Promise.all([Api.getCategories(), Api.getProfile()]);
    try { blocks = [...new Set((await Api.listApartments()).map((a) => a.block))]; } catch (e) { blocks = []; }
  } catch (err) { view.innerHTML = errorState(err.message); return; }
  const apt = profile.apartment;
  if (!apt) {
    view.innerHTML = `<div class="page-head"><h1>Report an issue</h1></div>${emptyState({ icon: 'building', title: 'No flat assigned yet', text: 'Your account is not linked to a flat, so we cannot route this to the right place. Please contact the apartment office.' })}`;
    return;
  }

  const S = {
    step: 0, category: null, area: '', block: apt.block, floor: apt.floor || '', detail: '', desc: '',
    files: [], startedAt: '', recurring: null, affected: null, affectedText: '', access: '', permission: null, extra: '', priority: 'Medium', title: '', titleEdited: false,
  };
  let nextId = 1; let recognition = null;

  const stepHost = () => document.getElementById('wiz-body');
  const composeTitle = () => `${S.category ? S.category.name : 'Issue'}${S.area ? ' – ' + S.area : ''}`;

  function shell() {
    view.innerHTML = `
      <div class="wiz">
        <div class="wiz-progress" aria-hidden="true">${STEPS.map((_, i) => `<i class="${i <= S.step ? 'on' : ''}"></i>`).join('')}</div>
        <div class="wiz-count">Step ${S.step + 1} of ${STEPS.length} · ${STEPS[S.step]}</div>
        <div id="wiz-body" class="wiz-step"></div>
        <div class="wiz-nav"><button type="button" class="btn btn-outline-ink" id="w-back" ${S.step === 0 ? 'hidden' : ''}>Back</button><span style="flex:1"></span>
          <button type="button" class="btn btn-primary" id="w-next">${S.step === STEPS.length - 1 ? 'Submit complaint' : 'Continue'}</button></div>
      </div>`;
    document.getElementById('w-back').addEventListener('click', () => go(S.step - 1));
    document.getElementById('w-next').addEventListener('click', onNext);
    steps[S.step]();
  }

  function go(n) { stopVoice(); S.step = Math.max(0, Math.min(STEPS.length - 1, n)); shell(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  const err = (msg) => { toast(msg, 'err'); return false; };

  function onNext() {
    if (S.step === 0 && !S.category) return err('Choose what you need help with');
    if (S.step === 1) {
      if (!S.area) return err('Choose where the problem is');
      if (SHARED.includes(S.area) && !S.block) return err('Choose the block');
    }
    if (S.step === 2) {
      S.desc = document.getElementById('w-desc').value.trim();
      if (S.desc.length < 10) return err('Please describe the problem in a few words (at least 10 characters)');
    }
    if (S.step === 4) {
      S.startedAt = document.getElementById('w-started').value;
      S.extra = document.getElementById('w-extra').value.trim();
      S.affectedText = S.affected ? (document.getElementById('w-aff-text') ? document.getElementById('w-aff-text').value.trim() : S.affectedText) : '';
      S.access = document.getElementById('w-access').value;
      if (S.startedAt && new Date(S.startedAt).getTime() > Date.now()) return err('The start time cannot be in the future');
      if (S.affected && !S.affectedText) return err('Tell us which other area is affected');
    }
    if (S.step === STEPS.length - 1) return submit();
    return go(S.step + 1);
  }

  const steps = [
    // 1 — what
    () => {
      stepHost().innerHTML = `<h2>What do you need help with?</h2><p class="lead">Pick the closest match.</p>
        <div class="choice-grid" id="w-cats">${categories.map((c) => `<button type="button" class="choice" data-c="${c.category_id}" aria-pressed="${S.category && S.category.category_id === c.category_id}">${icon(categoryIcon(c.name))}${escapeHtml(c.name)}</button>`).join('')}</div>`;
      document.getElementById('w-cats').addEventListener('click', (e) => {
        const b = e.target.closest('[data-c]'); if (!b) return;
        S.category = categories.find((c) => String(c.category_id) === b.dataset.c);
        if (/common/i.test(S.category.name) && !S.area) S.area = 'Common Area';
        go(1);
      });
    },
    // 2 — where
    () => {
      const shared = SHARED.includes(S.area);
      stepHost().innerHTML = `<h2>Where is the problem?</h2><p class="lead">Tap the place — we will send the technician to the right spot.</p>
        <div class="choice-grid" id="w-areas">${AREAS.map(([a, ic]) => `<button type="button" class="choice" data-a="${a}" aria-pressed="${S.area === a}">${icon(ic)}${a}</button>`).join('')}</div>
        <div class="ds-card mt-3" id="w-loc">
          ${shared ? `<div class="form-grid"><div class="field"><label for="w-block">Block</label><select class="form-select" id="w-block">${(blocks.length ? blocks : [apt.block]).map((b) => `<option ${b === S.block ? 'selected' : ''}>${escapeHtml(b)}</option>`).join('')}</select></div>
            <div class="field"><label for="w-floor">Floor</label><input class="form-control" id="w-floor" maxlength="10" value="${escapeHtml(S.floor)}" placeholder="e.g. Ground, 2"></div></div>`
          : `<div class="chip primary">${icon('building')}Your flat: Block ${escapeHtml(apt.block)} · Flat ${escapeHtml(apt.flat_number)}${apt.floor ? ` · Floor ${escapeHtml(apt.floor)}` : ''}</div>`}
          <div class="field mt-3"><label for="w-detail">Exact spot <span class="muted" style="font-weight:500">(optional)</span></label><input class="form-control" id="w-detail" maxlength="150" value="${escapeHtml(S.detail)}" placeholder="${shared ? 'e.g. near the main gate lift' : 'e.g. under the wash basin'}"></div>
        </div>`;
      document.getElementById('w-areas').addEventListener('click', (e) => {
        const b = e.target.closest('[data-a]'); if (!b) return;
        S.area = b.dataset.a;
        if (!SHARED.includes(S.area)) { S.block = apt.block; S.floor = apt.floor || ''; }
        steps[1]();
      });
      const keep = () => {
        const d = document.getElementById('w-detail'); if (d) S.detail = d.value.trim();
        const bl = document.getElementById('w-block'); if (bl) S.block = bl.value;
        const fl = document.getElementById('w-floor'); if (fl) S.floor = fl.value.trim();
      };
      document.getElementById('w-loc').addEventListener('input', keep);
      document.getElementById('w-loc').addEventListener('change', keep);
    },
    // 3 — describe (voice-to-text)
    () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      stepHost().innerHTML = `<h2>Describe the problem</h2><p class="lead">Type it, or tap the microphone and speak. You can edit the text before sending.</p>
        <div class="field"><textarea class="form-control" id="w-desc" rows="6" maxlength="2000" placeholder="e.g. Water is leaking from the bathroom ceiling and dripping near the switch board">${escapeHtml(S.desc)}</textarea>
          <div class="row-between"><div class="field-error" id="w-desc-e"></div><span class="hint" id="w-count">0 / 2000</span></div></div>
        ${SR ? `<div class="voice-row">
            <button type="button" class="btn btn-soft voice-btn" id="w-voice" aria-pressed="false">${icon('mic')} <span>Voice-to-Text</span></button>
            <select class="form-select" id="w-lang" style="width:auto" aria-label="Speaking language"><option value="en-IN">English (India)</option><option value="ta-IN">Tamil</option><option value="hi-IN">Hindi</option><option value="en-US">English (US)</option></select>
            <span class="hint" id="w-voice-state">Converts your speech to text. It does not translate — check and edit the result.</span></div>
          <p class="hint" style="margin-top:.5rem">Works in Chrome, Edge and Safari. Your browser's own speech service does the converting, and some browsers send the audio to their provider to do it.</p>`
          : `<p class="hint">${icon('mic')} Voice-to-Text is not available in this browser (it works in Chrome, Edge and Safari, not Firefox). You can type your description instead.</p>`}
        <div class="voice-row" style="margin-top:.4rem"><button type="button" class="btn btn-ghost btn-sm" id="w-clear">${icon('x')} Clear text</button></div>`;
      const ta = document.getElementById('w-desc');
      const count = () => { document.getElementById('w-count').textContent = `${ta.value.length} / 2000`; };
      ta.addEventListener('input', () => { S.desc = ta.value; count(); });
      count();
      document.getElementById('w-clear').addEventListener('click', () => {
        stopVoice(); // never leave the microphone running after clearing
        ta.value = '';
        S.desc = '';
        count();
        ta.focus();
      });
      if (SR) setupVoice(SR, ta, count);
    },
    // 4 — evidence
    () => {
      stepHost().innerHTML = `<h2>Add photos or video</h2><p class="lead">A clear photo helps the technician arrive with the right tools. This step is optional.</p>
        <div class="rec-actions" style="margin-top:0"><button type="button" class="btn btn-primary" id="w-cam">${icon('camera')} Take photo</button><button type="button" class="btn btn-soft" id="w-vid">${icon('video')} Record video</button><button type="button" class="btn btn-outline-ink" id="w-pick">${icon('image')} Choose from gallery</button></div>
        <input type="file" id="w-f-cam" accept="image/*" capture="environment" hidden><input type="file" id="w-f-vid" accept="video/*" capture="environment" hidden><input type="file" id="w-f-pick" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple hidden>
        <p class="hint">Up to ${MAX_FILES} files · photos (JPG, PNG, WEBP) or videos (MP4, MOV) · ${EVIDENCE_MAX_MB} MB each.</p>
        <div class="ev-grid mt-3" id="w-prev"></div>`;
      const add = (list, replaceId) => {
        [...list].forEach((f) => {
          const bad = evidenceProblem(f);
          if (bad) { toast(bad, 'err'); return; }
          if (!replaceId && S.files.length >= MAX_FILES) { toast(`You can add up to ${MAX_FILES} files`, 'err'); return; }
          const item = { id: nextId++, file: f, url: URL.createObjectURL(f), video: f.type.startsWith('video/') };
          if (replaceId) { const i = S.files.findIndex((x) => x.id === replaceId); URL.revokeObjectURL(S.files[i].url); S.files[i] = item; } else S.files.push(item);
        });
        draw();
      };
      let retakeId = null;
      const hook = (inputId) => document.getElementById(inputId).addEventListener('change', (e) => { add(e.target.files, retakeId); retakeId = null; e.target.value = ''; });
      hook('w-f-cam'); hook('w-f-vid'); hook('w-f-pick');
      document.getElementById('w-cam').addEventListener('click', () => document.getElementById('w-f-cam').click());
      document.getElementById('w-vid').addEventListener('click', () => document.getElementById('w-f-vid').click());
      document.getElementById('w-pick').addEventListener('click', () => document.getElementById('w-f-pick').click());
      function draw() {
        const host = document.getElementById('w-prev');
        host.innerHTML = S.files.length ? S.files.map((f) => `<div class="ev"><span class="thumb">${f.video ? `<video src="${f.url}" muted playsinline></video>` : `<img src="${f.url}" alt="Selected photo">`}</span>
          <div class="cap">${f.video ? 'Video' : 'Photo'}<br><button type="button" class="btn btn-ghost btn-sm" data-retake="${f.id}" style="padding:.1rem .4rem;min-height:30px">Retake</button></div>
          <button type="button" class="rm" data-rm="${f.id}" aria-label="Remove">${icon('x')}</button></div>`).join('') : '';
        host.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { const i = S.files.findIndex((x) => String(x.id) === b.dataset.rm); URL.revokeObjectURL(S.files[i].url); S.files.splice(i, 1); draw(); }));
        host.querySelectorAll('[data-retake]').forEach((b) => b.addEventListener('click', () => {
          retakeId = Number(b.dataset.retake);
          document.getElementById(S.files.find((x) => x.id === retakeId).video ? 'w-f-vid' : 'w-f-cam').click();
        }));
      }
      draw();
    },
    // 5 — details
    () => {
      const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const yn = (key, val) => `<div class="seg" data-seg="${key}"><button type="button" aria-pressed="${S[key] === true}" data-v="true">Yes</button><button type="button" aria-pressed="${S[key] === false}" data-v="false">No</button></div>`;
      stepHost().innerHTML = `<h2>A few more details</h2><p class="lead">This helps us plan the visit. Skip anything you are not sure about.</p>
        <div class="field"><label for="w-started">When did the problem start?</label><input type="datetime-local" class="form-control" id="w-started" max="${nowLocal}" value="${escapeHtml(S.startedAt)}"></div>
        <div class="field"><label>Has this happened before?</label>${yn('recurring')}</div>
        <div class="field"><label>Is another area affected?</label>${yn('affected')}
          <div id="w-aff-wrap" ${S.affected ? '' : 'hidden'}><input class="form-control mt-2" id="w-aff-text" maxlength="200" placeholder="Which other area?" value="${escapeHtml(S.affectedText)}"></div></div>
        <div class="field"><label for="w-access">When can maintenance enter the flat?</label><select class="form-select" id="w-access"><option value="">Select…</option>${ACCESS.map((a) => `<option ${S.access === a ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
        <div class="field"><label>Can they enter if nobody is home?</label>${yn('permission')}</div>
        <div class="field"><label>How urgent is it?</label><div class="seg ${S.priority === 'Emergency' ? 'danger' : ''}" id="w-urg">${URGENCY.map(([v, l, d]) => `<button type="button" aria-pressed="${S.priority === v}" data-v="${v}" title="${d}">${l}</button>`).join('')}</div>
          <div class="hint" id="w-urg-hint">${URGENCY.find((u) => u[0] === S.priority)[2]}</div></div>
        <div class="field"><label for="w-extra">Anything else?</label><textarea class="form-control" id="w-extra" rows="2" maxlength="2000" placeholder="Pets at home, gate code, who to call…">${escapeHtml(S.extra)}</textarea></div>`;
      stepHost().querySelectorAll('[data-seg]').forEach((seg) => seg.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const key = seg.dataset.seg;
        const v = b.dataset.v === 'true';
        S[key] = S[key] === v ? null : v; // tap again to clear
        seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(S[key] === (x.dataset.v === 'true'))));
        if (key === 'affected') document.getElementById('w-aff-wrap').hidden = !S.affected;
      }));
      document.getElementById('w-urg').addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        S.priority = b.dataset.v;
        document.getElementById('w-urg').classList.toggle('danger', S.priority === 'Emergency');
        document.getElementById('w-urg').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        document.getElementById('w-urg-hint').textContent = URGENCY.find((u) => u[0] === S.priority)[2];
      });
    },
    // 6 — review
    () => {
      if (!S.titleEdited) S.title = composeTitle();
      const yn = (v) => (v === null ? 'Not specified' : v ? 'Yes' : 'No');
      const row = (label, value, step) => `<div class="row-r"><dt>${label}</dt><dd>${value}</dd><button type="button" class="btn btn-ghost btn-sm" data-edit="${step}">Edit</button></div>`;
      stepHost().innerHTML = `<h2>Review your complaint</h2><p class="lead">Check everything, then send it.</p>
        <div class="field"><label for="w-title">Title</label><input class="form-control" id="w-title" maxlength="150" value="${escapeHtml(S.title)}"></div>
        <dl class="review ds-card">
          ${row('Issue', escapeHtml(S.category.name), 0)}
          ${row('Where', escapeHtml(S.area + (SHARED.includes(S.area) ? ` · Block ${S.block}${S.floor ? ' · Floor ' + S.floor : ''}` : ` · Flat ${apt.block}-${apt.flat_number}`) + (S.detail ? ` · ${S.detail}` : '')), 1)}
          ${row('Description', `<span style="white-space:pre-wrap">${escapeHtml(S.desc)}</span>`, 2)}
          ${row('Evidence', S.files.length ? `${S.files.length} file${S.files.length > 1 ? 's' : ''}` : 'None added', 3)}
          ${row('Started', S.startedAt ? formatDate(S.startedAt) : 'Not specified', 4)}
          ${row('Happened before', yn(S.recurring), 4)}
          ${row('Other area affected', S.affected ? escapeHtml(S.affectedText) : yn(S.affected), 4)}
          ${row('Access', escapeHtml(S.access || 'Not specified'), 4)}
          ${row('Enter if away', yn(S.permission), 4)}
          ${row('Urgency', escapeHtml(S.priority), 4)}
          ${S.extra ? row('Notes', escapeHtml(S.extra), 4) : ''}
        </dl>`;
      document.getElementById('w-title').addEventListener('input', (e) => { S.title = e.target.value; S.titleEdited = true; });
      stepHost().querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.edit))));
    },
  ];

  function setupVoice(SR, ta, count) {
    const btn = document.getElementById('w-voice');
    const state = document.getElementById('w-voice-state');
    btn.addEventListener('click', () => {
      if (recognition) { stopVoice(); return; }
      recognition = new SR();
      recognition.lang = document.getElementById('w-lang').value;
      recognition.interimResults = true;
      recognition.continuous = true;
      const base = ta.value.trim();
      let finalText = '';
      recognition.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const t = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) finalText += `${t} `; else interim += t;
        }
        ta.value = `${base}${base ? ' ' : ''}${finalText}${interim}`.trim();
        S.desc = ta.value; count();
      };
      recognition.onerror = (ev) => {
        const msg = ev.error === 'not-allowed' ? 'Microphone permission was denied.' : ev.error === 'no-speech' ? 'No speech heard. Try again.' : `Voice input stopped (${ev.error}).`;
        toast(msg, 'err');
        stopVoice();
      };
      recognition.onend = () => stopVoice();
      try { recognition.start(); } catch (e) { stopVoice(); return; }
      btn.classList.add('rec');
      btn.setAttribute('aria-pressed', 'true');
      btn.querySelector('span').textContent = 'Stop recording';
      state.textContent = 'Listening… speak now, then tap Stop. Edit the text afterwards.';
    });
  }

  function stopVoice() {
    if (!recognition) return;
    const r = recognition;
    recognition = null;
    try { r.onend = null; r.stop(); } catch (e) { /* already stopped */ }
    const btn = document.getElementById('w-voice');
    if (btn) { btn.classList.remove('rec'); btn.setAttribute('aria-pressed', 'false'); btn.querySelector('span').textContent = 'Voice-to-Text'; }
    const state = document.getElementById('w-voice-state');
    if (state) state.textContent = 'Converts your speech to text. It does not translate — check and edit the result.';
  }

  async function submit() {
    S.title = (document.getElementById('w-title').value || composeTitle()).trim();
    if (!S.title) return err('Please give the complaint a title');
    const body = {
      title: S.title, category_id: S.category.category_id, priority: S.priority, description: S.desc,
      location_area: S.area, location_block: SHARED.includes(S.area) ? S.block : apt.block,
      location_floor: SHARED.includes(S.area) ? S.floor : (apt.floor || ''),
    };
    if (S.detail) body.location = S.detail;
    if (S.startedAt) body.issue_started_at = new Date(S.startedAt).toISOString();
    if (S.recurring !== null) body.is_recurring = S.recurring;
    if (S.affected && S.affectedText) body.affected_area = S.affectedText;
    if (S.access) body.access_availability = S.access;
    if (S.permission !== null) body.permission_to_enter = S.permission;
    if (S.extra) body.additional_info = S.extra;
    Object.keys(body).forEach((k) => { if (body[k] === '' || body[k] === undefined) delete body[k]; });

    const btn = document.getElementById('w-next');
    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const created = await Api.createComplaint(body);
      let failed = [];
      if (S.files.length) { btn.textContent = `Uploading ${S.files.length} file${S.files.length > 1 ? 's' : ''}…`; failed = await uploadEvidenceFiles(created.complaint_id, S.files.map((f) => f.file), 'issue'); }
      S.files.forEach((f) => URL.revokeObjectURL(f.url));
      view.innerHTML = `<div class="wiz"><div class="success-screen">
        <div class="big-check">${icon('check')}</div><h1>Complaint submitted</h1>
        <p class="muted">We have received your complaint. You will be notified at every step.</p>
        <div class="code">${escapeHtml(created.complaint_code)}</div>
        ${failed.length ? `<div class="rec-callout warn" style="text-align:left">Your complaint was sent, but ${failed.length} file${failed.length > 1 ? 's' : ''} could not be uploaded. You can add them from the complaint page.</div>` : ''}
        <div class="ds-card" style="text-align:left;max-width:460px;margin:1rem auto"><div class="lbl">What happens next</div>
          <ol class="muted small" style="padding-left:1.1rem;margin:0"><li>Management verifies your complaint.</li><li>A technician is assigned.</li><li>You can follow every step on the tracking page.</li></ol></div>
        <div class="rec-actions" style="justify-content:center"><a class="btn btn-primary" href="/resident/complaint-detail.html?id=${created.complaint_id}">Track this complaint</a><a class="btn btn-outline-ink" href="/resident/dashboard.html">Back to home</a></div></div></div>`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Submit complaint';
      toast((e.details && e.details.length ? e.details.map((d) => d.message).join(', ') : e.message), 'err');
    }
  }

  shell();
}

// ---------------------------------------------------------------------
// Support
// ---------------------------------------------------------------------
function pageSupport() {
  const faq = [
    ['How do I report a problem?', 'Tap <b>Report an issue</b>, follow the short steps, add a photo if you can, and send. You get a complaint ID such as CMP-2026-123456 to track it.'],
    ['How long will it take?', 'Emergencies are flagged to management straight away. Other complaints are verified first, then assigned to a technician. You can see every step on the complaint page and you will get a notification each time something changes.'],
    ['What if the problem comes back?', 'Open the complaint after it is marked repaired and choose <b>Reopen complaint</b>, with a short note. The technician is notified.'],
    ['Do I have to be at home?', 'Not necessarily. In the details step you can say when maintenance may visit and whether they may enter the flat if nobody is home.'],
    ['I left something behind after moving out.', 'Use <b>Item Recovery</b> to report the missing item. We verify it, then you can collect it or have it couriered (the courier charge is paid by you).'],
    ['How do I change my phone number or password?', 'Open <b>Profile</b> from the menu.'],
  ];
  view.innerHTML = `
    <div class="page-head"><div><h1>Support</h1><p class="sub">Answers to common questions and quick links.</p></div></div>
    <div class="rec-callout warn" style="display:flex;gap:.7rem;align-items:flex-start">${icon('alert')}<div><b>In an emergency</b> — fire, gas leak, medical emergency or anyone in danger — call your local emergency services first. Then report it here as <b>Emergency</b> so management can respond.</div></div>
    <div class="grid-3" style="margin:1.2rem 0">
      <a class="c-card" href="/resident/new-complaint.html"><h3>${icon('plus')} Report an issue</h3><p class="muted small" style="margin:.4rem 0 0">Leaks, power, lift, cleaning and more.</p></a>
      <a class="c-card" href="/resident/recovery-new.html"><h3>${icon('package')} Missing item</h3><p class="muted small" style="margin:.4rem 0 0">Left something behind? Start here.</p></a>
      <a class="c-card" href="/resident/announcements.html"><h3>${icon('megaphone')} Announcements</h3><p class="muted small" style="margin:.4rem 0 0">Notices and planned maintenance.</p></a>
    </div>
    <div class="ds-card"><div class="ds-card-head"><h3>Frequently asked questions</h3></div>
      ${faq.map(([q, a], i) => `<details ${i === 0 ? 'open' : ''} style="border-top:${i ? '1px solid var(--line)' : '0'};padding:.8rem 0"><summary style="font-weight:700;cursor:pointer;min-height:32px">${q}</summary><p class="muted" style="margin:.6rem 0 0">${a}</p></details>`).join('')}</div>
    <div class="ds-card"><div class="ds-card-head"><h3>Still stuck?</h3></div><p class="muted" style="margin:0">Add a comment on your complaint — the team sees it straight away — or speak to the apartment office in person.</p></div>`;
}

// ---------------------------------------------------------------------
const PAGES = {
  dashboard: pageHome,
  apartment: pageApartment,
  complaints: pageComplaints,
  'complaint-detail': pageComplaintDetail,
  'new-complaint': pageNewComplaint,
  notifications: () => pageNotificationCenter(user, view),
  announcements: () => pageAnnouncements(user, view),
  'notification-settings': () => pageNotificationSettings(user, view),
  profile: () => pageProfile(user, view),
  support: pageSupport,
};

if (user) {
  const run = PAGES[document.body.dataset.page];
  if (run) Promise.resolve(run()).catch((e) => { console.error(e); view.innerHTML = errorState(e.message || 'Something went wrong'); });
}
