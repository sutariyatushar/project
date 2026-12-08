import {
  debounce,
  escapeHtml,
  formatDate,
  generateSafeStoragePath,
  slugify,
  validateImageFile,
} from '../../shared/utils.js';
import {
  closeModal,
  confirmDialog,
  icon,
  openModal,
  renderEmptyState,
  renderIcons,
  renderSkeletonCards,
  showToast,
} from '../ui.js';

export async function renderGalleryView(container, ctx) {
  const { supabase } = ctx;
  let photos = [];
  let categories = [];
  let searchQuery = '';
  let categoryFilter = 'all';

  async function loadData() {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>Gallery Management</h2>
          <p>Directly upload multiple village photos, edit metadata, and organize by categories.</p>
        </div>
      </div>
      ${renderSkeletonCards(4)}
    `;

    const [photosRes, catsRes] = await Promise.all([
      supabase
        .from('gallery_photos')
        .select('*, gallery_categories(id, name, slug)')
        .eq('status', 'approved')
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase.from('gallery_categories').select('*').order('display_order', { ascending: true }).order('name'),
    ]);

    if (photosRes.error) {
      showToast(`Failed to load gallery: ${photosRes.error.message}`, 'error');
      return;
    }
    photos = photosRes.data || [];
    categories = catsRes.data || [];
    draw();
  }

  function getFiltered() {
    return photos.filter((p) => {
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const match =
          (p.title || '').toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q) ||
          (p.contributor_name || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }

  function draw() {
    const filtered = getFiltered();
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>Gallery Management</h2>
          <p>Directly upload multiple village photos, edit metadata, and organize by categories.</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-secondary" id="manage-gal-cats-btn">${icon('tag', 16)} Manage Categories</button>
          <button class="btn btn-primary" id="open-multi-upload-btn">${icon('upload', 16)} Upload Photos</button>
        </div>
      </div>

      <!-- Direct Multi-Image Upload Panel -->
      <div class="card" id="admin-upload-panel" style="margin-bottom:22px;">
        <h3 style="font-size:1rem;font-weight:700;margin-bottom:10px;">Direct Admin Multi-Photo Upload</h3>
        <div class="form-row" style="margin-bottom:12px;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="batch-category">Assign Category</label>
            <select id="batch-category" class="form-control">
              <option value="">— Uncategorized —</option>
              ${categories.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="batch-title-prefix">Default Title / Prefix (Optional)</label>
            <input id="batch-title-prefix" type="text" class="form-control" placeholder="e.g. Navratri Garba 2026 (leave blank to use filename)" />
          </div>
        </div>
        <div class="dropzone" id="admin-gallery-dropzone">
          <input type="file" id="admin-gallery-files" multiple accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" style="display:none;" />
          <div style="color:var(--brand);margin-bottom:6px;">${icon('images', 28)}</div>
          <p style="font-weight:600;color:var(--text);">Click or drag &amp; drop multiple photos here</p>
          <p style="font-size:0.82rem;color:var(--muted);">JPG, JPEG, PNG, WebP · Max 5 MB each · Auto-published immediately</p>
        </div>
        <div id="batch-upload-progress" style="display:none;margin-top:14px;">
          <div style="display:flex;justify-content:space-between;font-size:0.84rem;font-weight:600;">
            <span id="batch-progress-label">Uploading...</span>
            <span id="batch-progress-pct">0%</span>
          </div>
          <div class="progress-bar-track"><div class="progress-bar-fill" id="batch-progress-fill"></div></div>
        </div>
      </div>

      <!-- Filter Bar -->
      <div class="toolbar-bar card" style="padding:14px 16px;">
        <div class="toolbar-filters">
          <div class="search-input-wrap">
            ${icon('search', 16)}
            <input type="text" id="gal-search-input" class="form-control" placeholder="Search photo title, description..." value="${escapeHtml(searchQuery)}" />
          </div>
          <select id="gal-cat-filter" class="form-control" style="width:auto;min-width:180px;">
            <option value="all" ${categoryFilter === 'all' ? 'selected' : ''}>All Categories</option>
            ${categories.map((c) => `<option value="${escapeHtml(c.id)}" ${categoryFilter === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
          </select>
        </div>
        <div style="font-size:0.85rem;color:var(--muted);font-weight:500;">
          ${filtered.length} approved photos
        </div>
      </div>

      ${
        filtered.length === 0
          ? renderEmptyState({
              iconName: 'images',
              title: 'No Approved Gallery Photos Yet',
              subtitle: 'Upload photos above or approve public submissions in the Gallery Approval tab.',
            })
          : `
          <div class="media-grid">
            ${filtered
              .map(
                (p) => `
              <div class="media-card">
                <div class="media-thumb">
                  <img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.alt_text || p.title)}" loading="lazy" />
                </div>
                <div class="media-body">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
                    <div class="media-title">${escapeHtml(p.title)}</div>
                    <span class="badge ${p.is_admin_upload ? 'badge-info' : 'badge-success'}">${p.is_admin_upload ? 'Admin' : 'Public'}</span>
                  </div>
                  ${p.description ? `<p style="font-size:0.82rem;color:var(--text-secondary);">${escapeHtml(p.description)}</p>` : ''}
                  <div class="media-meta">
                    ${escapeHtml(p.gallery_categories?.name || 'Uncategorized')} · ${escapeHtml(formatDate(p.created_at))}
                    ${p.contributor_name ? `<br/>By: ${escapeHtml(p.contributor_name)}` : ''}
                  </div>
                  <div class="media-actions">
                    <button class="btn btn-secondary btn-sm edit-photo-btn" data-id="${escapeHtml(p.id)}" style="flex:1;">${icon('edit-3', 14)} Edit</button>
                    <button class="btn btn-danger-soft btn-sm delete-photo-btn" data-id="${escapeHtml(p.id)}">${icon('trash-2', 14)}</button>
                  </div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        `
      }
    `;
    renderIcons(container);

    const fileInput = document.getElementById('admin-gallery-files');
    const dropzone = document.getElementById('admin-gallery-dropzone');
    document.getElementById('open-multi-upload-btn')?.addEventListener('click', () => fileInput?.click());
    dropzone?.addEventListener('click', () => fileInput?.click());
    dropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer?.files?.length) handleBatchUpload(e.dataTransfer.files);
    });
    fileInput?.addEventListener('change', (e) => {
      if (e.target.files?.length) handleBatchUpload(e.target.files);
    });

    document.getElementById('manage-gal-cats-btn')?.addEventListener('click', openCategoryManager);
    document.getElementById('gal-search-input')?.addEventListener(
      'input',
      debounce((e) => {
        searchQuery = e.target.value;
        draw();
      }, 180)
    );
    document.getElementById('gal-cat-filter')?.addEventListener('change', (e) => {
      categoryFilter = e.target.value;
      draw();
    });

    container.querySelectorAll('.edit-photo-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const photo = photos.find((x) => x.id === btn.dataset.id);
        if (photo) openEditPhotoModal(photo);
      });
    });

    container.querySelectorAll('.delete-photo-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const photo = photos.find((x) => x.id === btn.dataset.id);
        if (!photo) return;
        const ok = await confirmDialog({
          title: 'Delete Gallery Photo',
          message: `Remove "${photo.title}" permanently from the public gallery and storage?`,
          confirmText: 'Delete Photo',
        });
        if (!ok) return;

        if (photo.storage_bucket && photo.storage_bucket !== 'local' && photo.storage_path) {
          await supabase.storage.from(photo.storage_bucket).remove([photo.storage_path]);
        }
        const { error } = await supabase.from('gallery_photos').delete().eq('id', photo.id);
        if (error) {
          showToast(error.message, 'error');
          return;
        }
        showToast('Photo deleted.');
        loadData();
      });
    });
  }

  async function handleBatchUpload(fileList) {
    const files = Array.from(fileList);
    if (!files.length) return;

    const categoryId = document.getElementById('batch-category').value || null;
    const prefix = document.getElementById('batch-title-prefix').value.trim();

    const progressWrap = document.getElementById('batch-upload-progress');
    const progressLabel = document.getElementById('batch-progress-label');
    const progressPct = document.getElementById('batch-progress-pct');
    const progressFill = document.getElementById('batch-progress-fill');
    progressWrap.style.display = 'block';

    let successCount = 0;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const pct = Math.round(((i + 0.2) / files.length) * 100);
      progressLabel.textContent = `Validating & uploading (${i + 1}/${files.length}): ${file.name}`;
      progressPct.textContent = `${pct}%`;
      progressFill.style.width = `${pct}%`;

      const check = await validateImageFile(file);
      if (!check.valid) {
        showToast(`${file.name}: ${check.error}`, 'error');
        continue;
      }

      const storagePath = generateSafeStoragePath('admin', check.ext);
      const { error: upErr } = await supabase.storage
        .from('gallery-approved')
        .upload(storagePath, file, { contentType: check.detectedMime, upsert: false });

      if (upErr) {
        showToast(`${file.name}: ${upErr.message}`, 'error');
        continue;
      }

      const { data: pub } = supabase.storage.from('gallery-approved').getPublicUrl(storagePath);
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim();
      const title = prefix ? (files.length > 1 ? `${prefix} #${i + 1}` : prefix) : baseName || 'Goradka Village Photo';

      const { error: dbErr } = await supabase.from('gallery_photos').insert({
        title: title.slice(0, 145),
        alt_text: title.slice(0, 145),
        image_url: pub.publicUrl,
        storage_bucket: 'gallery-approved',
        storage_path: storagePath,
        category_id: categoryId,
        status: 'approved',
        is_admin_upload: true,
        contributor_name: 'Goradka Admin',
      });

      if (dbErr) {
        showToast(`${file.name}: ${dbErr.message}`, 'error');
        continue;
      }
      successCount++;
    }

    progressFill.style.width = '100%';
    progressPct.textContent = '100%';
    if (successCount > 0) {
      showToast(`Uploaded ${successCount} photo(s) to public gallery.`);
      loadData();
    } else {
      progressWrap.style.display = 'none';
    }
  }

  function openEditPhotoModal(photo) {
    openModal({
      title: 'Edit Photo Details',
      maxWidth: '520px',
      bodyHtml: `
        <div style="margin-bottom:14px;">
          <img src="${escapeHtml(photo.image_url)}" alt="${escapeHtml(photo.title)}" style="width:100%;max-height:200px;object-fit:cover;border-radius:10px;" />
        </div>
        <div class="form-group">
          <label class="form-label" for="edit-photo-title">Title *</label>
          <input id="edit-photo-title" type="text" class="form-control" required value="${escapeHtml(photo.title)}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="edit-photo-desc">Description</label>
          <textarea id="edit-photo-desc" class="form-control" rows="2">${escapeHtml(photo.description || '')}</textarea>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="edit-photo-cat">Category</label>
            <select id="edit-photo-cat" class="form-control">
              <option value="">— Uncategorized —</option>
              ${categories.map((c) => `<option value="${escapeHtml(c.id)}" ${photo.category_id === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="edit-photo-order">Display Order</label>
            <input id="edit-photo-order" type="number" class="form-control" value="${Number(photo.display_order || 0)}" />
          </div>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="edit-photo-alt">SEO Alt Text</label>
          <input id="edit-photo-alt" type="text" class="form-control" value="${escapeHtml(photo.alt_text || photo.title)}" />
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="cancel-edit-photo">Cancel</button>
        <button type="button" class="btn btn-primary" id="save-edit-photo">Save Changes</button>
      `,
      onMount: () => {
        document.getElementById('cancel-edit-photo')?.addEventListener('click', closeModal);
        document.getElementById('save-edit-photo')?.addEventListener('click', async () => {
          const title = document.getElementById('edit-photo-title').value.trim();
          if (title.length < 2) {
            showToast('Title must be at least 2 characters.', 'error');
            return;
          }
          const { error } = await supabase
            .from('gallery_photos')
            .update({
              title,
              description: document.getElementById('edit-photo-desc').value.trim() || null,
              category_id: document.getElementById('edit-photo-cat').value || null,
              display_order: Number(document.getElementById('edit-photo-order').value || 0),
              alt_text: document.getElementById('edit-photo-alt').value.trim() || title,
            })
            .eq('id', photo.id);

          if (error) {
            showToast(error.message, 'error');
            return;
          }
          closeModal();
          showToast('Photo details updated.');
          loadData();
        });
      },
    });
  }

  function openCategoryManager() {
    openModal({
      title: 'Gallery Categories',
      maxWidth: '500px',
      bodyHtml: `
        <form id="new-gal-cat-form" style="display:flex;gap:8px;margin-bottom:16px;">
          <input type="text" id="new-gal-cat-name" class="form-control" placeholder="New category name..." required />
          <button type="submit" class="btn btn-primary">${icon('plus', 15)} Add</button>
        </form>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${categories
            .map(
              (c) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border);border-radius:8px;">
              <div><strong>${escapeHtml(c.name)}</strong></div>
              <button type="button" class="btn btn-danger-soft btn-sm del-gal-cat-btn" data-id="${escapeHtml(c.id)}">${icon('trash-2', 14)}</button>
            </div>
          `
            )
            .join('')}
        </div>
      `,
      onMount: (modalRoot) => {
        document.getElementById('new-gal-cat-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const name = document.getElementById('new-gal-cat-name').value.trim();
          if (!name) return;
          const { error } = await supabase
            .from('gallery_categories')
            .insert({ name, slug: slugify(name, 'gal'), display_order: categories.length + 1 });
          if (error) {
            showToast(error.message, 'error');
            return;
          }
          closeModal();
          showToast('Gallery category added.');
          loadData();
        });

        modalRoot.querySelectorAll('.del-gal-cat-btn').forEach((b) => {
          b.addEventListener('click', async () => {
            const { error } = await supabase.from('gallery_categories').delete().eq('id', b.dataset.id);
            if (error) {
              showToast(error.message, 'error');
              return;
            }
            closeModal();
            showToast('Category deleted.');
            loadData();
          });
        });
      },
    });
  }

  await loadData();
}
