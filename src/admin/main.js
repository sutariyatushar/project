import { getSupabaseClient, isSupabaseConfigured } from '../shared/supabase.js';
import { escapeHtml } from '../shared/utils.js';
import { renderAuthScreen, renderConfigMissingScreen, verifyAdminMembership } from './auth.js';
import { confirmDialog, icon, renderIcons, showToast } from './ui.js';
import { renderDashboardView } from './views/dashboard.js';
import { renderBlogsView } from './views/blogs.js';
import { renderGalleryView } from './views/gallery.js';
import { renderApprovalsView } from './views/approvals.js';
import { renderDirectoryView } from './views/directory.js';
import { renderEventsView } from './views/events.js';
import { renderSettingsView } from './views/settings.js';
import { renderProfileView } from './views/profile.js';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard', section: 'Overview' },
  { id: 'blogs', label: 'Blog Management', icon: 'file-text', section: 'Content' },
  { id: 'gallery', label: 'Gallery Management', icon: 'images', section: 'Content' },
  { id: 'approvals', label: 'Gallery Approval', icon: 'check-square', section: 'Content', hasPendingBadge: true },
  { id: 'directory', label: 'Call Directory', icon: 'phone', section: 'Village Services' },
  { id: 'events', label: 'Events Management', icon: 'calendar', section: 'Village Services' },
  { id: 'settings', label: 'Website Settings', icon: 'settings', section: 'System' },
  { id: 'profile', label: 'Admin Profile', icon: 'user', section: 'System' },
];

const VIEW_HANDLERS = {
  dashboard: renderDashboardView,
  blogs: renderBlogsView,
  gallery: renderGalleryView,
  approvals: renderApprovalsView,
  directory: renderDirectoryView,
  events: renderEventsView,
  settings: renderSettingsView,
  profile: renderProfileView,
};

const rootEl = document.getElementById('admin-root');

async function bootAdmin() {
  if (!isSupabaseConfigured()) {
    renderConfigMissingScreen(rootEl);
    return;
  }

  const supabase = getSupabaseClient();

  // Check if arriving from password reset email link
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const queryParams = new URLSearchParams(window.location.search);
  const isRecovery = hashParams.get('type') === 'recovery' || queryParams.get('type') === 'recovery';

  supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      renderAuthScreen(rootEl, {
        mode: 'recovery',
        onAuthenticated: (session, adminProfile) => mountShell(supabase, session, adminProfile),
      });
    }
  });

  if (isRecovery) {
    renderAuthScreen(rootEl, {
      mode: 'recovery',
      onAuthenticated: (session, adminProfile) => mountShell(supabase, session, adminProfile),
    });
    return;
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const session = sessionData?.session;

  if (!session?.user) {
    renderAuthScreen(rootEl, {
      onAuthenticated: (newSession, adminProfile) => mountShell(supabase, newSession, adminProfile),
    });
    return;
  }

  const adminProfile = await verifyAdminMembership(supabase, session.user);
  if (!adminProfile) {
    await supabase.auth.signOut();
    renderAuthScreen(rootEl, {
      initialError: 'Your account does not have active administrator permissions.',
      onAuthenticated: (newSession, profile) => mountShell(supabase, newSession, profile),
    });
    return;
  }

  mountShell(supabase, session, adminProfile);
}

