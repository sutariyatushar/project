import { getSupabaseClient, getSupabaseConfigError, isSupabaseConfigured } from '../shared/supabase.js';
import { escapeHtml } from '../shared/utils.js';
import { icon, renderIcons, showToast } from './ui.js';

/**
 * Verifies that the authenticated Supabase Auth user is an active member of public.admin_users.
 * Never trusts client-side role checks alone — RLS enforces this on every DB query as well.
 */
export async function verifyAdminMembership(supabase, sessionUser) {
  if (!supabase || !sessionUser) return null;

  const { data, error } = await supabase
    .from('admin_users')
    .select('id, user_id, email, full_name, role, phone, avatar_url, is_active, last_login_at')
    .eq('user_id', sessionUser.id)
    .eq('is_active', true)
    .maybeSingle();

  if (error || !data) {
    return null;
  }
  return data;
}

export function renderConfigMissingScreen(rootEl) {
  const err = getSupabaseConfigError();
  rootEl.innerHTML = `
    <div class="auth-wrapper">
      <div class="auth-card" style="max-width:560px;">
        <div class="auth-brand">
          <div class="auth-logo">${icon('leaf', 24)}</div>
          <div>
            <h1>Goradka Admin Panel</h1>
            <p>Configuration Required</p>
          </div>
        </div>
        <div class="alert-box alert-warning">
          ${icon('alert-triangle', 20)}
          <div>
            <strong>Supabase Environment Variables Missing:</strong><br/>
            ${escapeHtml(err || 'Please configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')}
          </div>
        </div>
        <div style="font-size:0.9rem;color:var(--text-secondary);line-height:1.65;">
          <p style="margin-bottom:10px;"><strong>To activate the backend:</strong></p>
          <ol style="padding-left:20px;margin-bottom:16px;">
            <li>Create a Supabase project and run the SQL migrations in <code>supabase/migrations/</code>.</li>
            <li>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in your <code>.env</code> file (local) or Netlify Environment Variables.</li>
            <li>Run <code>npm run build</code> to bundle the public keys safely.</li>
            <li>Create your first admin user in Supabase Auth and insert their UUID into <code>public.admin_users</code>.</li>
          </ol>
          <a href="../index.html" class="btn btn-secondary">${icon('external-link', 16)} Back to Goradka Website</a>
        </div>
      </div>
    </div>
  `;
  renderIcons(rootEl);
}

