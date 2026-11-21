/* =====================================================================
   Complaint presentation shared by the resident, staff and admin pages:
   category icons, complaint cards, the milestone "journey", and the merged
   activity feed (status history + work log + evidence).
   ===================================================================== */

function categoryIcon(name) {
  const n = (name || '').toLowerCase();
  if (/water|plumb/.test(n)) return 'droplet';
  if (/electric/.test(n)) return 'zap';
  if (/lift|elevator/.test(n)) return 'arrowup';
  if (/clean/.test(n)) return 'spray';
  if (/secur/.test(n)) return 'lock';
  if (/park/.test(n)) return 'car';
  if (/common/.test(n)) return 'users';
  return 'wrench';
}

/** One complaint as a card. `href` is the detail page for the viewer's role. */
function complaintCard(c, href, { showResident = false, showUnit = false } = {}) {
  const overdue = isOverdue(c);
  const urgent = !overdue && ['Emergency', 'High'].includes(c.priority) && ACTIVE_COMPLAINT.includes(c.status);
  const staff = c.assignedStaff ? c.assignedStaff.full_name : null;
  return `<a class="c-card ${overdue ? 'overdue' : urgent ? 'urgent' : ''}" href="${href}?id=${c.complaint_id}">
    <div class="top">
      <div style="min-width:0"><div class="code mono">${escapeHtml(c.complaint_code)}</div><h3>${escapeHtml(c.title)}</h3></div>
      <div style="display:flex;gap:.4rem;flex-wrap:wrap;justify-content:flex-end">${overdue ? '<span class="chip danger">Overdue</span>' : ''}${statusBadge(c.status)}</div>
    </div>
    <div class="meta">
      <span>${icon(categoryIcon(c.category && c.category.name))}${escapeHtml(c.category ? c.category.name : 'General')}</span>
      <span>${icon('pin')}${escapeHtml(placeLabel(c))}</span>
      ${showUnit ? `<span>${icon('building')}${escapeHtml(unitLabel(c))}</span>` : ''}
      ${showResident && c.resident ? `<span>${icon('user')}${escapeHtml(c.resident.full_name)}</span>` : ''}
      <span>${icon('calendar')}${fmtDay(c.created_at)}</span>
      ${staff ? `<span>${icon('wrench')}${escapeHtml(staff)}</span>` : ''}
    </div>
    ${progressBar(c)}
    <div class="foot"><span>${priorityBadge(c.priority)}</span><span class="muted small">Updated ${timeAgo(c.updated_at || c.created_at)}</span></div>
  </a>`;
}

const STATUS_RANK = { Submitted: 0, Verified: 1, Assigned: 2, 'In Progress': 3, Resolved: 4, 'Resident Confirmed': 5, Closed: 6 };

/** The ten milestones from the brief, with done / current / stop state. */
function journeySteps(c, work) {
  const rank = STATUS_RANK[c.status] ?? 0;
  const rejected = isRejected(c);
  const started = work && work.summary && work.summary.startedAt;
  const staff = c.assignedStaff ? c.assignedStaff.full_name : '';
  const raw = [
    { label: 'Submitted', done: true, sub: fmtDay(c.created_at) },
    { label: 'Admin verification', done: rank >= 1 && !rejected, stop: rejected, sub: rejected ? 'Not accepted' : c.verified_at ? fmtDay(c.verified_at) : '' },
    { label: 'Priority assigned', done: rank >= 1 && !rejected, sub: rank >= 1 && !rejected ? c.priority : '' },
    { label: 'Staff assigned', done: rank >= 2, sub: staff },
    { label: 'Work started', done: rank >= 4 || (rank === 3 && !!started), sub: started ? fmtClock(started) : '' },
    { label: 'Repair in progress', done: rank >= 4, sub: '' },
    { label: 'Repair completed', done: rank >= 4, sub: c.resolved_at ? fmtDay(c.resolved_at) : '' },
    { label: 'Resident confirmation', done: rank >= 5, sub: c.resident_confirmed_at ? fmtDay(c.resident_confirmed_at) : '' },
    { label: 'Rating', done: c.rating != null, sub: c.rating != null ? `${c.rating}/5` : '' },
    { label: 'Closed', done: rank >= 6 && !rejected, sub: c.closed_at && !rejected ? fmtDay(c.closed_at) : '' },
  ];
  let marked = false;
  return raw.map((s) => {
    if (s.stop) return { ...s, state: 'stop' };
    if (rejected) return { ...s, state: s.done ? 'done' : 'todo' };
    if (s.done) return { ...s, state: 'done' };
    if (!marked) { marked = true; return { ...s, state: 'current' }; }
    return { ...s, state: 'todo' };
  });
}

