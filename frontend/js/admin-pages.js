/* =====================================================================
   Admin pages, part 2: apartments, announcements, reports, audit logs
   and settings. Loaded before admin-app.js, which routes to these.
   ===================================================================== */

// ---------------------------------------------------------------------
// Apartments
// ---------------------------------------------------------------------
async function pageApartments(user, view) {
  view.innerHTML = `
    <div class="page-head"><div><h1>Apartments</h1><p class="sub">Blocks, floors and flats — and who lives where.</p></div>
      <div class="actions"><button class="btn btn-primary" id="ap-add">${icon('plus')} Add apartment</button></div></div>
    <div id="ap-kpis" class="kpis"></div>
    <div class="toolbar" style="margin-top:1rem"><div class="search grow">${icon('search')}<input id="ap-q" class="form-control" type="search" placeholder="Search flat or resident" aria-label="Search"></div>
      <select id="ap-block" class="form-select" aria-label="Block"><option value="">All blocks</option></select>
      <select id="ap-state" class="form-select" aria-label="Status"><option value="">All flats</option><option value="occupied">Occupied</option><option value="vacant">Vacant</option><option value="inactive">Inactive</option></select></div>
    <div id="ap-grid">${skeletonCards(3)}</div>`;
  let flats = []; let residents = [];
  const load = async () => {
    flats = await Api.listApartments();
    residents = (await Api.listUsers('?role=resident&limit=200')).users;
  };
  const occupant = (a) => (a.ResidentApartments && a.ResidentApartments[0] && a.ResidentApartments[0].User) || null;
  const stateOf = (a) => (!a.is_active ? 'inactive' : occupant(a) ? 'occupied' : 'vacant');

  const render = () => {
    const q = document.getElementById('ap-q').value.trim().toLowerCase();
    const blockSel = document.getElementById('ap-block');
    const blocks = [...new Set(flats.map((a) => a.block))].sort();
    if (blockSel.options.length - 1 !== blocks.length) blockSel.innerHTML = `<option value="">All blocks</option>${blocks.map((b) => `<option>${escapeHtml(b)}</option>`).join('')}`;
    const counts = { occupied: 0, vacant: 0, inactive: 0 };
    flats.forEach((a) => { counts[stateOf(a)] += 1; });
    document.getElementById('ap-kpis').innerHTML = `
      <div class="kpi"><span class="n">${flats.length}</span><div class="l">Total flats</div></div>
      <div class="kpi good"><span class="n">${counts.occupied}</span><div class="l">Occupied</div></div>
      <div class="kpi"><span class="n">${counts.vacant}</span><div class="l">Vacant</div></div>
      <div class="kpi"><span class="n">${counts.inactive}</span><div class="l">Inactive</div></div>`;
    const rows = flats.filter((a) => (!blockSel.value || a.block === blockSel.value)
      && (!document.getElementById('ap-state').value || stateOf(a) === document.getElementById('ap-state').value)
      && (!q || `${a.block}-${a.flat_number}`.toLowerCase().includes(q) || (occupant(a) && occupant(a).full_name.toLowerCase().includes(q))));
    const host = document.getElementById('ap-grid');
    if (!rows.length) { host.innerHTML = emptyState({ icon: 'building', title: flats.length ? 'No flats match' : 'No apartments yet', text: flats.length ? 'Try a different filter.' : 'Add your first apartment to get started.' }); return; }
    const byBlock = {};
    rows.forEach((a) => { (byBlock[a.block] = byBlock[a.block] || []).push(a); });
    host.innerHTML = Object.keys(byBlock).sort().map((b) => `<div class="block-title">Block ${escapeHtml(b)}</div>
      <div class="flat-grid">${byBlock[b].map((a) => {
        const s = stateOf(a); const o = occupant(a);
        return `<button type="button" class="flat ${s === 'occupied' ? 'occ' : s === 'inactive' ? 'off' : ''}" data-id="${a.apartment_id}"><span class="tiny">${a.floor ? 'F' + escapeHtml(a.floor) : ''}</span><b>${escapeHtml(a.flat_number)}</b><span>${s === 'inactive' ? 'Inactive' : o ? escapeHtml(o.full_name) : 'Vacant'}</span></button>`;
      }).join('')}</div>`).join('');
    host.querySelectorAll('[data-id]').forEach((t) => t.addEventListener('click', () => openFlat(flats.find((a) => String(a.apartment_id) === t.dataset.id))));
  };

  async function openFlat(a) {
    const o = occupant(a);
    const free = residents.filter((r) => r.status === 'active');
    const action = await openDialog({
      title: `Block ${a.block} · Flat ${a.flat_number}`, okLabel: 'Save changes',
      bodyHtml: `<div class="chips" style="display:flex;gap:.4rem;margin-bottom:1rem">${stateOf(a) === 'occupied' ? '<span class="chip primary">Occupied</span>' : stateOf(a) === 'inactive' ? '<span class="chip">Inactive</span>' : '<span class="chip warn">Vacant</span>'}${o ? `<span class="chip">${icon('user')}${escapeHtml(o.full_name)}</span>` : ''}</div>
        <div class="form-grid"><div class="field"><label for="f-block">Block</label><input class="form-control" id="f-block" maxlength="20" value="${escapeHtml(a.block)}"></div>
          <div class="field"><label for="f-flat">Flat number</label><input class="form-control" id="f-flat" maxlength="20" value="${escapeHtml(a.flat_number)}"></div>
          <div class="field"><label for="f-floor">Floor</label><input class="form-control" id="f-floor" maxlength="10" value="${escapeHtml(a.floor || '')}"></div>
          <div class="field"><label>Status</label><div class="seg" id="f-active"><button type="button" aria-pressed="${a.is_active}" data-v="true">Active</button><button type="button" aria-pressed="${!a.is_active}" data-v="false">Inactive</button></div></div></div>
        ${a.is_active ? `<div class="field"><label for="f-res">${o ? 'Move a different resident in' : 'Assign a resident'}</label><select class="form-select" id="f-res"><option value="">${o ? 'Keep current resident' : 'No resident'}</option>${free.map((r) => `<option value="${r.user_id}">${escapeHtml(r.full_name)} (${escapeHtml(r.email)})</option>`).join('')}</select>
          <div class="hint">A resident can live in one flat at a time; moving them here frees their old flat.</div></div>` : ''}`,
      onOpen: (d) => d.querySelector('#f-active').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; d.querySelectorAll('#f-active button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }),
      collect: (d) => {
        const block = d.querySelector('#f-block').value.trim(); const flat = d.querySelector('#f-flat').value.trim();
        if (!block || !flat) return { error: 'Block and flat number are required' };
        const res = d.querySelector('#f-res');
        return { block, flat_number: flat, floor: d.querySelector('#f-floor').value.trim(), is_active: d.querySelector('#f-active [aria-pressed="true"]').dataset.v === 'true', resident: res ? res.value : '' };
      },
    });
    if (!action) return;
    await runBusy(null, async () => {
      const changed = action.block !== a.block || action.flat_number !== a.flat_number || action.floor !== (a.floor || '') || action.is_active !== a.is_active;
      if (changed) await Api.updateApartment(a.apartment_id, { block: action.block, flat_number: action.flat_number, floor: action.floor, is_active: action.is_active });
      if (action.resident) await Api.assignApartment(action.resident, { apartment_id: a.apartment_id });
      toast('Apartment saved');
      await load(); render();
    });
  }

  document.getElementById('ap-add').addEventListener('click', async () => {
    const v = await openDialog({
      title: 'Add apartment', okLabel: 'Add',
      bodyHtml: `<div class="form-grid"><div class="field"><label for="n-block">Block</label><input class="form-control" id="n-block" maxlength="20" placeholder="A"></div>
        <div class="field"><label for="n-flat">Flat number</label><input class="form-control" id="n-flat" maxlength="20" placeholder="101"></div>
        <div class="field full"><label for="n-floor">Floor <span class="muted" style="font-weight:500">(optional)</span></label><input class="form-control" id="n-floor" maxlength="10" placeholder="1"></div></div>`,
      collect: (d) => {
        const block = d.querySelector('#n-block').value.trim(); const flat = d.querySelector('#n-flat').value.trim();
        return block && flat ? { block, flat_number: flat, floor: d.querySelector('#n-floor').value.trim() } : { error: 'Block and flat number are required' };
      },
    });
    if (!v) return;
    await runBusy(null, async () => { await Api.createApartment(v); toast('Apartment added'); await load(); render(); });
  });
  ['ap-q'].forEach((id) => document.getElementById(id).addEventListener('input', render));
  ['ap-block', 'ap-state'].forEach((id) => document.getElementById(id).addEventListener('change', render));
  try { await load(); render(); } catch (err) { document.getElementById('ap-grid').innerHTML = errorState(err.message); }
}

// ---------------------------------------------------------------------
// Announcements (create + edit)
// ---------------------------------------------------------------------
async function pageAnnouncementsAdmin(user, view) {
  const AUD = { all: 'Everyone', resident: 'Residents', maintenance_staff: 'Maintenance staff' };
  view.innerHTML = `
    <div class="page-head"><div><h1>Announcements</h1><p class="sub">Post a notice. Everyone in the audience is notified and can read it here.</p></div></div>
    <div class="split">
      <form class="ds-card" id="an-form" novalidate>
        <div class="ds-card-head"><h3>New announcement</h3></div>
        <div class="field"><label for="an-title">Title</label><input class="form-control" id="an-title" maxlength="150" placeholder="e.g. Water supply maintenance"><div class="field-error" data-e="title"></div></div>
        <div class="field"><label for="an-msg">Message</label><textarea class="form-control" id="an-msg" rows="5" maxlength="1000" placeholder="What do people need to know?"></textarea><div class="row-between"><div class="field-error" data-e="message"></div><span class="hint" id="an-count">0 / 1000</span></div></div>
        <div class="field"><label>Who should see it?</label><div class="seg" id="an-aud">${Object.entries(AUD).map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === 'all'}">${l}</button>`).join('')}</div></div>
        <button class="btn btn-primary" type="submit">${icon('megaphone')} Publish announcement</button>
      </form>
      <div><div class="section-title" style="margin-top:0"><h2>Published</h2></div><div id="an-list">${skeletonCards(2)}</div></div>
    </div>`;
  let aud = 'all'; let items = [];
  document.getElementById('an-aud').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; aud = b.dataset.v; document.querySelectorAll('#an-aud button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
  document.getElementById('an-msg').addEventListener('input', (e) => { document.getElementById('an-count').textContent = `${e.target.value.length} / 1000`; });
  const render = () => {
    const host = document.getElementById('an-list');
    host.innerHTML = items.length ? items.map((a) => `<article class="ann"><span class="a-ic">${icon('megaphone')}</span><div><div class="a-title">${escapeHtml(a.title)}</div>
      <div class="a-meta">${formatDate(a.created_at)} · ${escapeHtml(a.admin ? a.admin.full_name : '')} · <span class="chip" style="padding:.05rem .5rem">${AUD[a.audience]}</span>${a.updated_at ? ` · edited ${timeAgo(a.updated_at)}` : ''}</div>
      <div class="a-body">${escapeHtml(a.message)}</div><button class="btn btn-outline-ink btn-sm mt-2" data-edit="${a.announcement_id}">${icon('edit')} Edit</button></div></article>`).join('')
      : emptyState({ icon: 'megaphone', title: 'Nothing published yet', text: 'Your announcements will be listed here.' });
    host.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', async () => {
      const a = items.find((x) => String(x.announcement_id) === b.dataset.edit);
      const v = await openDialog({
        title: 'Edit announcement', okLabel: 'Save changes',
        bodyHtml: `<div class="field"><label for="e-title">Title</label><input class="form-control" id="e-title" maxlength="150" value="${escapeHtml(a.title)}"></div>
          <div class="field"><label for="e-msg">Message</label><textarea class="form-control" id="e-msg" rows="5" maxlength="1000">${escapeHtml(a.message)}</textarea></div>
          <div class="field"><label for="e-aud">Audience</label><select class="form-select" id="e-aud">${Object.entries(AUD).map(([val, l]) => `<option value="${val}" ${a.audience === val ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <div class="hint">Editing does not send new notifications.</div></div>`,
        collect: (d) => { const t = d.querySelector('#e-title').value.trim(); const m = d.querySelector('#e-msg').value.trim(); return t && m ? { title: t, message: m, audience: d.querySelector('#e-aud').value } : { error: 'Title and message are required' }; },
      });
      if (!v) return;
      await runBusy(null, async () => { await Api.updateAnnouncement(a.announcement_id, v); toast('Announcement updated'); items = await Api.listAnnouncements(); render(); });
    }));
  };
  document.getElementById('an-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('an-title').value.trim(); const message = document.getElementById('an-msg').value.trim();
    const form = e.currentTarget;
    form.querySelector('[data-e="title"]').textContent = title ? '' : 'Add a title';
    form.querySelector('[data-e="message"]').textContent = message ? '' : 'Write a message';
    if (!title || !message) return;
    runBusy(form.querySelector('button[type=submit]'), async () => {
      await Api.createAnnouncement({ title, message, audience: aud });
      form.reset(); document.getElementById('an-count').textContent = '0 / 1000';
      toast(`Published to ${AUD[aud].toLowerCase()}`);
      items = await Api.listAnnouncements(); render();
    });
  });
  try { items = await Api.listAnnouncements(); render(); } catch (err) { document.getElementById('an-list').innerHTML = errorState(err.message); }
}

