/* =====================================================================
   Maintenance staff pages — everything is organised around TASKS.
   Page chosen by <body data-page="...">.
   ===================================================================== */

const user = requireRole('maintenance_staff');
if (user) renderSidebar(user, window.location.pathname);
const view = document.getElementById('view');
const qs = new URLSearchParams(window.location.search);

const DETAIL = '/staff/complaint-detail.html';

async function fetchTasks() {
  return (await Api.staffComplaints('?limit=100&sort=priority')).complaints;
}

/** Work-log summaries for the tasks that are in progress (the only ones with timing). */
async function fetchWork(tasks) {
  const map = {};
  await Promise.all(tasks.filter((c) => c.status === 'In Progress').map(async (c) => {
    try { map[c.complaint_id] = await Api.getWorkLog(c.complaint_id); } catch (e) { /* show the task without timing */ }
  }));
  return map;
}

const workState = (work) => (work ? work.summary.state : 'not_started');

// ---------------------------------------------------------------------
// Task card + actions
// ---------------------------------------------------------------------
function accessNote(c) {
  if (c.permission_to_enter === false) return `<div class="access-note no">${icon('lock')}<div><b>Do not enter unless the resident is home.</b>${c.access_availability ? ` Available: ${escapeHtml(c.access_availability)}.` : ''}</div></div>`;
  if (c.access_availability || c.permission_to_enter) return `<div class="access-note">${icon('clock')}<div><b>Access:</b> ${escapeHtml(c.access_availability || 'Not specified')}${c.permission_to_enter ? ' · may enter if nobody is home' : ''}</div></div>`;
  return '';
}

function taskActions(c, work) {
  const id = c.complaint_id;
  const b = (act, label, ic, cls = 'btn-outline-ink') => `<button type="button" class="btn ${cls}" data-act="${act}" data-id="${id}">${icon(ic)} ${label}</button>`;
  const state = workState(work);
  if (c.status === 'Assigned') return b('accept', 'Accept job', 'check', 'btn-primary');
  if (c.status === 'In Progress') {
    if (state === 'working') return `${b('pause', 'Pause', 'pause', 'btn-warm')}${b('complete', 'Complete job', 'check', 'btn-primary')}${b('remark', 'Add remark', 'edit')}${b('evidence', 'Upload evidence', 'camera')}`;
    if (state === 'paused') return `${b('resume', 'Resume', 'play', 'btn-primary')}${b('remark', 'Add remark', 'edit')}${b('evidence', 'Upload evidence', 'camera')}`;
    return `${b('start', 'Start job', 'play', 'btn-primary')}${b('evidence', 'Upload evidence', 'camera')}${b('remark', 'Add remark', 'edit')}`;
  }
  return '';
}

function timerBlock(work) {
  const s = work && work.summary;
  if (!s || (s.state !== 'working' && s.state !== 'paused')) return '';
  const live = s.state === 'working';
  return `<div class="row-between" style="margin-top:.8rem"><div><div class="lbl" style="margin:0">${live ? 'Working for' : 'Paused — active time so far'}</div>
    <div class="timer ${live ? '' : 'paused'}" data-clock="1" data-live="${live ? s.activeMs : ''}" data-base="${s.activeMs}" data-at="${Date.now()}">${fmtClockDuration(s.activeMs)}</div></div>
    <div class="muted small" style="text-align:right">Started ${fmtClock(s.startedAt)}<br>Paused total ${fmtDuration(s.pausedMs)}</div></div>`;
}

