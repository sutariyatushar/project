import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}\n   -> ${err.message}`);
    failed++;
  }
}

// 1. Test Slug & Phone Utilities (pure functions)
await test('Slugify produces SEO-friendly valid slugs & handles non-ASCII fallback', async () => {
  const utilsSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/shared/utils.js'), 'utf8');
  assert.match(utilsSrc, /export function slugify/);

  // Load clean pure helpers via dynamic import? Note: utils.js imports dompurify, which works in Node/browser,
  // or DOMPurify needs window in Node unless we check with jsdom or test regex/function directly.
  const { slugify, isValidSlug, sanitizePhoneForTel, detectImageMimeFromBytes } = await import(
    '../src/shared/utils.js'
  );

  assert.equal(slugify('Goradka Smart Village 2026!'), 'goradka-smart-village-2026');
  assert.equal(slugify('  Hello --- World  '), 'hello-world');
  assert.equal(isValidSlug('goradka-village-2026'), true);
  assert.equal(isValidSlug('Invalid Slug!'), false);

  // Pure Gujarati title should fall back cleanly to valid ASCII slug
  const gujSlug = slugify('ગોરડકા ગામ');
  assert.equal(isValidSlug(gujSlug), true);

  assert.equal(sanitizePhoneForTel('+91 97374-21120'), '+919737421120');

  // Magic-byte validation tests
  const fakeJpg = new Blob([new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e])]); // <script>
  assert.equal(await detectImageMimeFromBytes(fakeJpg), null);

  const realJpg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])]);
  assert.equal(await detectImageMimeFromBytes(realJpg), 'image/jpeg');

  const realPng = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])]);
  assert.equal(await detectImageMimeFromBytes(realPng), 'image/png');

  const realWebp = new Blob([
    new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
  ]);
  assert.equal(await detectImageMimeFromBytes(realWebp), 'image/webp');
});

// 2. Test SQL Migrations Security & Completeness
await test('SQL migrations define all required tables, RLS policies, and secure functions', () => {
  const schema = fs.readFileSync(path.join(ROOT_DIR, 'supabase/migrations/001_initial_schema.sql'), 'utf8');
  const storage = fs.readFileSync(path.join(ROOT_DIR, 'supabase/migrations/002_storage_setup.sql'), 'utf8');
  const seed = fs.readFileSync(path.join(ROOT_DIR, 'supabase/migrations/003_seed_data.sql'), 'utf8');

  const requiredTables = [
    'admin_users',
    'blog_categories',
    'blog_tags',
    'blog_posts',
    'blog_post_tags',
    'gallery_categories',
    'gallery_photos',
    'call_directory',
    'events',
    'website_settings',
  ];

  for (const tbl of requiredTables) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}`), `Missing table ${tbl}`);
    assert.match(schema, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY`), `RLS not enabled on ${tbl}`);
  }

  assert.match(schema, /SECURITY DEFINER[\s\S]*SET search_path = public/);
  assert.match(schema, /enforce_gallery_photo_security/);
  assert.match(storage, /'gallery-pending'[\s\S]*?false/);
  assert.match(storage, /'gallery-approved'[\s\S]*?true/);
  assert.match(seed, /INSERT INTO public\.call_directory/);
  assert.match(seed, /INSERT INTO public\.events/);
});

// 3. Test Built Production Artifacts & Secret Hygiene
await test('Production build artifacts exist and contain zero service-role keys', () => {
  const distDir = path.join(ROOT_DIR, 'dist');
  const expectedFiles = [
    'index.html',
    'blog.html',
    'blog-view.html',
    'gallery.html',
    'events.html',
    'contact.html',
    'sitemap.xml',
    'robots.txt',
    'admin/index.html',
    'admin/admin.bundle.js',
    'admin/admin.css',
    'js/goradka-cms.bundle.js',
    'js/cms.css',
  ];

  for (const rel of expectedFiles) {
    const full = path.join(distDir, rel);
    assert.equal(fs.existsSync(full), true, `Missing build artifact: dist/${rel}`);
    assert.ok(fs.statSync(full).size > 0, `Empty build artifact: dist/${rel}`);
  }

  // Ensure no service role key or secret leaked into client bundles
  const adminJs = fs.readFileSync(path.join(distDir, 'admin/admin.bundle.js'), 'utf8');
  const publicJs = fs.readFileSync(path.join(distDir, 'js/goradka-cms.bundle.js'), 'utf8');
  assert.equal(adminJs.includes('SERVICE_ROLE'), false, 'SERVICE_ROLE referenced in admin bundle');
  assert.equal(publicJs.includes('SERVICE_ROLE'), false, 'SERVICE_ROLE referenced in public bundle');

  // Ensure admin page has noindex meta tag
  const adminHtml = fs.readFileSync(path.join(distDir, 'admin/index.html'), 'utf8');
  assert.match(adminHtml, /name="robots"\s+content="noindex, nofollow/i);
});

// 4. Test Netlify Sitemap Function
await test('Netlify sitemap function generates valid XML sitemap with static fallback', async () => {
  const { handler } = await import('../netlify/functions/sitemap.js');
  const res = await handler();
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['Content-Type'], /application\/xml/);
  assert.match(res.body, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(res.body, /https:\/\/goradka\.netlify\.app\/index\.html/);
  assert.match(res.body, /https:\/\/goradka\.netlify\.app\/blog\.html/);
});

console.log(`\nTest Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
