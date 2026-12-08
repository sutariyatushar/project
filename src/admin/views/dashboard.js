import { Chart, registerables } from 'chart.js';
import { escapeHtml, formatDateTime } from '../../shared/utils.js';
import { icon, renderIcons, renderSkeletonCards } from '../ui.js';

Chart.register(...registerables);

let contentChartInstance = null;
let galleryChartInstance = null;

export async function renderDashboardView(container, ctx) {
  const { supabase, navigate } = ctx;
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2>Dashboard Overview</h2>
        <p>Live overview of Goradka Village content, pending photo approvals, directory &amp; events.</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button class="btn btn-soft" id="dash-new-blog">${icon('plus', 16)} New Blog Post</button>
        <button class="btn btn-primary" id="dash-open-approvals">${icon('check-square', 16)} Review Approvals</button>
      </div>
    </div>
    ${renderSkeletonCards(6)}
  `;
  renderIcons(container);

  document.getElementById('dash-new-blog')?.addEventListener('click', () => navigate('blogs', { openEditor: true }));
  document.getElementById('dash-open-approvals')?.addEventListener('click', () => navigate('approvals'));

  const [
    publishedBlogsRes,
    draftBlogsRes,
    scheduledBlogsRes,
    approvedPhotosRes,
    pendingPhotosRes,
    rejectedPhotosRes,
    activeContactsRes,
    totalContactsRes,
    publishedEventsRes,
    recentPendingRes,
    recentBlogsRes,
  ] = await Promise.all([
    supabase.from('blog_posts').select('*', { count: 'exact', head: true }).eq('status', 'published'),
    supabase.from('blog_posts').select('*', { count: 'exact', head: true }).eq('status', 'draft'),
    supabase.from('blog_posts').select('*', { count: 'exact', head: true }).eq('status', 'scheduled'),
    supabase.from('gallery_photos').select('*', { count: 'exact', head: true }).eq('status', 'approved'),
    supabase.from('gallery_photos').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('gallery_photos').select('*', { count: 'exact', head: true }).eq('status', 'rejected'),
    supabase.from('call_directory').select('*', { count: 'exact', head: true }).eq('is_active', true),
    supabase.from('call_directory').select('*', { count: 'exact', head: true }),
    supabase.from('events').select('*', { count: 'exact', head: true }).eq('is_published', true),
    supabase
      .from('gallery_photos')
      .select('id, title, contributor_name, created_at')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('blog_posts')
      .select('id, title, status, updated_at, author_name')
      .order('updated_at', { ascending: false })
      .limit(5),
  ]);

  const publishedBlogs = publishedBlogsRes.count || 0;
  const draftBlogs = draftBlogsRes.count || 0;
  const scheduledBlogs = scheduledBlogsRes.count || 0;
  const approvedPhotos = approvedPhotosRes.count || 0;
  const pendingPhotos = pendingPhotosRes.count || 0;
  const rejectedPhotos = rejectedPhotosRes.count || 0;
  const activeContacts = activeContactsRes.count || 0;
  const totalContacts = totalContactsRes.count || 0;
  const publishedEvents = publishedEventsRes.count || 0;

  ctx.updatePendingBadge(pendingPhotos);

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2>Dashboard Overview</h2>
        <p>Live overview of Goradka Village content, pending photo approvals, directory &amp; events.</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button class="btn btn-soft" id="dash-new-blog">${icon('plus', 16)} New Blog Post</button>
        <button class="btn btn-primary" id="dash-open-approvals">${icon('check-square', 16)} Review Approvals (${pendingPhotos})</button>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card" data-nav="blogs">
        <div>
          <div class="stat-label">Published Blogs</div>
          <div class="stat-value">${publishedBlogs}</div>
          <div class="stat-sub">${draftBlogs} drafts · ${scheduledBlogs} scheduled</div>
        </div>
        <div class="stat-icon">${icon('file-text', 22)}</div>
      </div>

      <div class="stat-card" data-nav="approvals">
        <div>
          <div class="stat-label">Pending Photo Approvals</div>
          <div class="stat-value">${pendingPhotos}</div>
          <div class="stat-sub">${pendingPhotos > 0 ? 'Needs review' : 'All caught up'}</div>
        </div>
        <div class="stat-icon warning">${icon('check-square', 22)}</div>
      </div>

      <div class="stat-card" data-nav="gallery">
        <div>
          <div class="stat-label">Approved Gallery Photos</div>
          <div class="stat-value">${approvedPhotos}</div>
          <div class="stat-sub">${rejectedPhotos} rejected submissions</div>
        </div>
        <div class="stat-icon">${icon('images', 22)}</div>
      </div>

      <div class="stat-card" data-nav="directory">
        <div>
          <div class="stat-label">Active Call Contacts</div>
          <div class="stat-value">${activeContacts}</div>
          <div class="stat-sub">${totalContacts} total contacts</div>
        </div>
        <div class="stat-icon info">${icon('phone', 22)}</div>
      </div>

      <div class="stat-card" data-nav="events">
        <div>
          <div class="stat-label">Published Events</div>
          <div class="stat-value">${publishedEvents}</div>
          <div class="stat-sub">Public events calendar</div>
        </div>
        <div class="stat-icon">${icon('calendar', 22)}</div>
      </div>
    </div>

    <div class="charts-grid">
      <div class="card">
        <h3 style="font-size:1rem;font-weight:700;">Content Distribution</h3>
        <p style="font-size:0.82rem;color:var(--muted);">Live counts across published &amp; active modules</p>
        <div class="chart-box">
          <canvas id="contentOverviewChart"></canvas>
        </div>
      </div>

      <div class="card">
        <h3 style="font-size:1rem;font-weight:700;">Gallery Moderation Status</h3>
        <p style="font-size:0.82rem;color:var(--muted);">Approved, pending &amp; rejected photo submissions</p>
        <div class="chart-box">
          <canvas id="galleryStatusChart"></canvas>
        </div>
      </div>
    </div>

    <div class="two-col-grid">
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <h3 style="font-size:1rem;font-weight:700;">Pending Gallery Queue</h3>
          <button class="btn btn-secondary btn-sm" id="view-all-approvals">Open Queue</button>
        </div>
        ${
          (recentPendingRes.data || []).length === 0
            ? `<p style="color:var(--muted);font-size:0.88rem;padding:12px 0;">No pending public photo submissions right now.</p>`
            : `<div style="display:flex;flex-direction:column;gap:10px;">
                ${recentPendingRes.data
                  .map(
                    (p) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-subtle);">
                    <div>
                      <div style="font-weight:600;font-size:0.9rem;">${escapeHtml(p.title)}</div>
                      <div style="font-size:0.78rem;color:var(--muted);">By ${escapeHtml(p.contributor_name || 'Villager')} · ${escapeHtml(formatDateTime(p.created_at))}</div>
                    </div>
                    <span class="badge badge-warning">Pending</span>
                  </div>
                `
                  )
                  .join('')}
              </div>`
        }
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <h3 style="font-size:1rem;font-weight:700;">Recent Blog Posts</h3>
          <button class="btn btn-secondary btn-sm" id="view-all-blogs">Manage Blogs</button>
        </div>
        ${
          (recentBlogsRes.data || []).length === 0
            ? `<p style="color:var(--muted);font-size:0.88rem;padding:12px 0;">No dynamic blog posts created yet. Click "New Blog Post" to publish your first article.</p>`
            : `<div style="display:flex;flex-direction:column;gap:10px;">
                ${recentBlogsRes.data
                  .map(
                    (b) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-subtle);">
                    <div>
                      <div style="font-weight:600;font-size:0.9rem;">${escapeHtml(b.title)}</div>
                      <div style="font-size:0.78rem;color:var(--muted);">By ${escapeHtml(b.author_name)} · Updated ${escapeHtml(formatDateTime(b.updated_at))}</div>
                    </div>
                    <span class="badge ${b.status === 'published' ? 'badge-success' : b.status === 'scheduled' ? 'badge-info' : 'badge-neutral'}">${escapeHtml(b.status)}</span>
                  </div>
                `
                  )
                  .join('')}
              </div>`
        }
      </div>
    </div>
  `;

  renderIcons(container);

  container.querySelectorAll('.stat-card[data-nav]').forEach((card) => {
    card.addEventListener('click', () => navigate(card.getAttribute('data-nav')));
  });
  document.getElementById('dash-new-blog')?.addEventListener('click', () => navigate('blogs', { openEditor: true }));
  document.getElementById('dash-open-approvals')?.addEventListener('click', () => navigate('approvals'));
  document.getElementById('view-all-approvals')?.addEventListener('click', () => navigate('approvals'));
  document.getElementById('view-all-blogs')?.addEventListener('click', () => navigate('blogs'));

  // Render Charts
  if (contentChartInstance) contentChartInstance.destroy();
  if (galleryChartInstance) galleryChartInstance.destroy();

  const ctx1 = document.getElementById('contentOverviewChart');
  if (ctx1) {
    contentChartInstance = new Chart(ctx1, {
      type: 'bar',
      data: {
        labels: ['Published Blogs', 'Draft Blogs', 'Gallery Photos', 'Call Contacts', 'Events'],
        datasets: [
          {
            label: 'Total Items',
            data: [publishedBlogs, draftBlogs, approvedPhotos, activeContacts, publishedEvents],
            backgroundColor: ['#2e7d32', '#9ca3af', '#43a047', '#0284c7', '#15803d'],
            borderRadius: 8,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    });
  }

  const ctx2 = document.getElementById('galleryStatusChart');
  if (ctx2) {
    galleryChartInstance = new Chart(ctx2, {
      type: 'doughnut',
      data: {
        labels: ['Approved', 'Pending Review', 'Rejected'],
        datasets: [
          {
            data: [approvedPhotos, pendingPhotos, rejectedPhotos],
            backgroundColor: ['#16a34a', '#d97706', '#dc2626'],
            borderWidth: 2,
            borderColor: '#ffffff',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom' },
        },
      },
    });
  }
}