export function renderAuthScreen(rootEl, { mode = 'login', initialError = '', onAuthenticated }) {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    renderConfigMissingScreen(rootEl);
    return;
  }

  let currentMode = mode; // 'login' | 'forgot' | 'recovery'

  function draw() {
    if (currentMode === 'recovery') {
      rootEl.innerHTML = `
        <div class="auth-wrapper">
          <div class="auth-card">
            <div class="auth-brand">
              <div class="auth-logo">${icon('key-round', 22)}</div>
              <div>
                <h1>Goradka Village</h1>
                <p>Admin Security</p>
              </div>
            </div>
            <h2 class="auth-title">Set New Password</h2>
            <p class="auth-subtitle">Enter a strong new password for your administrator account.</p>
            <div id="auth-error-slot"></div>
            <form id="recovery-form">
              <div class="form-group">
                <label class="form-label" for="new-password">New Password</label>
                <input id="new-password" type="password" class="form-control" minlength="8" required placeholder="Minimum 8 characters" />
              </div>
              <div class="form-group">
                <label class="form-label" for="confirm-password">Confirm New Password</label>
                <input id="confirm-password" type="password" class="form-control" minlength="8" required placeholder="Re-enter password" />
              </div>
              <button type="submit" class="btn btn-primary" style="width:100%;" id="recovery-submit">
                ${icon('lock', 16)} Update Password
              </button>
            </form>
          </div>
        </div>
      `;
      renderIcons(rootEl);
      document.getElementById('recovery-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const pw = document.getElementById('new-password').value;
        const cpw = document.getElementById('confirm-password').value;
        const errSlot = document.getElementById('auth-error-slot');
        if (pw !== cpw) {
          errSlot.innerHTML = `<div class="alert-box alert-error">${icon('alert-triangle', 16)}<span>Passwords do not match.</span></div>`;
          renderIcons(errSlot);
          return;
        }
        const btn = document.getElementById('recovery-submit');
        btn.disabled = true;
        const { error } = await supabase.auth.updateUser({ password: pw });
        btn.disabled = false;
        if (error) {
          errSlot.innerHTML = `<div class="alert-box alert-error">${icon('alert-triangle', 16)}<span>${escapeHtml(error.message)}</span></div>`;
          renderIcons(errSlot);
          return;
        }
        showToast('Password updated successfully! Signing into admin panel...');
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user) {
          const adminProfile = await verifyAdminMembership(supabase, sessionData.session.user);
          if (adminProfile) {
            onAuthenticated(sessionData.session, adminProfile);
            return;
          }
        }
        currentMode = 'login';
        draw();
      });
      return;
    }

    if (currentMode === 'forgot') {
      rootEl.innerHTML = `
        <div class="auth-wrapper">
          <div class="auth-card">
            <div class="auth-brand">
              <div class="auth-logo">${icon('mail', 22)}</div>
              <div>
                <h1>Goradka Village</h1>
                <p>Admin Password Recovery</p>
              </div>
            </div>
            <h2 class="auth-title">Reset Password</h2>
            <p class="auth-subtitle">Enter your registered admin email to receive a secure password reset link.</p>
            <div id="auth-error-slot"></div>
            <form id="forgot-form">
              <div class="form-group">
                <label class="form-label" for="reset-email">Admin Email Address</label>
                <input id="reset-email" type="email" class="form-control" required placeholder="admin@goradka.in" />
              </div>
              <button type="submit" class="btn btn-primary" style="width:100%;" id="forgot-submit">
                ${icon('send', 16)} Send Reset Link
              </button>
            </form>
            <div class="auth-footer-links">
              <button type="button" class="btn btn-secondary btn-sm" id="back-to-login">Back to Sign In</button>
            </div>
          </div>
        </div>
      `;
      renderIcons(rootEl);
      document.getElementById('back-to-login')?.addEventListener('click', () => {
        currentMode = 'login';
        draw();
      });
      document.getElementById('forgot-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('reset-email').value.trim();
        const btn = document.getElementById('forgot-submit');
        const slot = document.getElementById('auth-error-slot');
        btn.disabled = true;
        const redirectTo = `${window.location.origin}${window.location.pathname}`;
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
        btn.disabled = false;
        if (error) {
          slot.innerHTML = `<div class="alert-box alert-error">${icon('alert-triangle', 16)}<span>${escapeHtml(error.message)}</span></div>`;
          renderIcons(slot);
          return;
        }
        slot.innerHTML = `<div class="alert-box alert-info">${icon('check-circle-2', 16)}<span>If this email belongs to an authorized admin account, a password reset link has been sent.</span></div>`;
        renderIcons(slot);
      });
      return;
    }

    rootEl.innerHTML = `
      <div class="auth-wrapper">
        <div class="auth-card">
          <div class="auth-brand">
            <div class="auth-logo">${icon('shield', 24)}</div>
            <div>
              <h1>Goradka Admin Panel</h1>
              <p>Authorized Administrators Only</p>
            </div>
          </div>

          <h2 class="auth-title">Sign In</h2>
          <p class="auth-subtitle">Access Goradka Village CMS, Gallery Approvals, Directory &amp; Settings.</p>

          <div id="auth-error-slot">
            ${
              initialError
                ? `<div class="alert-box alert-error">${icon('alert-triangle', 16)}<span>${escapeHtml(initialError)}</span></div>`
                : ''
            }
          </div>

          <form id="login-form">
            <div class="form-group">
              <label class="form-label" for="login-email">Email Address</label>
              <input id="login-email" type="email" class="form-control" autocomplete="email" required placeholder="admin@example.com" />
            </div>
            <div class="form-group">
              <label class="form-label" for="login-password">Password</label>
              <input id="login-password" type="password" class="form-control" autocomplete="current-password" required placeholder="Enter your password" />
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;" id="login-submit-btn">
              ${icon('lock', 16)} Sign In to Dashboard
            </button>
          </form>

          <div class="auth-footer-links">
            <a href="../index.html">← Public Website</a>
            <button type="button" style="background:none;border:none;color:var(--brand);font-weight:600;cursor:pointer;font-size:0.85rem;" id="forgot-password-link">
              Forgot password?
            </button>
          </div>
        </div>
      </div>
    `;
    renderIcons(rootEl);

    document.getElementById('forgot-password-link')?.addEventListener('click', () => {
      currentMode = 'forgot';
      draw();
    });

    document.getElementById('login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      const submitBtn = document.getElementById('login-submit-btn');
      const errSlot = document.getElementById('auth-error-slot');

      submitBtn.disabled = true;
      submitBtn.textContent = 'Verifying credentials...';

      const { data, error } = await supabase.auth.signInWithPassword({ email, password });

      if (error || !data?.session?.user) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `${icon('lock', 16)} Sign In to Dashboard`;
        renderIcons(submitBtn);
        errSlot.innerHTML = `<div class="alert-box alert-error">${icon('alert-triangle', 16)}<span>${escapeHtml(error?.message || 'Invalid login credentials.')}</span></div>`;
        renderIcons(errSlot);
        return;
      }

      const adminProfile = await verifyAdminMembership(supabase, data.session.user);
      if (!adminProfile) {
        await supabase.auth.signOut();
        submitBtn.disabled = false;
        submitBtn.innerHTML = `${icon('lock', 16)} Sign In to Dashboard`;
        renderIcons(submitBtn);
        errSlot.innerHTML = `<div class="alert-box alert-error">${icon('alert-triangle', 16)}<span>Access denied. This account is not an authorized active Goradka administrator.</span></div>`;
        renderIcons(errSlot);
        return;
      }

      // Record login timestamp via secure RPC (ignore non-critical errors)
      try {
        await supabase.rpc('record_admin_login');
      } catch {
        // Non-critical
      }
      showToast(`Welcome back, ${adminProfile.full_name}!`);
      onAuthenticated(data.session, adminProfile);
    });
  }

  draw();
}