function taskCard(c, work, { compact = false } = {}) {
  const overdue = isOverdue(c);
  const state = workState(work);
  const active = c.status === 'In Progress' && (state === 'working' || state === 'paused');
  return `<article class="task ${active ? 'active-job' : ''} ${overdue ? 'is-overdue' : ''}" data-task="${c.complaint_id}">
    <div class="t-top">
      <div style="min-width:0"><div class="code mono muted">${escapeHtml(c.complaint_code)}</div><h3><a href="${DETAIL}?id=${c.complaint_id}" style="color:inherit">${escapeHtml(c.title)}</a></h3></div>
      <div style="display:flex;gap:.4rem;flex-wrap:wrap;justify-content:flex-end">${overdue ? '<span class="chip danger">Overdue</span>' : ''}${priorityBadge(c.priority)}${state === 'paused' ? '<span class="chip warn">Paused</span>' : state === 'working' ? '<span class="chip primary">Working</span>' : statusBadge(c.status)}</div>
    </div>
    <div class="t-meta">
      <span>${icon('building')}Flat ${escapeHtml(unitLabel(c))}</span>
      <span>${icon('pin')}${escapeHtml(placeLabel(c))}</span>
      <span>${icon(categoryIcon(c.category && c.category.name))}${escapeHtml(c.category ? c.category.name : '')}</span>
      <span>${icon('calendar')}Assigned ${c.assigned_at ? timeAgo(c.assigned_at) : '—'}</span>
    </div>
    ${compact ? '' : `<div class="t-desc">${escapeHtml(c.description.length > 180 ? c.description.slice(0, 180) + '…' : c.description)}</div>${accessNote(c)}`}
    ${timerBlock(work)}
    <div class="t-actions">${taskActions(c, work)}<a class="btn btn-ghost" href="${DETAIL}?id=${c.complaint_id}">Details ${icon('chevron')}</a></div>
  </article>`;
}

/** Dialog: pick where the photos belong and upload them. */
async function evidenceDialog(complaintId, defaultStage = 'repair') {
  const picked = await openDialog({
    title: 'Upload evidence', okLabel: 'Upload',
    bodyHtml: `<div class="field"><label for="ev-stage">These photos show…</label><select class="form-select" id="ev-stage">
        <option value="verification" ${defaultStage === 'verification' ? 'selected' : ''}>Before repair</option>
        <option value="repair" ${defaultStage === 'repair' ? 'selected' : ''}>During repair</option>
        <option value="completion" ${defaultStage === 'completion' ? 'selected' : ''}>After repair (completed)</option></select></div>
      <div class="field"><label for="ev-files">Photos or videos</label><input class="form-control" type="file" id="ev-files" accept="image/*,video/mp4,video/quicktime" capture="environment" multiple>
        <div class="hint">On a phone this opens the camera. JPG, PNG, WEBP, MP4 or MOV, up to ${EVIDENCE_MAX_MB} MB each.</div></div>`,
    collect: (d) => {
      const files = [...d.querySelector('#ev-files').files];
      if (!files.length) return { error: 'Choose at least one photo or video' };
      const bad = files.map(evidenceProblem).find(Boolean);
      if (bad) return { error: bad };
      return { files, stage: d.querySelector('#ev-stage').value };
    },
  });
  if (!picked) return false;
  toast(`Uploading ${picked.files.length} file${picked.files.length > 1 ? 's' : ''}…`);
  const failed = await uploadEvidenceFiles(complaintId, picked.files, picked.stage);
  if (failed.length) toast(failed[0], 'err'); else toast('Evidence uploaded');
  return true;
}

