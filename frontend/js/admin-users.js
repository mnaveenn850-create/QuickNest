/* =====================================================================
   Admin · Residents & staff directory (create, edit, suspend/activate,
   delete, assign flat). Loaded by admin pages; routed from admin-app.js.
   ===================================================================== */

async function pageResidents(me, view) {
  view.innerHTML = `
    <div class="page-head"><div><h1>Residents &amp; staff</h1><p class="sub">Everyone with an account, and which flat each resident lives in.</p></div>
      <div class="actions"><button class="btn btn-primary" id="us-add">${icon('plus')} Add person</button></div></div>
    <div class="tabs" id="us-tabs" role="tablist"></div>
    <div class="toolbar"><div class="search grow">${icon('search')}<input id="us-q" class="form-control" type="search" placeholder="Search name, email or phone" aria-label="Search people"></div>
      <select id="us-status" class="form-select" aria-label="Status"><option value="">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="inactive">Inactive</option></select></div>
    <div class="ds-card flush" id="us-body">${skeletonCards(2)}</div><div id="us-more"></div>`;

  let people = []; let flatOf = {}; let tab = 'resident'; let shown = 25;
  const ROLE_TABS = [['resident', 'Residents'], ['maintenance_staff', 'Maintenance staff'], ['admin', 'Admins'], ['all', 'Everyone']];

  const load = async () => {
    let page = 1; let out = [];
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const r = await Api.listUsers(`?limit=100&page=${page}`);
      out = out.concat(r.users);
      if (out.length >= r.total || !r.users.length || page >= 10) break;
      page += 1;
    }
    people = out;
    try {
      const flats = await Api.listApartments();
      flatOf = {};
      flats.forEach((a) => { (a.ResidentApartments || []).forEach((ra) => { if (ra.User) flatOf[ra.User.user_id] = `${a.block}-${a.flat_number}`; }); });
    } catch (e) { flatOf = {}; }
  };

  const render = () => {
    document.getElementById('us-tabs').innerHTML = ROLE_TABS.map(([k, l]) => `<button type="button" role="tab" class="${k === tab ? 'on' : ''}" data-t="${k}">${l}<span class="n">${people.filter((p) => k === 'all' || p.role === k).length}</span></button>`).join('');
    const q = document.getElementById('us-q').value.trim().toLowerCase();
    const st = document.getElementById('us-status').value;
    const rows = people.filter((p) => (tab === 'all' || p.role === tab) && (!st || p.status === st)
      && (!q || [p.full_name, p.email, p.phone].some((x) => (x || '').toLowerCase().includes(q))));
    const body = document.getElementById('us-body');
    if (!rows.length) {
      body.innerHTML = emptyState({ icon: 'users', title: 'No one found', text: 'Try another tab or clear the search.' });
      document.getElementById('us-more').innerHTML = '';
      return;
    }
    body.innerHTML = `<table class="dtable"><thead><tr><th>Person</th><th>Role</th><th>Flat</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.slice(0, shown).map((p) => {
      const self = p.user_id === me.user_id;
      const statusCls = p.status === 'active' ? 'tag-status-resolved' : p.status === 'suspended' ? 'tag-status-rejected' : 'tag-status-submitted';
      return `<tr>
        <td data-label="Person"><div style="display:flex;gap:.7rem;align-items:center;text-align:left"><span class="avatar">${escapeHtml(initials(p.full_name))}</span><div style="min-width:0"><b>${escapeHtml(p.full_name)}</b>${self ? ' <span class="chip primary" style="padding:0 .45rem">You</span>' : ''}<div class="muted small" style="overflow-wrap:anywhere">${escapeHtml(p.email)}</div><div class="muted small mono">${escapeHtml(p.phone)}</div></div></div></td>
        <td data-label="Role"><span class="chip">${ROLE_LABEL[p.role]}</span>${p.staff_code ? `<div class="muted small mono mt-1">${escapeHtml(p.staff_code)}${p.staff_category ? ' · ' + escapeHtml(p.staff_category) : ''}</div>` : ''}</td>
        <td data-label="Flat">${p.role === 'resident' ? (flatOf[p.user_id] ? escapeHtml(flatOf[p.user_id]) : '<span class="muted">Not assigned</span>') : '—'}</td>
        <td data-label="Status"><span class="tag ${statusCls}">${p.status[0].toUpperCase() + p.status.slice(1)}</span></td>
        <td data-label="Actions"><div style="display:flex;gap:.35rem;flex-wrap:wrap;justify-content:flex-end">
          <button class="btn btn-outline-ink btn-sm" data-edit="${p.user_id}">${icon('edit')} Edit</button>
          ${p.role === 'resident' ? `<button class="btn btn-outline-ink btn-sm" data-flat="${p.user_id}">${icon('building')} Flat</button>` : ''}
          ${self ? '' : `<button class="btn btn-outline-ink btn-sm" data-status="${p.user_id}">${p.status === 'active' ? 'Suspend' : 'Activate'}</button><button class="btn btn-ghost btn-sm" style="color:var(--danger)" data-del="${p.user_id}" aria-label="Delete ${escapeHtml(p.full_name)}">${icon('trash')}</button>`}</div></td></tr>`;
    }).join('')}</tbody></table>`;
    document.getElementById('us-more').innerHTML = rows.length > shown ? `<button class="btn btn-outline-ink btn-block mt-3" id="us-showmore">Show more (${rows.length - shown} left)</button>` : '';
    const more = document.getElementById('us-showmore');
    if (more) more.addEventListener('click', () => { shown += 25; render(); });

    const find = (id) => people.find((x) => String(x.user_id) === String(id));
    const refresh = async () => { await load(); render(); };
    body.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => editPerson(find(b.dataset.edit), refresh)));
    body.querySelectorAll('[data-flat]').forEach((b) => b.addEventListener('click', () => assignFlat(find(b.dataset.flat), refresh)));
    body.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => {
      const p = find(b.dataset.status);
      const next = p.status === 'active' ? 'suspended' : 'active';
      runBusy(b, async () => {
        if (next === 'suspended' && !(await askConfirm(`${p.full_name} will no longer be able to sign in.`, { title: 'Suspend this account?', okLabel: 'Suspend', danger: true }))) return;
        await Api.updateUserStatus(p.user_id, { status: next });
        toast(next === 'active' ? 'Account activated' : 'Account suspended');
        await refresh();
      });
    }));
    body.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      const p = find(b.dataset.del);
      runBusy(b, async () => {
        const msg = `${p.full_name}'s account will be removed. If it has any history (complaints, records, notifications) it is deactivated instead and its records are kept.`;
        if (!(await askConfirm(msg, { title: 'Remove this account?', okLabel: 'Remove', danger: true }))) return;
        const result = await Api.deleteUser(p.user_id);
        toast(result && result.deactivated ? 'Account deactivated — its records were kept' : 'Account deleted');
        await refresh();
      });
    }));
  };

  async function editPerson(p, refresh) {
    const v = await openDialog({
      title: 'Edit person', okLabel: 'Save changes',
      bodyHtml: `<div class="field"><label for="ed-name">Full name</label><input class="form-control" id="ed-name" maxlength="120" value="${escapeHtml(p.full_name)}"></div>
        <div class="field"><label>Email</label><input class="form-control" value="${escapeHtml(p.email)}" disabled></div>
        <div class="field"><label for="ed-phone">Phone</label><input class="form-control" id="ed-phone" maxlength="20" value="${escapeHtml(p.phone)}"></div>
        ${p.role === 'maintenance_staff' ? `<div class="field"><label for="ed-dept">Department / speciality</label><input class="form-control" id="ed-dept" maxlength="60" placeholder="e.g. Plumbing, Electrical" value="${escapeHtml(p.staff_category || '')}"></div>` : ''}`,
      collect: (d) => {
        const name = d.querySelector('#ed-name').value.trim();
        const phone = d.querySelector('#ed-phone').value.trim();
        if (!name) return { error: 'Name is required' };
        if (!/^[0-9+\-\s]{7,20}$/.test(phone)) return { error: 'Enter a valid phone number' };
        const dept = d.querySelector('#ed-dept');
        return { full_name: name, phone, staff_category: dept ? dept.value.trim() || undefined : undefined };
      },
    });
    if (!v) return;
    await runBusy(null, async () => { await Api.updateUser(p.user_id, v); toast('Saved'); await refresh(); });
  }

  async function assignFlat(p, refresh) {
    let flats;
    try { flats = (await Api.listApartments()).filter((a) => a.is_active); } catch (err) { toast(err.message, 'err'); return; }
    if (!flats.length) { toast('Add an apartment first', 'err'); return; }
    const v = await openDialog({
      title: `Flat for ${p.full_name}`, okLabel: 'Assign flat',
      bodyHtml: `<p class="muted">${flatOf[p.user_id] ? `Currently in <b>${escapeHtml(flatOf[p.user_id])}</b>. ` : ''}Assigning moves them and frees their old flat.</p>
        <div class="field"><label for="fl-sel">Flat</label><select class="form-select" id="fl-sel"><option value="">Choose…</option>${flats.map((a) => {
          const occ = a.ResidentApartments && a.ResidentApartments[0] && a.ResidentApartments[0].User;
          return `<option value="${a.apartment_id}">${escapeHtml(a.block)}-${escapeHtml(a.flat_number)}${occ ? ` — occupied by ${escapeHtml(occ.full_name)}` : ' — vacant'}</option>`;
        }).join('')}</select></div>`,
      collect: (d) => d.querySelector('#fl-sel').value || { error: 'Choose a flat' },
    });
    if (!v) return;
    await runBusy(null, async () => { await Api.assignApartment(p.user_id, { apartment_id: Number(v) }); toast('Flat assigned'); await refresh(); });
  }

  document.getElementById('us-add').addEventListener('click', async () => {
    const v = await openDialog({
      title: 'Add a person', okLabel: 'Create account',
      bodyHtml: `<div class="field"><label>Role</label><div class="seg" id="nu-role"><button type="button" data-v="resident" aria-pressed="true">Resident</button><button type="button" data-v="maintenance_staff" aria-pressed="false">Maintenance staff</button><button type="button" data-v="admin" aria-pressed="false">Admin</button></div></div>
        <div class="field"><label for="nu-name">Full name</label><input class="form-control" id="nu-name" maxlength="120"></div>
        <div class="form-grid"><div class="field"><label for="nu-email">Email</label><input class="form-control" id="nu-email" type="email"></div><div class="field"><label for="nu-phone">Phone</label><input class="form-control" id="nu-phone" type="tel" maxlength="20"></div></div>
        <div class="field" id="nu-dept-wrap" hidden><label for="nu-dept">Department / speciality</label><input class="form-control" id="nu-dept" maxlength="60" placeholder="e.g. Plumbing"></div>
        <div class="field"><label for="nu-pw">Temporary password</label><input class="form-control" id="nu-pw" type="password" autocomplete="new-password"><div class="hint">At least 8 characters. Ask them to change it after signing in.</div></div>`,
      onOpen: (d) => d.querySelector('#nu-role').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        d.querySelectorAll('#nu-role button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        d.querySelector('#nu-dept-wrap').hidden = b.dataset.v !== 'maintenance_staff';
      }),
      collect: (d) => {
        const role = d.querySelector('#nu-role [aria-pressed="true"]').dataset.v;
        const o = {
          role, full_name: d.querySelector('#nu-name').value.trim(), email: d.querySelector('#nu-email').value.trim(),
          phone: d.querySelector('#nu-phone').value.trim(), password: d.querySelector('#nu-pw').value,
        };
        if (!o.full_name) return { error: 'Name is required' };
        if (!/^\S+@\S+\.\S+$/.test(o.email)) return { error: 'Enter a valid email' };
        if (!/^[0-9+\-\s]{7,20}$/.test(o.phone)) return { error: 'Enter a valid phone number' };
        if (o.password.length < 8) return { error: 'Password must be at least 8 characters' };
        const dept = d.querySelector('#nu-dept').value.trim();
        if (role === 'maintenance_staff' && dept) o.staff_category = dept;
        return o;
      },
    });
    if (!v) return;
    await runBusy(null, async () => { await Api.createUser(v); toast('Account created'); tab = v.role; await load(); render(); });
  });
  document.getElementById('us-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; shown = 25; render(); } });
  document.getElementById('us-q').addEventListener('input', () => { shown = 25; render(); });
  document.getElementById('us-status').addEventListener('change', () => { shown = 25; render(); });
  try { await load(); render(); } catch (err) { document.getElementById('us-body').innerHTML = errorState(err.message); }
}
