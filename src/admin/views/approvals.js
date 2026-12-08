import { escapeHtml, formatDateTime, generateSafeStoragePath } from '../../shared/utils.js';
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

export async function renderApprovalsView(container, ctx) {
  const { supabase } = ctx;
  let activeTab = 'pending'; // 'pending' | 'approved' | 'rejected'
  let photos = [];
  let categories = [];
  let previewUrls = new Map();

  async function loadData() {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>Gallery Approval Queue</h2>
          <p>Review public photo submissions securely before publishing to the Goradka Gallery.</p>
        </div>
      </div>
      ${renderSkeletonCards(4)}
    `;

    const [photosRes, catsRes] = await Promise.all([
      supabase
        .from('gallery_photos')
        .select('*, gallery_categories(id, name)')
        .order('created_at', { ascending: false }),
      supabase.from('gallery_categories').select('*').order('display_order').order('name'),
    ]);

    if (photosRes.error) {
      showToast(`Failed to load submissions: ${photosRes.error.message}`, 'error');
      return;
    }

    photos = photosRes.data || [];
    categories = catsRes.data || [];

    const pendingCount = photos.filter((p) => p.status === 'pending').length;
    ctx.updatePendingBadge(pendingCount);

    // Generate short-lived signed URLs for private 'gallery-pending' items (only admins can do this via RLS)
    previewUrls = new Map();
    const privateItems = photos.filter((p) => p.storage_bucket === 'gallery-pending' && p.storage_path);
    await Promise.all(
      privateItems.map(async (item) => {
        const { data } = await supabase.storage.from('gallery-pending').createSignedUrl(item.storage_path, 300);
        if (data?.signedUrl) {
          previewUrls.set(item.id, data.signedUrl);
        }
      })
    );

    draw();
  }

  function draw() {
    const counts = {
      pending: photos.filter((p) => p.status === 'pending').length,
      approved: photos.filter((p) => p.status === 'approved').length,
      rejected: photos.filter((p) => p.status === 'rejected').length,
    };

    const filtered = photos.filter((p) => p.status === activeTab);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>Gallery Approval Queue</h2>
          <p>Pending and rejected submissions are stored in a private bucket and never exposed publicly.</p>
        </div>
        <button class="btn btn-secondary" id="refresh-approvals-btn">${icon('refresh-cw', 16)} Refresh</button>
      </div>

      <div class="tabs-bar">
        <button class="tab-btn ${activeTab === 'pending' ? 'active' : ''}" data-tab="pending">
          ${icon('clock', 16)} Pending Submissions <span class="badge badge-warning">${counts.pending}</span>
        </button>
        <button class="tab-btn ${activeTab === 'approved' ? 'active' : ''}" data-tab="approved">
          ${icon('check-circle-2', 16)} Approved Photos <span class="badge badge-success">${counts.approved}</span>
        </button>
        <button class="tab-btn ${activeTab === 'rejected' ? 'active' : ''}" data-tab="rejected">
          ${icon('x-circle', 16)} Rejected <span class="badge badge-danger">${counts.rejected}</span>
        </button>
      </div>

      ${
        filtered.length === 0
          ? renderEmptyState({
              iconName: activeTab === 'pending' ? 'check-circle-2' : 'images',
              title:
                activeTab === 'pending'
                  ? 'No Pending Submissions'
                  : activeTab === 'approved'
                  ? 'No Approved Photos'
                  : 'No Rejected Submissions',
              subtitle:
                activeTab === 'pending'
                  ? 'All visitor photo submissions have been reviewed.'
                  : 'Items matching this status will appear here.',
            })
          : `
          <div class="media-grid">
            ${filtered
              .map((p) => {
                const imgUrl = p.image_url || previewUrls.get(p.id) || '';
                const badgeCls =
                  p.status === 'approved' ? 'badge-success' : p.status === 'rejected' ? 'badge-danger' : 'badge-warning';
                return `
                  <div class="media-card">
                    <div class="media-thumb" style="cursor:pointer;" data-preview-id="${escapeHtml(p.id)}">
                      ${
                        imgUrl
                          ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(p.title)}" loading="lazy" />`
                          : `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:0.82rem;">Preview unavailable</div>`
                      }
                    </div>
                    <div class="media-body">
                      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                        <div class="media-title">${escapeHtml(p.title)}</div>
                        <span class="badge ${badgeCls}">${escapeHtml(p.status)}</span>
                      </div>
                      ${p.description ? `<p style="font-size:0.82rem;color:var(--text-secondary);">${escapeHtml(p.description)}</p>` : ''}
                      <div class="media-meta">
                        <strong>Contributor:</strong> ${escapeHtml(p.contributor_name || 'Goradka Admin')}<br/>
                        ${p.contributor_contact ? `<strong>Contact:</strong> ${escapeHtml(p.contributor_contact)}<br/>` : ''}
                        <strong>Submitted:</strong> ${escapeHtml(formatDateTime(p.created_at))}
                        ${p.rejection_reason ? `<br/><span style="color:var(--danger);"><strong>Reason:</strong> ${escapeHtml(p.rejection_reason)}</span>` : ''}
                      </div>

                      ${
                        p.status === 'pending'
                          ? `
                        <div class="form-group" style="margin:6px 0 0;">
                          <select class="form-control approval-cat-select" data-id="${escapeHtml(p.id)}" style="padding:6px 8px;font-size:0.82rem;">
                            <option value="">Category: ${escapeHtml(p.gallery_categories?.name || 'Uncategorized')}</option>
                            ${categories.map((c) => `<option value="${escapeHtml(c.id)}" ${p.category_id === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
                          </select>
                        </div>
                      `
                          : ''
                      }

                      <div class="media-actions">
                        ${
                          p.status !== 'approved'
                            ? `<button class="btn btn-primary btn-sm approve-btn" data-id="${escapeHtml(p.id)}" style="flex:1;">${icon('check', 14)} Approve</button>`
                            : ''
                        }
                        ${
                          p.status === 'pending'
                            ? `<button class="btn btn-warning-soft btn-sm reject-btn" data-id="${escapeHtml(p.id)}">${icon('x-circle', 14)} Reject</button>`
                            : ''
                        }
                        <button class="btn btn-danger-soft btn-sm delete-sub-btn" data-id="${escapeHtml(p.id)}" title="Delete Permanently">${icon('trash-2', 14)}</button>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
      }
    `;
    renderIcons(container);

    document.getElementById('refresh-approvals-btn')?.addEventListener('click', loadData);

    container.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        draw();
      });
    });

    container.querySelectorAll('[data-preview-id]').forEach((thumb) => {
      thumb.addEventListener('click', () => {
        const photo = photos.find((x) => x.id === thumb.dataset.previewId);
        if (!photo) return;
        const url = photo.image_url || previewUrls.get(photo.id);
        if (!url) return;
        openModal({
          title: photo.title,
          maxWidth: '720px',
          bodyHtml: `
            <img src="${escapeHtml(url)}" alt="${escapeHtml(photo.title)}" style="width:100%;max-height:65vh;object-fit:contain;border-radius:10px;background:#111;" />
            <div style="margin-top:14px;font-size:0.9rem;color:var(--text-secondary);">
              ${photo.description ? `<p style="margin-bottom:8px;">${escapeHtml(photo.description)}</p>` : ''}
              <p><strong>Contributor:</strong> ${escapeHtml(photo.contributor_name || 'N/A')} ${photo.contributor_contact ? `(${escapeHtml(photo.contributor_contact)})` : ''}</p>
            </div>
          `,
        });
      });
    });

    container.querySelectorAll('.approve-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const photo = photos.find((x) => x.id === btn.dataset.id);
        if (!photo) return;
        btn.disabled = true;
        btn.textContent = 'Approving...';
        await approvePhoto(photo, container.querySelector(`.approval-cat-select[data-id="${photo.id}"]`)?.value || photo.category_id);
      });
    });

    container.querySelectorAll('.reject-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const photo = photos.find((x) => x.id === btn.dataset.id);
        if (!photo) return;
        openModal({
          title: 'Reject Photo Submission',
          maxWidth: '440px',
          bodyHtml: `
            <p style="font-size:0.9rem;color:var(--text-secondary);margin-bottom:12px;">Reject "<strong>${escapeHtml(photo.title)}</strong>"? It will remain hidden from the public gallery.</p>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="reject-reason-input">Rejection Reason (Internal note, optional)</label>
              <input id="reject-reason-input" type="text" class="form-control" placeholder="e.g. Blurry photo, off-topic, duplicate" />
            </div>
          `,
          footerHtml: `
            <button type="button" class="btn btn-secondary" id="cancel-reject">Cancel</button>
            <button type="button" class="btn btn-danger" id="confirm-reject">Reject Submission</button>
          `,
          onMount: () => {
            document.getElementById('cancel-reject')?.addEventListener('click', closeModal);
            document.getElementById('confirm-reject')?.addEventListener('click', async () => {
              const reason = document.getElementById('reject-reason-input').value.trim();
              const { error } = await supabase
                .from('gallery_photos')
                .update({ status: 'rejected', rejection_reason: reason || null })
                .eq('id', photo.id);
              if (error) {
                showToast(error.message, 'error');
                return;
              }
              closeModal();
              showToast('Submission marked as rejected.');
              loadData();
            });
          },
        });
      });
    });

    container.querySelectorAll('.delete-sub-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const photo = photos.find((x) => x.id === btn.dataset.id);
        if (!photo) return;
        const ok = await confirmDialog({
          title: 'Delete Submission Permanently',
          message: `Delete "${photo.title}" from database and storage? This cannot be undone.`,
          confirmText: 'Delete Permanently',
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
        showToast('Submission permanently deleted.');
        loadData();
      });
    });
  }

  /**
   * Securely promotes a photo from private 'gallery-pending' storage to public 'gallery-approved' storage,
   * updates DB status to 'approved', and deletes the temporary pending file.
   */
  async function approvePhoto(photo, selectedCategoryId) {
    try {
      let finalPublicUrl = photo.image_url;
      let finalBucket = photo.storage_bucket;
      let finalPath = photo.storage_path;

      if (photo.storage_bucket === 'gallery-pending' && photo.storage_path) {
        const { data: blob, error: dlErr } = await supabase.storage
          .from('gallery-pending')
          .download(photo.storage_path);
        if (dlErr || !blob) {
          throw new Error(dlErr?.message || 'Could not read pending image from private storage.');
        }

        const ext = (photo.storage_path.split('.').pop() || 'jpg').toLowerCase();
        const newPath = generateSafeStoragePath('approved', ext);

        const { error: upErr } = await supabase.storage
          .from('gallery-approved')
          .upload(newPath, blob, { contentType: blob.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`, upsert: false });

        if (upErr) {
          throw new Error(`Could not publish image to approved storage: ${upErr.message}`);
        }

        const { data: pub } = supabase.storage.from('gallery-approved').getPublicUrl(newPath);
        finalPublicUrl = pub.publicUrl;
        finalBucket = 'gallery-approved';
        finalPath = newPath;

        // Remove original file from private pending bucket
        await supabase.storage.from('gallery-pending').remove([photo.storage_path]);
      }

      const { error: dbErr } = await supabase
        .from('gallery_photos')
        .update({
          status: 'approved',
          image_url: finalPublicUrl,
          storage_bucket: finalBucket,
          storage_path: finalPath,
          category_id: selectedCategoryId || null,
          alt_text: photo.alt_text || photo.title,
          approved_at: new Date().toISOString(),
        })
        .eq('id', photo.id);

      if (dbErr) throw new Error(dbErr.message);

      showToast(`"${photo.title}" approved and published to the public gallery!`);
      await loadData();
    } catch (err) {
      showToast(err.message || 'Approval failed.', 'error');
      draw();
    }
  }

  await loadData();
}