/** Wires every [data-act] button inside `root`. `reload` re-renders the page. */
function bindTaskActions(root, reload, tasksById) {
  root.querySelectorAll('[data-act]').forEach((btn) => btn.addEventListener('click', async () => {
    const id = Number(btn.dataset.id);
    const act = btn.dataset.act;
    const c = tasksById ? tasksById[id] : null;
    const run = (fn, msg) => runBusy(btn, async () => { await fn(); if (msg) toast(msg); await reload(); });

    if (act === 'accept') return run(() => Api.staffAccept(id), 'Job accepted — start when you are on site');
    if (act === 'start') return run(() => Api.staffStartWork(id), 'Timer started');
    if (act === 'resume') return run(() => Api.staffResumeWork(id), 'Work resumed');
    if (act === 'pause') {
      const r = await openDialog({ title: 'Pause this job?', okLabel: 'Pause', bodyHtml: '<p class="muted">The timer stops until you resume.</p><div class="field"><label for="pz">Reason (optional)</label><input class="form-control" id="pz" maxlength="200" placeholder="e.g. waiting for spare part"></div>', collect: (d) => ({ reason: d.querySelector('#pz').value.trim() }) });
      if (!r) return undefined;
      return run(() => Api.staffPauseWork(id, { reason: r.reason }), 'Job paused');
    }
    if (act === 'remark') {
      const text = await openDialog({ title: 'Add a remark', okLabel: 'Post', bodyHtml: '<textarea class="form-control" id="rk" rows="3" maxlength="1000" placeholder="Visible to the resident and management"></textarea>', collect: (d) => { const v = d.querySelector('#rk').value.trim(); return v || { error: 'Write a remark first' }; } });
      if (!text) return undefined;
      return run(() => Api.addRemark(id, { remarks: text }), 'Remark added');
    }
    if (act === 'evidence') {
      const work = c && c._work;
      const stage = workState(work) === 'not_started' ? 'verification' : 'repair';
      return runBusy(btn, async () => { if (await evidenceDialog(id, stage)) await reload(); });
    }
    if (act === 'complete') {
      const done = await openDialog({
        title: 'Complete this job', okLabel: 'Mark as complete',
        bodyHtml: `<p class="muted">The resident will be asked to check the repair.</p>
          <div class="field"><label for="cp-note">What was done?</label><textarea class="form-control" id="cp-note" rows="3" maxlength="1000" placeholder="e.g. Replaced the washer and tested for leaks"></textarea></div>
          <div class="field"><label for="cp-files">After-repair photos <span class="muted" style="font-weight:500">(recommended)</span></label><input class="form-control" type="file" id="cp-files" accept="image/*,video/mp4,video/quicktime" capture="environment" multiple></div>`,
        collect: (d) => {
          const note = d.querySelector('#cp-note').value.trim();
          if (!note) return { error: 'Describe what was done' };
          const files = [...d.querySelector('#cp-files').files];
          const bad = files.map(evidenceProblem).find(Boolean);
          if (bad) return { error: bad };
          return { note, files };
        },
      });
      if (!done) return undefined;
      return run(async () => {
        if (done.files.length) {
          const failed = await uploadEvidenceFiles(id, done.files, 'completion');
          if (failed.length) toast(failed[0], 'err');
        }
        await Api.staffResolve(id, { resolution_description: done.note });
      }, 'Job completed — the resident has been notified');
    }
    return undefined;
  }));
}

