/* =====================================================================
   Item Recovery module — logic for the resident pages (/resident/recovery*.html)
   and the admin pages (/admin/recovery*.html). Each block only runs when
   its page's elements exist. Server enforces every rule; this file only
   presents the right actions for the current status.
   ===================================================================== */

const recIsAdminPage = window.location.pathname.startsWith('/admin/');
const recUser = requireRole(recIsAdminPage ? 'admin' : 'resident');
if (recUser) renderSidebar(recUser, window.location.pathname.replace(/^\/?/, '/'));

const REC_STATUSES = [
  'Submitted', 'Under Verification', 'Item Found', 'Item Not Found', 'Awaiting Resident Confirmation',
  'Collection Requested', 'Courier Requested', 'Payment Pending', 'Payment Completed',
  'Courier Processing', 'Shipped', 'Delivered', 'Closed',
];
const REC_CATEGORIES = ['Electronics', 'Clothing', 'Documents', 'Jewellery', 'Keys', 'Books', 'Personal Care', 'Other'];
const REC_STEPS = ['Submitted', 'Verification', 'Found', 'Delivery Method', 'Payment', 'Courier', 'Delivered'];
const REC_COURIER_STEPS = ['Payment Completed', 'Preparing Package', 'Shipped', 'In Transit', 'Delivered'];

const REC_TAG = {
  Submitted: 'tag-status-submitted',
  'Under Verification': 'tag-status-verified',
  'Item Found': 'tag-status-resolved',
  'Item Not Found': 'tag-status-rejected',
  'Awaiting Resident Confirmation': 'tag-status-pay',
  'Collection Requested': 'tag-status-assigned',
  'Courier Requested': 'tag-status-assigned',
  'Payment Pending': 'tag-status-pay',
  'Payment Completed': 'tag-status-resolved',
  'Courier Processing': 'tag-status-assigned',
  Shipped: 'tag-status-verified',
  Delivered: 'tag-status-confirmed',
  Closed: 'tag-status-closed',
};

const recTag = (status) => `<span class="tag ${REC_TAG[status] || 'tag-status-submitted'}">${escapeHtml(status)}</span>`;

