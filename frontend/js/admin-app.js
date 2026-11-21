/* =====================================================================
   Admin pages, part 1: operations center, complaints, complaint detail,
   assignments. Part 2 (apartments, announcements, reports, audit,
   settings) lives in admin-pages.js. Page chosen by <body data-page>.
   ===================================================================== */

const user = requireRole('admin');
if (user) renderSidebar(user, window.location.pathname);
const view = document.getElementById('view');
const qs = new URLSearchParams(window.location.search);
const DETAIL = '/admin/complaint-detail.html';

/** Every complaint, fetched in pages of 100 (safety cap of 1000). */
async function fetchAllComplaints() {
  let page = 1; let out = [];
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const r = await Api.adminListComplaints(`?limit=100&page=${page}&sort=newest`);
    out = out.concat(r.complaints);
    if (out.length >= r.total || !r.complaints.length || page >= 10) break;
    page += 1;
  }
  return out;
}

async function fetchStaff() {
  return (await Api.listUsers('?role=maintenance_staff&status=active&limit=100')).users;
}

const staffOptions = (staff, selected = '') => staff.map((s) => `<option value="${s.user_id}" ${String(selected) === String(s.user_id) ? 'selected' : ''}>${escapeHtml(s.full_name)}</option>`).join('');

/** Common admin actions on a complaint; each returns after the API call. */
const AdminOps = {
  async verify(id) {
    const remarks = await openDialog({ title: 'Verify this complaint', okLabel: 'Verify', bodyHtml: '<p class="muted">Confirms it is a genuine issue and moves it to the assignment queue.</p><div class="field"><label for="v-r">Note (optional)</label><input class="form-control" id="v-r" maxlength="500"></div>', collect: (d) => d.querySelector('#v-r').value.trim() });
    if (remarks === null) return false;
    await Api.verifyComplaint(id, { remarks: remarks || undefined });
    toast('Complaint verified');
    return true;
  },
  async reject(id) {
    const reason = await openDialog({ title: 'Reject this complaint', okLabel: 'Reject', danger: true, bodyHtml: '<p class="muted">The resident will be told why it was not accepted.</p><div class="field"><label for="rj-r">Reason</label><textarea class="form-control" id="rj-r" rows="3" maxlength="500"></textarea></div>', collect: (d) => d.querySelector('#rj-r').value.trim() || { error: 'A reason is required' } });
    if (!reason) return false;
    await Api.rejectComplaint(id, { reason });
    toast('Complaint rejected');
    return true;
  },
  async priority(id, current) {
    const p = await openDialog({ title: 'Change priority', okLabel: 'Update', bodyHtml: `<div class="seg" id="pr-seg">${['Low', 'Medium', 'High', 'Emergency'].map((v) => `<button type="button" data-v="${v}" aria-pressed="${v === current}">${v}</button>`).join('')}</div>`,
      onOpen: (d) => d.querySelector('#pr-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) d.querySelectorAll('#pr-seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }),
      collect: (d) => d.querySelector('#pr-seg [aria-pressed="true"]').dataset.v });
    if (!p || p === current) return false;
    await Api.updatePriority(id, { priority: p });
    toast(`Priority set to ${p}`);
    return true;
  },
  async assign(id, staffId) {
    await Api.assignComplaint(id, { staff_id: Number(staffId) });
    toast('Technician assigned');
    return true;
  },
  async close(id) {
    const note = await openDialog({ title: 'Close this complaint', okLabel: 'Close complaint', bodyHtml: '<div class="field"><label for="cl-r">Closing note (optional)</label><input class="form-control" id="cl-r" maxlength="300"></div>', collect: (d) => d.querySelector('#cl-r').value.trim() });
    if (note === null) return false;
    await Api.updateComplaintStatus(id, { status: 'Closed', remarks: note || 'Closed by admin' });
    toast('Complaint closed');
    return true;
  },
  async reopen(id) {
    const reason = await openDialog({ title: 'Send back for more work', okLabel: 'Reopen', bodyHtml: '<p class="muted">The complaint returns to the technician as In Progress.</p><div class="field"><label for="ro-r">Reason</label><textarea class="form-control" id="ro-r" rows="3" maxlength="500"></textarea></div>', collect: (d) => d.querySelector('#ro-r').value.trim() || { error: 'A reason is required' } });
    if (!reason) return false;
    await Api.updateComplaintStatus(id, { status: 'In Progress', remarks: `Reopened by admin: ${reason}` });
    toast('Complaint reopened');
    return true;
  },
  async remark(id) {
    const text = await openDialog({ title: 'Add a remark', okLabel: 'Post', bodyHtml: '<textarea class="form-control" id="rk-t" rows="3" maxlength="1000" placeholder="Visible to the resident and the technician"></textarea>', collect: (d) => d.querySelector('#rk-t').value.trim() || { error: 'Write a remark first' } });
    if (!text) return false;
    await Api.addRemark(id, { remarks: text });
    toast('Remark added');
    return true;
  },
};

// ---------------------------------------------------------------------
// Operations center
// ---------------------------------------------------------------------
async function pageOps() {
  view.innerHTML = `<div class="page-head"><div><h1>Operations</h1><p class="sub">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} — what needs doing right now.</p></div></div>
    <div class="skel" style="height:96px;margin-bottom:1rem"></div>${skeletonCards(3)}`;
  const [cr, sr, rr, ar, or] = await Promise.allSettled([fetchAllComplaints(), fetchStaff(), Api.recoveryAdminList('?limit=100'), Api.auditSearch('?page=1&limit=8'), Api.reportOverdue()]);
  if (cr.status !== 'fulfilled') { view.innerHTML = errorState(cr.reason.message); return; }
  const all = cr.value; const staff = sr.status === 'fulfilled' ? sr.value : [];
  const recoveries = rr.status === 'fulfilled' ? rr.value.requests : [];
  const audit = ar.status === 'fulfilled' ? ar.value.logs : [];

  const by = (st) => all.filter((c) => c.status === st);
  const toVerify = by('Submitted'); const toAssign = by('Verified'); const assigned = by('Assigned'); const working = by('In Progress'); const review = by('Resolved');
  const overdue = all.filter(isOverdue);
  const urgent = all.filter((c) => ACTIVE_COMPLAINT.includes(c.status) && ['Emergency', 'High'].includes(c.priority));
  const recoveryActive = recoveries.filter((r) => ['Submitted', 'Under Verification', 'Item Not Found', 'Collection Requested', 'Payment Pending', 'Courier Processing', 'Shipped', 'Awaiting Resident Confirmation'].includes(r.status));
  const needsAdmin = { Submitted: 'Start verification', 'Under Verification': 'Verify the item', 'Item Not Found': 'Close the request', 'Collection Requested': 'Arrange handover', 'Payment Pending': 'Confirm payment', 'Courier Processing': 'Dispatch courier', Shipped: 'Update tracking', 'Awaiting Resident Confirmation': 'Waiting for resident' };

  const kpi = (n, l, href, cls = '') => `<a class="kpi ${cls}" href="${href}"><span class="n">${n}</span><div class="l">${l}</div></a>`;
  const bCard = (c, body) => `<div class="b-card ${isOverdue(c) ? 'overdue' : ''}" data-id="${c.complaint_id}"><a class="ttl" href="${DETAIL}?id=${c.complaint_id}">${escapeHtml(c.title)}</a>
    <div class="sub">${escapeHtml(c.complaint_code)} · ${escapeHtml(unitLabel(c))} · ${timeAgo(c.created_at)}</div>
    <div style="display:flex;gap:.3rem;flex-wrap:wrap;margin-bottom:.5rem">${priorityBadge(c.priority)}${isOverdue(c) ? '<span class="chip danger" style="padding:.05rem .5rem">Overdue</span>' : ''}</div>${body}</div>`;
  const col = (title, list, render) => `<div class="col"><h4>${title}<span class="n">${list.length}</span></h4>${list.length ? list.slice(0, 6).map(render).join('') + (list.length > 6 ? `<a class="small" href="/admin/complaints.html">+${list.length - 6} more</a>` : '') : '<div class="empty-mini">Nothing here</div>'}</div>`;

  view.innerHTML = `
    <div class="page-head"><div><h1>Operations</h1><p class="sub">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} — what needs doing right now.</p></div>
      <div class="actions"><a class="btn btn-outline-ink" href="/admin/assignments.html">${icon('user-check')} Assignments</a><a class="btn btn-primary" href="/admin/complaints.html">${icon('clipboard')} All complaints</a></div></div>
    ${overdue.length || urgent.length ? `<div class="rec-callout bad" style="display:flex;gap:.7rem">${icon('alert')}<div>${overdue.length ? `<b>${overdue.length} overdue complaint${overdue.length > 1 ? 's' : ''}</b> need attention. ` : ''}${urgent.length ? `${urgent.length} urgent (high/emergency) still open.` : ''} <a href="/admin/complaints.html?tab=overdue">Review</a></div></div>` : ''}
    <div class="kpis dense">
      ${kpi(toVerify.length, 'To verify', '/admin/complaints.html?tab=verify', toVerify.length ? 'warm' : '')}
      ${kpi(toAssign.length, 'To assign', '/admin/complaints.html?tab=assign', toAssign.length ? 'warm' : '')}
      ${kpi(urgent.length, 'Urgent open', '/admin/complaints.html?tab=urgent', urgent.length ? 'alert' : '')}
      ${kpi(assigned.length, 'Assigned', '/admin/complaints.html?tab=assigned')}
      ${kpi(working.length, 'In progress', '/admin/complaints.html?tab=progress')}
      ${kpi(overdue.length, 'Overdue', '/admin/complaints.html?tab=overdue', overdue.length ? 'alert' : '')}
      ${kpi(review.length, 'Awaiting resident', '/admin/complaints.html?tab=review')}
      ${kpi(recoveryActive.length, 'Recovery to action', '/admin/recovery.html', recoveryActive.length ? 'warm' : '')}
    </div>
    <div class="section-title"><h2>Workflow</h2><span class="muted small">Act directly from the board</span></div>
    <div class="board">
      ${col('To verify', toVerify, (c) => bCard(c, `<div class="row-actions"><button class="btn btn-primary btn-sm" data-op="verify" data-id="${c.complaint_id}">Verify</button><button class="btn btn-outline-ink btn-sm" data-op="reject" data-id="${c.complaint_id}">Reject</button></div>`))}
      ${col('To assign', toAssign, (c) => bCard(c, `<select class="form-select form-select-sm mb-2" data-staff="${c.complaint_id}" aria-label="Technician"><option value="">Choose technician…</option>${staffOptions(staff)}</select><button class="btn btn-primary btn-sm" data-op="assign" data-id="${c.complaint_id}">Assign</button>`))}
      ${col('Assigned', assigned, (c) => bCard(c, `<div class="small muted mb-2">${icon('wrench')} ${escapeHtml(c.assignedStaff ? c.assignedStaff.full_name : '—')}</div><a class="btn btn-outline-ink btn-sm" href="/admin/assignments.html">Reassign</a>`))}
      ${col('In progress', working, (c) => bCard(c, `<div class="small muted">${icon('wrench')} ${escapeHtml(c.assignedStaff ? c.assignedStaff.full_name : '—')}</div>`))}
      ${col('Awaiting resident', review, (c) => bCard(c, `<div class="row-actions"><button class="btn btn-outline-ink btn-sm" data-op="close" data-id="${c.complaint_id}">Close</button><button class="btn btn-ghost btn-sm" data-op="reopen" data-id="${c.complaint_id}">Reopen</button></div>`))}
    </div>
    <div class="grid-2" style="margin-top:1.5rem">
      <div class="ds-card"><div class="ds-card-head"><h3>Item recovery queue</h3><a class="small" href="/admin/recovery.html">Open</a></div>
        ${recoveryActive.length ? `<div class="stack">${recoveryActive.slice(0, 5).map((r) => `<a class="c-card" style="box-shadow:none" href="/admin/recovery-detail.html?id=${r.id}"><div class="top"><div><div class="code mono">${escapeHtml(r.request_id)}</div><h3 style="font-size:.95rem">${escapeHtml(r.item_name)}</h3></div>${statusBadge(r.status)}</div><div class="meta"><span>${icon('check')}${needsAdmin[r.status]}</span><span>${icon('building')}${escapeHtml(r.room_number)}</span></div></a>`).join('')}</div>` : '<p class="muted small">No recovery requests need action.</p>'}</div>
      <div class="ds-card"><div class="ds-card-head"><h3>Recent activity</h3><a class="small" href="/admin/audit.html">Audit log</a></div>
        ${audit.length ? `<ol class="tl">${audit.map((l) => `<li><span class="tl-dot">${icon('check')}</span><div class="tl-title">${escapeHtml(l.action.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()))}</div><div class="tl-meta">${l.admin ? escapeHtml(l.admin.full_name) + ' · ' : ''}${timeAgo(l.created_at)}</div></li>`).join('')}</ol>` : '<p class="muted small">No admin activity yet.</p>'}</div>
    </div>`;

  const reload = () => pageOps();
  view.querySelectorAll('[data-op]').forEach((btn) => btn.addEventListener('click', () => {
    const id = btn.dataset.id; const op = btn.dataset.op;
    runBusy(btn, async () => {
      let done = false;
      if (op === 'assign') {
        const sel = view.querySelector(`[data-staff="${id}"]`);
        if (!sel.value) { toast('Choose a technician first', 'err'); return; }
        done = await AdminOps.assign(id, sel.value);
      } else done = await AdminOps[op](id);
      if (done) await reload();
    });
  }));
}

// ---------------------------------------------------------------------
// Complaints
// ---------------------------------------------------------------------
async function pageComplaints() {
  view.innerHTML = `
    <div class="page-head"><div><h1>Complaints</h1><p class="sub">Every complaint across the building.</p></div></div>
    <div class="tabs" id="cl-tabs" role="tablist"></div>
    <div class="toolbar"><div class="search grow">${icon('search')}<input id="cl-q" class="form-control" type="search" placeholder="Search ID, title, resident or flat" aria-label="Search"></div>
      <select id="cl-pri" class="form-select" aria-label="Priority"><option value="">Any priority</option><option>Emergency</option><option>High</option><option>Medium</option><option>Low</option></select>
      <select id="cl-cat" class="form-select" aria-label="Category"><option value="">Any category</option></select></div>
    <div id="cl-body" class="ds-card flush">${skeletonCards(2)}</div><div id="cl-more"></div>`;
  let all;
  try { all = await fetchAllComplaints(); } catch (err) { document.getElementById('cl-body').innerHTML = errorState(err.message); return; }
  const cats = [...new Set(all.map((c) => c.category && c.category.name).filter(Boolean))].sort();
  document.getElementById('cl-cat').innerHTML += cats.map((c) => `<option>${escapeHtml(c)}</option>`).join('');
  const TABS = [['all', 'All', () => true], ['verify', 'To verify', (c) => c.status === 'Submitted'], ['assign', 'To assign', (c) => c.status === 'Verified'],
    ['assigned', 'Assigned', (c) => c.status === 'Assigned'], ['progress', 'In progress', (c) => c.status === 'In Progress'], ['review', 'Awaiting resident', (c) => c.status === 'Resolved'],
    ['urgent', 'Urgent', (c) => ACTIVE_COMPLAINT.includes(c.status) && ['Emergency', 'High'].includes(c.priority)], ['overdue', 'Overdue', isOverdue],
    ['done', 'Completed', (c) => ['Resident Confirmed', 'Closed'].includes(c.status)]];
  let tab = TABS.some((t) => t[0] === qs.get('tab')) ? qs.get('tab') : 'all';
  let shown = 20;
  const render = () => {
    document.getElementById('cl-tabs').innerHTML = TABS.map(([k, l, f]) => `<button type="button" role="tab" class="${k === tab ? 'on' : ''}" data-t="${k}">${l}<span class="n">${all.filter(f).length}</span></button>`).join('');
    const q = document.getElementById('cl-q').value.trim().toLowerCase(); const pri = document.getElementById('cl-pri').value; const cat = document.getElementById('cl-cat').value;
    const rows = all.filter(TABS.find((t) => t[0] === tab)[2]).filter((c) => (!pri || c.priority === pri) && (!cat || (c.category && c.category.name === cat))
      && (!q || [c.complaint_code, c.title, c.resident && c.resident.full_name, unitLabel(c)].some((x) => (x || '').toLowerCase().includes(q))));
    const body = document.getElementById('cl-body');
    if (!rows.length) { body.innerHTML = emptyState({ icon: 'clipboard', title: 'No complaints found', text: 'Try another tab or clear the filters.' }); document.getElementById('cl-more').innerHTML = ''; return; }
    body.innerHTML = `<table class="dtable"><thead><tr><th>Complaint</th><th>Resident</th><th>Category</th><th>Priority</th><th>Status</th><th>Technician</th><th>Filed</th></tr></thead><tbody>${rows.slice(0, shown).map((c) => `
      <tr class="link" data-href="${DETAIL}?id=${c.complaint_id}">
        <td data-label="Complaint"><b>${escapeHtml(c.title)}</b><div class="muted small mono">${escapeHtml(c.complaint_code)} ${isOverdue(c) ? '<span class="chip danger" style="padding:0 .45rem">Overdue</span>' : ''}</div></td>
        <td data-label="Resident">${escapeHtml(c.resident ? c.resident.full_name : '—')}<div class="muted small">Flat ${escapeHtml(unitLabel(c))}</div></td>
        <td data-label="Category">${escapeHtml(c.category ? c.category.name : '—')}</td>
        <td data-label="Priority">${priorityBadge(c.priority)}</td><td data-label="Status">${statusBadge(c.status)}</td>
        <td data-label="Technician">${escapeHtml(c.assignedStaff ? c.assignedStaff.full_name : '—')}</td>
        <td data-label="Filed"><span class="muted small">${fmtDay(c.created_at)}</span></td></tr>`).join('')}</tbody></table>`;
    body.querySelectorAll('tr.link').forEach((r) => r.addEventListener('click', () => { window.location.href = r.dataset.href; }));
    document.getElementById('cl-more').innerHTML = rows.length > shown ? `<button class="btn btn-outline-ink btn-block mt-3" id="cl-showmore">Show more (${rows.length - shown} left)</button>` : '';
    const more = document.getElementById('cl-showmore'); if (more) more.addEventListener('click', () => { shown += 20; render(); });
  };
  document.getElementById('cl-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; shown = 20; render(); } });
  ['cl-q'].forEach((id) => document.getElementById(id).addEventListener('input', () => { shown = 20; render(); }));
  ['cl-pri', 'cl-cat'].forEach((id) => document.getElementById(id).addEventListener('change', () => { shown = 20; render(); }));
  render();
}

// ---------------------------------------------------------------------
// Complaint detail (operations)
// ---------------------------------------------------------------------
async function pageComplaintDetail() {
  const id = qs.get('id');
  if (!id) { view.innerHTML = emptyState({ icon: 'clipboard', title: 'No complaint selected', href: '/admin/complaints.html', label: 'All complaints' }); return; }
  view.innerHTML = `<div class="skel" style="height:80px;margin-bottom:1rem"></div>${skeletonCards(2)}`;
  let c; let history; let work; let staff = [];
  const load = async () => { [c, history, work, staff] = await Promise.all([Api.getComplaint(id), Api.getHistory(id), Api.getWorkLog(id), fetchStaff().catch(() => [])]); };
  try { await load(); } catch (err) { view.innerHTML = `<div class="page-head"><h1>Complaint</h1></div>${err.status === 404 ? emptyState({ icon: 'clipboard', title: 'Complaint not found', href: '/admin/complaints.html', label: 'All complaints' }) : errorState(err.message)}`; return; }

  const render = () => {
    const items = activityItems(c, history, work, c.evidence || []);
    const rejected = isRejected(c);
    const s = c.status;
    const btn = (op, label, ic, cls = 'btn-outline-ink') => `<button type="button" class="btn ${cls}" data-op="${op}">${icon(ic)} ${label}</button>`;
    let ops = '';
    if (s === 'Submitted') ops = `${btn('verify', 'Verify', 'check', 'btn-primary')}${btn('reject', 'Reject', 'x')}${btn('priority', 'Change priority', 'arrowup')}`;
    else if (s === 'Verified') ops = `<div class="field" style="flex:1 1 220px;margin:0"><select class="form-select" id="op-staff" aria-label="Technician"><option value="">Choose technician…</option>${staffOptions(staff)}</select></div>${btn('assign', 'Assign', 'user-check', 'btn-primary')}${btn('priority', 'Change priority', 'arrowup')}${btn('reject', 'Reject', 'x')}`;
    else if (s === 'Assigned' || s === 'In Progress') ops = `<div class="field" style="flex:1 1 220px;margin:0"><select class="form-select" id="op-staff" aria-label="Technician"><option value="">Reassign to…</option>${staffOptions(staff.filter((x) => !c.assignedStaff || x.user_id !== c.assignedStaff.user_id))}</select></div>${btn('assign', 'Reassign', 'refresh')}${btn('priority', 'Change priority', 'arrowup')}`;
    else if (s === 'Resolved') ops = `${btn('close', 'Close complaint', 'check', 'btn-primary')}${btn('reopen', 'Send back', 'refresh')}`;
    else if (s === 'Resident Confirmed') ops = btn('close', 'Close complaint', 'check', 'btn-primary');
    ops += btn('remark', 'Add remark', 'edit');

    view.innerHTML = `
      <div class="page-head"><div><div class="code mono muted">${escapeHtml(c.complaint_code)}</div><h1>${escapeHtml(c.title)}</h1>
        <div style="display:flex;gap:.45rem;flex-wrap:wrap;margin-top:.6rem">${statusBadge(s)}${priorityBadge(c.priority)}${isOverdue(c) ? '<span class="chip danger">Overdue</span>' : ''}<span class="chip">${icon('user')}${escapeHtml(c.resident ? c.resident.full_name : '')}</span><span class="chip">${icon('building')}Flat ${escapeHtml(unitLabel(c))}</span></div></div>
        <div class="actions"><a class="btn btn-outline-ink" href="/admin/complaints.html">All complaints</a></div></div>
      <div class="ds-card"><div class="ds-card-head"><h3>Actions</h3></div><div class="rec-actions" style="margin:0;align-items:center">${ops}</div></div>
      ${journeyHtml(journeySteps(c, work))}
      <div class="split" style="margin-top:1.25rem">
        <div>
          <div class="ds-card"><div class="ds-card-head"><h3>The problem</h3></div>${complaintDetailsHtml(c, { forStaff: true })}</div>
          <div class="ds-card"><div class="ds-card-head"><h3>Evidence</h3><div style="display:flex;gap:.4rem"><input type="file" id="ad-file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple hidden><button class="btn btn-soft btn-sm" id="ad-add">${icon('camera')} Add</button></div></div>
            ${evidenceGroupsHtml(c.evidence, { canDelete: () => true, nameFor: (e) => (e.user_role === 'resident' ? (c.resident ? c.resident.full_name : 'Resident') : e.user_role === 'maintenance_staff' ? (c.assignedStaff ? c.assignedStaff.full_name : 'Technician') : 'Admin') })}</div>
          ${c.rating != null ? `<div class="ds-card"><div class="ds-card-head"><h3>Resident feedback</h3></div>${starsHtml(c.rating)}${c.feedback ? `<p class="muted" style="margin:.5rem 0 0">${escapeHtml(c.feedback)}</p>` : ''}</div>` : ''}
        </div>
        <div>
          <div class="ds-card"><div class="ds-card-head"><h3>Technician</h3></div>${c.assignedStaff ? `<div class="user-chip" style="border:0;padding:0;background:none"><span class="avatar">${escapeHtml(initials(c.assignedStaff.full_name))}</span><div class="who"><b>${escapeHtml(c.assignedStaff.full_name)}</b><span>${rejected ? '' : 'Maintenance staff'}</span></div></div>` : '<p class="muted small" style="margin:0">Not assigned yet.</p>'}</div>
          <div class="ds-card"><div class="ds-card-head"><h3>Work time</h3></div>${workSummaryHtml(work)}</div>
          <div class="ds-card"><div class="ds-card-head"><h3>History</h3></div>${activityHtml(items)}</div>
        </div>
      </div>`;
    startLiveTimers(view);

    view.querySelectorAll('[data-op]').forEach((b) => b.addEventListener('click', () => runBusy(b, async () => {
      const op = b.dataset.op;
      let done = false;
      if (op === 'assign') {
        const sel = document.getElementById('op-staff');
        if (!sel.value) { toast('Choose a technician first', 'err'); return; }
        done = await AdminOps.assign(id, sel.value);
      } else if (op === 'priority') done = await AdminOps.priority(id, c.priority);
      else done = await AdminOps[op](id);
      if (done) { await load(); render(); }
    })));
    document.getElementById('ad-add').addEventListener('click', () => document.getElementById('ad-file').click());
    document.getElementById('ad-file').addEventListener('change', async (e) => {
      const files = [...e.target.files]; e.target.value = '';
      if (!files.length) return;
      const bad = files.map(evidenceProblem).find(Boolean);
      if (bad) { toast(bad, 'err'); return; }
      const failed = await uploadEvidenceFiles(id, files, 'verification');
      toast(failed.length ? failed[0] : 'Evidence added', failed.length ? 'err' : 'ok');
      await load(); render();
    });
    bindEvidenceDelete(view, async () => { await load(); render(); });
  };
  render();
}

// ---------------------------------------------------------------------
// Assignments
// ---------------------------------------------------------------------
async function pageAssignments() {
  view.innerHTML = `<div class="page-head"><div><h1>Assignments</h1><p class="sub">Match verified complaints to the right technician.</p></div></div><div id="as">${skeletonCards(3)}</div>`;
  const load = async () => {
    let all; let staff;
    try { [all, staff] = await Promise.all([fetchAllComplaints(), fetchStaff()]); } catch (err) { document.getElementById('as').innerHTML = errorState(err.message); return; }
    const queue = all.filter((c) => c.status === 'Verified').sort((a, b) => (isOverdue(b) - isOverdue(a)) || ({ Emergency: 0, High: 1, Medium: 2, Low: 3 }[a.priority] - { Emergency: 0, High: 1, Medium: 2, Low: 3 }[b.priority]));
    const load2 = (sid) => {
      const mine = all.filter((c) => c.assignedStaff && c.assignedStaff.user_id === sid);
      return { assigned: mine.filter((c) => c.status === 'Assigned'), working: mine.filter((c) => c.status === 'In Progress'), overdue: mine.filter(isOverdue), done: mine.filter((c) => ['Resolved', 'Resident Confirmed', 'Closed'].includes(c.status)).length };
    };
    const active = all.filter((c) => ['Assigned', 'In Progress'].includes(c.status));
    document.getElementById('as').innerHTML = `
      <div class="split">
        <div>
          <div class="section-title" style="margin-top:0"><h2>Waiting for a technician</h2><span class="chip warn">${queue.length}</span></div>
          ${queue.length ? queue.map((c) => `<div class="c-card ${isOverdue(c) ? 'overdue' : ''}" style="margin-bottom:.8rem">
            <div class="top"><div style="min-width:0"><div class="code mono">${escapeHtml(c.complaint_code)}</div><h3><a href="${DETAIL}?id=${c.complaint_id}" style="color:inherit">${escapeHtml(c.title)}</a></h3></div>${priorityBadge(c.priority)}</div>
            <div class="meta"><span>${icon(categoryIcon(c.category && c.category.name))}${escapeHtml(c.category ? c.category.name : '')}</span><span>${icon('building')}${escapeHtml(unitLabel(c))}</span><span>${icon('pin')}${escapeHtml(placeLabel(c))}</span><span>${icon('clock')}${timeAgo(c.created_at)}</span></div>
            <div class="foot"><select class="form-select" style="max-width:260px" data-staff="${c.complaint_id}" aria-label="Technician"><option value="">Choose technician…</option>${staff.map((s) => `<option value="${s.user_id}">${escapeHtml(s.full_name)} (${load2(s.user_id).assigned.length + load2(s.user_id).working.length} active)</option>`).join('')}</select>
              <button class="btn btn-primary" data-assign="${c.complaint_id}">${icon('user-check')} Assign</button></div></div>`).join('')
            : emptyState({ icon: 'check', title: 'Nothing waiting', text: 'Verified complaints show up here until a technician is assigned.' })}
          ${active.length ? `<div class="section-title"><h2>Currently assigned</h2><span class="chip">${active.length}</span></div>
            <div class="ds-card flush"><table class="dtable"><thead><tr><th>Complaint</th><th>Technician</th><th>Status</th><th>Reassign</th></tr></thead><tbody>${active.map((c) => `<tr><td data-label="Complaint"><a href="${DETAIL}?id=${c.complaint_id}"><b>${escapeHtml(c.title)}</b></a><div class="muted small mono">${escapeHtml(c.complaint_code)} · ${escapeHtml(unitLabel(c))}</div></td><td data-label="Technician">${escapeHtml(c.assignedStaff ? c.assignedStaff.full_name : '—')}</td><td data-label="Status">${statusBadge(c.status)}</td>
              <td data-label="Reassign"><div style="display:flex;gap:.4rem;flex-wrap:wrap"><select class="form-select form-select-sm" style="max-width:170px" data-restaff="${c.complaint_id}" aria-label="Reassign to"><option value="">Move to…</option>${staff.filter((s) => !c.assignedStaff || s.user_id !== c.assignedStaff.user_id).map((s) => `<option value="${s.user_id}">${escapeHtml(s.full_name)}</option>`).join('')}</select><button class="btn btn-outline-ink btn-sm" data-reassign="${c.complaint_id}">Move</button></div></td></tr>`).join('')}</tbody></table></div>` : ''}
        </div>
        <div>
          <div class="section-title" style="margin-top:0"><h2>Team workload</h2></div>
          ${staff.length ? staff.map((s) => { const w = load2(s.user_id); const n = w.assigned.length + w.working.length; return `<div class="ds-card"><div class="user-chip" style="border:0;padding:0;background:none"><span class="avatar">${escapeHtml(initials(s.full_name))}</span><div class="who"><b>${escapeHtml(s.full_name)}</b><span>${escapeHtml(s.staff_code || '')}${s.staff_category ? ' · ' + escapeHtml(s.staff_category) : ''}</span></div></div>
            <div class="kpis" style="grid-template-columns:repeat(4,1fr);margin-top:.8rem;gap:.5rem"><div class="kpi" style="padding:.6rem"><span class="n" style="font-size:1.2rem">${w.assigned.length}</span><div class="l">New</div></div><div class="kpi" style="padding:.6rem"><span class="n" style="font-size:1.2rem">${w.working.length}</span><div class="l">Active</div></div><div class="kpi ${w.overdue.length ? 'alert' : ''}" style="padding:.6rem"><span class="n" style="font-size:1.2rem">${w.overdue.length}</span><div class="l">Overdue</div></div><div class="kpi good" style="padding:.6rem"><span class="n" style="font-size:1.2rem">${w.done}</span><div class="l">Done</div></div></div>
            <div class="pbar" style="margin-top:.7rem" aria-label="Load">${Array.from({ length: 6 }, (_, i) => `<i class="${i < Math.min(6, n) ? 'on' : ''}"></i>`).join('')}</div></div>`; }).join('')
            : emptyState({ icon: 'users', title: 'No technicians yet', text: 'Add maintenance staff from the Residents & staff page.', href: '/admin/users.html', label: 'Manage people' })}
        </div>
      </div>`;
    const host = document.getElementById('as');
    host.querySelectorAll('[data-assign]').forEach((b) => b.addEventListener('click', () => {
      const sel = host.querySelector(`[data-staff="${b.dataset.assign}"]`);
      if (!sel.value) { toast('Choose a technician first', 'err'); return; }
      runBusy(b, async () => { await AdminOps.assign(b.dataset.assign, sel.value); await load(); });
    }));
    host.querySelectorAll('[data-reassign]').forEach((b) => b.addEventListener('click', () => {
      const sel = host.querySelector(`[data-restaff="${b.dataset.reassign}"]`);
      if (!sel.value) { toast('Choose a technician first', 'err'); return; }
      runBusy(b, async () => { await AdminOps.assign(b.dataset.reassign, sel.value); await load(); });
    }));
  };
  load();
}

// ---------------------------------------------------------------------
const PAGES = {
  dashboard: pageOps,
  complaints: pageComplaints,
  'complaint-detail': pageComplaintDetail,
  assignments: pageAssignments,
  users: () => pageResidents(user, view),
  apartments: () => pageApartments(user, view),
  announcements: () => pageAnnouncementsAdmin(user, view),
  notifications: () => pageNotificationCenter(user, view),
  'notification-settings': () => pageNotificationSettings(user, view),
  reports: () => pageReports(user, view),
  audit: () => pageAudit(user, view),
  settings: () => pageSettings(user, view),
  profile: () => pageProfile(user, view),
};

if (user) {
  const run = PAGES[document.body.dataset.page];
  if (run) Promise.resolve(run()).catch((e) => { console.error(e); view.innerHTML = errorState(e.message || 'Something went wrong'); });
}