function journeyHtml(steps) {
  return `<ol class="journey" aria-label="Complaint progress">${steps.map((s, i) => `
    <li class="${s.state === 'todo' ? '' : s.state}"${s.state === 'current' ? ' aria-current="step"' : ''}>
      <span class="dot">${s.state === 'done' ? icon('check') : s.state === 'stop' ? icon('x') : i + 1}</span>
      <div>${escapeHtml(s.label)}${s.sub ? `<small>${escapeHtml(s.sub)}</small>` : ''}</div>
    </li>`).join('')}</ol>`;
}

const HISTORY_TITLES = {
  Submitted: 'Complaint submitted',
  Verified: 'Verified by admin',
  Assigned: 'Staff assigned',
  'In Progress': 'Work accepted',
  Resolved: 'Repair completed',
  'Resident Confirmed': 'Resident confirmed the fix',
  Closed: 'Complaint closed',
};

/**
 * Merges status history, work-log events and evidence into one ascending
 * list of { at, title, actor, note, kind, thumbs }.
 */
function activityItems(c, history, work, evidence) {
  const items = [];
  (history || []).forEach((h) => {
    const same = h.previous_status === h.new_status;
    const remarks = h.remarks || '';
    let title = HISTORY_TITLES[h.new_status] || h.new_status;
    let kind = 'status';
    if (/^Reassigned/.test(remarks)) { title = 'Staff reassigned'; }
    else if (same && /^Priority changed/.test(remarks)) { title = 'Priority updated'; }
    else if (same) { title = 'Comment added'; kind = 'remark'; }
    else if (h.new_status === 'In Progress' && /Reopened/.test(remarks)) { title = 'Complaint reopened'; kind = 'bad'; }
    else if (h.new_status === 'Closed' && /^Rejected/.test(remarks)) { title = 'Complaint not accepted'; kind = 'bad'; }
    else if (h.new_status === 'Assigned' && /^Reassigned/.test(remarks)) { title = 'Staff reassigned'; }
    // Don't repeat the title as a note ("Verified by admin" / "Verified by admin").
    const generic = ['complaint submitted', 'verified by admin', 'work accepted', 'request closed', title.toLowerCase()];
    items.push({
      at: h.created_at, title, kind,
      actor: h.updater ? `${h.updater.full_name} · ${ROLE_NOUN[h.updater.role] || h.updater.role}` : '',
      note: (same && kind === 'status') || generic.includes(remarks.trim().toLowerCase()) ? '' : remarks,
    });
  });
  ((work && work.logs) || []).forEach((w) => {
    items.push({
      at: w.created_at, kind: 'work',
      title: { start: 'Work started', pause: 'Work paused', resume: 'Work resumed', complete: 'Work completed' }[w.action],
      actor: w.staff ? `${w.staff.full_name} · Maintenance staff` : 'Maintenance staff',
      note: w.reason || '',
    });
  });
  // Group evidence uploaded by the same person within two minutes into one event.
  const ev = [...(evidence || [])].sort((a, b) => new Date(a.uploaded_at) - new Date(b.uploaded_at));
  let batch = null;
  ev.forEach((e) => {
    const t = new Date(e.uploaded_at).getTime();
    if (batch && batch.by === e.uploaded_by && t - batch.last < 120000) { batch.list.push(e); batch.last = t; return; }
    batch = { by: e.uploaded_by, last: t, at: e.uploaded_at, role: e.user_role, list: [e] };
    items.push({ evidenceBatch: batch });
  });
  return items.map((it) => {
    if (!it.evidenceBatch) return it;
    const b = it.evidenceBatch;
    const stage = (STAGE_GROUP[b.list[0].evidence_stage] || STAGE_GROUP.issue).label;
    const who = b.role === 'maintenance_staff' && c.assignedStaff ? c.assignedStaff.full_name : ROLE_NOUN[b.role];
    return {
      at: b.at, kind: 'evidence',
      title: `${b.list.length} ${b.list.length === 1 ? 'photo/video' : 'photos/videos'} added — ${stage.toLowerCase()}`,
      actor: `${who} · ${ROLE_NOUN[b.role]}`, note: '', thumbs: b.list,
    };
  }).sort((a, b) => new Date(a.at) - new Date(b.at));
}