// ---------------------------------------------------------------------
// Reports & analytics
// ---------------------------------------------------------------------
async function pageReports(user, view) {
  view.innerHTML = `
    <div class="page-head"><div><h1>Reports</h1><p class="sub">How complaints are trending and how the team is performing.</p></div>
      <div class="actions"><button class="btn btn-outline-ink" id="rp-export">${icon('download')} Export</button></div></div>
    <div id="rp">${skeletonCards(3)}</div>`;
  const [sum, trends, reso, cat, status, staff, overdue, all] = await Promise.allSettled([
    Api.getReports(), Api.reportTrends(), Api.reportResolution(), Api.reportCategory(), Api.reportStatus(), Api.reportStaff(), Api.reportOverdue(), fetchAllComplaints(),
  ]);
  const v = (r, d) => (r.status === 'fulfilled' ? r.value : d);
  const S = v(sum, null);
  if (!S) { document.getElementById('rp').innerHTML = errorState(sum.reason ? sum.reason.message : 'Could not load reports'); return; }
  const complaints = v(all, []);
  const R = v(reso, { overall: { avg_minutes: null, n: 0 }, by_category: [], by_staff: [] });
  const open = S.pending + S.inProgress;
  const rated = complaints.filter((c) => c.rating != null);
  const avgRating = rated.length ? (rated.reduce((s, c) => s + c.rating, 0) / rated.length).toFixed(1) : '—';
  const priorityCounts = ['Emergency', 'High', 'Medium', 'Low'].map((p) => ({ name: p, value: complaints.filter((c) => c.priority === p).length, color: { Emergency: '#BC3A2E', High: '#D9822B', Medium: '#2A62A8', Low: '#8A958E' }[p] }));
  const STATUS_COLOR = { Submitted: '#8A958E', Verified: '#2A62A8', Assigned: '#7A5AA6', 'In Progress': '#D9822B', Resolved: '#2F9E8F', 'Resident Confirmed': '#1D6F55', Closed: '#5B665F' };
  const statusData = v(status, []).map((s) => ({ name: s.status, value: Number(s.count), color: STATUS_COLOR[s.status] }));
  const catData = v(cat, []).map((c) => ({ name: c.category ? c.category.name : 'Other', value: Number(c.count) })).sort((a, b) => b.value - a.value);
  const staffRows = v(staff, []).map((s) => {
    const t = Number(s.total_assigned); const r = Number(s.resolved);
    const avg = (R.by_staff.find((x) => x.name === (s.assignedStaff && s.assignedStaff.full_name)) || {}).avg_minutes;
    return { name: s.assignedStaff ? s.assignedStaff.full_name : 'Unknown', total: t, resolved: r, rate: t ? Math.round((r / t) * 100) : 0, avg };
  }).sort((a, b) => b.resolved - a.resolved);

  document.getElementById('rp').innerHTML = `
    <div class="kpis">
      <div class="kpi"><span class="n">${S.total}</span><div class="l">Total complaints</div></div>
      <div class="kpi warm"><span class="n">${open}</span><div class="l">Open</div></div>
      <div class="kpi good"><span class="n">${S.resolved + S.closed}</span><div class="l">Resolved</div></div>
      <div class="kpi ${(v(overdue, []).length) ? 'alert' : ''}"><span class="n">${v(overdue, []).length}</span><div class="l">Overdue</div></div>
      <div class="kpi"><span class="n" style="font-size:1.45rem">${fmtMinutes(R.overall.avg_minutes)}</span><div class="l">Avg resolution time</div></div>
      <div class="kpi"><span class="n">${avgRating}</span><div class="l">Avg rating (${rated.length})</div></div>
    </div>
    <div class="ds-card chart-card" style="margin-top:1rem"><h3>Monthly trend</h3><div class="sub">Complaints raised and resolved, last 12 months</div>${trendChart(v(trends, []))}</div>
    <div class="grid-2" style="margin-top:1rem">
      <div class="ds-card chart-card"><h3>By category</h3><div class="sub">Where problems come from</div>${barRows(catData)}</div>
      <div class="ds-card chart-card"><h3>By status</h3><div class="sub">Where complaints are right now</div>${donut(statusData)}</div>
      <div class="ds-card chart-card"><h3>By priority</h3><div class="sub">How urgent they were reported</div>${barRows(priorityCounts)}</div>
      <div class="ds-card chart-card"><h3>Resolution time by category</h3><div class="sub">Average, filing to repair</div>${barRows(R.by_category.map((c) => ({ name: c.name, value: c.avg_minutes })), { fmt: fmtMinutes })}</div>
    </div>
    <div class="ds-card flush" style="margin-top:1rem"><div style="padding:1.1rem 1.25rem 0"><h3 style="margin:0">Staff performance</h3><div class="muted small" style="margin:.2rem 0 .8rem">Jobs assigned vs resolved</div></div>
      ${staffRows.length ? `<table class="dtable"><thead><tr><th>Technician</th><th>Assigned</th><th>Resolved</th><th>Resolution rate</th><th>Avg time</th></tr></thead><tbody>${staffRows.map((r) => `<tr><td data-label="Technician"><b>${escapeHtml(r.name)}</b></td><td data-label="Assigned">${r.total}</td><td data-label="Resolved">${r.resolved}</td><td data-label="Rate"><div style="display:flex;align-items:center;gap:.6rem;min-width:140px"><span class="track" style="flex:1;height:8px;background:var(--neutral-soft);border-radius:6px;overflow:hidden"><span style="display:block;height:100%;width:${r.rate}%;background:var(--primary)"></span></span><b>${r.rate}%</b></div></td><td data-label="Avg time">${fmtMinutes(r.avg)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small" style="padding:0 1.25rem 1.25rem">No assignments yet.</p>'}</div>`;

  document.getElementById('rp-export').addEventListener('click', async () => {
    const choice = await openDialog({
      title: 'Export report', okLabel: 'Download CSV',
      bodyHtml: `<div class="field"><label for="x-type">Report</label><select class="form-select" id="x-type"><option value="complaints">All complaints (detailed)</option><option value="categories">Complaints by category</option><option value="staff">Staff performance</option></select></div>
        <div class="form-grid"><div class="field"><label for="x-from">From (optional)</label><input type="date" class="form-control" id="x-from"></div><div class="field"><label for="x-to">To (optional)</label><input type="date" class="form-control" id="x-to"></div></div>
        <div class="hint">The date range applies to the detailed complaints report.</div>`,
      collect: (d) => ({ type: d.querySelector('#x-type').value, from: d.querySelector('#x-from').value, to: d.querySelector('#x-to').value }),
    });
    if (!choice) return;
    const q = new URLSearchParams({ type: choice.type });
    if (choice.from) q.set('from', choice.from);
    if (choice.to) q.set('to', choice.to);
    await runBusy(null, async () => { await downloadWithAuth(`/reports/export?${q}`, `${choice.type}-report.csv`); toast('Report downloaded'); });
  });
}

// ---------------------------------------------------------------------
// Audit logs
// ---------------------------------------------------------------------
async function pageAudit(user, view) {
  view.innerHTML = `
    <div class="page-head"><div><h1>Audit Logs</h1><p class="sub">A record of administrative actions.</p></div></div>
    <div class="toolbar"><select id="au-action" class="form-select" aria-label="Action"><option value="">All actions</option></select>
      <select id="au-module" class="form-select" aria-label="Module"><option value="">All modules</option></select>
      <input type="date" id="au-from" class="form-control" aria-label="From date"><input type="date" id="au-to" class="form-control" aria-label="To date">
      <div class="search grow">${icon('search')}<input id="au-q" class="form-control" type="search" placeholder="Search description" aria-label="Search description"></div>
      <button class="btn btn-ghost btn-sm" id="au-clear">Clear</button></div>
    <div class="ds-card flush" id="au-card">${skeletonCards(2)}</div><div id="au-pager"></div>`;
  let page = 1; let facetsSet = false; let ctl = null;
  const LIMIT = 20;
  const ACTION_LABEL = (a) => a.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const MODULE_LABEL = { complaint: 'Complaints', user: 'Users', apartment: 'Apartments', announcement: 'Announcements', recovery_request: 'Item recovery', app_setting: 'Settings' };
  const recordLink = (l) => {
    if (l.target_type === 'complaint') return `<a href="/admin/complaint-detail.html?id=${l.target_id}">Complaint #${l.target_id}</a>`;
    if (l.target_type === 'recovery_request') return `<a href="/admin/recovery-detail.html?id=${l.target_id}">Recovery #${l.target_id}</a>`;
    if (l.target_type === 'app_setting') return '—';
    return `${escapeHtml(MODULE_LABEL[l.target_type] || l.target_type)} #${l.target_id}`;
  };
  const load = async () => {
    if (ctl) ctl.abort();
    const q = new URLSearchParams({ page, limit: LIMIT });
    [['au-action', 'action'], ['au-module', 'target_type'], ['au-from', 'from'], ['au-to', 'to'], ['au-q', 'q']].forEach(([id, k]) => { const val = document.getElementById(id).value.trim(); if (val) q.set(k, val); });
    try {
      const r = await Api.auditSearch(`?${q}`);
      if (!facetsSet) {
        facetsSet = true;
        document.getElementById('au-action').innerHTML += r.actions.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(ACTION_LABEL(a))}</option>`).join('');
        document.getElementById('au-module').innerHTML += r.target_types.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(MODULE_LABEL[t] || t)}</option>`).join('');
      }
      document.getElementById('au-card').innerHTML = r.logs.length ? `<table class="dtable"><thead><tr><th>When</th><th>User</th><th>Role</th><th>Action</th><th>Module</th><th>Record</th><th>Description</th></tr></thead><tbody>${r.logs.map((l) => `<tr>
        <td data-label="When"><b>${fmtDay(l.created_at)}</b><div class="muted small">${fmtClock(l.created_at)}</div></td>
        <td data-label="User">${escapeHtml(l.admin ? l.admin.full_name : 'Unknown')}</td>
        <td data-label="Role"><span class="chip">${escapeHtml(l.admin ? ROLE_LABEL[l.admin.role] || l.admin.role : '—')}</span></td>
        <td data-label="Action">${escapeHtml(ACTION_LABEL(l.action))}</td>
        <td data-label="Module">${escapeHtml(MODULE_LABEL[l.target_type] || l.target_type)}</td>
        <td data-label="Record">${recordLink(l)}</td>
        <td data-label="Description" class="muted">${l.details ? escapeHtml(l.details) : '—'}</td></tr>`).join('')}</tbody></table>`
        : emptyState({ icon: 'shield', title: 'No matching entries', text: 'Try widening the filters.' });
      renderPagination('au-pager', { page, limit: LIMIT, total: r.total }, (p) => { page = p; load(); });
    } catch (err) { document.getElementById('au-card').innerHTML = errorState(err.message); }
  };
  let t = null;
  ['au-action', 'au-module', 'au-from', 'au-to'].forEach((id) => document.getElementById(id).addEventListener('change', () => { page = 1; load(); }));
  document.getElementById('au-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { page = 1; load(); }, 300); });
  document.getElementById('au-clear').addEventListener('click', () => { ['au-action', 'au-module', 'au-from', 'au-to', 'au-q'].forEach((id) => { document.getElementById(id).value = ''; }); page = 1; load(); });
  load();
}

// ---------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------
async function pageSettings(user, view) {
  view.innerHTML = `<div class="page-head"><div><h1>Settings</h1><p class="sub">Platform-wide options.</p></div></div><div id="st">${skeletonCards(2)}</div>`;
  let s;
  try { s = await Api.recoverySettings(); } catch (err) { document.getElementById('st').innerHTML = errorState(err.message); return; }
  document.getElementById('st').innerHTML = `
    <div class="split">
      <div>
        <form class="ds-card" id="st-form" novalidate>
          <div class="ds-card-head"><h3>Item recovery · courier charge</h3></div>
          <p class="muted" style="margin-top:-.4rem">Charged to residents who ask for a found item to be couriered. Courier delivery stays unavailable until this is set.</p>
          <div class="field"><label for="st-charge">Courier charge (₹)</label><input class="form-control" id="st-charge" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal" value="${s.courier_charge || ''}" placeholder="e.g. 250"><div class="field-error" id="st-err"></div></div>
          <button class="btn btn-primary" type="submit">Save courier charge</button>
          <p class="hint" style="margin-top:.8rem">Payment handling: <b>${s.payment_mode === 'mock' ? 'Test mode (simulated)' : 'Admin-confirmed'}</b>${s.payment_mode === 'mock' ? '' : ' — you confirm each payment on the request page.'}</p>
        </form>
        <div class="ds-card"><div class="ds-card-head"><h3>Overdue thresholds</h3></div>
          <p class="muted" style="margin-top:-.4rem">A complaint is flagged as overdue when it has been open longer than this for its priority.</p>
          <table class="dtable"><thead><tr><th>Priority</th><th>Overdue after</th></tr></thead><tbody>${Object.entries(OVERDUE_HOURS).map(([p, h]) => `<tr><td data-label="Priority">${priorityBadge(p)}</td><td data-label="Overdue after">${h >= 24 ? `${h / 24} day${h / 24 > 1 ? 's' : ''}` : `${h} hours`}</td></tr>`).join('')}</tbody></table></div>
      </div>
      <div>
        <div class="ds-card"><div class="ds-card-head"><h3>Shortcuts</h3></div>
          <div class="stack"><a class="btn btn-outline-ink" href="/admin/notification-settings.html">${icon('bell')} My notification preferences</a><a class="btn btn-outline-ink" href="/admin/profile.html">${icon('user')} My profile &amp; password</a><a class="btn btn-outline-ink" href="/admin/audit.html">${icon('shield')} Audit logs</a></div></div>
      </div>
    </div>`;
  document.getElementById('st-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const n = Number(document.getElementById('st-charge').value);
    const err = document.getElementById('st-err');
    if (!(n > 0) || n > 100000) { err.textContent = 'Enter an amount between 0.01 and 100000'; return; }
    err.textContent = '';
    runBusy(e.currentTarget.querySelector('button[type=submit]'), async () => { const r = await Api.recoveryUpdateSettings({ courier_charge: n }); toast(`Courier charge set to ₹${r.courier_charge.toFixed(2)}`); });
  });
}
