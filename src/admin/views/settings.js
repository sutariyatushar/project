import {
  escapeHtml,
  generateSafeStoragePath,
  validateImageFile,
} from '../../shared/utils.js';
import { icon, renderIcons, renderSkeletonRows, showToast } from '../ui.js';

export async function renderSettingsView(container, ctx) {
  const { supabase } = ctx;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2>Website Settings</h2>
        <p>Configure site identity, social media links, logo, favicon, announcements &amp; footer.</p>
      </div>
    </div>
    ${renderSkeletonRows(5)}
  `;

  const { data, error } = await supabase.from('website_settings').select('*').eq('id', 1).maybeSingle();
  if (error) {
    showToast(`Failed to load settings: ${error.message}`, 'error');
    return;
  }

  const s = data || {
    site_name: 'Goradka',
    site_tagline: 'Your Village | Your Pride',
    village_description: '',
    contact_email: '',
    contact_phone: '',
    social_links: {},
    logo_url: '',
    favicon_url: '',
    announcement_enabled: false,
    announcement_text: '',
    announcement_link: '',
    footer_about: '',
    footer_copyright: '',
  };
  const socials = s.social_links || {};

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2>Website Settings</h2>
        <p>Existing public website defaults remain preserved unless updated here.</p>
      </div>
      <button type="submit" form="website-settings-form" class="btn btn-primary" id="save-settings-top-btn">
        ${icon('check', 16)} Save Settings
      </button>
    </div>

    <form id="website-settings-form" style="display:flex;flex-direction:column;gap:20px;">
      <div class="two-col-grid">
        <div class="card">
          <h3 style="font-size:1.05rem;font-weight:700;margin-bottom:14px;">Village Identity &amp; Contact</h3>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="set-name">Website Name</label>
              <input id="set-name" type="text" class="form-control" required value="${escapeHtml(s.site_name || 'Goradka')}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="set-tagline">Tagline</label>
              <input id="set-tagline" type="text" class="form-control" value="${escapeHtml(s.site_tagline || '')}" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="set-desc">Village Description</label>
            <textarea id="set-desc" class="form-control" rows="3">${escapeHtml(s.village_description || '')}</textarea>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="set-email">Contact Email</label>
              <input id="set-email" type="email" class="form-control" value="${escapeHtml(s.contact_email || '')}" placeholder="info@goradka.in" />
            </div>
            <div class="form-group">
              <label class="form-label" for="set-phone">Contact Phone</label>
              <input id="set-phone" type="text" class="form-control" value="${escapeHtml(s.contact_phone || '')}" placeholder="+91 ..." />
            </div>
          </div>
        </div>

        <div class="card">
          <h3 style="font-size:1.05rem;font-weight:700;margin-bottom:14px;">Social Media Links</h3>
          <div class="form-group">
            <label class="form-label" for="soc-instagram">Instagram URL</label>
            <input id="soc-instagram" type="url" class="form-control" value="${escapeHtml(socials.instagram || '')}" placeholder="https://instagram.com/..." />
          </div>
          <div class="form-group">
            <label class="form-label" for="soc-facebook">Facebook URL</label>
            <input id="soc-facebook" type="url" class="form-control" value="${escapeHtml(socials.facebook || '')}" placeholder="https://facebook.com/..." />
          </div>
          <div class="form-group">
            <label class="form-label" for="soc-whatsapp">WhatsApp URL</label>
            <input id="soc-whatsapp" type="url" class="form-control" value="${escapeHtml(socials.whatsapp || '')}" placeholder="https://wa.me/..." />
          </div>
          <div class="form-row">
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="soc-twitter">Twitter / X URL</label>
              <input id="soc-twitter" type="url" class="form-control" value="${escapeHtml(socials.twitter || '')}" />
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="soc-youtube">YouTube URL</label>
              <input id="soc-youtube" type="url" class="form-control" value="${escapeHtml(socials.youtube || '')}" />
            </div>
          </div>
        </div>
      </div>

      <div class="two-col-grid">
        <div class="card">
          <h3 style="font-size:1.05rem;font-weight:700;margin-bottom:14px;">Website Logo &amp; Favicon</h3>
          <div class="form-group">
            <label class="form-label" for="set-logo-url">Logo Image URL</label>
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="set-logo-url" type="text" class="form-control" value="${escapeHtml(s.logo_url || '')}" placeholder="Leave blank for default text logo" />
              <input type="file" id="set-logo-file" accept=".jpg,.jpeg,.png,.webp,.svg,image/*" style="display:none;" />
              <button type="button" class="btn btn-soft btn-sm" id="upload-logo-btn">${icon('upload', 14)} Upload</button>
            </div>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="set-fav-url">Favicon URL</label>
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="set-fav-url" type="text" class="form-control" value="${escapeHtml(s.favicon_url || '')}" placeholder="Leave blank for default img/favicon.ico" />
              <input type="file" id="set-fav-file" accept=".png,.ico,.svg,.webp,image/*" style="display:none;" />
              <button type="button" class="btn btn-soft btn-sm" id="upload-fav-btn">${icon('upload', 14)} Upload</button>
            </div>
          </div>
        </div>

        <div class="card">
          <h3 style="font-size:1.05rem;font-weight:700;margin-bottom:14px;">Homepage Announcement &amp; Footer</h3>
          <div class="form-group">
            <label class="checkbox-row" style="margin-bottom:10px;">
              <input type="checkbox" id="set-ann-enabled" ${s.announcement_enabled ? 'checked' : ''} />
              Show Announcement Banner on Public Website
            </label>
            <input id="set-ann-text" type="text" class="form-control" placeholder="e.g. Gram Sabha meeting scheduled this Sunday at 10 AM." value="${escapeHtml(s.announcement_text || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="set-ann-link">Announcement Link (Optional)</label>
            <input id="set-ann-link" type="text" class="form-control" placeholder="e.g. events.html or https://..." value="${escapeHtml(s.announcement_link || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="set-footer-about">Footer About Text</label>
            <textarea id="set-footer-about" class="form-control" rows="2">${escapeHtml(s.footer_about || '')}</textarea>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="set-footer-copy">Footer Credit / Copyright</label>
            <input id="set-footer-copy" type="text" class="form-control" value="${escapeHtml(s.footer_copyright || '')}" />
          </div>
        </div>
      </div>
    </form>
  `;
  renderIcons(container);

  async function handleBrandingUpload(fileInputId, targetInputId, folder) {
    const fileInput = document.getElementById(fileInputId);
    const file = fileInput?.files?.[0];
    if (!file) return;
    const check = await validateImageFile(file, { allowIcons: true, maxSizeBytes: 5 * 1024 * 1024 });
    if (!check.valid) {
      showToast(check.error, 'error');
      return;
    }
    const storagePath = generateSafeStoragePath(`branding/${folder}`, check.ext);
    const { error: upErr } = await supabase.storage
      .from('site-media')
      .upload(storagePath, file, { contentType: check.detectedMime, upsert: false });
    if (upErr) {
      showToast(upErr.message, 'error');
      return;
    }
    const { data: pub } = supabase.storage.from('site-media').getPublicUrl(storagePath);
    document.getElementById(targetInputId).value = pub.publicUrl;
    showToast(`${folder} uploaded.`);
  }

  document.getElementById('upload-logo-btn')?.addEventListener('click', () => document.getElementById('set-logo-file')?.click());
  document.getElementById('set-logo-file')?.addEventListener('change', () => handleBrandingUpload('set-logo-file', 'set-logo-url', 'logo'));
  document.getElementById('upload-fav-btn')?.addEventListener('click', () => document.getElementById('set-fav-file')?.click());
  document.getElementById('set-fav-file')?.addEventListener('change', () => handleBrandingUpload('set-fav-file', 'set-fav-url', 'favicon'));

  document.getElementById('website-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('save-settings-top-btn');
    btn.disabled = true;

    const payload = {
      id: 1,
      site_name: document.getElementById('set-name').value.trim() || 'Goradka',
      site_tagline: document.getElementById('set-tagline').value.trim(),
      village_description: document.getElementById('set-desc').value.trim(),
      contact_email: document.getElementById('set-email').value.trim() || null,
      contact_phone: document.getElementById('set-phone').value.trim() || null,
      social_links: {
        instagram: document.getElementById('soc-instagram').value.trim(),
        facebook: document.getElementById('soc-facebook').value.trim(),
        whatsapp: document.getElementById('soc-whatsapp').value.trim(),
        twitter: document.getElementById('soc-twitter').value.trim(),
        youtube: document.getElementById('soc-youtube').value.trim(),
      },
      logo_url: document.getElementById('set-logo-url').value.trim() || null,
      favicon_url: document.getElementById('set-fav-url').value.trim() || null,
      announcement_enabled: document.getElementById('set-ann-enabled').checked,
      announcement_text: document.getElementById('set-ann-text').value.trim() || null,
      announcement_link: document.getElementById('set-ann-link').value.trim() || null,
      footer_about: document.getElementById('set-footer-about').value.trim(),
      footer_copyright: document.getElementById('set-footer-copy').value.trim() || null,
    };

    const { error: saveErr } = await supabase.from('website_settings').upsert(payload, { onConflict: 'id' });
    btn.disabled = false;

    if (saveErr) {
      showToast(saveErr.message, 'error');
      return;
    }
    showToast('Website settings saved!');
  });
}
