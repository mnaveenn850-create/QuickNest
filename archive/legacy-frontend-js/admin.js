/* =====================================================================
   Logic for every /admin/*.html page.
   ===================================================================== */

const user = requireRole('admin');
if (user) renderSidebar(user, window.location.pathname.replace(/^\/?/, '/'));

// --- Notifications (full "view all" page) ---
if (document.getElementById('notifications-list')) {
  initNotificationsPage(user);
}

function attachRowNav(container, basePath) {
  container.querySelectorAll('.ledger-row.link').forEach((row) => {
    row.addEventListener('click', () => {
      window.location.href = `${basePath}?id=${row.dataset.id}`;
    });
  });
}

// The maintenance-staff roster used in the "assign" dropdown changes rarely
// (new hires aside), but was being re-fetched on every single
// complaint-detail page visit. sessionStorage (not an in-memory variable)
// is used because this is a classic multi-page app — a plain JS variable
// resets on every navigation and wouldn't cache anything across pages.
const STAFF_CACHE_KEY = 'acs_staff_cache';
const STAFF_CACHE_TTL_MS = 60 * 1000;

function getCachedStaffList() {
  try {
    const raw = window.sessionStorage.getItem(STAFF_CACHE_KEY);
    if (!raw) return null;
    const { savedAt, staff } = JSON.parse(raw);
    if (Date.now() - savedAt > STAFF_CACHE_TTL_MS) return null;
    return staff;
  } catch (err) {
    return null;
  }
}

function setCachedStaffList(staff) {
  try {
    window.sessionStorage.setItem(STAFF_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), staff }));
  } catch (err) {
    // sessionStorage unavailable/full — caching is an optimization, not
    // required for correctness, so just skip it.
  }
}

function invalidateStaffCache() {
  try { window.sessionStorage.removeItem(STAFF_CACHE_KEY); } catch (err) { /* no-op */ }
}

// --- Dashboard ---
if (document.getElementById('stat-strip-1')) {
  (async () => {
    document.getElementById('welcome-text').textContent = `Signed in as ${user.full_name}`;
    renderLedgerLoading('attention-ledger');
    try {
      const s = await Api.adminDashboard();
      document.getElementById('stat-strip-1').innerHTML = [
        [s.total, 'Total'], [s.pending, 'Pending'], [s.inProgress, 'In progress'],
        [s.resolved, 'Resolved'], [s.closed, 'Closed'],
      ].map(([n, l]) => `<div class="stat-cell"><span class="stat-number">${n}</span><div class="stat-label">${l}</div></div>`).join('');

      document.getElementById('stat-strip-2').innerHTML = [
        [s.highPriority, 'High priority'], [s.emergency, 'Emergency'],
        [s.totalResidents, 'Residents'], [s.totalStaff, 'Maintenance staff'],
      ].map(([n, l]) => `<div class="stat-cell"><span class="stat-number">${n}</span><div class="stat-label">${l}</div></div>`).join('');

      const { complaints } = await Api.adminListComplaints('?status=Submitted&limit=8');
      const ledger = document.getElementById('attention-ledger');
      const head = ledger.querySelector('.head').outerHTML;
      ledger.innerHTML = head;
      if (!complaints.length) {
        ledger.insertAdjacentHTML('beforeend', '<div class="ledger-empty"><div class="title">Nothing waiting on verification</div>New complaints will show up here first.</div>');
      } else {
        ledger.insertAdjacentHTML('beforeend', complaints.map((c) => `
          <div class="ledger-row link" data-id="${c.complaint_id}">
            <div><span class="mono">${escapeHtml(c.complaint_code)}</span></div>
            <div>${escapeHtml(c.title)}</div>
            <div>${escapeHtml(c.category ? c.category.name : '—')}</div>
            <div><span class="tag ${priorityTagClass(c.priority)}">${c.priority}</span></div>
            <div><span class="tag ${statusTagClass(c.status)}">${c.status}</span></div>
          </div>
        `).join(''));
        attachRowNav(ledger, '/admin/complaint-detail.html');
      }
    } catch (err) {
      showFlash('flash', err.message);
    }
  })();
}

