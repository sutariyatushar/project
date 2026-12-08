import {
  CALL_DIRECTORY_CATEGORIES,
  debounce,
  escapeHtml,
  sanitizePhoneForTel,
} from '../../shared/utils.js';
import {
  closeModal,
  confirmDialog,
  icon,
  openModal,
  renderEmptyState,
  renderIcons,
  renderSkeletonRows,
  showToast,
} from '../ui.js';

export async function renderDirectoryView(container, ctx) {
  const { supabase } = ctx;
  let contacts = [];
  let searchQuery = '';
  let categoryFilter = 'all';
  let statusFilter = 'all';

  async function loadData() {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>Call Directory Management</h2>
          <p>Manage village officials, emergency contacts, and public directory entries.</p>
        </div>
        <button class="btn btn-primary" id="add-contact-btn">${icon('plus', 16)} Add Contact</button>
      </div>
      ${renderSkeletonRows(6)}
    `;
    renderIcons(container);

    const { data, error } = await supabase
      .from('call_directory')
      .select('*')
      .order('display_order', { ascending: true })
      .order('name', { ascending: true });

    if (error) {
      showToast(`Failed to load directory: ${error.message}`, 'error');
      return;
    }
    contacts = data || [];
    draw();
  }

  function getFiltered() {
    return contacts.filter((c) => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (statusFilter === 'active' && !c.is_active) return false;
      if (statusFilter === 'inactive' && c.is_active) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const hit =
          (c.name || '').toLowerCase().includes(q) ||
          (c.designation || '').toLowerCase().includes(q) ||
          (c.category || '').toLowerCase().includes(q) ||
          (c.mobile_number || '').includes(q) ||
          (c.alternate_number || '').includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }

  function draw() {
    const filtered = getFiltered();
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>Call Directory Management</h2>
          <p>Manage village officials, emergency contacts, and public directory entries.</p>
        </div>
        <button class="btn btn-primary" id="add-contact-btn">${icon('plus', 16)} Add Contact</button>
      </div>

      <div class="toolbar-bar card" style="padding:14px 16px;">
        <div class="toolbar-filters">
          <div class="search-input-wrap">
            ${icon('search', 16)}
            <input type="text" id="dir-search" class="form-control" placeholder="Search name, designation, number..." value="${escapeHtml(searchQuery)}" />
          </div>
          <select id="dir-cat-filter" class="form-control" style="width:auto;min-width:190px;">
            <option value="all" ${categoryFilter === 'all' ? 'selected' : ''}>All Categories</option>
            ${CALL_DIRECTORY_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}" ${categoryFilter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
          </select>
          <select id="dir-status-filter" class="form-control" style="width:auto;min-width:130px;">
            <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>All Status</option>
            <option value="active" ${statusFilter === 'active' ? 'selected' : ''}>Active Only</option>
            <option value="inactive" ${statusFilter === 'inactive' ? 'selected' : ''}>Inactive Only</option>
          </select>
        </div>
        <div style="font-size:0.85rem;color:var(--muted);font-weight:500;">
          ${filtered.length} of ${contacts.length} contacts
        </div>
      </div>

      ${
        filtered.length === 0
          ? renderEmptyState({
              iconName: 'phone',
              title: 'No Contacts Found',
              subtitle: contacts.length === 0 ? 'Add village emergency, Panchayat, and resident phone numbers.' : 'Try changing your search or category filter.',
              actionHtml: `<button class="btn btn-primary" id="empty-add-contact">${icon('plus', 16)} Add First Contact</button>`,
            })
          : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Person / Department</th>
                  <th>Category</th>
                  <th>Mobile Number</th>
                  <th>Status</th>
                  <th style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map(
                    (c) => `
                  <tr>
                    <td style="width:70px;font-weight:600;color:var(--muted);">#${Number(c.display_order || 0)}</td>
                    <td>
                      <div style="font-weight:600;">${escapeHtml(c.name)}</div>
                      <div style="font-size:0.8rem;color:var(--muted);">${escapeHtml(c.designation || '')}</div>
                    </td>
                    <td><span class="badge badge-info">${escapeHtml(c.category)}</span></td>
                    <td>
                      <a href="tel:${escapeHtml(sanitizePhoneForTel(c.mobile_number))}" style="font-weight:600;">
                        ${escapeHtml(c.mobile_number)}
                      </a>
                      ${
                        c.alternate_number
                          ? `<div style="font-size:0.78rem;color:var(--muted);">Alt: ${escapeHtml(c.alternate_number)}</div>`
                          : ''
                      }
                    </td>
                    <td>
                      <button class="badge ${c.is_active ? 'badge-success' : 'badge-neutral'} toggle-active-btn" data-id="${escapeHtml(c.id)}" style="border:none;cursor:pointer;" title="Click to toggle Active/Inactive">
                        ${c.is_active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td>
                      <div class="row-actions" style="justify-content:flex-end;">
                        <button class="btn btn-secondary btn-sm edit-contact-btn" data-id="${escapeHtml(c.id)}" title="Edit">${icon('edit-3', 14)}</button>
                        <button class="btn btn-danger-soft btn-sm delete-contact-btn" data-id="${escapeHtml(c.id)}" title="Delete">${icon('trash-2', 14)}</button>
                      </div>
                    </td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
      }
    `;
    renderIcons(container);

    document.getElementById('add-contact-btn')?.addEventListener('click', () => openContactModal(null));
    document.getElementById('empty-add-contact')?.addEventListener('click', () => openContactModal(null));

    document.getElementById('dir-search')?.addEventListener(
      'input',
      debounce((e) => {
        searchQuery = e.target.value;
        draw();
      }, 160)
    );
    document.getElementById('dir-cat-filter')?.addEventListener('change', (e) => {
      categoryFilter = e.target.value;
      draw();
    });
    document.getElementById('dir-status-filter')?.addEventListener('change', (e) => {
      statusFilter = e.target.value;
      draw();
    });

    container.querySelectorAll('.toggle-active-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const contact = contacts.find((x) => x.id === btn.dataset.id);
        if (!contact) return;
        const { error } = await supabase
          .from('call_directory')
          .update({ is_active: !contact.is_active })
          .eq('id', contact.id);
        if (error) {
          showToast(error.message, 'error');
          return;
        }
        showToast(`${contact.name} marked as ${!contact.is_active ? 'Active' : 'Inactive'}.`);
        loadData();
      });
    });

    container.querySelectorAll('.edit-contact-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const contact = contacts.find((x) => x.id === btn.dataset.id);
        if (contact) openContactModal(contact);
      });
    });

    container.querySelectorAll('.delete-contact-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const contact = contacts.find((x) => x.id === btn.dataset.id);
        if (!contact) return;
        const ok = await confirmDialog({
          title: 'Delete Contact',
          message: `Remove "${contact.name}" (${contact.mobile_number}) from the Call Directory?`,
          confirmText: 'Delete Contact',
        });
        if (!ok) return;
        const { error } = await supabase.from('call_directory').delete().eq('id', contact.id);
        if (error) {
          showToast(error.message, 'error');
          return;
        }
        showToast('Contact deleted.');
        loadData();
      });
    });
  }

  function openContactModal(existing) {
    const isEdit = Boolean(existing);
    openModal({
      title: isEdit ? 'Edit Contact' : 'Add New Directory Contact',
      maxWidth: '560px',
      bodyHtml: `
        <form id="contact-modal-form">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="c-name">Person / Department Name *</label>
              <input id="c-name" type="text" class="form-control" required value="${escapeHtml(existing?.name || '')}" placeholder="e.g. Rajubhai V. Solanki" />
            </div>
            <div class="form-group">
              <label class="form-label" for="c-desig">Designation</label>
              <input id="c-desig" type="text" class="form-control" value="${escapeHtml(existing?.designation || '')}" placeholder="e.g. Sarpanch, Talati, Doctor" />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="c-cat">Category *</label>
              <select id="c-cat" class="form-control" required>
                ${CALL_DIRECTORY_CATEGORIES.map((cat) => `<option value="${escapeHtml(cat)}" ${(existing?.category || 'Other Important Contacts') === cat ? 'selected' : ''}>${escapeHtml(cat)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="c-order">Display Order</label>
              <input id="c-order" type="number" class="form-control" value="${Number(existing?.display_order ?? contacts.length + 1)}" />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="c-mobile">Mobile Number *</label>
              <input id="c-mobile" type="tel" class="form-control" required value="${escapeHtml(existing?.mobile_number || '')}" placeholder="10-digit or helpline number" />
            </div>
            <div class="form-group">
              <label class="form-label" for="c-alt">Alternate Number (Optional)</label>
              <input id="c-alt" type="tel" class="form-control" value="${escapeHtml(existing?.alternate_number || '')}" placeholder="Optional secondary number" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="c-desc">Description / Notes</label>
            <textarea id="c-desc" class="form-control" rows="2" placeholder="Office hours, service details, or location">${escapeHtml(existing?.description || '')}</textarea>
          </div>

          <label class="checkbox-row">
            <input type="checkbox" id="c-active" ${!existing || existing.is_active ? 'checked' : ''} />
            Active (Visible on Public Call Directory)
          </label>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="cancel-contact-modal">Cancel</button>
        <button type="button" class="btn btn-primary" id="save-contact-modal">${icon('check', 16)} ${isEdit ? 'Save Changes' : 'Add Contact'}</button>
      `,
      onMount: () => {
        document.getElementById('cancel-contact-modal')?.addEventListener('click', closeModal);
        document.getElementById('save-contact-modal')?.addEventListener('click', async () => {
          const name = document.getElementById('c-name').value.trim();
          const mobile = document.getElementById('c-mobile').value.trim();
          if (!name || mobile.length < 3) {
            showToast('Name and valid mobile number are required.', 'error');
            return;
          }

          const payload = {
            name,
            designation: document.getElementById('c-desig').value.trim() || null,
            category: document.getElementById('c-cat').value,
            mobile_number: mobile,
            alternate_number: document.getElementById('c-alt').value.trim() || null,
            description: document.getElementById('c-desc').value.trim() || null,
            display_order: Number(document.getElementById('c-order').value || 100),
            is_active: document.getElementById('c-active').checked,
          };

          const btn = document.getElementById('save-contact-modal');
          btn.disabled = true;

          const res = isEdit
            ? await supabase.from('call_directory').update(payload).eq('id', existing.id)
            : await supabase.from('call_directory').insert(payload);

          btn.disabled = false;
          if (res.error) {
            showToast(res.error.message, 'error');
            return;
          }
          closeModal();
          showToast(isEdit ? 'Contact updated.' : 'Contact added to directory.');
          loadData();
        });
      },
    });
  }

  await loadData();
}
