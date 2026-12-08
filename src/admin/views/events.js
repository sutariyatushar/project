import {
  escapeHtml,
  formatDate,
  generateSafeStoragePath,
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

export async function renderEventsView(container, ctx) {
  const { supabase } = ctx;
  let events = [];

  async function loadData() {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>Events Management</h2>
          <p>Manage festivals, cultural programs, and community events displayed on the Events page.</p>
        </div>
        <button class="btn btn-primary" id="new-event-btn">${icon('plus', 16)} Create Event</button>
      </div>
      ${renderSkeletonCards(3)}
    `;
    renderIcons(container);

    const { data, error } = await supabase
      .from('events')
      .select('*')
      .order('display_order', { ascending: true })
      .order('event_date', { ascending: false });

    if (error) {
      showToast(`Failed to load events: ${error.message}`, 'error');
      return;
    }
    events = data || [];
    draw();
  }

  function draw() {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>Events Management</h2>
          <p>Manage festivals, cultural programs, and community events displayed on the Events page.</p>
        </div>
        <button class="btn btn-primary" id="new-event-btn">${icon('plus', 16)} Create Event</button>
      </div>

      ${
        events.length === 0
          ? renderEmptyState({
              iconName: 'calendar',
              title: 'No Events Created Yet',
              subtitle: 'Add village festivals, cultural programs, or upcoming gatherings.',
              actionHtml: `<button class="btn btn-primary" id="empty-new-event">${icon('plus', 16)} Create First Event</button>`,
            })
          : `
          <div class="media-grid">
            ${events
              .map((ev) => {
                const imgSrc = ev.image_url
                  ? ev.image_url.startsWith('http')
                    ? ev.image_url
                    : `../${ev.image_url}`
                  : '../img/holi.webp';
                return `
                  <div class="media-card">
                    <div class="media-thumb">
                      <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(ev.image_alt || ev.title)}" loading="lazy" />
                    </div>
                    <div class="media-body">
                      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                        <div class="media-title">${escapeHtml(ev.title)}</div>
                        <span class="badge ${ev.is_published ? 'badge-success' : 'badge-neutral'}">${ev.is_published ? 'Published' : 'Hidden'}</span>
                      </div>
                      ${ev.short_description ? `<div style="font-size:0.84rem;color:var(--brand-dark);font-weight:500;">${escapeHtml(ev.short_description)}</div>` : ''}
                      <div class="media-meta">
                        <strong>Date:</strong> ${escapeHtml(ev.event_date_label || (ev.event_date ? formatDate(ev.event_date) : 'TBA'))} ${ev.event_time ? `(${escapeHtml(ev.event_time)})` : ''}<br/>
                        <strong>Venue:</strong> ${escapeHtml(ev.venue || 'Goradka Village')}
                      </div>
                      <div class="media-actions">
                        <button class="btn btn-soft btn-sm toggle-ev-pub" data-id="${escapeHtml(ev.id)}">${ev.is_published ? 'Unpublish' : 'Publish'}</button>
                        <button class="btn btn-secondary btn-sm edit-ev-btn" data-id="${escapeHtml(ev.id)}" style="flex:1;">${icon('edit-3', 14)} Edit</button>
                        <button class="btn btn-danger-soft btn-sm delete-ev-btn" data-id="${escapeHtml(ev.id)}">${icon('trash-2', 14)}</button>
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

    document.getElementById('new-event-btn')?.addEventListener('click', () => openEventModal(null));
    document.getElementById('empty-new-event')?.addEventListener('click', () => openEventModal(null));

    container.querySelectorAll('.toggle-ev-pub').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ev = events.find((x) => x.id === btn.dataset.id);
        if (!ev) return;
        const { error } = await supabase
          .from('events')
          .update({ is_published: !ev.is_published })
          .eq('id', ev.id);
        if (error) {
          showToast(error.message, 'error');
          return;
        }
        showToast(ev.is_published ? 'Event unpublished.' : 'Event published!');
        loadData();
      });
    });

    container.querySelectorAll('.edit-ev-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ev = events.find((x) => x.id === btn.dataset.id);
        if (ev) openEventModal(ev);
      });
    });

    container.querySelectorAll('.delete-ev-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ev = events.find((x) => x.id === btn.dataset.id);
        if (!ev) return;
        const ok = await confirmDialog({
          title: 'Delete Event',
          message: `Delete event "${ev.title}"? This action cannot be undone.`,
          confirmText: 'Delete Event',
        });
        if (!ok) return;
        const { error } = await supabase.from('events').delete().eq('id', ev.id);
        if (error) {
          showToast(error.message, 'error');
          return;
        }
        showToast('Event deleted.');
        loadData();
      });
    });
  }

  function openEventModal(existing) {
    const isEdit = Boolean(existing);
    let imageUrl = existing?.image_url || '';

    openModal({
      title: isEdit ? 'Edit Event' : 'Create New Event',
      maxWidth: '620px',
      bodyHtml: `
        <form id="event-modal-form">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="ev-title">Event Title *</label>
              <input id="ev-title" type="text" class="form-control" required value="${escapeHtml(existing?.title || '')}" placeholder="e.g. NAVRATRI GARBA 2026" />
            </div>
            <div class="form-group">
              <label class="form-label" for="ev-short">Short Subtitle</label>
              <input id="ev-short" type="text" class="form-control" value="${escapeHtml(existing?.short_description || '')}" placeholder="e.g. Nine Nights of Devotion & Dance" />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="ev-date">Event Date</label>
              <input id="ev-date" type="date" class="form-control" value="${escapeHtml(existing?.event_date || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="ev-date-label">Display Date Label</label>
              <input id="ev-date-label" type="text" class="form-control" value="${escapeHtml(existing?.event_date_label || '')}" placeholder="e.g. March 14 – 15, 2026" />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="ev-time">Event Time</label>
              <input id="ev-time" type="text" class="form-control" value="${escapeHtml(existing?.event_time || '')}" placeholder="e.g. 6:30 PM onwards" />
            </div>
            <div class="form-group">
              <label class="form-label" for="ev-venue">Venue / Location</label>
              <input id="ev-venue" type="text" class="form-control" value="${escapeHtml(existing?.venue || 'Goradka Village')}" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Event Banner Image</label>
            <div style="display:flex;gap:10px;align-items:center;margin-bottom:8px;">
              <input id="ev-image-url" type="text" class="form-control" placeholder="https://... or img/holi.webp" value="${escapeHtml(imageUrl)}" />
              <input type="file" id="ev-image-file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" style="display:none;" />
              <button type="button" class="btn btn-soft btn-sm" id="ev-upload-btn">${icon('upload', 14)} Upload</button>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="ev-desc">Full Event Description *</label>
            <textarea id="ev-desc" class="form-control" rows="4" required placeholder="Describe the event details, traditions, and schedule...">${escapeHtml(existing?.description || '')}</textarea>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="ev-order">Display Order</label>
              <input id="ev-order" type="number" class="form-control" value="${Number(existing?.display_order ?? events.length + 1)}" />
            </div>
            <div class="form-group" style="display:flex;flex-direction:column;justify-content:center;gap:8px;padding-top:18px;">
              <label class="checkbox-row">
                <input type="checkbox" id="ev-published" ${!existing || existing.is_published ? 'checked' : ''} />
                Published (Visible publicly)
              </label>
              <label class="checkbox-row">
                <input type="checkbox" id="ev-featured" ${!existing || existing.is_featured ? 'checked' : ''} />
                Show in primary grid (unchecked = "All Events" toggle)
              </label>
            </div>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="cancel-ev-modal">Cancel</button>
        <button type="button" class="btn btn-primary" id="save-ev-modal">${icon('check', 16)} ${isEdit ? 'Update Event' : 'Create Event'}</button>
      `,
      onMount: () => {
        const fileInput = document.getElementById('ev-image-file');
        document.getElementById('ev-upload-btn')?.addEventListener('click', () => fileInput?.click());
        fileInput?.addEventListener('change', async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          const check = await validateImageFile(file);
          if (!check.valid) {
            showToast(check.error, 'error');
            return;
          }
          const btn = document.getElementById('ev-upload-btn');
          btn.disabled = true;
          btn.textContent = 'Uploading...';
          const storagePath = generateSafeStoragePath('events', check.ext);
          const { error } = await supabase.storage
            .from('site-media')
            .upload(storagePath, file, { contentType: check.detectedMime, upsert: false });
          btn.disabled = false;
          btn.innerHTML = `${icon('upload', 14)} Upload`;
          renderIcons(btn);
          if (error) {
            showToast(error.message, 'error');
            return;
          }
          const { data: pub } = supabase.storage.from('site-media').getPublicUrl(storagePath);
          document.getElementById('ev-image-url').value = pub.publicUrl;
          showToast('Event image uploaded.');
        });

        document.getElementById('cancel-ev-modal')?.addEventListener('click', closeModal);
        document.getElementById('save-ev-modal')?.addEventListener('click', async () => {
          const title = document.getElementById('ev-title').value.trim();
          const desc = document.getElementById('ev-desc').value.trim();
          if (!title || !desc) {
            showToast('Event title and description are required.', 'error');
            return;
          }

          const payload = {
            title,
            short_description: document.getElementById('ev-short').value.trim() || null,
            description: desc,
            image_url: document.getElementById('ev-image-url').value.trim() || null,
            image_alt: title,
            event_date: document.getElementById('ev-date').value || null,
            event_date_label: document.getElementById('ev-date-label').value.trim() || null,
            event_time: document.getElementById('ev-time').value.trim() || null,
            venue: document.getElementById('ev-venue').value.trim() || 'Goradka Village',
            display_order: Number(document.getElementById('ev-order').value || 0),
            is_published: document.getElementById('ev-published').checked,
            is_featured: document.getElementById('ev-featured').checked,
          };

          const btn = document.getElementById('save-ev-modal');
          btn.disabled = true;
          const res = isEdit
            ? await supabase.from('events').update(payload).eq('id', existing.id)
            : await supabase.from('events').insert(payload);
          btn.disabled = false;

          if (res.error) {
            showToast(res.error.message, 'error');
            return;
          }
          closeModal();
          showToast(isEdit ? 'Event updated.' : 'Event created.');
          loadData();
        });
      },
    });
  }

  await loadData();
}
