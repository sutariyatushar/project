import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function loadEnvFile(filePath) {
  const env = {};
  if (!fs.existsSync(filePath)) return env;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

const fileEnv = {
  ...loadEnvFile(path.join(ROOT_DIR, '.env')),
  ...loadEnvFile(path.join(ROOT_DIR, '.env.local')),
};

const VITE_SUPABASE_URL = process.env.VITE_SUPABASE_URL || fileEnv.VITE_SUPABASE_URL || '';
const VITE_SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || fileEnv.VITE_SUPABASE_ANON_KEY || '';
const SITE_URL = (process.env.SITE_URL || fileEnv.SITE_URL || 'https://goradka.netlify.app').replace(/\/$/, '');

const EXCLUDED_TOP_LEVEL = new Set([
  'node_modules',
  'dist',
  'src',
  'supabase',
  'scripts',
  'tests',
  'netlify',
  '.git',
  '.vscode',
  '.netlify',
  '.env',
  '.env.local',
  '.env.example',
  '.gitignore',
  'package.json',
  'package-lock.json',
  'netlify.toml',
  'DEPLOYMENT_AND_ADMIN_GUIDE.md',
]);

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

async function generateSitemap(destSitemapPath) {
  const baseSitemapPath = path.join(ROOT_DIR, 'sitemap.xml');
  if (!fs.existsSync(baseSitemapPath)) return;
  let xml = fs.readFileSync(baseSitemapPath, 'utf8');

  if (!VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY || VITE_SUPABASE_URL.includes('your-project-ref')) {
    fs.writeFileSync(destSitemapPath, xml, 'utf8');
    return;
  }

  try {
    const endpoint = `${VITE_SUPABASE_URL.replace(/\/$/, '')}/rest/v1/blog_posts?select=slug,updated_at,published_at,legacy_path&status=eq.published&order=published_at.desc`;
    const headers = { apikey: VITE_SUPABASE_ANON_KEY };
    if (VITE_SUPABASE_ANON_KEY.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${VITE_SUPABASE_ANON_KEY}`;
    }
    const res = await fetch(endpoint, { headers });
    if (res.ok) {
      const posts = await res.json();
      const dynamicEntries = posts
        .filter((p) => p.slug && !p.legacy_path && !xml.includes(`${p.slug}`))
        .map((p) => {
          const lastmod = (p.updated_at || p.published_at || new Date().toISOString()).slice(0, 10);
          return `  <url>\n    <loc>${SITE_URL}/blog/${p.slug}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>`;
        });
      if (dynamicEntries.length > 0) {
        xml = xml.replace('</urlset>', `${dynamicEntries.join('\n')}\n</urlset>`);
      }
    }
  } catch (err) {
    console.warn('[build] Could not fetch dynamic blog posts for sitemap:', err.message);
  }

  fs.writeFileSync(destSitemapPath, xml, 'utf8');
}

async function build() {
  const start = Date.now();
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  // Copy static site assets into dist/
  for (const entry of fs.readdirSync(ROOT_DIR)) {
    if (EXCLUDED_TOP_LEVEL.has(entry) || entry.startsWith('.')) continue;
    copyRecursive(path.join(ROOT_DIR, entry), path.join(DIST_DIR, entry));
  }

  const define = {
    __VITE_SUPABASE_URL__: JSON.stringify(VITE_SUPABASE_URL),
    __VITE_SUPABASE_ANON_KEY__: JSON.stringify(VITE_SUPABASE_ANON_KEY),
    'process.env.NODE_ENV': JSON.stringify('production'),
  };

  // Bundle Admin Panel into dist/admin/ and root admin/ (so local root preview also works)
  await esbuild.build({
    entryPoints: [path.join(ROOT_DIR, 'src/admin/main.js')],
    bundle: true,
    minify: true,
    sourcemap: false,
    format: 'esm',
    target: ['es2020'],
    outfile: path.join(DIST_DIR, 'admin/admin.bundle.js'),
    define,
  });

  // Bundle Public CMS Integration into dist/js/ and root js/
  await esbuild.build({
    entryPoints: [path.join(ROOT_DIR, 'src/public/main.js')],
    bundle: true,
    minify: true,
    sourcemap: false,
    format: 'esm',
    target: ['es2020'],
    outfile: path.join(DIST_DIR, 'js/goradka-cms.bundle.js'),
    define,
  });

  // Also copy bundles back to root admin/ and js/ for zero-config static dev
  fs.mkdirSync(path.join(ROOT_DIR, 'admin'), { recursive: true });
  fs.mkdirSync(path.join(ROOT_DIR, 'js'), { recursive: true });
  fs.copyFileSync(path.join(DIST_DIR, 'admin/admin.bundle.js'), path.join(ROOT_DIR, 'admin/admin.bundle.js'));
  fs.copyFileSync(path.join(DIST_DIR, 'js/goradka-cms.bundle.js'), path.join(ROOT_DIR, 'js/goradka-cms.bundle.js'));

  // Copy admin CSS to dist/admin/
  const adminCssSrc = path.join(ROOT_DIR, 'src/admin/admin.css');
  if (fs.existsSync(adminCssSrc)) {
    fs.copyFileSync(adminCssSrc, path.join(DIST_DIR, 'admin/admin.css'));
    fs.copyFileSync(adminCssSrc, path.join(ROOT_DIR, 'admin/admin.css'));
  }

  // Copy public CMS CSS to dist/js/
  const publicCssSrc = path.join(ROOT_DIR, 'src/public/cms.css');
  if (fs.existsSync(publicCssSrc)) {
    fs.copyFileSync(publicCssSrc, path.join(DIST_DIR, 'js/cms.css'));
    fs.copyFileSync(publicCssSrc, path.join(ROOT_DIR, 'js/cms.css'));
  }

  await generateSitemap(path.join(DIST_DIR, 'sitemap.xml'));

  console.log(`[build] Production build completed in ${Date.now() - start}ms -> dist/`);
  if (!VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY) {
    console.warn('[build] WARNING: VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is empty. Set them in .env or Netlify Environment Variables.');
  }
}

build().catch((err) => {
  console.error('[build] Failed:', err);
  process.exit(1);
});
