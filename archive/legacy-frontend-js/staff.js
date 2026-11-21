/* =====================================================================
   Logic for every /staff/*.html page.
   ===================================================================== */

const user = requireRole('maintenance_staff');
if (user) renderSidebar(user, window.location.pathname.replace(/^\/?/, '/'));

// --- Notifications (full "view all" page) ---
if (document.getElementById('notifications-list')) {
  initNotificationsPage(user);
}

function renderComplaintRow(c, cols, basePath) {
  const cells = {
    ticket: `<span class="mono">${escapeHtml(c.complaint_code)}</span>`,
    title: escapeHtml(c.title),
    unit: escapeHtml(c.Apartment ? `${c.Apartment.block}-${c.Apartment.flat_number}` : '—'),
    priority: `<span class="tag ${priorityTagClass(c.priority)}">${c.priority}</span>`,
    status: `<span class="tag ${statusTagClass(c.status)}">${c.status}</span>`,
    assigned: `<span class="timestamp">${formatDate(c.assigned_at)}</span>`,
  };
  return `<div class="ledger-row link" data-id="${c.complaint_id}">${cols.map((k) => `<div>${cells[k]}</div>`).join('')}</div>`;
}

function attachRowNav(container) {
  container.querySelectorAll('.ledger-row.link').forEach((row) => {
    row.addEventListener('click', () => {
      window.location.href = `/staff/complaint-detail.html?id=${row.dataset.id}`;
    });
  });
}

// --- Dashboard ---
if (document.getElementById('stat-strip') && document.getElementById('recent-ledger')) {
  (async () => {
    document.getElementById('welcome-text').textContent = `Signed in as ${user.full_name}`;
    renderLedgerLoading('recent-ledger');
    try {
      const stats = await Api.staffDashboard();
      const strip = document.getElementById('stat-strip');
      strip.innerHTML = [
        [stats.total, 'Assigned to me'],
        [stats.pending, 'Awaiting acceptance'],
        [stats.inProgress, 'In progress'],
        [stats.resolved, 'Resolved'],
      ].map(([n, label]) => `<div class="stat-cell"><span class="stat-number">${n}</span><div class="stat-label">${label}</div></div>`).join('');

      if (stats.emergency > 0) {
        document.getElementById('emergency-banner').innerHTML = `
          <div class="emergency-banner">
            <span>${stats.emergency} emergency ${stats.emergency === 1 ? 'ticket needs' : 'tickets need'} attention</span>
          </div>`;
      }

      const { complaints } = await Api.staffComplaints('?limit=5&sort=priority');
      const cols = ['ticket', 'title', 'unit', 'priority', 'status'];
      const ledger = document.getElementById('recent-ledger');
      const head = ledger.querySelector('.head').outerHTML;
      ledger.innerHTML = head;
      if (!complaints.length) {
        ledger.insertAdjacentHTML('beforeend', '<div class="ledger-empty"><div class="title">Nothing assigned yet</div>New tickets will show up here.</div>');
      } else {
        ledger.insertAdjacentHTML('beforeend', complaints.map((c) => renderComplaintRow(c, cols)).join(''));
        attachRowNav(ledger);
      }
    } catch (err) {
      showFlash('flash', err.message);
    }
  })();
}

// --- Assigned complaints list ---
if (document.getElementById('complaints-ledger')) {
  const ledger = document.getElementById('complaints-ledger');
  const statusFilter = document.getElementById('filter-status');
  const sortFilter = document.getElementById('filter-sort');
  const PAGE_SIZE = 10;
  let currentPage = 1;
  let inFlightController = null;

  async function loadComplaints(page = currentPage) {
    currentPage = page;

    if (inFlightController) inFlightController.abort();
    inFlightController = new AbortController();
    const thisController = inFlightController;

    const params = new URLSearchParams();
    if (statusFilter.value) params.set('status', statusFilter.value);
    params.set('sort', sortFilter.value);
    params.set('page', String(page));
    params.set('limit', String(PAGE_SIZE));

    renderLedgerLoading('complaints-ledger');

    try {
      const { complaints, total } = await Api.staffComplaints(`?${params.toString()}`, thisController.signal);
      const cols = ['ticket', 'title', 'unit', 'priority', 'status', 'assigned'];
      const head = ledger.querySelector('.head').outerHTML;
      ledger.innerHTML = head;
      if (!complaints.length) {
        ledger.insertAdjacentHTML('beforeend', '<div class="ledger-empty"><div class="title">Nothing matches those filters</div>Try a different status.</div>');
      } else {
        ledger.insertAdjacentHTML('beforeend', complaints.map((c) => renderComplaintRow(c, cols)).join(''));
        attachRowNav(ledger);
      }
      renderPagination('pagination', { page, limit: PAGE_SIZE, total }, loadComplaints);
    } catch (err) {
      if (err.aborted) return;
      showFlash('flash', err.message);
    }
  }

  statusFilter.addEventListener('change', () => loadComplaints(1));
  sortFilter.addEventListener('change', () => loadComplaints(1));
  loadComplaints();
}

// --- Complaint detail ---
if (document.getElementById('complaint-title')) {
  const id = new URLSearchParams(window.location.search).get('id');
  let currentComplaint = null;

  function renderActionArea() {
    const area = document.getElementById('action-area');
    if (!currentComplaint) return;

    if (currentComplaint.status === 'Assigned') {
      area.innerHTML = `<button type="button" class="btn btn-primary btn-sm" id="accept-btn">Accept and start work</button>`;
      document.getElementById('accept-btn').addEventListener('click', async (e) => {
        e.target.disabled = true;
        try {
          await Api.staffAccept(id);
          loadDetail();
        } catch (err) {
          showFlash('flash', err.message);
          e.target.disabled = false;
        }
      });
    } else if (currentComplaint.status === 'In Progress') {
      area.innerHTML = `
        <form id="resolve-form" novalidate>
          <label for="resolution_description">Resolution description</label>
          <textarea class="form-control mb-2" id="resolution_description" rows="3" required placeholder="What was done to fix this"></textarea>
          <button type="submit" class="btn btn-primary btn-sm">Mark resolved</button>
        </form>`;
      document.getElementById('resolve-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const desc = document.getElementById('resolution_description').value.trim();
        if (!desc) return;
        try {
          await Api.staffResolve(id, { resolution_description: desc });
          loadDetail();
        } catch (err) {
          showFlash('flash', err.message);
        }
      });
    } else {
      area.innerHTML = `<p class="skeleton-text">No action needed — this ticket is ${currentComplaint.status.toLowerCase()}.</p>`;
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
        <dt>Reported by</dt><dd>${c.resident ? escapeHtml(c.resident.full_name) + (c.resident.phone ? ' · ' + escapeHtml(c.resident.phone) : '') : '—'}</dd>
        ${c.rating != null ? `<dt>Resident rating</dt><dd>${c.rating}/5${c.feedback ? ' — "' + escapeHtml(c.feedback) + '"' : ''}</dd>` : ''}
      `;
      renderEvidence('evidence-grid', c.evidence);
      renderActionArea();

      const history = await Api.getHistory(id);
      renderTimeline('timeline', history);
    } catch (err) {
      showFlash('flash', err.message);
    }
  }
  loadDetail();

  document.getElementById('upload-evidence-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fileInput = document.getElementById('evidence-file');
    if (!fileInput.files.length) return;
    const formData = new FormData();
    formData.append('file', fileInput.files[0]);
    formData.append('stage', 'repair');
    try {
      await Api.uploadEvidence(id, formData);
      fileInput.value = '';
      loadDetail();
    } catch (err) {
      showFlash('flash', err.message);
    }
  });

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