// ---------------------------------------------------------------------
// My Work Today
// ---------------------------------------------------------------------
async function pageDashboard() {
  view.innerHTML = `<div class="skel" style="height:90px;margin-bottom:1rem"></div>${skeletonCards(3)}`;
  let tasks; let works;
  try { tasks = await fetchTasks(); works = await fetchWork(tasks); } catch (err) { view.innerHTML = errorState(err.message); return; }
  tasks.forEach((c) => { c._work = works[c.complaint_id]; });
  const byId = Object.fromEntries(tasks.map((c) => [c.complaint_id, c]));
  const reload = () => pageDashboard();

  const activeJobs = tasks.filter((c) => c.status === 'In Progress' && ['working', 'paused'].includes(workState(c._work)));
  const toAccept = tasks.filter((c) => c.status === 'Assigned');
  const ready = tasks.filter((c) => c.status === 'In Progress' && !['working', 'paused'].includes(workState(c._work)));
  const weekAgo = Date.now() - 7 * 86400000;
  const doneRecent = tasks.filter((c) => ['Resolved', 'Resident Confirmed', 'Closed'].includes(c.status) && new Date(c.resolved_at || c.updated_at).getTime() > weekAgo);
  const overdue = tasks.filter(isOverdue);
  const urgent = tasks.filter((c) => c.priority === 'Emergency' && ACTIVE_COMPLAINT.includes(c.status));

  const section = (title, list, hint = '') => (list.length ? `<div class="section-title"><h2>${title}</h2><span class="muted small">${hint}</span></div>${list.map((c) => taskCard(c, c._work)).join('')}` : '');
  const nothing = !activeJobs.length && !toAccept.length && !ready.length;

  view.innerHTML = `
    <div class="page-head"><div><h1>My Work Today</h1><p class="sub">${greeting()}, ${escapeHtml(firstName(user.full_name))}. ${nothing ? 'No jobs waiting.' : `${activeJobs.length + toAccept.length + ready.length} job${activeJobs.length + toAccept.length + ready.length === 1 ? '' : 's'} on your list.`}</p></div>
      <div class="actions"><a class="btn btn-outline-ink" href="/staff/queue.html">${icon('inbox')} Work queue</a></div></div>
    ${urgent.length ? `<div class="rec-callout bad" style="display:flex;gap:.6rem">${icon('alert')}<div><b>${urgent.length} emergency job${urgent.length > 1 ? 's' : ''}.</b> Handle ${urgent.length > 1 ? 'these' : 'this'} first.</div></div>` : ''}
    <div class="kpis">
      <div class="kpi ${toAccept.length ? 'warm' : ''}"><span class="n">${toAccept.length}</span><div class="l">New — to accept</div></div>
      <div class="kpi"><span class="n">${activeJobs.length}</span><div class="l">Active now</div></div>
      <div class="kpi"><span class="n">${ready.length}</span><div class="l">Ready to start</div></div>
      <div class="kpi ${overdue.length ? 'alert' : ''}"><span class="n">${overdue.length}</span><div class="l">Overdue</div></div>
      <div class="kpi good"><span class="n">${doneRecent.length}</span><div class="l">Done this week</div></div>
    </div>
    ${section('Active job', activeJobs)}
    ${section('New assignments', toAccept, 'Accept to begin')}
    ${section('Ready to start', ready)}
    ${nothing ? emptyState({ icon: 'check', title: 'You are all caught up', text: 'New jobs will appear here as soon as management assigns them.' }) : ''}
    ${doneRecent.length ? `<div class="section-title"><h2>Completed this week</h2><a href="/staff/complaints.html">All tasks</a></div>
      <div class="ds-card flush"><table class="dtable"><thead><tr><th>Job</th><th>Flat</th><th>Status</th><th>Completed</th></tr></thead><tbody>${doneRecent.slice(0, 6).map((c) => `<tr class="link" data-href="${DETAIL}?id=${c.complaint_id}"><td data-label="Job"><b>${escapeHtml(c.title)}</b><div class="muted small mono">${escapeHtml(c.complaint_code)}</div></td><td data-label="Flat">${escapeHtml(unitLabel(c))}</td><td data-label="Status">${statusBadge(c.status)}</td><td data-label="Completed">${fmtDay(c.resolved_at || c.updated_at)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  view.querySelectorAll('tr.link').forEach((r) => r.addEventListener('click', () => { window.location.href = r.dataset.href; }));
  bindTaskActions(view, reload, byId);
  startLiveTimers(view);
}

// ---------------------------------------------------------------------
// My Tasks
// ---------------------------------------------------------------------
async function pageTasks() {
  view.innerHTML = `<div class="page-head"><div><h1>My Tasks</h1><p class="sub">Every job assigned to you.</p></div></div><div class="tabs" id="tk-tabs"></div><div id="tk-list">${skeletonCards(3)}</div>`;
  let tasks; let works;
  try { tasks = await fetchTasks(); works = await fetchWork(tasks); } catch (err) { document.getElementById('tk-list').innerHTML = errorState(err.message); return; }
  tasks.forEach((c) => { c._work = works[c.complaint_id]; });
  const byId = Object.fromEntries(tasks.map((c) => [c.complaint_id, c]));
  let tab = qs.get('tab') || 'open';
  const TABS = [['open', 'Open', (c) => ['Assigned', 'In Progress'].includes(c.status)], ['new', 'New', (c) => c.status === 'Assigned'], ['done', 'Done', (c) => ['Resolved', 'Resident Confirmed', 'Closed'].includes(c.status)], ['all', 'All', () => true]];
  const render = () => {
    document.getElementById('tk-tabs').innerHTML = TABS.map(([k, l, f]) => `<button type="button" class="${k === tab ? 'on' : ''}" data-t="${k}">${l}<span class="n">${tasks.filter(f).length}</span></button>`).join('');
    const list = tasks.filter(TABS.find((t) => t[0] === tab)[2]);
    const host = document.getElementById('tk-list');
    host.innerHTML = list.length ? list.map((c) => taskCard(c, c._work)).join('') : emptyState({ icon: 'wrench', title: 'No tasks here', text: tab === 'done' ? 'Finished jobs show up here.' : 'Nothing assigned right now.' });
    bindTaskActions(host, async () => { tasks = await fetchTasks(); works = await fetchWork(tasks); tasks.forEach((c) => { c._work = works[c.complaint_id]; }); Object.keys(byId).forEach((k) => delete byId[k]); tasks.forEach((c) => { byId[c.complaint_id] = c; }); render(); }, byId);
    startLiveTimers(host);
  };
  document.getElementById('tk-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; render(); } });
  render();
}

// ---------------------------------------------------------------------
// Work Queue
// ---------------------------------------------------------------------
async function pageQueue() {
  view.innerHTML = `<div class="page-head"><div><h1>Work Queue</h1><p class="sub">What to do next, most urgent first.</p></div></div><div id="q">${skeletonCards(3)}</div>`;
  const load = async () => {
    let tasks; let works;
    try { tasks = await fetchTasks(); works = await fetchWork(tasks); } catch (err) { document.getElementById('q').innerHTML = errorState(err.message); return; }
    tasks.forEach((c) => { c._work = works[c.complaint_id]; });
    const byId = Object.fromEntries(tasks.map((c) => [c.complaint_id, c]));
    const queue = tasks.filter((c) => c.status === 'Assigned' || (c.status === 'In Progress' && !['working', 'paused'].includes(workState(c._work))));
    const rank = { Emergency: 0, High: 1, Medium: 2, Low: 3 };
    queue.sort((a, b) => (isOverdue(b) - isOverdue(a)) || (rank[a.priority] - rank[b.priority]) || (new Date(a.created_at) - new Date(b.created_at)));
    const groups = [['Overdue', queue.filter(isOverdue)], ['Emergency & high priority', queue.filter((c) => !isOverdue(c) && ['Emergency', 'High'].includes(c.priority))], ['Everything else', queue.filter((c) => !isOverdue(c) && !['Emergency', 'High'].includes(c.priority))]];
    const host = document.getElementById('q');
    host.innerHTML = queue.length ? groups.filter(([, l]) => l.length).map(([t, l]) => `<div class="section-title"><h2>${t}</h2><span class="chip">${l.length}</span></div>${l.map((c, i) => `<div style="display:flex;gap:.75rem;align-items:flex-start"><div class="avatar" style="margin-top:1rem;flex:none">${i + 1}</div><div style="flex:1;min-width:0">${taskCard(c, c._work)}</div></div>`).join('')}`).join('')
      : emptyState({ icon: 'inbox', title: 'Queue is empty', text: 'Nothing is waiting for you right now.' });
    bindTaskActions(host, load, byId);
  };
  load();
}

// ---------------------------------------------------------------------
// Evidence gallery (across all my tasks)
// ---------------------------------------------------------------------
async function pageEvidence() {
  view.innerHTML = `<div class="page-head"><div><h1>Evidence</h1><p class="sub">Photos and videos on your jobs, grouped before, during and after the repair.</p></div></div><div id="evl">${skeletonCards(2)}</div>`;
  const load = async () => {
    let tasks;
    try { tasks = await fetchTasks(); } catch (err) { document.getElementById('evl').innerHTML = errorState(err.message); return; }
    const recent = tasks.slice(0, 20);
    const lists = await Promise.all(recent.map((c) => Api.listEvidence(c.complaint_id).catch(() => [])));
    const rows = recent.map((c, i) => ({ c, ev: lists[i] }));
    const host = document.getElementById('evl');
    const withEv = rows.filter((r) => r.ev.length);
    host.innerHTML = rows.length ? rows.map(({ c, ev }) => `
      <div class="ds-card"><div class="ds-card-head"><div><div class="code mono muted">${escapeHtml(c.complaint_code)}</div><h3><a href="${DETAIL}?id=${c.complaint_id}" style="color:inherit">${escapeHtml(c.title)}</a></h3></div>
        ${['Assigned', 'In Progress'].includes(c.status) ? `<button class="btn btn-soft btn-sm" data-add="${c.complaint_id}" data-state="${c.status}">${icon('camera')} Add</button>` : statusBadge(c.status)}</div>
        ${evidenceGroupsHtml(ev, { canDelete: (e) => e.uploaded_by === user.user_id && !['Resident Confirmed', 'Closed'].includes(c.status), nameFor: (e) => (e.user_role === 'maintenance_staff' ? 'You' : ROLE_NOUN[e.user_role]) })}</div>`).join('')
      : emptyState({ icon: 'image', title: 'No jobs yet', text: 'Evidence appears here once jobs are assigned to you.' });
    if (rows.length && !withEv.length) host.insertAdjacentHTML('afterbegin', '<div class="rec-callout">No photos or videos have been uploaded yet.</div>');
    host.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => runBusy(b, async () => { if (await evidenceDialog(b.dataset.add, b.dataset.state === 'Assigned' ? 'verification' : 'repair')) await load(); })));
    bindEvidenceDelete(host, load);
  };
  load();
}

// ---------------------------------------------------------------------
// Task detail
// ---------------------------------------------------------------------
async function pageTaskDetail() {
  const id = qs.get('id');
  if (!id) { view.innerHTML = emptyState({ icon: 'wrench', title: 'No task selected', href: '/staff/complaints.html', label: 'My tasks' }); return; }
  view.innerHTML = `<div class="skel" style="height:80px;margin-bottom:1rem"></div>${skeletonCards(2)}`;
  let c; let history; let work;
  const load = async () => { [c, history, work] = await Promise.all([Api.getComplaint(id), Api.getHistory(id), Api.getWorkLog(id)]); c._work = work; };
  try { await load(); } catch (err) {
    view.innerHTML = `<div class="page-head"><h1>Task</h1></div>${err.status === 403 || err.status === 404 ? emptyState({ icon: 'lock', title: 'Task not available', text: 'It may not exist or is no longer assigned to you.', href: '/staff/complaints.html', label: 'My tasks' }) : errorState(err.message)}`;
    return;
  }
  const render = () => {
    const items = activityItems(c, history, work, c.evidence || []);
    const locked = !['Assigned', 'In Progress'].includes(c.status);
    view.innerHTML = `
      <div class="page-head"><div><div class="code mono muted">${escapeHtml(c.complaint_code)}</div><h1>${escapeHtml(c.title)}</h1>
        <div style="display:flex;gap:.45rem;flex-wrap:wrap;margin-top:.6rem">${statusBadge(c.status)}${priorityBadge(c.priority)}${isOverdue(c) ? '<span class="chip danger">Overdue</span>' : ''}<span class="chip">${icon('building')}Flat ${escapeHtml(unitLabel(c))}</span><span class="chip">${icon('pin')}${escapeHtml(placeLabel(c))}</span></div></div>
        <div class="actions"><a class="btn btn-outline-ink" href="/staff/complaints.html">All tasks</a></div></div>
      ${locked ? '' : `<div class="ds-card" style="border:2px solid var(--primary-line)"><div class="ds-card-head"><h3>Your next step</h3></div>${timerBlock(work)}${accessNote(c)}<div class="t-actions">${taskActions(c, work)}</div></div>`}
      ${journeyHtml(journeySteps(c, work))}
      <div class="split" style="margin-top:1.25rem">
        <div>
          <div class="ds-card"><div class="ds-card-head"><h3>The problem</h3></div>${complaintDetailsHtml(c, { forStaff: true })}</div>
          <div class="ds-card"><div class="ds-card-head"><h3>Evidence</h3>${locked ? '' : `<button class="btn btn-soft btn-sm" data-act="evidence" data-id="${c.complaint_id}">${icon('camera')} Add</button>`}</div>
            ${evidenceGroupsHtml(c.evidence, { canDelete: (e) => !locked && e.uploaded_by === user.user_id, nameFor: (e) => (e.user_role === 'maintenance_staff' ? 'You' : e.user_role === 'resident' ? (c.resident ? c.resident.full_name : 'Resident') : 'Admin') })}</div>
        </div>
        <div>
          <div class="ds-card"><div class="ds-card-head"><h3>Work time</h3></div>${workSummaryHtml(work)}</div>
          <div class="ds-card"><div class="ds-card-head"><h3>Activity</h3></div>${activityHtml(items)}</div>
        </div>
      </div>`;
    bindTaskActions(view, async () => { await load(); render(); }, { [c.complaint_id]: c });
    bindEvidenceDelete(view, async () => { await load(); render(); });
    startLiveTimers(view);
  };
  render();
}

// ---------------------------------------------------------------------
const PAGES = {
  dashboard: pageDashboard,
  complaints: pageTasks,
  queue: pageQueue,
  evidence: pageEvidence,
  'complaint-detail': pageTaskDetail,
  notifications: () => pageNotificationCenter(user, view),
  announcements: () => pageAnnouncements(user, view),
  'notification-settings': () => pageNotificationSettings(user, view),
  profile: () => pageProfile(user, view),
};

if (user) {
  const run = PAGES[document.body.dataset.page];
  if (run) Promise.resolve(run()).catch((e) => { console.error(e); view.innerHTML = errorState(e.message || 'Something went wrong'); });
}
