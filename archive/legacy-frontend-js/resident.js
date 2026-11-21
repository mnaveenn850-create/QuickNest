/* =====================================================================
   Logic for every /resident/*.html page. Each block below only runs
   if the matching element exists on the current page.
   ===================================================================== */

const user = requireRole('resident');
if (user) renderSidebar(user, window.location.pathname.replace(/^\/?/, '/'));

// --- Notifications (full "view all" page) ---
if (document.getElementById('notifications-list')) {
  initNotificationsPage(user);
}

const CATEGORY_FALLBACK = [
  { category_id: 1, name: 'Plumbing & Water' },
  { category_id: 2, name: 'Electrical' },
  { category_id: 3, name: 'Lift/Elevator' },
  { category_id: 4, name: 'Cleaning' },
  { category_id: 5, name: 'Security' },
  { category_id: 6, name: 'Parking' },
  { category_id: 7, name: 'Maintenance' },
  { category_id: 8, name: 'Other' },
];

function renderComplaintRow(c, cols) {
  const cells = {
    ticket: `<span class="mono">${escapeHtml(c.complaint_code)}</span>`,
    title: escapeHtml(c.title),
    category: escapeHtml(c.category ? c.category.name : '—'),
    priority: `<span class="tag ${priorityTagClass(c.priority)}">${c.priority}</span>`,
    status: `<span class="tag ${statusTagClass(c.status)}">${c.status}</span>`,
    filed: `<span class="timestamp">${formatDate(c.created_at)}</span>`,
  };
  return `<div class="ledger-row link" data-id="${c.complaint_id}">${cols.map((k) => `<div>${cells[k]}</div>`).join('')}</div>`;
}

function attachRowNav(container) {
  container.querySelectorAll('.ledger-row.link').forEach((row) => {
    row.addEventListener('click', () => {
      window.location.href = `/resident/complaint-detail.html?id=${row.dataset.id}`;
    });
  });
}

// --- Dashboard ---
if (document.getElementById('stat-strip') && document.getElementById('recent-ledger')) {
  (async () => {
    document.getElementById('welcome-text').textContent = `Signed in as ${user.full_name}`;
    renderLedgerLoading('recent-ledger');
    try {
      const { complaints, total } = await Api.listComplaints('?limit=5&sort=newest');

      const pending = complaints.filter((c) => ['Submitted', 'Verified', 'Assigned'].includes(c.status)).length;
      const inProgress = complaints.filter((c) => c.status === 'In Progress').length;
      const resolved = complaints.filter((c) => ['Resolved', 'Resident Confirmed', 'Closed'].includes(c.status)).length;

      const strip = document.getElementById('stat-strip');
      strip.innerHTML = [
        [total, 'Total'],
        [pending, 'Pending'],
        [inProgress, 'In progress'],
        [resolved, 'Resolved'],
      ].map(([n, label]) => `<div class="stat-cell"><span class="stat-number">${n}</span><div class="stat-label">${label}</div></div>`).join('');

      const cols = ['ticket', 'title', 'category', 'priority', 'status'];
      const ledger = document.getElementById('recent-ledger');
      const head = ledger.querySelector('.head').outerHTML;
      ledger.innerHTML = head;
      if (!complaints.length) {
        ledger.insertAdjacentHTML('beforeend', '<div class="ledger-empty"><div class="title">No complaints yet</div>Submit one and it will show up here.</div>');
      } else {
        ledger.insertAdjacentHTML('beforeend', complaints.map((c) => renderComplaintRow(c, cols)).join(''));
        attachRowNav(ledger);
      }
    } catch (err) {
      showFlash('flash', err.message);
    }
  })();
}