function recDay(value) {
  if (!value) return '—';
  const d = new Date(String(value).length <= 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

function recMoney(n) {
  return `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function recTodayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function recFillOptions(select, values) {
  values.forEach((v) => {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = v;
    select.appendChild(o);
  });
}

function recKv(rows) {
  return rows
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${v === null || v === '' ? '—' : v}</dd>`)
    .join('');
}

/** Disables a submit button while an async handler runs, surfaces errors in #flash. */
async function recRun(button, task) {
  if (button) button.disabled = true;
  clearFlash('flash');
  try {
    await task();
  } catch (err) {
    if (!err.aborted) {
      const detail = err.details && err.details.length ? `: ${err.details.map((d) => d.message).join(', ')}` : '';
      showFlash('flash', err.message + (err.details && err.details.length ? detail.replace(/^: Validation failed/, '') : ''));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  } finally {
    if (button) button.disabled = false;
  }
}

(function recoveryPages() {
  if (!recUser) return;

  const query = new URLSearchParams(window.location.search);

  // ===================================================================
  // Resident: list
  // ===================================================================
  const listEl = document.getElementById('rec-list');
  if (listEl) {
    const statusFilter = document.getElementById('rec-filter-status');
    recFillOptions(statusFilter, REC_STATUSES);
    let all = [];

    const cta = (r) => ({
      'Item Found': 'Choose Delivery',
      'Courier Requested': 'Enter Delivery Address',
      'Payment Pending': 'View Payment Details',
      Shipped: 'Track Delivery',
      'Awaiting Resident Confirmation': 'Confirm Received',
    }[r.status] || 'View Request');

    const render = () => {
      const rows = all.filter((r) => !statusFilter.value || r.status === statusFilter.value);
      if (!rows.length) {
        listEl.innerHTML = `<div class="ledger-empty" style="grid-column:1/-1;"><div class="title">${all.length ? 'No requests match this filter' : 'No recovery requests yet'}</div>${all.length ? '' : 'If you left something behind after check-out, report it and we will look for it.'}</div>`;
        return;
      }
      listEl.innerHTML = rows.map((r) => `
        <article class="rec-card">
          <div class="rec-card-top">
            <span class="mono">${escapeHtml(r.request_id)}</span>
            ${recTag(r.status)}
          </div>
          <h3>${escapeHtml(r.item_name)}</h3>
          <dl>
            <dt>Room</dt><dd>${escapeHtml(r.room_number)}</dd>
            <dt>Submitted</dt><dd>${recDay(r.created_at)}</dd>
            <dt>Last updated</dt><dd>${formatDate(r.updated_at)}</dd>
            ${r.admin_remarks ? `<dt>Admin remarks</dt><dd>${escapeHtml(r.admin_remarks)}</dd>` : ''}
          </dl>
          <a class="btn ${cta(r) === 'View Request' ? 'btn-outline-ink' : 'btn-primary'} btn-sm" href="/resident/recovery-detail.html?id=${r.id}">${cta(r)}</a>
        </article>`).join('');
    };

    statusFilter.addEventListener('change', render);
    Api.recoveryMine().then((rows) => { all = rows; render(); }).catch((err) => {
      listEl.innerHTML = '';
      showFlash('flash', err.message);
    });
  }

  // ===================================================================
  // Resident: new request
  // ===================================================================
  const newForm = document.getElementById('rec-new-form');
  if (newForm) {
    const MAX_MB = 5;
    const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
    const submitBtn = document.getElementById('rec-new-submit');
    const photoInput = document.getElementById('item_photo');
    const preview = document.getElementById('rec-photo-preview');
    let needsRoom = false;

    recFillOptions(document.getElementById('item_category'), REC_CATEGORIES);
    ['check_in_date', 'check_out_date', 'missing_date'].forEach((id) => {
      if (id === 'missing_date') document.getElementById(id).max = recTodayStr();
    });

    (async () => {
      try {
        const p = await Api.getProfile();
        document.getElementById('rec-info-name').textContent = p.full_name;
        document.getElementById('rec-info-phone').textContent = p.phone;
        document.getElementById('rec-info-email').textContent = p.email;
        if (p.apartment) {
          document.getElementById('rec-info-room').textContent = `${p.apartment.block}-${p.apartment.flat_number}`;
        } else {
          needsRoom = true;
          document.getElementById('rec-info-room').textContent = 'Enter below';
          document.getElementById('rec-room-wrap').hidden = false;
        }
      } catch (err) {
        showFlash('flash', err.message);
      }
    })();

    const setError = (field, msg) => {
      const el = newForm.querySelector(`[data-error-for="${field}"]`);
      if (el) el.textContent = msg || '';
    };
    const clearErrors = () => newForm.querySelectorAll('[data-error-for]').forEach((e) => { e.textContent = ''; });

    photoInput.addEventListener('change', () => {
      setError('item_photo', '');
      preview.hidden = true;
      const file = photoInput.files[0];
      if (!file) return;
      if (!ALLOWED.includes(file.type)) {
        setError('item_photo', 'Only JPG, PNG or WEBP images are allowed');
        photoInput.value = '';
        return;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        setError('item_photo', `Photo must be ${MAX_MB} MB or smaller`);
        photoInput.value = '';
        return;
      }
      if (preview.dataset.url) URL.revokeObjectURL(preview.dataset.url);
      preview.dataset.url = URL.createObjectURL(file);
      preview.src = preview.dataset.url;
      preview.hidden = false;
    });

    newForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors();
      clearFlash('flash');
      const v = (id) => document.getElementById(id).value.trim();
      let bad = false;
      const need = (id, msg) => { if (!v(id)) { setError(id, msg); bad = true; } };

      need('check_in_date', 'Check-in date is required');
      need('check_out_date', 'Check-out date is required');
      need('item_name', 'Item name is required');
      need('item_category', 'Choose a category');
      need('item_description', 'Describe the item');
      need('last_seen_location', 'Last seen location is required');
      need('missing_date', 'Missing date is required');
      if (needsRoom) need('room_number', 'Room / apartment number is required');
      if (v('check_in_date') && v('check_out_date') && v('check_out_date') < v('check_in_date')) {
        setError('check_out_date', 'Check-out cannot be before check-in');
        bad = true;
      }
      if (v('missing_date') > recTodayStr()) {
        setError('missing_date', 'Missing date cannot be in the future');
        bad = true;
      }
      if (bad) return;

      const fd = new FormData();
      ['check_in_date', 'check_out_date', 'item_name', 'item_category', 'item_description',
        'last_seen_location', 'missing_date', 'additional_info'].forEach((id) => fd.append(id, v(id)));
      if (needsRoom) fd.append('room_number', v('room_number'));
      if (photoInput.files[0]) fd.append('item_photo', photoInput.files[0]);

      submitBtn.disabled = true;
      try {
        const created = await Api.recoveryCreate(fd);
        newForm.hidden = true;
        document.getElementById('rec-new-id').textContent = `Request ID: ${created.request_id}`;
        document.getElementById('rec-new-view').href = `/resident/recovery-detail.html?id=${created.id}`;
        document.getElementById('rec-new-success').hidden = false;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        (err.details || []).forEach((d) => setError(d.field, d.message));
        showFlash('flash', err.details && err.details.length ? 'Please fix the highlighted fields.' : err.message);
        submitBtn.disabled = false;
      }
    });
  }

  // ===================================================================
  // Detail pages (resident + admin share the loader and common panels)
  // ===================================================================
  const trackerEl = document.getElementById('rec-tracker');
  if (!trackerEl) return;

  const requestId = query.get('id');
  const actionArea = document.getElementById('rec-action-area');
  let state = null; // { request, payment_mode, payment_instructions, courier_charge }

  function renderTracker(r) {
    const notFound = (r.history || []).some((h) => h.new_status === 'Item Not Found');
    const method = r.delivery && r.delivery.delivery_method;
    const idx = {
      Submitted: 0, 'Under Verification': 1, 'Item Found': 2, 'Item Not Found': 2,
      'Collection Requested': 3, 'Courier Requested': 3, 'Payment Pending': 4, 'Payment Completed': 5,
      'Courier Processing': 5, Shipped: 5, 'Awaiting Resident Confirmation': 5, Delivered: 6,
    };
    const finished = r.status === 'Closed' && !notFound;
    const cur = r.status === 'Closed' ? (notFound ? 2 : 7) : idx[r.status];

    trackerEl.innerHTML = REC_STEPS.map((label, i) => {
      let cls = '';
      let text = label;
      if (finished || i < cur) cls = 'done';
      else if (i === cur) cls = notFound ? 'failed' : 'current';
      if (notFound && i === 2) text = 'Not found';
      if (method === 'Collection' && (i === 4 || i === 5)) cls += ' skipped';
      const mark = cls.includes('done') ? '✓' : notFound && i === 2 ? '✕' : i + 1;
      return `<li class="${cls.trim()}" ${i === cur && !finished ? 'aria-current="step"' : ''}><span class="dot">${mark}</span><div>${escapeHtml(text)}</div></li>`;
    }).join('');
  }

  function renderHeader(r) {
    document.title = `${r.request_id} — Smart Apartment`;
    document.getElementById('rec-title').textContent = r.item_name;
    document.getElementById('rec-code').textContent = r.request_id;
    document.getElementById('rec-header-tags').innerHTML = recTag(r.status);
  }

  function photoHtml(label, path) {
    if (!path) return '';
    return `<div class="mt-3"><div class="info-label mb-1">${escapeHtml(label)}</div>
      <a href="#" data-secure-open="${escapeHtml(path)}"><img class="rec-photo" data-secure-src="${escapeHtml(path)}" alt="${escapeHtml(label)}"></a></div>`;
  }

  function renderDetails(r) {
    document.getElementById('rec-kv').innerHTML = recKv([
      ['Request ID', `<span class="mono">${escapeHtml(r.request_id)}</span>`],
      ['Item', escapeHtml(r.item_name)],
      ['Category', escapeHtml(r.item_category)],
      ['Description', `<span class="rec-pre">${escapeHtml(r.item_description)}</span>`],
      ['Room', escapeHtml(r.room_number)],
      ['Check-in', recDay(r.check_in_date)],
      ['Check-out', recDay(r.check_out_date)],
      ['Last seen', escapeHtml(r.last_seen_location)],
      ['Missing since', recDay(r.missing_date)],
      ['Additional info', r.additional_info ? `<span class="rec-pre">${escapeHtml(r.additional_info)}</span>` : null],
      ['Submitted', formatDate(r.created_at)],
      ['Last updated', formatDate(r.updated_at)],
      ['Admin remarks', r.admin_remarks ? `<span class="rec-pre">${escapeHtml(r.admin_remarks)}</span>` : null],
    ]);
    document.getElementById('rec-photos').innerHTML =
      photoHtml('Photo you provided', r.item_photo) + photoHtml('Photo of the found item', r.found_item_photo);

    const resEl = document.getElementById('rec-resident');
    if (resEl && r.resident) {
      resEl.innerHTML = recKv([
        ['Name', escapeHtml(r.resident.full_name)],
        ['Email', escapeHtml(r.resident.email)],
        ['Phone', escapeHtml(r.resident.phone)],
      ]);
    }
  }

  function courierStepper(d, paid) {
    const reached = REC_COURIER_STEPS.map((s) => {
      if (s === 'Payment Completed') return paid;
      return REC_COURIER_STEPS.indexOf(d.delivery_status) >= REC_COURIER_STEPS.indexOf(s);
    });
    let currentIdx = reached.lastIndexOf(true);
    return `<ul class="rec-courier-steps" aria-label="Courier status">${REC_COURIER_STEPS.map((s, i) =>
      `<li class="${i < currentIdx ? 'done' : i === currentIdx ? (s === 'Delivered' ? 'done' : 'current') : ''}">${escapeHtml(s)}</li>`).join('')}</ul>`;
  }

  function renderDelivery(r) {
    const panel = document.getElementById('rec-delivery-panel');
    const d = r.delivery;
    const p = r.payment;
    if (!d) { panel.hidden = true; return; }
    panel.hidden = false;
    const paid = p && p.payment_status === 'Payment Completed';
    let html = '';
    if (d.delivery_method === 'Collection') {
      html = `<dl class="kv">${recKv([
        ['Method', 'Collect from apartment'],
        ['Collection date', recDay(d.collection_date)],
        ['Collection time', escapeHtml(d.collection_time)],
        ['Remarks', d.collection_remarks ? escapeHtml(d.collection_remarks) : null],
        ['Handed over', d.delivered_date ? formatDate(d.delivered_date) : null],
      ])}</dl>`;
    } else {
      html = `<dl class="kv">${recKv([
        ['Method', 'Courier delivery'],
        ['Deliver to', d.delivery_name ? escapeHtml(d.delivery_name) : null],
        ['Address', d.address ? `${escapeHtml(d.address)}, ${escapeHtml(d.city)}, ${escapeHtml(d.state)} ${escapeHtml(d.pincode)}` : null],
        ['Phone', d.phone ? escapeHtml(d.phone) : null],
        ['Courier charge', p ? recMoney(p.amount) : null],
        ['Payment', p ? `${escapeHtml(p.payment_status)}${p.paid_at ? ' · ' + formatDate(p.paid_at) : ''}` : null],
        ['Payment reference', p && p.payment_reference ? `<span class="mono">${escapeHtml(p.payment_reference)}</span>` : null],
        ['Courier company', d.courier_company ? escapeHtml(d.courier_company) : null],
        ['Tracking number', d.tracking_number ? `<strong class="mono">${escapeHtml(d.tracking_number)}</strong>` : null],
        ['Dispatched', d.dispatch_date ? recDay(d.dispatch_date) : null],
        ['Expected delivery', d.expected_delivery_date ? recDay(d.expected_delivery_date) : null],
        ['Courier remarks', d.courier_remarks ? escapeHtml(d.courier_remarks) : null],
        ['Delivered', d.delivered_date ? formatDate(d.delivered_date) : null],
        ['Confirmed by resident', d.resident_confirmed ? formatDate(d.resident_confirmed_at) : null],
      ])}</dl>`;
      if (paid) html += courierStepper(d, paid);
    }
    document.getElementById('rec-delivery').innerHTML = html;
  }

  function renderHistory(r) {
    const el = document.getElementById('rec-timeline');
    if (!r.history || !r.history.length) { el.innerHTML = '<p class="skeleton-text">No history yet.</p>'; return; }
    el.innerHTML = `<ul class="timeline">${r.history.map((h) => `
      <li>
        <div class="step-status">${escapeHtml(h.new_status)}</div>
        <div class="step-meta">${formatDate(h.created_at)} · ${h.changer ? escapeHtml(h.changer.full_name) : ''} (${escapeHtml(h.changed_by_role === 'maintenance_staff' ? 'staff' : h.changed_by_role)})</div>
        ${h.remarks ? `<div class="step-remarks">${escapeHtml(h.remarks)}</div>` : ''}
      </li>`).join('')}</ul>`;
  }

  async function load() {
    if (!requestId) { showFlash('flash', 'No request selected.'); return; }
    try {
      state = await Api.recoveryGet(requestId);
    } catch (err) {
      document.getElementById('rec-title').textContent = 'Request not found';
      showFlash('flash', err.message);
      return;
    }
    const r = state.request;
    renderHeader(r);
    renderTracker(r);
    renderDetails(r);
    renderDelivery(r);
    renderHistory(r);
    if (recIsAdminPage) {
      renderAdminActions();
      document.getElementById('rec-remarks-text').value = r.admin_remarks || '';
    } else {
      renderResidentActions();
    }
  }

  const done = async (message) => {
    await load();
    if (message) showFlash('flash', message, 'success');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ---------------------------------------------------------------
  // Resident actions
  // ---------------------------------------------------------------
  function courierFormHtml(d, submitLabel) {
    const val = (k, fallback = '') => escapeHtml((d && d[k]) || fallback);
    return `
      <form id="rec-courier-form" class="rec-form-grid" novalidate>
        <div><label for="cf-name">Delivery name</label><input class="form-control" id="cf-name" maxlength="120" value="${val('delivery_name', recUser.full_name)}" required></div>
        <div><label for="cf-phone">Phone number</label><input class="form-control" id="cf-phone" type="tel" maxlength="20" value="${val('phone')}" required></div>
        <div class="full"><label for="cf-address">Delivery address</label><textarea class="form-control" id="cf-address" rows="2" maxlength="300" required>${val('address')}</textarea></div>
        <div><label for="cf-city">City</label><input class="form-control" id="cf-city" maxlength="80" value="${val('city')}" required></div>
        <div><label for="cf-state">State</label><input class="form-control" id="cf-state" maxlength="80" value="${val('state')}" required></div>
        <div><label for="cf-pin">Pincode</label><input class="form-control" id="cf-pin" inputmode="numeric" maxlength="6" value="${val('pincode')}" required></div>
        <div class="full"><div class="rec-field-error" id="cf-error"></div>
          <button type="submit" class="btn btn-primary">${submitLabel}</button></div>
      </form>`;
  }

  function bindCourierForm() {
    const form = document.getElementById('rec-courier-form');
    if (!form) return;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const g = (id) => document.getElementById(id).value.trim();
      const body = {
        delivery_name: g('cf-name'), phone: g('cf-phone'), address: g('cf-address'),
        city: g('cf-city'), state: g('cf-state'), pincode: g('cf-pin'),
      };
      const err = document.getElementById('cf-error');
      err.textContent = '';
      if (Object.values(body).some((x) => !x)) { err.textContent = 'Please fill in every field.'; return; }
      if (!/^\d{6}$/.test(body.pincode)) { err.textContent = 'Pincode must be 6 digits.'; return; }
      if (!/^\+?[0-9][0-9\s-]{6,17}$/.test(body.phone)) { err.textContent = 'Enter a valid phone number.'; return; }
      recRun(form.querySelector('button'), async () => {
        await Api.recoveryCourierDetails(requestId, body);
        await done('Delivery details saved.');
      });
    });
  }

  function renderResidentActions() {
    const r = state.request;
    const charge = state.courier_charge;
    const d = r.delivery;
    const p = r.payment;
    let html = '';

    if (r.status === 'Item Found') {
      html = `<div class="panel"><div class="panel-title">Choose how to receive your item</div>
        <div class="rec-callout ok">Your missing item has been found. Please select how you want to receive it.</div>
        <div class="rec-choice">
          <button type="button" data-method="Collection" aria-pressed="false"><strong>Collect from Apartment</strong><span>Pick it up in person at a time you choose.</span></button>
          <button type="button" data-method="Courier" aria-pressed="false"><strong>Courier Delivery</strong><span>We ship it to your address. The courier charge is paid by you.</span></button>
        </div>
        <div id="rec-method-form"></div></div>`;
    } else if (r.status === 'Courier Requested') {
      html = `<div class="panel"><div class="panel-title">Delivery address</div>
        <div class="rec-callout">Courier charge: <strong>${charge ? recMoney(charge) : 'not set yet'}</strong> — paid by you. You will review the summary and pay on the next step.</div>
        ${courierFormHtml(d, 'Save &amp; continue to payment')}</div>`;
    } else if (r.status === 'Payment Pending' && p) {
      let payBody = '';
      if (p.payment_status === 'Payment Initiated') {
        payBody = `<div class="rec-callout warn">Payment reference: <strong class="mono">${escapeHtml(p.payment_reference)}</strong></div>`;
        if (state.payment_mode === 'mock') {
          payBody += `<p class="skeleton-text">Test mode — no real payment gateway is connected. Simulate the result:</p>
            <div class="rec-actions"><button class="btn btn-primary" data-mock="success">Simulate successful payment</button>
            <button class="btn btn-outline-ink" data-mock="fail">Simulate failed payment</button></div>`;
        } else {
          payBody += `<p>${escapeHtml(state.payment_instructions)}</p><p class="skeleton-text">This page updates once the office confirms your payment.</p>`;
        }
      } else {
        if (p.payment_status === 'Payment Failed') {
          payBody += `<div class="rec-callout bad">Your last payment attempt failed${p.failure_reason ? ': ' + escapeHtml(p.failure_reason) : ''}. You can try again.</div>`;
        }
        payBody += state.payment_mode === 'mock'
          ? `<div class="rec-actions"><button class="btn btn-primary" id="rec-pay-btn">${p.payment_status === 'Payment Failed' ? 'Try Payment Again' : 'Pay Courier Charge'}</button></div>`
          : `<p class="skeleton-text">Online payment is not available. You pay at the apartment office and the office confirms it here.</p><div class="rec-actions"><button class="btn btn-primary" id="rec-pay-btn">Get payment details</button></div>`;
      }
      html = `<div class="panel"><div class="panel-title">${state.payment_mode === 'mock' ? 'Pay courier charge' : 'Courier charge'}</div>
        <div class="rec-callout"><strong>Courier Charge: ${recMoney(p.amount)}</strong><br>
          Deliver to: ${escapeHtml(d.delivery_name)}, ${escapeHtml(d.address)}, ${escapeHtml(d.city)}, ${escapeHtml(d.state)} ${escapeHtml(d.pincode)} · ${escapeHtml(d.phone)}</div>
        ${payBody}
        <details class="mt-3"><summary>Edit delivery address</summary><div class="mt-3">${courierFormHtml(d, 'Update address')}</div></details></div>`;
    } else if (['Shipped', 'Awaiting Resident Confirmation'].includes(r.status)) {
      html = `<div class="panel"><div class="panel-title">Track delivery</div>
        <div class="rec-callout">${r.status === 'Awaiting Resident Confirmation'
          ? 'The courier reports your package as delivered. Please confirm once you have it.'
          : 'Your item is on its way.'}${d.tracking_number ? `<br>Courier: <strong>${escapeHtml(d.courier_company || '')}</strong> · Tracking number: <strong class="mono">${escapeHtml(d.tracking_number)}</strong>` : ''}</div>
        <div class="rec-actions"><button class="btn btn-primary" id="rec-received-btn">Confirm Item Received</button></div></div>`;
    } else if (r.status === 'Courier Processing') {
      html = '<div class="panel"><div class="rec-callout ok" style="margin:0;">Payment received. Your package is being prepared for dispatch — tracking details will appear here.</div></div>';
    } else if (r.status === 'Collection Requested') {
      html = `<div class="panel"><div class="rec-callout" style="margin:0;">Collection scheduled for <strong>${recDay(d.collection_date)}</strong> at <strong>${escapeHtml(d.collection_time)}</strong>. Please bring your ID.</div></div>`;
    } else if (r.status === 'Item Not Found') {
      html = `<div class="panel"><div class="rec-callout bad" style="margin:0;">We were unable to find your item.${r.admin_remarks ? ' ' + escapeHtml(r.admin_remarks) : ''}</div></div>`;
    } else if (r.status === 'Closed') {
      html = '<div class="panel"><div class="rec-callout ok" style="margin:0;">This request is closed.</div></div>';
    }
    actionArea.innerHTML = html;

    // --- bindings ---
    const methodForm = document.getElementById('rec-method-form');
    actionArea.querySelectorAll('[data-method]').forEach((btn) => {
      btn.addEventListener('click', () => {
        actionArea.querySelectorAll('[data-method]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        if (btn.dataset.method === 'Collection') {
          methodForm.innerHTML = `
            <form id="rec-collect-form" class="rec-form-grid" novalidate>
              <div><label for="col-date">Collection date</label><input type="date" class="form-control" id="col-date" min="${recTodayStr()}" required></div>
              <div><label for="col-time">Collection time</label><input type="time" class="form-control" id="col-time" required></div>
              <div class="full"><label for="col-remarks">Remarks (optional)</label><textarea class="form-control" id="col-remarks" rows="2" maxlength="500"></textarea></div>
              <div class="full"><div class="rec-field-error" id="col-error"></div><button type="submit" class="btn btn-primary">Confirm Collection</button></div>
            </form>`;
          document.getElementById('rec-collect-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const date = document.getElementById('col-date').value;
            const time = document.getElementById('col-time').value;
            const err = document.getElementById('col-error');
            if (!date || !time) { err.textContent = 'Choose a collection date and time.'; return; }
            if (date < recTodayStr()) { err.textContent = 'Collection date cannot be in the past.'; return; }
            recRun(e.target.querySelector('button'), async () => {
              await Api.recoveryChooseMethod(requestId, {
                method: 'Collection', collection_date: date, collection_time: time,
                collection_remarks: document.getElementById('col-remarks').value.trim(),
              });
              await done('Collection scheduled.');
            });
          });
        } else {
          methodForm.innerHTML = charge
            ? `<div class="rec-callout warn"><strong>Courier Charge: ${recMoney(charge)}</strong><br>This is paid by you after you enter your delivery address.</div>
               <button type="button" class="btn btn-primary" id="rec-courier-go">Continue with Courier Delivery</button>`
            : '<div class="rec-callout bad">Courier delivery is not available yet because the charge has not been set. Please contact the admin.</div>';
          const go = document.getElementById('rec-courier-go');
          if (go) go.addEventListener('click', () => recRun(go, async () => {
            await Api.recoveryChooseMethod(requestId, { method: 'Courier' });
            await done();
          }));
        }
      });
    });

    bindCourierForm();

    const payBtn = document.getElementById('rec-pay-btn');
    if (payBtn) payBtn.addEventListener('click', () => recRun(payBtn, async () => {
      await Api.recoveryInitiatePayment(requestId);
      await done();
    }));
    actionArea.querySelectorAll('[data-mock]').forEach((btn) => {
      btn.addEventListener('click', () => recRun(btn, async () => {
        await Api.recoveryMockPayment(requestId, { outcome: btn.dataset.mock });
        await done(btn.dataset.mock === 'success' ? 'Payment successful.' : null);
      }));
    });
    const recvBtn = document.getElementById('rec-received-btn');
    if (recvBtn) recvBtn.addEventListener('click', () => {
      if (!window.confirm('Confirm that you have received your item? This will close the request.')) return;
      recRun(recvBtn, async () => {
        await Api.recoveryConfirmReceived(requestId);
        await done('Thank you — your request is now closed.');
      });
    });
  }

  // ---------------------------------------------------------------
  // Admin actions
  // ---------------------------------------------------------------
  function bindForm(id, handler) {
    const form = document.getElementById(id);
    if (!form) return;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      recRun(form.querySelector('button[type="submit"]'), () => handler(form));
    });
  }

  function renderAdminActions() {
    const r = state.request;
    const d = r.delivery;
    const p = r.payment;
    let html = '';

    if (r.status === 'Submitted') {
      html = `<div class="panel"><div class="panel-title">Start verification</div>
        <p class="skeleton-text">Check with maintenance / security staff, then record the result.</p>
        <form id="rec-start-form"><textarea class="form-control mb-2" id="rec-start-remarks" rows="2" maxlength="1000" placeholder="Remarks (optional)"></textarea>
        <button type="submit" class="btn btn-primary">Start verification</button></form></div>`;
    } else if (r.status === 'Under Verification') {
      html = `<div class="panel"><div class="panel-title">Verify item</div>
        <form id="rec-verify-form" class="rec-form-grid" novalidate>
          <div class="full"><label for="vf-remarks">Verification remarks</label><textarea class="form-control" id="vf-remarks" rows="3" maxlength="1000" placeholder="Who you checked with and what they said" required></textarea></div>
          <div class="full"><label for="vf-photo">Found-item photo (optional)</label><input type="file" class="form-control" id="vf-photo" accept="image/jpeg,image/png,image/webp"></div>
          <div class="full rec-actions" style="margin-top:0;">
            <button type="submit" class="btn btn-primary" data-result="found">Mark as Found</button>
            <button type="submit" class="btn btn-danger-rust" data-result="not_found">Mark as Not Found</button>
          </div>
        </form></div>`;
    } else if (r.status === 'Item Found') {
      html = `<div class="panel"><div class="panel-title">Waiting for the resident</div>
        <div class="rec-callout">The resident has been notified to choose collection or courier delivery.</div>
        <form id="rec-photo-form" class="rec-form-grid"><div class="full"><label for="pf-photo">${r.found_item_photo ? 'Replace' : 'Add'} found-item photo</label>
        <input type="file" class="form-control" id="pf-photo" accept="image/jpeg,image/png,image/webp" required></div>
        <div class="full"><button type="submit" class="btn btn-outline-ink btn-sm">Upload photo</button></div></form></div>`;
    } else if (r.status === 'Item Not Found') {
      html = `<div class="panel"><div class="panel-title">Close request</div>
        <form id="rec-close-form"><textarea class="form-control mb-2" id="rec-close-remarks" rows="2" maxlength="1000" placeholder="Closing remarks (optional)"></textarea>
        <button type="submit" class="btn btn-outline-ink">Close request</button></form></div>`;
    } else if (r.status === 'Collection Requested') {
      html = `<div class="panel"><div class="panel-title">Collection</div>
        <div class="rec-callout">Resident will collect on <strong>${recDay(d.collection_date)}</strong> at <strong>${escapeHtml(d.collection_time)}</strong>.${d.collection_remarks ? '<br>' + escapeHtml(d.collection_remarks) : ''}</div>
        <form id="rec-collected-form"><textarea class="form-control mb-2" id="rec-collected-remarks" rows="2" maxlength="1000" placeholder="Handover remarks (optional)"></textarea>
        <button type="submit" class="btn btn-primary">Mark collected &amp; close</button></form></div>`;
    } else if (r.status === 'Courier Requested') {
      html = '<div class="panel"><div class="rec-callout" style="margin:0;">Resident chose courier delivery and is entering their address.</div></div>';
    } else if (r.status === 'Payment Pending' && p) {
      html = `<div class="panel"><div class="panel-title">Confirm payment</div>
        <div class="rec-callout warn">Courier charge due: <strong>${recMoney(p.amount)}</strong> · Status: ${escapeHtml(p.payment_status)}
          ${p.payment_reference ? ` · Resident reference: <span class="mono">${escapeHtml(p.payment_reference)}</span>` : ''}</div>
        <form id="rec-payment-form" class="rec-form-grid" novalidate>
          <div><label for="pay-ref">Payment reference received</label><input class="form-control" id="pay-ref" maxlength="100" required></div>
          <div><label for="pay-amount">Amount received (₹)</label><input class="form-control" id="pay-amount" type="number" step="0.01" min="0.01" inputmode="decimal" required></div>
          <div class="full"><button type="submit" class="btn btn-primary">Confirm payment received</button></div>
        </form></div>`;
    } else if (['Courier Processing', 'Shipped'].includes(r.status)) {
      const opts = ['Preparing Package', 'Shipped', 'In Transit', 'Delivered']
        .map((s) => `<option ${d.delivery_status === s ? 'selected' : ''}>${s}</option>`).join('');
      const val = (k) => escapeHtml(d[k] || '');
      html = `<div class="panel"><div class="panel-title">Courier details</div>
        <form id="rec-courier-admin-form" class="rec-form-grid" novalidate>
          <div><label for="ca-company">Courier company</label><input class="form-control" id="ca-company" maxlength="100" value="${val('courier_company')}"></div>
          <div><label for="ca-tracking">Tracking number</label><input class="form-control" id="ca-tracking" maxlength="100" value="${val('tracking_number')}"></div>
          <div><label for="ca-dispatch">Dispatch date</label><input type="date" class="form-control" id="ca-dispatch" value="${val('dispatch_date')}"></div>
          <div><label for="ca-expected">Expected delivery date</label><input type="date" class="form-control" id="ca-expected" value="${val('expected_delivery_date')}"></div>
          <div class="full"><label for="ca-status">Courier status</label><select class="form-select" id="ca-status">${opts}</select></div>
          <div class="full"><label for="ca-remarks">Courier remarks</label><textarea class="form-control" id="ca-remarks" rows="2" maxlength="500">${val('courier_remarks')}</textarea></div>
          <div class="full"><button type="submit" class="btn btn-primary">Save courier details</button></div>
        </form></div>`;
    } else if (r.status === 'Awaiting Resident Confirmation') {
      html = '<div class="panel"><div class="rec-callout" style="margin:0;">Courier reports delivery. Waiting for the resident to confirm receipt.</div></div>';
    } else if (r.status === 'Closed') {
      html = '<div class="panel"><div class="rec-callout ok" style="margin:0;">This request is closed.</div></div>';
    }
    actionArea.innerHTML = html;

    const val = (id) => document.getElementById(id).value.trim();

    bindForm('rec-start-form', async () => {
      await Api.recoveryStart(requestId, { remarks: val('rec-start-remarks') });
      await done('Verification started.');
    });

    const verifyForm = document.getElementById('rec-verify-form');
    if (verifyForm) {
      verifyForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const result = e.submitter ? e.submitter.dataset.result : null;
        if (!result) return;
        if (!val('vf-remarks')) { showFlash('flash', 'Verification remarks are required.'); return; }
        const photo = document.getElementById('vf-photo').files[0];
        if (photo && (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 5 * 1024 * 1024)) {
          showFlash('flash', 'Photo must be a JPG, PNG or WEBP image up to 5 MB.');
          return;
        }
        if (result === 'not_found' && !window.confirm('Mark this item as NOT found? The resident will be notified.')) return;
        const fd = new FormData();
        fd.append('result', result);
        fd.append('remarks', val('vf-remarks'));
        if (photo && result === 'found') fd.append('found_photo', photo);
        recRun(e.submitter, async () => {
          await Api.recoveryVerify(requestId, fd);
          await done(result === 'found' ? 'Marked as found. The resident has been notified.' : 'Marked as not found.');
        });
      });
    }

    bindForm('rec-photo-form', async () => {
      const file = document.getElementById('pf-photo').files[0];
      if (!file) throw new Error('Choose a photo first');
      const fd = new FormData();
      fd.append('found_photo', file);
      await Api.recoveryFoundPhoto(requestId, fd);
      await done('Photo uploaded.');
    });
    bindForm('rec-close-form', async () => {
      await Api.recoveryClose(requestId, { remarks: val('rec-close-remarks') });
      await done('Request closed.');
    });
    bindForm('rec-collected-form', async () => {
      await Api.recoveryMarkCollected(requestId, { remarks: val('rec-collected-remarks') });
      await done('Marked as collected and closed.');
    });
    bindForm('rec-payment-form', async () => {
      await Api.recoveryConfirmPayment(requestId, { payment_reference: val('pay-ref'), amount: val('pay-amount') });
      await done('Payment confirmed. Courier processing can begin.');
    });
    bindForm('rec-courier-admin-form', async () => {
      const body = { delivery_status: val('ca-status') };
      [['courier_company', 'ca-company'], ['tracking_number', 'ca-tracking'], ['dispatch_date', 'ca-dispatch'],
        ['expected_delivery_date', 'ca-expected'], ['courier_remarks', 'ca-remarks']].forEach(([k, id]) => {
        if (val(id)) body[k] = val(id);
      });
      await Api.recoveryCourier(requestId, body);
      await done('Courier details saved.');
    });
  }

  if (recIsAdminPage) {
    bindForm('rec-remarks-form', async () => {
      const text = document.getElementById('rec-remarks-text').value.trim();
      if (!text) throw new Error('Enter some remarks first');
      await Api.recoveryRemarks(requestId, { remarks: text });
      await done('Remarks saved.');
    });
  }

  load();
})();

