const STATIC_PATHS = [
  { loc: '/index.html', changefreq: 'weekly', priority: '1.0' },
  { loc: '/about.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/services.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/gram-panchayat-services.html', changefreq: 'monthly', priority: '0.7' },
  { loc: '/healthcare-services.html', changefreq: 'monthly', priority: '0.7' },
  { loc: '/blog.html', changefreq: 'weekly', priority: '0.9' },
  { loc: '/events.html', changefreq: 'weekly', priority: '0.8' },
  { loc: '/gallery.html', changefreq: 'weekly', priority: '0.8' },
  { loc: '/contact.html', changefreq: 'monthly', priority: '0.7' },
  { loc: '/blog-life-in-goradka.html', changefreq: 'monthly', priority: '0.7' },
  { loc: '/blog-farming-and-agriculture.html', changefreq: 'monthly', priority: '0.7' },
  { loc: '/blog-village-development.html', changefreq: 'monthly', priority: '0.7' },
  { loc: '/blog-smart-village-future.html', changefreq: 'monthly', priority: '0.7' },
  { loc: '/blog-culture-history.html', changefreq: 'monthly', priority: '0.7' },
  { loc: '/blog-belonging-sacred-nights.html', changefreq: 'monthly', priority: '0.7' },
  { loc: '/blog-goradka-election.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-best-places.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-best-villages-in-india.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-best-village-living-tourism-culture.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-goradka-village-temples-schools-hospitals-tourism.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-explore-goradka-village-peaceful-life-development.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-why-people-love-goradka-village-life-traditions.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-complete-guide-goradka-village-tourism-local-life.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-success-story-goradka-smart-village-culture-growth.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-best-things-about-goradka-village-people-nature.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-goradka-village-growing-education-business-tourism.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-discover-heart-of-gujarat-goradka-village-culture.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-goradka-perfect-village-tourism-education-peaceful-living.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-goradka-digital-website-pride-of-gujarat.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/blog-heavy-rain-precautions.html', changefreq: 'monthly', priority: '0.8' },
];

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function handler() {
  const siteUrl = (process.env.SITE_URL || 'https://goradka.netlify.app').replace(/\/$/, '');
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || '';

  const urls = STATIC_PATHS.map((entry) => ({
    loc: `${siteUrl}${entry.loc}`,
    lastmod: '2026-05-17',
    changefreq: entry.changefreq,
    priority: entry.priority,
  }));

  if (supabaseUrl && anonKey && !supabaseUrl.includes('your-project-ref')) {
    try {
      const nowIso = encodeURIComponent(new Date().toISOString());
      const apiUrl = `${supabaseUrl}/rest/v1/blog_posts?select=slug,updated_at,published_at,legacy_path&or=(status.eq.published,and(status.eq.scheduled,published_at.lte.${nowIso}))&order=published_at.desc`;
      const headers = { apikey: anonKey };
      if (anonKey.startsWith('eyJ')) {
        headers.Authorization = `Bearer ${anonKey}`;
      }
      const res = await fetch(apiUrl, { headers });
      if (res.ok) {
        const posts = await res.json();
        for (const post of posts) {
          if (!post.slug || post.legacy_path) continue;
          const loc = `${siteUrl}/blog/${encodeURIComponent(post.slug)}`;
          if (!urls.some((u) => u.loc === loc)) {
            urls.push({
              loc,
              lastmod: (post.updated_at || post.published_at || new Date().toISOString()).slice(0, 10),
              changefreq: 'monthly',
              priority: '0.8',
            });
          }
        }
      }
    } catch {
      // Fallback to static URLs if Supabase fetch fails
    }
  }

  const xmlBody = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlBody}\n</urlset>`;

  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
    body: xml,
  };
}