// --- Complaints list ---
if (document.getElementById('complaints-ledger')) {
  const ledger = document.getElementById('complaints-ledger');
  const statusFilter = document.getElementById('filter-status');
  const sortFilter = document.getElementById('filter-sort');
  const PAGE_SIZE = 10;
  let currentPage = 1;
  let inFlightController = null;

  async function loadComplaints(page = currentPage) {
    currentPage = page;

    // Cancel any request still in flight from a previous filter/page
    // change, so a slower earlier response can't land after a newer one
    // and overwrite it with stale data.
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
      const { complaints, total } = await Api.listComplaints(`?${params.toString()}`, thisController.signal);
      const cols = ['ticket', 'title', 'category', 'priority', 'status', 'filed'];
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
      if (err.aborted) return; // superseded by a newer request — ignore
      showFlash('flash', err.message);
    }
  }

  statusFilter.addEventListener('change', () => loadComplaints(1));
  sortFilter.addEventListener('change', () => loadComplaints(1));
  loadComplaints(1);
}

// --- New complaint ---
const newComplaintForm = document.getElementById('new-complaint-form');
if (newComplaintForm) {
  const MAX_FILE_MB = 20;
  const MAX_FILES = 10;
  const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'];

  const categoryGrid = document.getElementById('category-grid');
  const categoryHiddenInput = document.getElementById('category_id');
  const otherWrap = document.getElementById('other-category-wrap');
  const otherInput = document.getElementById('problem_other');
  const descriptionInput = document.getElementById('description');
  const descriptionCounter = document.getElementById('description-counter');
  const dropzone = document.getElementById('dropzone');
  const evidenceInput = document.getElementById('evidence-input');
  const evidenceError = document.getElementById('evidence-error');
  const previewGrid = document.getElementById('evidence-preview-grid');
  const submitBtn = document.getElementById('submit-btn');
  const noApartmentWarning = document.getElementById('no-apartment-warning');

  let categories = [];
  let selectedCategory = null;
  let evidenceFiles = []; // { id, file, previewUrl, kind, status, progress, errorMsg }
  let residentReady = false;
  let fileSeq = 0;

  const CATEGORY_ICONS = [
    { test: /water|plumb/i, svg: '<path d="M12 2s6 7.2 6 11a6 6 0 1 1-12 0c0-3.8 6-11 6-11Z"/>' },
    { test: /electric/i, svg: '<path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z"/>' },
    { test: /lift|elevator/i, svg: '<path d="M12 21V3"/><path d="M8 7 12 3l4 4"/><path d="M8 17l4 4 4-4"/>' },
    { test: /clean/i, svg: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>' },
    { test: /secur/i, svg: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z"/>' },
    { test: /park/i, svg: '<path d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11"/><rect x="3" y="11" width="18" height="6" rx="2"/><circle cx="7.5" cy="17" r="1.5"/><circle cx="16.5" cy="17" r="1.5"/>' },
    { test: /other/i, svg: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>' },
  ];
  const DEFAULT_ICON = '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.8 2.8-2-2 2.8-2.8Z"/>';
  function iconForCategory(name) {
    const match = CATEGORY_ICONS.find((c) => c.test.test(name));
    return match ? match.svg : DEFAULT_ICON;
  }

  function isOtherCategory(cat) {
    return !!cat && /^other$/i.test(cat.name.trim());
  }

  function updateSubmitEnabled() {
    submitBtn.disabled = !residentReady;
  }

  // --- Resident information — read-only, from the authenticated account ---
  (async () => {
    try {
      const profile = await Api.getProfile();
      document.getElementById('info-name').textContent = profile.full_name;
      if (profile.apartment) {
        document.getElementById('info-flat').textContent = profile.apartment.flat_number;
        document.getElementById('info-block').textContent = profile.apartment.block;
        residentReady = true;
      } else {
        document.getElementById('info-flat').textContent = '—';
        document.getElementById('info-block').textContent = '—';
        noApartmentWarning.hidden = false;
        noApartmentWarning.innerHTML = '<div class="flash flash-error" style="margin:0.75rem 0 0;">No apartment is linked to your account yet. Contact the admin office before submitting a complaint.</div>';
      }
    } catch (err) {
      showFlash('flash', err.message);
    }
    updateSubmitEnabled();
  })();

  // --- Categories — fetched live so this list never drifts from the database ---
  (async () => {
    try {
      categories = await Api.getCategories();
      if (!categories.length) throw new Error('empty');
    } catch (err) {
      categories = CATEGORY_FALLBACK;
    }
    renderCategories();
  })();

  function renderCategories() {
    categoryGrid.innerHTML = categories.map((c) => `
      <button type="button" class="category-card" data-id="${c.category_id}" aria-pressed="false">
        <span class="cat-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${iconForCategory(c.name)}</svg></span>
        <span class="cat-name">${escapeHtml(c.name)}</span>
      </button>
    `).join('');

    categoryGrid.querySelectorAll('.category-card').forEach((card) => {
      card.addEventListener('click', () => {
        const cat = categories.find((c) => String(c.category_id) === card.dataset.id);
        selectCategory(cat);
      });
    });
  }

  function selectCategory(cat) {
    selectedCategory = cat;
    categoryHiddenInput.value = cat.category_id;
    categoryGrid.querySelectorAll('.category-card').forEach((card) => {
      const isSelected = String(cat.category_id) === card.dataset.id;
      card.classList.toggle('is-selected', isSelected);
      card.setAttribute('aria-pressed', String(isSelected));
    });
    otherWrap.hidden = !isOtherCategory(cat);
    if (!otherWrap.hidden) otherInput.focus();
  }

  // --- Description counter ---
  descriptionInput.addEventListener('input', () => {
    descriptionCounter.textContent = `${descriptionInput.value.length} / 2000`;
  });

  // --- Evidence: dropzone, click-to-browse, drag & drop, camera capture ---
  dropzone.addEventListener('click', () => evidenceInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); evidenceInput.click(); }
  });
  ['dragenter', 'dragover'].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add('is-dragover'); });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove('is-dragover'); });
  });
  dropzone.addEventListener('drop', (e) => {
    if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
  });
  evidenceInput.addEventListener('change', () => {
    addFiles(evidenceInput.files);
    evidenceInput.value = '';
  });

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function addFiles(fileList) {
    const errors = [];
    Array.from(fileList).forEach((file) => {
      if (evidenceFiles.length >= MAX_FILES) {
        errors.push(`Only up to ${MAX_FILES} files are allowed.`);
        return;
      }
      if (!ALLOWED_TYPES.includes(file.type)) {
        errors.push(`${file.name}: unsupported file type. Use JPG, PNG, WEBP, MP4, or MOV.`);
        return;
      }
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        errors.push(`${file.name}: file is larger than ${MAX_FILE_MB}MB.`);
        return;
      }
      evidenceFiles.push({
        id: ++fileSeq,
        file,
        previewUrl: URL.createObjectURL(file),
        kind: file.type.startsWith('image/') ? 'image' : 'video',
        status: 'pending',
        progress: 0,
        errorMsg: '',
      });
    });
    evidenceError.innerHTML = errors.length
      ? `<div class="flash flash-error" style="margin-top:0.75rem;">${errors.map(escapeHtml).join('<br>')}</div>`
      : '';
    renderEvidencePreviews();
  }

  function removeFile(id) {
    const item = evidenceFiles.find((f) => f.id === id);
    if (item) URL.revokeObjectURL(item.previewUrl);
    evidenceFiles = evidenceFiles.filter((f) => f.id !== id);
    renderEvidencePreviews();
  }

  function renderEvidencePreviews() {
    if (!evidenceFiles.length) {
      previewGrid.innerHTML = '';
      return;
    }
    previewGrid.innerHTML = evidenceFiles.map((item) => `
      <div class="evidence-preview-item ${item.status === 'error' ? 'is-error' : ''}" data-id="${item.id}">
        <button type="button" class="remove-btn" data-remove="${item.id}" aria-label="Remove file">&times;</button>
        <div class="thumb">
          ${item.kind === 'image'
            ? `<img src="${item.previewUrl}" alt="${escapeHtml(item.file.name)}">`
            : `<video src="${item.previewUrl}" muted preload="metadata"></video>`}
        </div>
        <div class="meta">
          <div class="file-name" title="${escapeHtml(item.file.name)}">${escapeHtml(item.file.name)}</div>
          <div class="file-size">${formatBytes(item.file.size)}</div>
        </div>
        <div class="upload-progress" hidden><div class="upload-progress-bar" style="width:${item.progress}%;"></div></div>
        <div class="upload-status"></div>
      </div>
    `).join('');

    previewGrid.querySelectorAll('[data-remove]').forEach((btn) => {
      btn.addEventListener('click', () => removeFile(Number(btn.dataset.remove)));
    });
  }

  // --- Validation + confirm step ---
  function validate() {
    const errors = [];
    if (!residentReady) errors.push('No apartment is linked to your account — contact the admin office.');
    if (!selectedCategory) errors.push('Choose a problem category.');
    if (isOtherCategory(selectedCategory) && !otherInput.value.trim()) errors.push('Specify the problem for "Other".');
    if (!descriptionInput.value.trim()) errors.push('Describe the problem.');
    return errors;
  }

  newComplaintForm.addEventListener('submit', (e) => {
    e.preventDefault();
    clearFlash('flash');
    const errors = validate();
    if (errors.length) {
      showFlash('flash', errors.join(' '));
      return;
    }

    const otherText = isOtherCategory(selectedCategory) ? otherInput.value.trim() : '';
    document.getElementById('confirm-summary').innerHTML = `
      <dt>Category</dt><dd>${escapeHtml(selectedCategory.name)}${otherText ? ` — ${escapeHtml(otherText)}` : ''}</dd>
      <dt>Priority</dt><dd>${escapeHtml(document.getElementById('priority').value)}</dd>
      <dt>Location</dt><dd>${escapeHtml(document.getElementById('location').value.trim() || '—')}</dd>
      <dt>Description</dt><dd>${escapeHtml(descriptionInput.value.trim())}</dd>
      <dt>Evidence</dt><dd>${evidenceFiles.length ? `${evidenceFiles.length} file(s) attached` : 'None attached'}</dd>
    `;
    bootstrap.Modal.getOrCreateInstance(document.getElementById('confirm-modal')).show();
  });

  // --- Evidence upload with progress. Reuses the existing single-file
  // POST /complaints/:id/evidence endpoint (same one the complaint-detail
  // page calls via Api.uploadEvidence) but through XHR instead of fetch,
  // since fetch can't reliably report upload progress across browsers. ---
  function uploadFileWithProgress(complaintId, item) {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${window.API_BASE_URL || 'http://localhost:5000/api'}/complaints/${complaintId}/evidence`);
      const token = Session.token();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) {
          item.progress = Math.round((e.loaded / e.total) * 100);
          updateItemUi(item);
        }
      });
      xhr.addEventListener('load', () => {
        let payload = null;
        try { payload = JSON.parse(xhr.responseText); } catch (err) { /* non-JSON */ }
        if (xhr.status >= 200 && xhr.status < 300 && payload && payload.success !== false) {
          item.status = 'done';
          item.progress = 100;
        } else {
          item.status = 'error';
          item.errorMsg = (payload && payload.message) || `Upload failed (${xhr.status})`;
        }
        updateItemUi(item);
        resolve();
      });
      xhr.addEventListener('error', () => {
        item.status = 'error';
        item.errorMsg = 'Network error while uploading';
        updateItemUi(item);
        resolve();
      });
      const formData = new FormData();
      formData.append('file', item.file);
      formData.append('stage', 'issue');
      item.status = 'uploading';
      updateItemUi(item);
      xhr.send(formData);
    });
  }

  function updateItemUi(item) {
    const el = previewGrid.querySelector(`.evidence-preview-item[data-id="${item.id}"]`);
    if (!el) return;
    el.classList.toggle('is-error', item.status === 'error');
    const bar = el.querySelector('.upload-progress');
    const barFill = el.querySelector('.upload-progress-bar');
    const status = el.querySelector('.upload-status');
    if (item.status === 'uploading' || item.status === 'done') {
      bar.hidden = false;
      barFill.style.width = `${item.progress}%`;
    }
    status.textContent = item.status === 'uploading' ? `Uploading… ${item.progress}%`
      : item.status === 'done' ? 'Uploaded'
      : item.status === 'error' ? item.errorMsg
      : '';
  }

  document.getElementById('confirm-submit-btn').addEventListener('click', async () => {
    const confirmBtn = document.getElementById('confirm-submit-btn');
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Submitting…';
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting…';

    const otherText = isOtherCategory(selectedCategory) ? otherInput.value.trim() : '';
    // No manual "title" field in this flow — derive one from the category
    // (plus the free-text detail for "Other") so the required DB column is
    // always populated without asking the resident to restate their problem.
    const title = (isOtherCategory(selectedCategory) && otherText ? `Other — ${otherText}` : selectedCategory.name).slice(0, 150);

    try {
      const complaint = await Api.createComplaint({
        title,
        category_id: Number(selectedCategory.category_id),
        problem_other: otherText || undefined,
        priority: document.getElementById('priority').value,
        location: document.getElementById('location').value.trim() || undefined,
        description: descriptionInput.value.trim(),
      });

      bootstrap.Modal.getInstance(document.getElementById('confirm-modal')).hide();

      let uploaded = 0;
      for (const item of evidenceFiles) {
        await uploadFileWithProgress(complaint.complaint_id, item);
        if (item.status === 'done') uploaded += 1;
      }

      showSuccess(complaint, uploaded, evidenceFiles.length);
    } catch (err) {
      bootstrap.Modal.getInstance(document.getElementById('confirm-modal')).hide();
      const detail = err.details && err.details.length ? ` (${err.details.map((d) => d.message).join(', ')})` : '';
      showFlash('flash', err.message + detail);
      submitBtn.disabled = false;
      submitBtn.textContent = 'Review & submit complaint';
    } finally {
      confirmBtn.disabled = false;
      confirmBtn.textContent = 'Confirm & submit';
    }
  });

  function showSuccess(complaint, uploaded, total) {
    document.getElementById('new-complaint-view').hidden = true;
    document.getElementById('success-view').hidden = false;
    document.getElementById('success-code').textContent = complaint.complaint_code;
    document.getElementById('evidence-upload-summary').textContent = total
      ? `${uploaded} of ${total} evidence file(s) uploaded successfully.${uploaded < total ? ' You can add the rest from the complaint page.' : ''}`
      : '';

    document.getElementById('view-complaint-btn').addEventListener('click', () => {
      window.location.href = `/resident/complaint-detail.html?id=${complaint.complaint_id}`;
    });
    document.getElementById('track-complaint-btn').addEventListener('click', () => {
      window.location.href = `/resident/complaint-detail.html?id=${complaint.complaint_id}`;
    });
    document.getElementById('back-dashboard-btn').addEventListener('click', () => {
      window.location.href = '/resident/dashboard.html';
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// --- Complaint detail ---
if (document.getElementById('complaint-title')) {
  const id = new URLSearchParams(window.location.search).get('id');

  async function loadDetail() {
    try {
      const c = await Api.getComplaint(id);
      document.title = `${c.complaint_code} — Smart Apartment`;
      document.getElementById('complaint-title').textContent = c.title;
      document.getElementById('complaint-code').innerHTML = `<span class="mono">${escapeHtml(c.complaint_code)}</span>`;
      document.getElementById('header-tags').innerHTML = `
        <span class="tag ${priorityTagClass(c.priority)}">${c.priority}</span>
        <span class="tag ${statusTagClass(c.status)}">${c.status}</span>
      `;
      document.getElementById('detail-kv').innerHTML = `
        <dt>Category</dt><dd>${escapeHtml(c.category ? c.category.name : '—')}</dd>
        <dt>Location</dt><dd>${escapeHtml(c.location || '—')}</dd>
        <dt>Description</dt><dd>${escapeHtml(c.description)}</dd>
        <dt>Filed</dt><dd>${formatDate(c.created_at)}</dd>
        <dt>Assigned to</dt><dd>${c.assignedStaff ? escapeHtml(c.assignedStaff.full_name) : 'Not yet assigned'}</dd>
      `;
      renderEvidence('evidence-grid', c.evidence);

      const actionArea = document.getElementById('action-area');
      if (actionArea) {
        if (c.status === 'Resolved') {
          actionArea.innerHTML = `
            <div class="mt-3">
              <p class="form-text" style="margin-bottom:0.5rem;">Staff marked this resolved. Confirm once you've checked the fix.</p>
              <button type="button" class="btn btn-primary btn-sm" id="confirm-btn">Confirm the fix</button>
              <button type="button" class="btn btn-outline-ink btn-sm" id="show-reopen-btn">Not actually fixed?</button>
              <form id="reopen-form" class="mt-2" novalidate hidden>
                <label for="reopen_reason">Tell us what's still wrong</label>
                <textarea class="form-control mb-2" id="reopen_reason" rows="2" required></textarea>
                <button type="submit" class="btn btn-danger-rust btn-sm">Reopen complaint</button>
              </form>
            </div>`;
          document.getElementById('confirm-btn').addEventListener('click', async (e) => {
            e.target.disabled = true;
            try {
              await Api.confirmComplaint(id);
              loadDetail();
            } catch (err) {
              showFlash('flash', err.message);
              e.target.disabled = false;
            }
          });
          document.getElementById('show-reopen-btn').addEventListener('click', (e) => {
            document.getElementById('reopen-form').hidden = false;
            e.target.hidden = true;
          });
          document.getElementById('reopen-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const reason = document.getElementById('reopen_reason').value.trim();
            if (!reason) return;
            try {
              await Api.reopenComplaint(id, { reason });
              loadDetail();
            } catch (err) {
              showFlash('flash', err.message);
            }
          });
        } else if (['Resident Confirmed', 'Closed'].includes(c.status) && c.rating == null) {
          actionArea.innerHTML = `
            <form id="rate-form" class="mt-3" novalidate>
              <label for="rate_value">Rate how this was handled</label>
              <select class="form-select mb-2" id="rate_value" required>
                <option value="">Choose a rating…</option>
                <option value="5">5 — Excellent</option>
                <option value="4">4 — Good</option>
                <option value="3">3 — Okay</option>
                <option value="2">2 — Poor</option>
                <option value="1">1 — Very poor</option>
              </select>
              <textarea class="form-control mb-2" id="rate_feedback" rows="2" placeholder="Any feedback for the team? (optional)"></textarea>
              <button type="submit" class="btn btn-primary btn-sm">Submit feedback</button>
            </form>`;
          document.getElementById('rate-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const rating = Number(document.getElementById('rate_value').value);
            if (!rating) return;
            try {
              await Api.rateComplaint(id, { rating, feedback: document.getElementById('rate_feedback').value.trim() || undefined });
              loadDetail();
            } catch (err) {
              showFlash('flash', err.message);
            }
          });
        } else if (c.rating != null) {
          actionArea.innerHTML = `<p class="form-text mt-3">You rated this ${c.rating}/5${c.feedback ? ` — "${escapeHtml(c.feedback)}"` : ''}. Thanks for the feedback!</p>`;
        } else {
          actionArea.innerHTML = '';
        }
      }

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
    formData.append('stage', 'issue');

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

// --- Profile ---
if (document.getElementById('profile-form')) {
  (async () => {
    try {
      const profile = await Api.getProfile();
      document.getElementById('full_name').value = profile.full_name;
      document.getElementById('email').value = profile.email;
      document.getElementById('phone').value = profile.phone;
    } catch (err) {
      showFlash('flash', err.message);
    }
  })();

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('flash');
    const btn = document.getElementById('profile-submit');
    btn.disabled = true;
    try {
      await Api.updateProfile({
        full_name: document.getElementById('full_name').value.trim(),
        phone: document.getElementById('phone').value.trim(),
      });
      showFlash('flash', 'Profile updated.', 'success');
    } catch (err) {
      showFlash('flash', err.message);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('flash');
    const btn = document.getElementById('password-submit');
    btn.disabled = true;
    try {
      await Api.changePassword({
        current_password: document.getElementById('current_password').value,
        new_password: document.getElementById('new_password').value,
      });
      showFlash('flash', 'Password updated.', 'success');
      document.getElementById('password-form').reset();
    } catch (err) {
      showFlash('flash', err.message);
    } finally {
      btn.disabled = false;
    }
  });
}