// =====================================================================
// Admin: list + stats + courier-charge setting
// =====================================================================
(function recoveryAdminList() {
  if (!recUser || !recIsAdminPage) return;
  const table = document.getElementById('rec-table');
  if (!table) return;

  const els = {
    search: document.getElementById('rec-f-search'),
    status: document.getElementById('rec-f-status'),
    category: document.getElementById('rec-f-category'),
    room: document.getElementById('rec-f-room'),
    from: document.getElementById('rec-f-from'),
    to: document.getElementById('rec-f-to'),
  };
  recFillOptions(els.status, REC_STATUSES);
  recFillOptions(els.category, REC_CATEGORIES);

  const STAT_DEFS = [
    ['total', 'Total requests'], ['pending_verification', 'Pending verification'], ['items_found', 'Items found'],
    ['items_not_found', 'Items not found'], ['courier_requests', 'Courier requests'], ['payment_pending', 'Payment pending'],
    ['in_transit', 'In transit'], ['delivered', 'Delivered'], ['closed', 'Closed'],
  ];
  Api.recoveryStats().then((s) => {
    document.getElementById('rec-stats').innerHTML = STAT_DEFS
      .map(([k, label]) => `<div class="stat-cell"><span class="stat-number">${s[k]}</span><div class="stat-label">${label}</div></div>`).join('');
  }).catch((err) => showFlash('flash', err.message));

  // --- courier charge setting ---
  const chargeInput = document.getElementById('rec-courier-charge');
  Api.recoverySettings().then((s) => {
    if (s.courier_charge) chargeInput.value = s.courier_charge;
    document.getElementById('rec-settings-note').textContent = s.courier_charge
      ? `Current charge: ${recMoney(s.courier_charge)}. Existing unpaid requests pick up the new amount when the resident next saves their delivery details.`
      : 'Not set yet — residents cannot choose courier delivery until you set a charge.';
  }).catch((err) => showFlash('flash', err.message));
  document.getElementById('rec-settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const errEl = document.getElementById('rec-settings-error');
    errEl.textContent = '';
    const amount = Number(chargeInput.value);
    if (!(amount > 0) || amount > 100000) { errEl.textContent = 'Enter an amount between 0.01 and 100000.'; return; }
    recRun(e.target.querySelector('button'), async () => {
      const s = await Api.recoveryUpdateSettings({ courier_charge: amount });
      document.getElementById('rec-settings-note').textContent = `Saved. Current charge: ${recMoney(s.courier_charge)}.`;
    });
  });

  // --- list ---
  let page = 1;
  let controller = null;
  const LIMIT = 15;

  async function loadList() {
    if (controller) controller.abort();
    controller = new AbortController();
    const qs = new URLSearchParams({ page, limit: LIMIT });
    if (els.search.value.trim()) qs.set('search', els.search.value.trim());
    if (els.status.value) qs.set('status', els.status.value);
    if (els.category.value) qs.set('item_category', els.category.value);
    if (els.room.value.trim()) qs.set('room', els.room.value.trim());
    if (els.from.value) qs.set('date_from', els.from.value);
    if (els.to.value) qs.set('date_to', els.to.value);

    const head = table.querySelector('.head').outerHTML;
    try {
      const { requests, total } = await Api.recoveryAdminList(`?${qs}`, controller.signal);
      clearFlash('flash');
      table.innerHTML = head + (requests.length
        ? requests.map((r) => `
          <div class="rec-row link" data-id="${r.id}" tabindex="0" role="link">
            <div data-label="Request"><span class="mono">${escapeHtml(r.request_id)}</span></div>
            <div data-label="Item">${escapeHtml(r.item_name)}<div class="skeleton-text">${escapeHtml(r.item_category)}</div></div>
            <div data-label="Resident">${escapeHtml(r.resident ? r.resident.full_name : '—')}</div>
            <div data-label="Room">${escapeHtml(r.room_number)}</div>
            <div data-label="Status">${recTag(r.status)}</div>
            <div data-label="Submitted"><span class="timestamp">${recDay(r.created_at)}</span></div>
          </div>`).join('')
        : '<div class="ledger-empty"><div class="title">No recovery requests found</div>Try changing the filters.</div>');
      table.querySelectorAll('.rec-row.link').forEach((row) => {
        const open = () => { window.location.href = `/admin/recovery-detail.html?id=${row.dataset.id}`; };
        row.addEventListener('click', open);
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
      });
      renderPagination('pagination', { page, limit: LIMIT, total }, (p) => { page = p; loadList(); });
    } catch (err) {
      if (!err.aborted) showFlash('flash', err.message);
    }
  }

  let timer = null;
  const refilter = () => { page = 1; loadList(); };
  els.search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refilter, 300); });
  els.room.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refilter, 300); });
  [els.status, els.category, els.from, els.to].forEach((el) => el.addEventListener('change', refilter));
  loadList();
})();