const ACTIVITY_ICON = { status: 'check', remark: 'edit', work: 'clock', evidence: 'image', bad: 'alert' };

function activityHtml(items) {
  if (!items.length) return '<p class="muted small">No activity yet.</p>';
  return `<ol class="tl">${items.map((it) => `
    <li class="${it.kind === 'work' ? 't-work' : it.kind === 'evidence' ? 't-evidence' : it.kind === 'remark' ? 't-remark' : it.kind === 'bad' ? 't-bad' : ''}">
      <span class="tl-dot">${icon(ACTIVITY_ICON[it.kind] || 'check')}</span>
      <div class="tl-title">${escapeHtml(it.title)}</div>
      <div class="tl-meta">${fmtDay(it.at)} · ${fmtClock(it.at)}${it.actor ? ' · ' + escapeHtml(it.actor) : ''}</div>
      ${it.note ? `<div class="tl-note">${escapeHtml(it.note)}</div>` : ''}
      ${it.thumbs ? `<div class="tl-thumbs">${it.thumbs.map((e) => {
        const path = escapeHtml(e.file_path || '');
        return `<a class="ev" style="width:72px" href="#" data-secure-open="${path}"><span class="thumb">${(e.file_type || '').startsWith('image/') ? `<img data-secure-src="${path}" alt="" loading="lazy">` : icon('video')}</span></a>`;
      }).join('')}</div>` : ''}
    </li>`).join('')}</ol>`;
}

/** Key facts about the complaint, including the guided-form details. */
function complaintDetailsHtml(c, { forStaff = false } = {}) {
  const yn = (v) => (v === null || v === undefined ? null : v ? 'Yes' : 'No');
  const rows = [
    ['Category', escapeHtml(c.category ? c.category.name : '—')],
    ['Where', escapeHtml(placeLabel(c))],
    ['Flat', escapeHtml(unitLabel(c) + (c.Apartment && c.Apartment.floor ? ` · floor ${c.Apartment.floor}` : ''))],
    c.location_block ? ['Block / floor', escapeHtml(`${c.location_block}${c.location_floor ? ' · floor ' + c.location_floor : ''}`)] : null,
    ['Filed', formatDate(c.created_at)],
    c.issue_started_at ? ['Problem began', formatDate(c.issue_started_at)] : null,
    yn(c.is_recurring) ? ['Recurring', yn(c.is_recurring)] : null,
    c.affected_area ? ['Also affects', escapeHtml(c.affected_area)] : null,
    c.access_availability ? ['Access', escapeHtml(c.access_availability)] : null,
    yn(c.permission_to_enter) ? ['Enter if away', yn(c.permission_to_enter)] : null,
    forStaff && c.resident ? ['Resident', escapeHtml(c.resident.full_name + (c.resident.phone ? ' · ' + c.resident.phone : ''))] : null,
  ].filter(Boolean);
  return `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    <div class="divider"></div>
    <div class="lbl">Description</div><p class="rec-pre" style="white-space:pre-wrap;overflow-wrap:anywhere;margin:0">${escapeHtml(c.description)}</p>
    ${c.additional_info ? `<div class="lbl mt-3">Additional information</div><p style="white-space:pre-wrap;overflow-wrap:anywhere;margin:0">${escapeHtml(c.additional_info)}</p>` : ''}`;
}

/** Upload helper used by every role: sends files one by one, returns failures. */
async function uploadEvidenceFiles(complaintId, files, stage) {
  const failed = [];
  for (const file of files) {
    const fd = new FormData();
    fd.append('file', file);
    if (stage) fd.append('stage', stage);
    try {
      // eslint-disable-next-line no-await-in-loop
      await Api.uploadEvidence(complaintId, fd);
    } catch (err) {
      failed.push(`${file.name}: ${err.message}`);
    }
  }
  return failed;
}

const EVIDENCE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'];
const EVIDENCE_MAX_MB = 20;

/** Returns an error message for a file that cannot be uploaded, else ''. */
function evidenceProblem(file) {
  if (!EVIDENCE_TYPES.includes(file.type)) return `${file.name}: only JPG, PNG, WEBP photos or MP4/MOV videos`;
  if (file.size > EVIDENCE_MAX_MB * 1024 * 1024) return `${file.name}: larger than ${EVIDENCE_MAX_MB} MB`;
  return '';
}