// --- All complaints list ---
if (document.getElementById('complaints-ledger')) {
  const ledger = document.getElementById('complaints-ledger');
  const statusFilter = document.getElementById('filter-status');
  const priorityFilter = document.getElementById('filter-priority');
  const sortFilter = document.getElementById('filter-sort');
  const PAGE_SIZE = 15;
  let currentPage = 1;
  let inFlightController = null;

  async function loadComplaints(page = currentPage) {
    currentPage = page;

    if (inFlightController) inFlightController.abort();
    inFlightController = new AbortController();
    const thisController = inFlightController;

    const params = new URLSearchParams();
    if (statusFilter.value) params.set('status', statusFilter.value);
    if (priorityFilter.value) params.set('priority', priorityFilter.value);
    params.set('sort', sortFilter.value);
    params.set('page', String(page));
    params.set('limit', String(PAGE_SIZE));

    renderLedgerLoading('complaints-ledger');

    try {
      const { complaints, total } = await Api.adminListComplaints(`?${params.toString()}`, thisController.signal);
      const head = ledger.querySelector('.head').outerHTML;
      ledger.innerHTML = head;
      if (!complaints.length) {
        ledger.insertAdjacentHTML('beforeend', '<div class="ledger-empty"><div class="title">Nothing matches those filters</div>Try broadening your search.</div>');
      } else {
        ledger.insertAdjacentHTML('beforeend', complaints.map((c) => `
          <div class="ledger-row link" data-id="${c.complaint_id}">
            <div><span class="mono">${escapeHtml(c.complaint_code)}</span></div>
            <div>${escapeHtml(c.title)}</div>
            <div>${c.resident ? escapeHtml(c.resident.full_name) : '—'}</div>
            <div><span class="tag ${priorityTagClass(c.priority)}">${c.priority}</span></div>
            <div><span class="tag ${statusTagClass(c.status)}">${c.status}</span></div>
            <div>${c.assignedStaff ? escapeHtml(c.assignedStaff.full_name) : '—'}</div>
            <div><span class="timestamp">${formatDate(c.created_at)}</span></div>
          </div>
        `).join(''));
        attachRowNav(ledger, '/admin/complaint-detail.html');
      }
      renderPagination('pagination', { page, limit: PAGE_SIZE, total }, loadComplaints);
    } catch (err) {
      if (err.aborted) return;
      showFlash('flash', err.message);
    }
  }

  statusFilter.addEventListener('change', () => loadComplaints(1));
  priorityFilter.addEventListener('change', () => loadComplaints(1));
  sortFilter.addEventListener('change', () => loadComplaints(1));
  loadComplaints(1);
}