function mountShell(supabase, session, initialProfile) {
  let adminProfile = initialProfile;
  let currentRoute = (window.location.hash.replace('#', '') || 'dashboard').split('?')[0];
  if (!VIEW_HANDLERS[currentRoute]) currentRoute = 'dashboard';

  let pendingCount = 0;

  function renderNavHtml() {
    let lastSection = '';
    return NAV_ITEMS.map((item) => {
      const secHeader =
        item.section !== lastSection
          ? `<div class="nav-section-label">${escapeHtml(item.section)}</div>`
          : '';
      lastSection = item.section;

      const badgeHtml =
        item.hasPendingBadge && pendingCount > 0
          ? `<span class="nav-badge" id="sidebar-pending-badge">${pendingCount}</span>`
          : item.hasPendingBadge
          ? `<span class="nav-badge" id="sidebar-pending-badge" style="display:none;">0</span>`
          : '';

      return `
        ${secHeader}
        <button type="button" class="nav-item ${currentRoute === item.id ? 'active' : ''}" data-route="${item.id}">
          <span class="nav-item-left">
            ${icon(item.icon, 18)}
            <span>${escapeHtml(item.label)}</span>
          </span>
          ${badgeHtml}
        </button>
      `;
    }).join('');
  }

  rootEl.innerHTML = `
    <div class="admin-shell">
      <aside class="sidebar" id="admin-sidebar">
        <div class="sidebar-header">
          <div class="sidebar-brand">
            <div class="sidebar-brand-icon">${icon('leaf', 20)}</div>
            <div class="sidebar-brand-text">
              <h2>Goradka CMS</h2>
              <span>Admin Panel</span>
            </div>
          </div>
          <button type="button" class="sidebar-close-btn" id="sidebar-close-btn" aria-label="Close sidebar">
            ${icon('x', 20)}
          </button>
        </div>

        <nav class="sidebar-nav" id="sidebar-nav">
          ${renderNavHtml()}
        </nav>

        <div class="sidebar-footer">
          <button type="button" class="nav-item logout-btn" id="admin-logout-btn">
            <span class="nav-item-left">
              ${icon('log-out', 18)}
              <span>Logout</span>
            </span>
          </button>
        </div>
      </aside>
      <div class="sidebar-backdrop" id="sidebar-backdrop"></div>

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <button type="button" class="mobile-menu-btn" id="mobile-menu-btn" aria-label="Open menu">
              ${icon('menu', 20)}
            </button>
            <h1 class="topbar-title" id="topbar-title">Dashboard</h1>
          </div>

          <div class="topbar-right">
            <a href="../index.html" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">
              ${icon('external-link', 14)} View Website
            </a>
            <div class="admin-user-pill" id="topbar-profile-pill" title="Admin Profile">
              <div class="admin-avatar" id="topbar-avatar">${escapeHtml((adminProfile.full_name || 'A').charAt(0).toUpperCase())}</div>
              <div class="admin-user-meta">
                <span class="admin-user-name" id="topbar-name">${escapeHtml(adminProfile.full_name)}</span>
                <span class="admin-user-role">${escapeHtml(adminProfile.role)}</span>
              </div>
            </div>
          </div>
        </header>

        <main class="content-body" id="admin-view-container"></main>
      </div>
    </div>
  `;

  renderIcons(rootEl);

  const sidebar = document.getElementById('admin-sidebar');
  const closeSidebar = () => sidebar?.classList.remove('open');
  document.getElementById('mobile-menu-btn')?.addEventListener('click', () => sidebar?.classList.add('open'));
  document.getElementById('sidebar-close-btn')?.addEventListener('click', closeSidebar);
  document.getElementById('sidebar-backdrop')?.addEventListener('click', closeSidebar);

  function updatePendingBadge(count) {
    pendingCount = count;
    const badge = document.getElementById('sidebar-pending-badge');
    if (badge) {
      badge.textContent = String(count);
      badge.style.display = count > 0 ? 'inline-block' : 'none';
    }
  }

  async function navigate(route, options = {}) {
    if (!VIEW_HANDLERS[route]) route = 'dashboard';
    currentRoute = route;
    window.location.hash = route;
    closeSidebar();

    document.querySelectorAll('#sidebar-nav .nav-item[data-route]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.route === route);
    });

    const navItem = NAV_ITEMS.find((i) => i.id === route);
    const titleEl = document.getElementById('topbar-title');
    if (titleEl && navItem) titleEl.textContent = navItem.label;

    const viewContainer = document.getElementById('admin-view-container');
    await VIEW_HANDLERS[route](
      viewContainer,
      {
        supabase,
        session,
        adminProfile,
        navigate,
        updatePendingBadge,
        onProfileUpdated: (updated) => {
          adminProfile = updated;
          const nameEl = document.getElementById('topbar-name');
          const avEl = document.getElementById('topbar-avatar');
          if (nameEl) nameEl.textContent = updated.full_name;
          if (avEl) avEl.textContent = (updated.full_name || 'A').charAt(0).toUpperCase();
        },
      },
      options
    );
  }

  document.getElementById('sidebar-nav')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item[data-route]');
    if (btn) navigate(btn.dataset.route);
  });

  document.getElementById('topbar-profile-pill')?.addEventListener('click', () => navigate('profile'));

  document.getElementById('admin-logout-btn')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Sign Out',
      message: 'Are you sure you want to log out of the Goradka Admin Panel?',
      confirmText: 'Logout',
      danger: false,
    });
    if (!ok) return;
    await supabase.auth.signOut();
    showToast('Signed out securely.');
    renderAuthScreen(rootEl, {
      onAuthenticated: (newSession, profile) => mountShell(supabase, newSession, profile),
    });
  });

  window.addEventListener('hashchange', () => {
    const hashRoute = window.location.hash.replace('#', '');
    if (hashRoute && VIEW_HANDLERS[hashRoute] && hashRoute !== currentRoute) {
      navigate(hashRoute);
    }
  });

  // Load initial pending count for sidebar badge
  supabase
    .from('gallery_photos')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'pending')
    .then(({ count }) => {
      if (typeof count === 'number') updatePendingBadge(count);
    });

  navigate(currentRoute);
}

bootAdmin();
