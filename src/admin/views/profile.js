import { escapeHtml, formatDateTime } from '../../shared/utils.js';
import { icon, renderIcons, showToast } from '../ui.js';

export async function renderProfileView(container, ctx) {
  const { supabase, adminProfile, onProfileUpdated } = ctx;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2>Admin Profile</h2>
        <p>Manage your administrator profile information and account password.</p>
      </div>
    </div>

    <div class="two-col-grid">
      <div class="card">
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:20px;padding-bottom:16px;border-bottom:1px solid var(--border);">
          <div class="admin-avatar" style="width:54px;height:54px;font-size:1.3rem;">
            ${escapeHtml((adminProfile.full_name || 'A').charAt(0).toUpperCase())}
          </div>
          <div>
            <h3 style="font-size:1.1rem;">${escapeHtml(adminProfile.full_name)}</h3>
            <div style="font-size:0.85rem;color:var(--muted);">${escapeHtml(adminProfile.email)}</div>
            <span class="badge badge-success" style="margin-top:4px;">Role: ${escapeHtml(adminProfile.role)}</span>
          </div>
        </div>

        <form id="profile-update-form">
          <div class="form-group">
            <label class="form-label" for="prof-name">Full Name</label>
            <input id="prof-name" type="text" class="form-control" required value="${escapeHtml(adminProfile.full_name || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="prof-phone">Contact Phone</label>
            <input id="prof-phone" type="text" class="form-control" value="${escapeHtml(adminProfile.phone || '')}" placeholder="Optional phone number" />
          </div>
          <div class="form-group">
            <label class="form-label">Last Login</label>
            <input type="text" class="form-control" disabled value="${escapeHtml(adminProfile.last_login_at ? formatDateTime(adminProfile.last_login_at) : 'Current session')}" />
          </div>
          <button type="submit" class="btn btn-primary" id="save-profile-btn">
            ${icon('check', 16)} Save Profile
          </button>
        </form>
      </div>

      <div class="card">
        <h3 style="font-size:1.05rem;font-weight:700;margin-bottom:6px;">Security &amp; Password</h3>
        <p style="font-size:0.85rem;color:var(--muted);margin-bottom:18px;">Update your Supabase Auth administrator password.</p>
        <form id="password-change-form">
          <div class="form-group">
            <label class="form-label" for="prof-new-pw">New Password</label>
            <input id="prof-new-pw" type="password" class="form-control" minlength="8" required placeholder="Minimum 8 characters" />
          </div>
          <div class="form-group">
            <label class="form-label" for="prof-confirm-pw">Confirm New Password</label>
            <input id="prof-confirm-pw" type="password" class="form-control" minlength="8" required placeholder="Re-enter new password" />
          </div>
          <button type="submit" class="btn btn-secondary" id="change-pw-btn">
            ${icon('key-round', 16)} Change Password
          </button>
        </form>
      </div>
    </div>
  `;
  renderIcons(container);

  document.getElementById('profile-update-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = document.getElementById('prof-name').value.trim();
    const phone = document.getElementById('prof-phone').value.trim();
    if (!fullName) {
      showToast('Full name is required.', 'error');
      return;
    }
    const btn = document.getElementById('save-profile-btn');
    btn.disabled = true;
    const { data, error } = await supabase
      .from('admin_users')
      .update({ full_name: fullName, phone: phone || null })
      .eq('id', adminProfile.id)
      .select()
      .single();
    btn.disabled = false;
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    onProfileUpdated(data);
    showToast('Profile updated successfully.');
  });

  document.getElementById('password-change-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = document.getElementById('prof-new-pw').value;
    const cpw = document.getElementById('prof-confirm-pw').value;
    if (pw.length < 8) {
      showToast('Password must be at least 8 characters.', 'error');
      return;
    }
    if (pw !== cpw) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    const btn = document.getElementById('change-pw-btn');
    btn.disabled = true;
    const { error } = await supabase.auth.updateUser({ password: pw });
    btn.disabled = false;
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    document.getElementById('password-change-form').reset();
    showToast('Password changed successfully.');
  });
}