// --- Complaint detail ---
if (document.getElementById('complaint-title')) {
  const id = new URLSearchParams(window.location.search).get('id');
  let currentComplaint = null;
  let staffList = [];

  async function renderActionArea() {
    const area = document.getElementById('action-area');
    if (!currentComplaint) return;
    const c = currentComplaint;

    let assignBlock = '';
    if (['Verified', 'Assigned', 'In Progress'].includes(c.status)) {
      if (!staffList.length) {
        const cached = getCachedStaffList();
        if (cached) {
          staffList = cached;
        } else {
          try {
            const { users } = await Api.listUsers('?role=maintenance_staff&status=active&limit=100');
            staffList = users;
            setCachedStaffList(users);
          } catch (err) { /* leave empty, dropdown will show none available */ }
        }
      }
      assignBlock = `
        <form id="assign-form" class="mb-3" novalidate>
          <label for="staff_id">${c.assigned_staff_id ? 'Reassign to' : 'Assign to'}</label>
          <select class="form-select mb-2" id="staff_id" required>
            <option value="">Choose staff…</option>
            ${staffList.map((s) => `<option value="${s.user_id}" ${s.user_id === c.assigned_staff_id ? 'selected' : ''}>${escapeHtml(s.full_name)}${s.staff_category ? ' — ' + escapeHtml(s.staff_category) : ''}</option>`).join('')}
          </select>
          <button type="submit" class="btn btn-outline-ink btn-sm">${c.assigned_staff_id ? 'Reassign' : 'Assign staff'}</button>
        </form>`;
    }

    let verifyBlock = '';
    let rejectBlock = '';
    if (c.status === 'Submitted') {
      verifyBlock = `<button type="button" class="btn btn-primary btn-sm mb-3" id="verify-btn">Verify complaint</button>`;
    }
    if (['Submitted', 'Verified'].includes(c.status)) {
      rejectBlock = `
        <form id="reject-form" class="mb-3" novalidate>
          <label for="reject_reason">Reject this complaint</label>
          <textarea class="form-control mb-2" id="reject_reason" rows="2" placeholder="Reason (shown to the resident)" required></textarea>
          <button type="submit" class="btn btn-danger-rust btn-sm">Reject</button>
        </form>`;
    }

    // Priority only matters while a complaint is still being worked —
    // changing it on a closed/rejected/confirmed ticket doesn't do anything
    // useful and would fire a "priority changed" notification for a ticket
    // that's already done.
    const priorityEditable = ['Submitted', 'Verified', 'Assigned', 'In Progress'].includes(c.status);
    const priorityBlock = priorityEditable ? `
      <form id="priority-form" novalidate>
        <label for="priority_select">Priority</label>
        <select class="form-select mb-2" id="priority_select">
          ${['Low', 'Medium', 'High', 'Emergency'].map((p) => `<option value="${p}" ${p === c.priority ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
        <button type="submit" class="btn btn-outline-ink btn-sm">Update priority</button>
      </form>` : '';

    area.innerHTML = `${verifyBlock}${assignBlock}${rejectBlock}${priorityEditable ? '<hr style="border-color:var(--line); margin:1rem 0;">' : ''}${priorityBlock}`;
    if (!verifyBlock && !assignBlock && !rejectBlock && !priorityBlock) {
      area.innerHTML = `<p class="skeleton-text">No actions available — this complaint is ${c.status.toLowerCase()}.</p>`;
    }

    if (document.getElementById('verify-btn')) {
      document.getElementById('verify-btn').addEventListener('click', async (e) => {
        e.target.disabled = true;
        try { await Api.verifyComplaint(id, {}); loadDetail(); }
        catch (err) { showFlash('flash', err.message); e.target.disabled = false; }
      });
    }
    if (document.getElementById('assign-form')) {
      document.getElementById('assign-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const staffId = Number(document.getElementById('staff_id').value);
        if (!staffId) return;
        try { await Api.assignComplaint(id, { staff_id: staffId }); loadDetail(); }
        catch (err) { showFlash('flash', err.message); }
      });
    }
    if (document.getElementById('reject-form')) {
      document.getElementById('reject-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const reason = document.getElementById('reject_reason').value.trim();
        if (!reason) return;
        try { await Api.rejectComplaint(id, { reason }); loadDetail(); }
        catch (err) { showFlash('flash', err.message); }
      });
    }
    if (document.getElementById('priority-form')) {
      document.getElementById('priority-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await Api.updatePriority(id, { priority: document.getElementById('priority_select').value });
          loadDetail();
        } catch (err) { showFlash('flash', err.message); }
      });
    }
  }

  async function loadDetail() {
    try {
      const c = await Api.getComplaint(id);
      currentComplaint = c;
      document.title = `${c.complaint_code} — Smart Apartment`;
      document.getElementById('complaint-title').textContent = c.title;
      document.getElementById('complaint-code').innerHTML = `<span class="mono">${escapeHtml(c.complaint_code)}</span>`;
      document.getElementById('header-tags').innerHTML = `
        <span class="tag ${priorityTagClass(c.priority)}">${c.priority}</span>
        <span class="tag ${statusTagClass(c.status)}">${c.status}</span>
      `;
      document.getElementById('detail-kv').innerHTML = `
        <dt>Category</dt><dd>${escapeHtml(c.category ? c.category.name : '—')}</dd>
        <dt>Unit</dt><dd>${escapeHtml(c.Apartment ? `${c.Apartment.block}-${c.Apartment.flat_number}` : '—')}</dd>
        <dt>Location</dt><dd>${escapeHtml(c.location || '—')}</dd>
        <dt>Description</dt><dd>${escapeHtml(c.description)}</dd>
        <dt>Reported by</dt><dd>${c.resident ? escapeHtml(c.resident.full_name) : '—'}</dd>
        <dt>Assigned to</dt><dd>${c.assignedStaff ? escapeHtml(c.assignedStaff.full_name) : 'Not yet assigned'}</dd>
        ${c.rating != null ? `<dt>Resident rating</dt><dd>${c.rating}/5${c.feedback ? ' — "' + escapeHtml(c.feedback) + '"' : ''}</dd>` : ''}
      `;
      renderEvidence('evidence-grid', c.evidence);
      await renderActionArea();

      const history = await Api.getHistory(id);
      renderTimeline('timeline', history);
    } catch (err) {
      showFlash('flash', err.message);
    }
  }
  loadDetail();

  document.getElementById('remark-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = document.getElementById('remark-text');
    if (!text.value.trim()) return;
    try {
      await Api.addRemark(id, { remarks: text.value.trim() });
      text.value = '';
      loadDetail();
    } catch (err) {
      showFlash('flash', err.message);
    }
  });
}

// --- Users management ---
if (document.getElementById('users-ledger')) {
  const ledger = document.getElementById('users-ledger');
  const roleFilter = document.getElementById('filter-role');
  const searchInput = document.getElementById('filter-search');
  const PAGE_SIZE = 20;
  let currentPage = 1;
  let searchTimer;
  let inFlightController = null;

  function statusBadge(status) {
    const cls = status === 'active' ? 'tag-status-resolved' : status === 'suspended' ? 'tag-priority-high' : 'tag-status-closed';
    return `<span class="tag ${cls}">${status}</span>`;
  }

  // Keyed by user_id so the edit/delete handlers can read full details
  // (role, staff_category) straight from the last render instead of an
  // extra round trip to the server.
  let usersById = {};

  async function loadUsers(page = currentPage) {
    currentPage = page;

    // A fast typist in the search box, or a quick filter change, can fire
    // several requests before the first one resolves — cancel the stale
    // one so its (now outdated) response can't overwrite a newer one.
    if (inFlightController) inFlightController.abort();
    inFlightController = new AbortController();
    const thisController = inFlightController;

    const params = new URLSearchParams();
    if (roleFilter.value) params.set('role', roleFilter.value);
    if (searchInput.value.trim()) params.set('search', searchInput.value.trim());
    params.set('page', String(page));
    params.set('limit', String(PAGE_SIZE));

    renderLedgerLoading('users-ledger');

    try {
      const { users, total } = await Api.listUsers(`?${params.toString()}`, thisController.signal);
      const head = ledger.querySelector('.head').outerHTML;
      ledger.innerHTML = head;
      if (!users.length) {
        ledger.insertAdjacentHTML('beforeend', '<div class="ledger-empty"><div class="title">No users match</div>Try a different search.</div>');
        renderPagination('pagination', { page, limit: PAGE_SIZE, total }, loadUsers);
        return;
      }
      usersById = {};
      users.forEach((u) => { usersById[u.user_id] = u; });

      const EDIT_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
      const DELETE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/></svg>';
      const APARTMENT_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-7h6v7"/></svg>';

      ledger.insertAdjacentHTML('beforeend', users.map((u) => {
        const isSelf = u.user_id === user.user_id;
        return `
        <div class="ledger-row" data-id="${u.user_id}">
          <div>${escapeHtml(u.full_name)}${isSelf ? ' <span class="tag tag-status-submitted">You</span>' : ''}</div>
          <div style="font-size:0.85rem;">${escapeHtml(u.email)}<br><span class="mono" style="font-size:0.78rem;color:var(--slate);">${escapeHtml(u.phone)}</span></div>
          <div>${u.role.replace('_', ' ')}</div>
          <div>${statusBadge(u.status)}</div>
          <div style="display:flex; gap:0.4rem; align-items:center;">
            ${isSelf ? '' : (u.status === 'active'
              ? `<button type="button" class="btn btn-outline-ink btn-sm status-btn" data-id="${u.user_id}" data-status="suspended">Suspend</button>`
              : `<button type="button" class="btn btn-outline-ink btn-sm status-btn" data-id="${u.user_id}" data-status="active">Activate</button>`)}
            ${u.role === 'resident' ? `<button type="button" class="btn btn-outline-ink btn-sm assign-apartment-btn" data-id="${u.user_id}" title="Assign apartment" aria-label="Assign apartment to ${escapeHtml(u.full_name)}">${APARTMENT_ICON}</button>` : ''}
            <button type="button" class="btn btn-outline-ink btn-sm edit-user-btn" data-id="${u.user_id}" title="Edit user" aria-label="Edit ${escapeHtml(u.full_name)}">${EDIT_ICON}</button>
            ${isSelf ? '' : `<button type="button" class="btn btn-outline-ink btn-sm delete-user-btn" data-id="${u.user_id}" title="Delete user" aria-label="Delete ${escapeHtml(u.full_name)}">${DELETE_ICON}</button>`}
          </div>
        </div>
      `;
      }).join(''));

      ledger.querySelectorAll('.status-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            await Api.updateUserStatus(btn.dataset.id, { status: btn.dataset.status });
            loadUsers();
          } catch (err) {
            showFlash('flash', err.message);
            btn.disabled = false;
          }
        });
      });

      ledger.querySelectorAll('.edit-user-btn').forEach((btn) => {
        btn.addEventListener('click', () => openEditModal(usersById[btn.dataset.id]));
      });
      ledger.querySelectorAll('.delete-user-btn').forEach((btn) => {
        btn.addEventListener('click', () => openDeleteModal(usersById[btn.dataset.id]));
      });
      ledger.querySelectorAll('.assign-apartment-btn').forEach((btn) => {
        btn.addEventListener('click', () => openAssignApartmentModal(usersById[btn.dataset.id]));
      });

      renderPagination('pagination', { page, limit: PAGE_SIZE, total }, loadUsers);
    } catch (err) {
      if (err.aborted) return;
      showFlash('flash', err.message);
    }
  }

  roleFilter.addEventListener('change', () => loadUsers(1));
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadUsers(1), 300);
  });
  loadUsers(1);

  document.getElementById('new_role').addEventListener('change', (e) => {
    document.getElementById('staff-category-field').style.display = e.target.value === 'maintenance_staff' ? 'block' : 'none';
  });

  document.getElementById('add-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('modal-flash');
    const newRole = document.getElementById('new_role').value;
    try {
      await Api.createUser({
        full_name: document.getElementById('new_full_name').value.trim(),
        email: document.getElementById('new_email').value.trim(),
        phone: document.getElementById('new_phone').value.trim(),
        password: document.getElementById('new_password').value,
        role: newRole,
        staff_category: document.getElementById('new_staff_category').value.trim() || undefined,
      });
      if (newRole === 'maintenance_staff') invalidateStaffCache();
      document.getElementById('add-user-form').reset();
      bootstrap.Modal.getInstance(document.getElementById('add-user-modal')).hide();
      loadUsers(1);
    } catch (err) {
      const detail = err.details && err.details.length ? ` (${err.details.map((d) => d.message).join(', ')})` : '';
      showFlash('modal-flash', err.message + detail);
    }
  });

  // --- Edit user ---
  function openEditModal(u) {
    if (!u) return;
    clearFlash('edit-modal-flash');
    document.getElementById('edit_user_id').value = u.user_id;
    document.getElementById('edit_full_name').value = u.full_name;
    document.getElementById('edit_email').value = u.email;
    document.getElementById('edit_phone').value = u.phone;
    document.getElementById('edit_role').value = u.role.replace('_', ' ');
    document.getElementById('edit-staff-category-field').style.display = u.role === 'maintenance_staff' ? 'block' : 'none';
    document.getElementById('edit_staff_category').value = u.staff_category || '';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('edit-user-modal')).show();
  }

  document.getElementById('edit-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('edit-modal-flash');
    const id = document.getElementById('edit_user_id').value;
    const editedUser = usersById[id];
    try {
      await Api.updateUser(id, {
        full_name: document.getElementById('edit_full_name').value.trim(),
        phone: document.getElementById('edit_phone').value.trim(),
        staff_category: document.getElementById('edit_staff_category').value.trim() || undefined,
      });
      if (editedUser && editedUser.role === 'maintenance_staff') invalidateStaffCache();
      bootstrap.Modal.getInstance(document.getElementById('edit-user-modal')).hide();
      loadUsers();
    } catch (err) {
      const detail = err.details && err.details.length ? ` (${err.details.map((d) => d.message).join(', ')})` : '';
      showFlash('edit-modal-flash', err.message + detail);
    }
  });

  // --- Delete user ---
  function openDeleteModal(u) {
    if (!u) return;
    clearFlash('delete-modal-flash');
    document.getElementById('delete-user-name').textContent = u.full_name;
    document.getElementById('confirm-delete-btn').dataset.id = u.user_id;
    bootstrap.Modal.getOrCreateInstance(document.getElementById('delete-user-modal')).show();
  }

  document.getElementById('confirm-delete-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const id = btn.dataset.id;
    const deletedUser = usersById[id];
    btn.disabled = true;
    try {
      await Api.deleteUser(id);
      if (deletedUser && deletedUser.role === 'maintenance_staff') invalidateStaffCache();
      bootstrap.Modal.getInstance(document.getElementById('delete-user-modal')).hide();
      loadUsers();
    } catch (err) {
      showFlash('delete-modal-flash', err.message);
    } finally {
      btn.disabled = false;
    }
  });

  // --- Assign apartment ---
  async function openAssignApartmentModal(u) {
    if (!u) return;
    clearFlash('assign-modal-flash');
    document.getElementById('assign_user_id').value = u.user_id;
    document.getElementById('assign-user-name').textContent = u.full_name;
    const select = document.getElementById('assign_apartment_id');
    select.innerHTML = '<option value="">Loading…</option>';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('assign-apartment-modal')).show();

    try {
      const apartments = await Api.listApartments();
      if (!apartments.length) {
        select.innerHTML = '<option value="">No apartments yet — add one first</option>';
        return;
      }
      select.innerHTML = apartments.map((a) => {
        const occupant = (a.ResidentApartments || [])[0];
        const label = occupant
          ? `${escapeHtml(a.block)}-${escapeHtml(a.flat_number)} — occupied by ${escapeHtml(occupant.User.full_name)}`
          : `${escapeHtml(a.block)}-${escapeHtml(a.flat_number)} (vacant)`;
        return `<option value="${a.apartment_id}">${label}</option>`;
      }).join('');
    } catch (err) {
      select.innerHTML = '<option value="">Couldn\'t load apartments</option>';
      showFlash('assign-modal-flash', err.message);
    }
  }

  document.getElementById('assign-apartment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('assign-modal-flash');
    const userId = document.getElementById('assign_user_id').value;
    const apartmentId = Number(document.getElementById('assign_apartment_id').value);
    if (!apartmentId) {
      showFlash('assign-modal-flash', 'Choose an apartment first.');
      return;
    }
    try {
      await Api.assignApartment(userId, { apartment_id: apartmentId });
      bootstrap.Modal.getInstance(document.getElementById('assign-apartment-modal')).hide();
      loadUsers();
    } catch (err) {
      showFlash('assign-modal-flash', err.message);
    }
  });
}

// --- Apartments ---
if (document.getElementById('apartments-ledger')) {
  const ledger = document.getElementById('apartments-ledger');

  async function loadApartments() {
    renderLedgerLoading('apartments-ledger');
    try {
      const apartments = await Api.listApartments();
      const head = ledger.querySelector('.head').outerHTML;
      ledger.innerHTML = head;
      if (!apartments.length) {
        ledger.insertAdjacentHTML('beforeend', '<div class="ledger-empty"><div class="title">No apartments yet</div>Add one so residents can be assigned before filing complaints.</div>');
        return;
      }
      ledger.insertAdjacentHTML('beforeend', apartments.map((a) => {
        const occupant = (a.ResidentApartments || [])[0];
        const statusCls = occupant ? 'tag-status-assigned' : 'tag-status-submitted';
        const statusLabel = occupant ? 'Occupied' : 'Vacant';
        return `
          <div class="ledger-row">
            <div>${escapeHtml(a.block)}</div>
            <div>${escapeHtml(a.flat_number)}</div>
            <div><span class="tag ${statusCls}">${statusLabel}</span></div>
            <div>${occupant ? `${escapeHtml(occupant.User.full_name)} <span class="mono" style="font-size:0.78rem;color:var(--slate);">${escapeHtml(occupant.User.email)}</span>` : '—'}</div>
          </div>
        `;
      }).join(''));
    } catch (err) {
      showFlash('flash', err.message);
    }
  }
  loadApartments();

  document.getElementById('add-apartment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('modal-flash');
    try {
      await Api.createApartment({
        block: document.getElementById('new_block').value.trim(),
        flat_number: document.getElementById('new_flat_number').value.trim(),
        floor: document.getElementById('new_floor').value.trim() || undefined,
      });
      document.getElementById('add-apartment-form').reset();
      bootstrap.Modal.getInstance(document.getElementById('add-apartment-modal')).hide();
      loadApartments();
    } catch (err) {
      const detail = err.details && err.details.length ? ` (${err.details.map((d) => d.message).join(', ')})` : '';
      showFlash('modal-flash', err.message + detail);
    }
  });
}

// --- Announcements ---
if (document.getElementById('announcement-form')) {
  const AUDIENCE_LABEL = { all: 'Everyone', resident: 'Residents', maintenance_staff: 'Maintenance staff' };

  async function loadAnnouncements() {
    const list = document.getElementById('announcements-list');
    try {
      const announcements = await Api.listAnnouncements();
      if (!announcements.length) {
        list.innerHTML = '<p class="skeleton-text">No announcements sent yet.</p>';
        return;
      }
      list.innerHTML = announcements.map((a) => `
        <div class="panel" style="margin-bottom:0.75rem;">
          <div style="display:flex; justify-content:space-between; align-items:baseline; gap:1rem;">
            <h3 style="font-size:0.98rem; margin:0;">${escapeHtml(a.title)}</h3>
            <span class="tag tag-status-assigned">${AUDIENCE_LABEL[a.audience] || a.audience}</span>
          </div>
          <p style="color:var(--text-soft); font-size:0.88rem; margin:0.5rem 0;">${escapeHtml(a.message)}</p>
          <span class="timestamp">${formatDate(a.created_at)}${a.admin ? ' · ' + escapeHtml(a.admin.full_name) : ''}</span>
        </div>
      `).join('');
    } catch (err) {
      list.innerHTML = `<p class="skeleton-text">${escapeHtml(err.message)}</p>`;
    }
  }
  loadAnnouncements();

  document.getElementById('announcement-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('flash');
    const btn = document.getElementById('ann-submit-btn');
    btn.disabled = true;
    try {
      await Api.createAnnouncement({
        title: document.getElementById('ann_title').value.trim(),
        message: document.getElementById('ann_message').value.trim(),
        audience: document.getElementById('ann_audience').value,
      });
      document.getElementById('announcement-form').reset();
      showFlash('flash', 'Announcement sent.', 'success');
      loadAnnouncements();
    } catch (err) {
      const detail = err.details && err.details.length ? ` (${err.details.map((d) => d.message).join(', ')})` : '';
      showFlash('flash', err.message + detail);
    } finally {
      btn.disabled = false;
    }
  });
}

// --- Reports ---
if (document.getElementById('report-strip')) {
  (async () => {
    try {
      const s = await Api.getReports();
      document.getElementById('report-strip').innerHTML = [
        [s.total, 'Total'], [s.pending, 'Pending'], [s.inProgress, 'In progress'],
        [s.resolved, 'Resolved'], [s.closed, 'Closed'],
      ].map(([n, l]) => `<div class="stat-cell"><span class="stat-number">${n}</span><div class="stat-label">${l}</div></div>`).join('');

      document.getElementById('priority-kv').innerHTML = `
        <dt>High priority</dt><dd>${s.highPriority}</dd>
        <dt>Emergency</dt><dd>${s.emergency}</dd>
      `;
    } catch (err) {
      showFlash('flash', err.message);
    }

    try {
      const logs = await Api.getAuditLogs();
      const el = document.getElementById('audit-list');
      if (!logs.length) {
        el.innerHTML = '<p class="skeleton-text">No admin actions logged yet.</p>';
      } else {
        el.innerHTML = `<ul class="timeline">${logs.slice(0, 12).map((l) => `
          <li>
            <div class="step-status">${escapeHtml(l.action.replace(/_/g, ' '))}</div>
            <div class="step-meta">${formatDate(l.created_at)}${l.admin ? ' · ' + escapeHtml(l.admin.full_name) : ''}</div>
            ${l.details ? `<div class="step-remarks">${escapeHtml(l.details)}</div>` : ''}
          </li>
        `).join('')}</ul>`;
      }
    } catch (err) {
      document.getElementById('audit-list').innerHTML = `<p class="skeleton-text">${escapeHtml(err.message)}</p>`;
    }
  })();
}
