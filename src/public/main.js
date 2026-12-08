import { getSupabaseClient, isSupabaseConfigured } from '../shared/supabase.js';
import {
  CALL_DIRECTORY_CATEGORIES,
  debounce,
  escapeHtml,
  formatDate,
  generateSafeStoragePath,
  getClientFingerprint,
  sanitizeHtml,
  sanitizePhoneForTel,
  validateImageFile,
} from '../shared/utils.js';

// ============================================================================
// 1. WEBSITE SETTINGS & ANNOUNCEMENT BANNER
// ============================================================================
async function initWebsiteSettings(supabase) {
  try {
    const { data, error } = await supabase.from('website_settings').select('*').eq('id', 1).maybeSingle();
    if (error || !data) return;

    // Announcement Banner (only shown if enabled & non-empty)
    if (data.announcement_enabled && data.announcement_text && !sessionStorage.getItem('goradka_ann_dismissed')) {
      const bar = document.createElement('div');
      bar.className = 'goradka-announcement-bar';
      bar.id = 'goradka-announcement-bar';
      const linkHtml = data.announcement_link
        ? `<a href="${escapeHtml(data.announcement_link)}">Learn more &rarr;</a>`
        : '';
      bar.innerHTML = `
        <span>📢 ${escapeHtml(data.announcement_text)}</span>
        ${linkHtml}
        <button type="button" class="goradka-announcement-close" aria-label="Dismiss announcement">&times;</button>
      `;
      document.body.prepend(bar);
      bar.querySelector('.goradka-announcement-close')?.addEventListener('click', () => {
        sessionStorage.setItem('goradka_ann_dismissed', '1');
        bar.remove();
      });
    }

    // Apply custom favicon if admin uploaded one
    if (data.favicon_url) {
      const fav = document.querySelector('link[rel="icon"]');
      if (fav) fav.href = data.favicon_url;
    }

    // Apply custom logo if admin uploaded one
    if (data.logo_url) {
      const logoEl = document.querySelector('.navbar .logo');
      if (logoEl) {
        logoEl.innerHTML = `<img src="${escapeHtml(data.logo_url)}" alt="${escapeHtml(data.site_name || 'Goradka')}" style="height:36px;width:auto;vertical-align:middle;border-radius:6px;" />`;
      }
    }

    // Update footer about text if customized
    if (data.footer_about) {
      const footerAbout = document.querySelector('footer .footer-section.about p');
      if (footerAbout) footerAbout.textContent = data.footer_about;
    }

    // Update social links if provided
    const socials = data.social_links || {};
    const igLink = document.querySelector('footer .social-icons a i.fa-instagram')?.parentElement;
    if (igLink && socials.instagram) igLink.href = socials.instagram;
    const fbLink = document.querySelector('footer .social-icons a i.fa-facebook-f')?.parentElement;
    if (fbLink && socials.facebook) {
      fbLink.href = socials.facebook;
      fbLink.target = '_blank';
      fbLink.rel = 'noopener noreferrer';
    }
    const twLink = document.querySelector('footer .social-icons a i.fa-twitter')?.parentElement;
    if (twLink && socials.twitter) {
      twLink.href = socials.twitter;
      twLink.target = '_blank';
      twLink.rel = 'noopener noreferrer';
    }
    const waLinks = document.querySelectorAll('footer .social-icons a i.fa-whatsapp');
    if (waLinks.length > 0 && socials.whatsapp) {
      waLinks[waLinks.length - 1].parentElement.href = socials.whatsapp;
    }
  } catch {
    // Non-blocking: keep existing static website defaults
  }
}

// ============================================================================
// 2. BLOG LISTING INTEGRATION (blog.html)
// ============================================================================
async function initBlogListing(supabase) {
  const blogGrid = document.querySelector('.blog-section .blog-grid');
  if (!blogGrid) return;

  const nowIso = new Date().toISOString();
  const { data: posts, error } = await supabase
    .from('blog_posts')
    .select('id, title, slug, excerpt, featured_image_url, featured_image_alt, author_name, published_at, is_featured, legacy_path, status, blog_categories(name)')
    .or(`status.eq.published,and(status.eq.scheduled,published_at.lte.${nowIso})`)
    .order('published_at', { ascending: false });

  if (error || !posts || posts.length === 0) return;

  // Featured post update if one is flagged in DB
  const featuredPost = posts.find((p) => p.is_featured);
  const featuredSection = document.getElementById('featured');
  if (featuredPost && featuredSection) {
    const fCard = featuredSection.querySelector('.featured-card');
    if (fCard) {
      fCard.href = featuredPost.legacy_path || `blog-view.html?slug=${encodeURIComponent(featuredPost.slug)}`;
      const fImg = fCard.querySelector('.featured-img');
      if (fImg && featuredPost.featured_image_url) {
        fImg.src = featuredPost.featured_image_url;
        fImg.alt = featuredPost.featured_image_alt || featuredPost.title;
      }
      const fTitle = fCard.querySelector('.featured-title');
      if (fTitle) fTitle.textContent = featuredPost.title;
      const fDesc = fCard.querySelector('.featured-desc');
      if (fDesc && featuredPost.excerpt) fDesc.textContent = featuredPost.excerpt;
    }
  }

  // Track existing static hrefs so we never render duplicates
  const existingStaticHrefs = new Set(
    Array.from(blogGrid.querySelectorAll('a.blog-btn')).map((a) => a.getAttribute('href'))
  );

  const newPosts = posts.filter((p) => {
    if (p.legacy_path && existingStaticHrefs.has(p.legacy_path)) return false;
    return true;
  });

  if (newPosts.length === 0) return;

  const fragment = document.createDocumentFragment();
  newPosts.forEach((p) => {
    const card = document.createElement('div');
    card.className = 'blog-card';
    const imgUrl = p.featured_image_url || 'img/smart-village-future.png';
    const href = p.legacy_path || `blog-view.html?slug=${encodeURIComponent(p.slug)}`;
    const catName = p.blog_categories?.name || 'Village Update';
    const dateLabel = p.published_at ? formatDate(p.published_at) : '';

    card.innerHTML = `
      <div class="blog-img-wrapper">
        <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(p.featured_image_alt || p.title)}" class="blog-img" loading="lazy" />
      </div>
      <div class="blog-content">
        <span class="blog-card-meta-pill">${escapeHtml(catName)}${dateLabel ? ` · ${escapeHtml(dateLabel)}` : ''}</span>
        <h3 class="blog-title">${escapeHtml(p.title)}</h3>
        <p class="blog-desc">${escapeHtml(p.excerpt || 'Read the full story from Goradka Village.')}</p>
        <a href="${escapeHtml(href)}" class="blog-btn">Read More</a>
      </div>
    `;
    fragment.appendChild(card);
  });

  blogGrid.prepend(fragment);
}

// ============================================================================
// 3. DYNAMIC BLOG ARTICLE VIEWER (blog-view.html)
// ============================================================================
async function initBlogArticleView(supabase) {
  const articleMount = document.getElementById('dynamic-blog-article');
  if (!articleMount) return;

  const params = new URLSearchParams(window.location.search);
  let slug = params.get('slug');
  if (!slug && window.location.pathname.startsWith('/blog/')) {
    slug = decodeURIComponent(window.location.pathname.replace(/^\/blog\//, '').replace(/\/$/, ''));
  }

  if (!slug) {
    articleMount.innerHTML = `
      <div class="cms-state-box">
        <h2>Article Not Found</h2>
        <p style="margin:10px 0 18px;">No blog post slug was specified.</p>
        <a href="blog.html" class="blog-btn">← Back to All Blogs</a>
      </div>
    `;
    return;
  }

  const nowIso = new Date().toISOString();
  const { data: post, error } = await supabase
    .from('blog_posts')
    .select('*, blog_categories(name, slug)')
    .eq('slug', slug)
    .or(`status.eq.published,and(status.eq.scheduled,published_at.lte.${nowIso})`)
    .maybeSingle();

  if (error || !post) {
    document.title = 'Article Not Found | Goradka Village Blog';
    articleMount.innerHTML = `
      <div class="cms-state-box">
        <h2>Article Not Found or Unpublished</h2>
        <p style="margin:10px 0 18px;">The requested article could not be found or is not yet published.</p>
        <a href="blog.html" class="blog-btn">← Explore Published Blogs</a>
      </div>
    `;
    return;
  }

  // Update SEO & Open Graph Metadata
  const seoTitle = post.meta_title || `${post.title} | Goradka Village Blog`;
  const seoDesc = post.meta_description || post.excerpt || `Read ${post.title} on the official Goradka Village blog.`;
  const canonicalUrl = post.canonical_url || `https://goradka.netlify.app/blog/${encodeURIComponent(post.slug)}`;

  document.title = seoTitle;
  const setMeta = (selector, attr, val) => {
    const el = document.querySelector(selector);
    if (el && val) el.setAttribute(attr, val);
  };
  setMeta('meta[name="description"]', 'content', seoDesc);
  setMeta('meta[property="og:title"]', 'content', seoTitle);
  setMeta('meta[property="og:description"]', 'content', seoDesc);
  setMeta('meta[property="og:url"]', 'content', canonicalUrl);
  if (post.featured_image_url) {
    setMeta('meta[property="og:image"]', 'content', post.featured_image_url);
  }
  const canonicalEl = document.querySelector('link[rel="canonical"]');
  if (canonicalEl) canonicalEl.href = canonicalUrl;

  // Inject JSON-LD BlogPosting structured data
  const ldScript = document.createElement('script');
  ldScript.type = 'application/ld+json';
  ldScript.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: seoDesc,
    image: post.featured_image_url || 'https://goradka.netlify.app/img/goradka-preview.jpg',
    author: { '@type': 'Person', name: post.author_name || 'Goradka Community' },
    datePublished: post.published_at || post.created_at,
    dateModified: post.updated_at || post.published_at || post.created_at,
    mainEntityOfPage: canonicalUrl,
  });
  document.head.appendChild(ldScript);

  // Update Hero & Body
  const tagEl = document.getElementById('post-hero-tag');
  const titleEl = document.getElementById('post-hero-title');
  const metaEl = document.getElementById('post-hero-meta');
  if (tagEl) tagEl.textContent = post.blog_categories?.name || 'Village Story';
  if (titleEl) titleEl.textContent = post.title;
  if (metaEl) {
    const dateText = post.published_at ? formatDate(post.published_at) : formatDate(post.created_at);
    metaEl.textContent = `Published on ${dateText} | By ${post.author_name || 'Goradka Community'}`;
  }

  const tagsHtml =
    Array.isArray(post.tags) && post.tags.length > 0
      ? `<div style="margin-top:34px;padding-top:20px;border-top:1px solid #e5e7eb;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
           <strong style="font-size:0.88rem;color:#374151;">Tags:</strong>
           ${post.tags.map((t) => `<span class="blog-card-meta-pill" style="margin:0;">#${escapeHtml(t)}</span>`).join('')}
         </div>`
      : '';

  const featImgHtml = post.featured_image_url
    ? `<figure style="margin:0 0 28px;">
         <img src="${escapeHtml(post.featured_image_url)}" alt="${escapeHtml(post.featured_image_alt || post.title)}" style="width:100%;max-height:440px;object-fit:cover;border-radius:14px;" />
       </figure>`
    : '';

  articleMount.innerHTML = `
    <article>
      ${featImgHtml}
      <div class="article-body">
        ${sanitizeHtml(post.content_html)}
      </div>
      ${tagsHtml}
      <div style="margin-top:36px;text-align:center;">
        <a href="blog.html" class="blog-btn">← Back to All Articles</a>
      </div>
    </article>
  `;
}

// ============================================================================
// 4. GALLERY PAGE + PUBLIC PHOTO SUBMISSION (gallery.html)
// ============================================================================
async function initGalleryPage(supabase) {
  const gallerySection = document.getElementById('gallery');
  const gridEl = gallerySection?.querySelector('.grid');
  if (!gridEl) return;

  // Capture existing static images so they remain preserved under "All"
  const staticImages = Array.from(gridEl.querySelectorAll('img')).map((img) => ({
    src: img.getAttribute('src'),
    alt: img.getAttribute('alt') || 'Goradka Village Photo',
    isStatic: true,
  }));

  let categories = [];
  let approvedPhotos = [];
  let activeCategory = 'all';

  // Insert category filter bar right before .grid
  const heading = document.getElementById('gallery-photos');
  const filterContainer = document.createElement('div');
  filterContainer.className = 'cms-filter-pills';
  filterContainer.id = 'gallery-category-pills';
  if (heading && heading.nextSibling) {
    heading.parentNode.insertBefore(filterContainer, heading.nextSibling);
  } else {
    gridEl.parentNode.insertBefore(filterContainer, gridEl);
  }

  function renderGalleryGrid() {
    const filteredDb = approvedPhotos.filter(
      (p) => activeCategory === 'all' || p.category_id === activeCategory
    );

    const itemsToShow =
      activeCategory === 'all'
        ? [
            ...filteredDb.map((p) => ({
              src: p.image_url,
              alt: p.alt_text || p.title,
              title: p.title,
              contributor: p.contributor_name,
            })),
            ...staticImages,
          ]
        : filteredDb.map((p) => ({
            src: p.image_url,
            alt: p.alt_text || p.title,
            title: p.title,
            contributor: p.contributor_name,
          }));

    if (itemsToShow.length === 0) {
      gridEl.innerHTML = `<div class="cms-state-box" style="grid-column:1 / -1;">No approved photos in this category yet.</div>`;
      return;
    }

    gridEl.innerHTML = itemsToShow
      .map(
        (item) => `
      <img
        src="${escapeHtml(item.src)}"
        alt="${escapeHtml(item.alt)}"
        title="${escapeHtml(item.title || item.alt)}"
        loading="lazy"
        onclick="openLightbox(this)"
      />
    `
      )
      .join('');
  }

  function renderFilterPills() {
    if (categories.length === 0) return;
    filterContainer.innerHTML = `
      <button type="button" class="cms-pill-btn ${activeCategory === 'all' ? 'active' : ''}" data-cat="all">All Photos</button>
      ${categories
        .map(
          (c) =>
            `<button type="button" class="cms-pill-btn ${activeCategory === c.id ? 'active' : ''}" data-cat="${escapeHtml(c.id)}">${escapeHtml(c.name)}</button>`
        )
        .join('')}
    `;
    filterContainer.querySelectorAll('.cms-pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.dataset.cat;
        renderFilterPills();
        renderGalleryGrid();
      });
    });
  }

  if (supabase) {
    const [catsRes, photosRes] = await Promise.all([
      supabase.from('gallery_categories').select('*').order('display_order').order('name'),
      supabase
        .from('gallery_photos')
        .select('id, title, description, alt_text, image_url, category_id, contributor_name, created_at')
        .eq('status', 'approved')
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false }),
    ]);
    categories = catsRes.data || [];
    approvedPhotos = (photosRes.data || []).filter((p) => Boolean(p.image_url));
    renderFilterPills();
    renderGalleryGrid();
  }

  // Override global openGalleryForm so the existing "Upload Your Images" button opens our secure modal!
  const openUploadModal = () => {
    if (!supabase) {
      alert('Photo uploads require Supabase backend configuration. Please check deployment settings.');
      return;
    }
    if (document.getElementById('goradka-public-upload-backdrop')) return;

    const backdrop = document.createElement('div');
    backdrop.className = 'goradka-upload-modal-backdrop';
    backdrop.id = 'goradka-public-upload-backdrop';
    backdrop.innerHTML = `
      <div class="goradka-upload-modal" role="dialog" aria-modal="true" aria-labelledby="pub-upload-title">
        <button type="button" class="goradka-upload-close" id="pub-upload-close" aria-label="Close">&times;</button>
        <h3 id="pub-upload-title">📸 Share a Goradka Village Photo</h3>
        <p style="font-size:0.86rem;color:#4b5563;margin-bottom:16px;">
          Submit your photo to the village gallery. All public submissions are reviewed by an administrator before appearing publicly.
        </p>

        <div id="pub-upload-feedback"></div>

        <form id="pub-gallery-upload-form">
          <!-- Honeypot anti-bot field -->
          <div style="position:absolute;left:-9999px;opacity:0;pointer-events:none;" aria-hidden="true">
            <label>Leave empty <input type="text" name="website_hp" id="pub-hp-field" tabindex="-1" autocomplete="off" /></label>
          </div>

          <div class="goradka-form-field">
            <label>Select Photo * (JPG, JPEG, PNG, WebP · Max 5 MB)</label>
            <div class="goradka-drop-area" id="pub-drop-area">
              <input type="file" id="pub-photo-file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" style="display:none;" required />
              <div id="pub-file-preview" style="font-size:0.88rem;color:#374151;">
                <strong>Click to choose a photo</strong> or drag &amp; drop here
              </div>
            </div>
          </div>

          <div class="goradka-form-field">
            <label for="pub-photo-title">Photo Title *</label>
            <input id="pub-photo-title" type="text" required minlength="2" maxlength="120" placeholder="e.g. Morning View at Shiv Mandir" />
          </div>

          <div class="goradka-form-field">
            <label for="pub-photo-category">Category</label>
            <select id="pub-photo-category">
              <option value="">— Select Category (Optional) —</option>
              ${categories.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>

          <div class="goradka-form-field">
            <label for="pub-photo-desc">Description</label>
            <textarea id="pub-photo-desc" rows="2" maxlength="600" placeholder="Tell us about this moment or location..."></textarea>
          </div>

          <div class="goradka-form-field">
            <label for="pub-contributor-name">Your Name *</label>
            <input id="pub-contributor-name" type="text" required minlength="2" maxlength="80" placeholder="Enter your full name" />
          </div>

          <div class="goradka-form-field">
            <label for="pub-contributor-contact">Contact Info (Optional phone or email)</label>
            <input id="pub-contributor-contact" type="text" maxlength="100" placeholder="Optional – only visible to admins" />
          </div>

          <div id="pub-upload-progress" style="display:none;margin-bottom:14px;">
            <div style="display:flex;justify-content:space-between;font-size:0.82rem;font-weight:600;color:#1b5e20;">
              <span id="pub-progress-text">Validating image...</span>
              <span id="pub-progress-pct">0%</span>
            </div>
            <div class="goradka-progress-track"><div class="goradka-progress-fill" id="pub-progress-fill"></div></div>
          </div>

          <button type="submit" class="goradka-submit-primary" id="pub-submit-btn">
            Submit Photo for Approval
          </button>
        </form>
      </div>
    `;

    document.body.appendChild(backdrop);

    const close = () => backdrop.remove();
    document.getElementById('pub-upload-close')?.addEventListener('click', close);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });

    const fileInput = document.getElementById('pub-photo-file');
    const dropArea = document.getElementById('pub-drop-area');
    const previewSlot = document.getElementById('pub-file-preview');
    let selectedFile = null;

    async function handleFileSelect(file) {
      if (!file) return;
      const check = await validateImageFile(file, { maxSizeBytes: 5 * 1024 * 1024 });
      const fb = document.getElementById('pub-upload-feedback');
      if (!check.valid) {
        selectedFile = null;
        fb.innerHTML = `<div style="background:#fef2f2;color:#991b1b;padding:10px 12px;border-radius:8px;font-size:0.86rem;margin-bottom:12px;">⚠️ ${escapeHtml(check.error)}</div>`;
        return;
      }
      fb.innerHTML = '';
      selectedFile = file;
      const objUrl = URL.createObjectURL(file);
      previewSlot.innerHTML = `
        <img src="${objUrl}" alt="Selected preview" style="max-height:150px;max-width:100%;border-radius:8px;margin-bottom:6px;display:block;margin-inline:auto;" />
        <span style="font-size:0.8rem;color:#1b5e20;font-weight:600;">${escapeHtml(file.name)} (${(file.size / 1024).toFixed(0)} KB)</span>
      `;
    }

    dropArea?.addEventListener('click', () => fileInput?.click());
    dropArea?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropArea.style.borderColor = '#2e7d32';
    });
    dropArea?.addEventListener('drop', (e) => {
      e.preventDefault();
      if (e.dataTransfer?.files?.[0]) handleFileSelect(e.dataTransfer.files[0]);
    });
    fileInput?.addEventListener('change', (e) => {
      if (e.target.files?.[0]) handleFileSelect(e.target.files[0]);
    });

    document.getElementById('pub-gallery-upload-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fb = document.getElementById('pub-upload-feedback');

      // Honeypot check
      if (document.getElementById('pub-hp-field')?.value) {
        close();
        return;
      }

      // Client cooldown (15 seconds between submissions)
      const lastSub = Number(localStorage.getItem('goradka_last_photo_sub') || 0);
      if (Date.now() - lastSub < 15000) {
        fb.innerHTML = `<div style="background:#fffbeb;color:#92400e;padding:10px 12px;border-radius:8px;font-size:0.86rem;margin-bottom:12px;">⏳ Please wait a few seconds before submitting another photo.</div>`;
        return;
      }

      if (!selectedFile) {
        fb.innerHTML = `<div style="background:#fef2f2;color:#991b1b;padding:10px 12px;border-radius:8px;font-size:0.86rem;margin-bottom:12px;">Please choose a valid JPG, PNG, or WebP photo.</div>`;
        return;
      }

      const title = document.getElementById('pub-photo-title').value.trim();
      const contributorName = document.getElementById('pub-contributor-name').value.trim();
      if (title.length < 2 || contributorName.length < 2) {
        fb.innerHTML = `<div style="background:#fef2f2;color:#991b1b;padding:10px 12px;border-radius:8px;font-size:0.86rem;margin-bottom:12px;">Photo title and your name are required.</div>`;
        return;
      }

      const submitBtn = document.getElementById('pub-submit-btn');
      const progressBox = document.getElementById('pub-upload-progress');
      const progressText = document.getElementById('pub-progress-text');
      const progressPct = document.getElementById('pub-progress-pct');
      const progressFill = document.getElementById('pub-progress-fill');

      submitBtn.disabled = true;
      progressBox.style.display = 'block';
      progressText.textContent = 'Verifying image integrity...';
      progressPct.textContent = '25%';
      progressFill.style.width = '25%';

      try {
        const check = await validateImageFile(selectedFile, { maxSizeBytes: 5 * 1024 * 1024 });
        if (!check.valid) throw new Error(check.error);

        progressText.textContent = 'Uploading securely to review queue...';
        progressPct.textContent = '60%';
        progressFill.style.width = '60%';

        const storagePath = generateSafeStoragePath('submissions', check.ext);
        const { error: upErr } = await supabase.storage
          .from('gallery-pending')
          .upload(storagePath, selectedFile, { contentType: check.detectedMime, upsert: false });

        if (upErr) throw new Error(upErr.message);

        progressText.textContent = 'Saving submission details...';
        progressPct.textContent = '85%';
        progressFill.style.width = '85%';

        const { error: dbErr } = await supabase.from('gallery_photos').insert({
          title,
          description: document.getElementById('pub-photo-desc').value.trim() || null,
          alt_text: title,
          image_url: null,
          storage_bucket: 'gallery-pending',
          storage_path: storagePath,
          category_id: document.getElementById('pub-photo-category').value || null,
          status: 'pending',
          is_admin_upload: false,
          contributor_name: contributorName,
          contributor_contact: document.getElementById('pub-contributor-contact').value.trim() || null,
          client_fingerprint: getClientFingerprint(),
        });

        if (dbErr) throw new Error(dbErr.message);

        localStorage.setItem('goradka_last_photo_sub', String(Date.now()));
        progressPct.textContent = '100%';
        progressFill.style.width = '100%';
        progressText.textContent = 'Submission received!';

        document.getElementById('pub-gallery-upload-form').innerHTML = `
          <div style="text-align:center;padding:18px 8px;">
            <div style="font-size:2.4rem;margin-bottom:8px;">✅</div>
            <h4 style="color:#1b5e20;font-size:1.15rem;margin-bottom:8px;">Photo Submitted for Approval!</h4>
            <p style="font-size:0.9rem;color:#4b5563;margin-bottom:18px;">
              Thank you, <strong>${escapeHtml(contributorName)}</strong>. Our village admin will review your photo shortly before publishing it to the gallery.
            </p>
            <button type="button" class="goradka-submit-primary" id="pub-done-btn">Done</button>
          </div>
        `;
        document.getElementById('pub-done-btn')?.addEventListener('click', close);
      } catch (err) {
        submitBtn.disabled = false;
        progressBox.style.display = 'none';
        fb.innerHTML = `<div style="background:#fef2f2;color:#991b1b;padding:10px 12px;border-radius:8px;font-size:0.86rem;margin-bottom:12px;">⚠️ ${escapeHtml(err.message || 'Upload failed. Please try again.')}</div>`;
      }
    });
  };

  window.openGalleryForm = openUploadModal;
  const uploadFormBtn = document.querySelector('.submit-section .submit-btn');
  if (uploadFormBtn) {
    uploadFormBtn.textContent = 'Upload Photo';
  }
}

// ============================================================================
// 5. CALL DIRECTORY PAGE (contact.html)
// ============================================================================
async function initCallDirectory(supabase) {
  const section = document.getElementById('contact-directory');
  const searchInput = document.getElementById('directorySearch');
  const listEl = document.getElementById('directoryList');
  const errorEl = document.getElementById('directoryError');
  if (!section || !searchInput || !listEl) return;

  // Replace searchInput clone to remove legacy static listener from script.js once Supabase takes over
  listEl.innerHTML = `
    <div class="cms-skeleton-row"></div>
    <div class="cms-skeleton-row"></div>
    <div class="cms-skeleton-row"></div>
  `;

  const { data, error } = await supabase
    .from('call_directory')
    .select('*')
    .eq('is_active', true)
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });

  if (error || !data) {
    // Graceful fallback if query fails
    listEl.innerHTML = `<div class="cms-state-box">Unable to load live directory right now. Please refresh the page.</div>`;
    return;
  }

  const contacts = data;
  let activeCategory = 'All';

  // Insert category chips above directoryList
  const pillsWrap = document.createElement('div');
  pillsWrap.className = 'cms-filter-pills';
  pillsWrap.id = 'directory-category-pills';
  listEl.parentNode.insertBefore(pillsWrap, listEl);

  // Clone search input to prevent legacy script.js keyup handler from overwriting dynamic results
  const freshSearch = searchInput.cloneNode(true);
  searchInput.parentNode.replaceChild(freshSearch, searchInput);

  const presentCats = Array.from(new Set(contacts.map((c) => c.category).filter(Boolean)));
  const orderedCats = CALL_DIRECTORY_CATEGORIES.filter((c) => presentCats.includes(c));
  presentCats.forEach((c) => {
    if (!orderedCats.includes(c)) orderedCats.push(c);
  });

  function drawPills() {
    pillsWrap.innerHTML = `
      <button type="button" class="cms-pill-btn ${activeCategory === 'All' ? 'active' : ''}" data-cat="All">All (${contacts.length})</button>
      ${orderedCats
        .map((cat) => {
          const cnt = contacts.filter((c) => c.category === cat).length;
          return `<button type="button" class="cms-pill-btn ${activeCategory === cat ? 'active' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)} (${cnt})</button>`;
        })
        .join('')}
    `;
    pillsWrap.querySelectorAll('.cms-pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.dataset.cat;
        drawPills();
        drawContacts();
      });
    });
  }

  function drawContacts() {
    const q = freshSearch.value.trim().toLowerCase();
    const filtered = contacts.filter((c) => {
      if (activeCategory !== 'All' && c.category !== activeCategory) return false;
      if (!q) return true;
      return (
        (c.name || '').toLowerCase().includes(q) ||
        (c.designation || '').toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q) ||
        (c.mobile_number || '').includes(q) ||
        (c.alternate_number || '').includes(q)
      );
    });

    if (filtered.length === 0) {
      listEl.innerHTML = '';
      if (errorEl) errorEl.style.display = 'block';
      return;
    }

    if (errorEl) errorEl.style.display = 'none';
    listEl.innerHTML = filtered
      .map((c) => {
        const tel = sanitizePhoneForTel(c.mobile_number);
        const altTel = c.alternate_number ? sanitizePhoneForTel(c.alternate_number) : '';
        return `
          <li class="directory-item-rich">
            <div class="directory-person-info">
              <div class="directory-person-name">${escapeHtml(c.name)}</div>
              <div class="directory-person-meta">
                <span class="directory-cat-badge">${escapeHtml(c.category)}</span>
                ${c.designation ? `<span>${escapeHtml(c.designation)}</span>` : ''}
                <span>📞 ${escapeHtml(c.mobile_number)}</span>
              </div>
              ${c.description ? `<div style="font-size:0.8rem;color:#6b7280;margin-top:2px;">${escapeHtml(c.description)}</div>` : ''}
            </div>
            <div class="directory-call-actions">
              <a href="tel:${escapeHtml(tel)}" class="directory-call-btn">📞 Call Now</a>
              ${altTel ? `<a href="tel:${escapeHtml(altTel)}" class="directory-call-btn alt">Alt Call</a>` : ''}
            </div>
          </li>
        `;
      })
      .join('');
  }

  freshSearch.addEventListener('input', debounce(drawContacts, 120));
  drawPills();
  drawContacts();
}

// ============================================================================
// 6. EVENTS PAGE INTEGRATION (events.html)
// ============================================================================
async function initEventsPage(supabase) {
  const eventsGrid = document.getElementById('eventsGrid');
  if (!eventsGrid) return;

  const { data: events, error } = await supabase
    .from('events')
    .select('*')
    .eq('is_published', true)
    .order('display_order', { ascending: true })
    .order('event_date', { ascending: false });

  if (error || !events || events.length === 0) return;

  eventsGrid.innerHTML = events
    .map((ev, idx) => {
      const isHidden = !ev.is_featured && idx >= 3;
      const dateText = ev.event_date_label || (ev.event_date ? formatDate(ev.event_date) : 'Upcoming');
      const timeSuffix = ev.event_time ? ` · ${ev.event_time}` : '';
      const imgUrl = ev.image_url || 'img/holi.webp';
      return `
        <div class="event-item ${isHidden ? 'hidden-event' : ''}">
          <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(ev.image_alt || ev.title)}" loading="lazy" />
          <div class="event-item-overlay">
            <div class="view-details-tag">View Details</div>
          </div>
          <h3>${escapeHtml(ev.title)}</h3>
          <p>${escapeHtml(ev.short_description || ev.category || 'Village Event')}</p>
          <div class="event-read-more">Learn More <i class="fa-solid fa-arrow-right"></i></div>
          <div class="event-expand">
            <button class="close-btn">✕</button>
            <h4>${escapeHtml(ev.title)}</h4>
            <p>
              📍 ${escapeHtml(ev.venue || 'Goradka Village')}<br>
              🗓️ ${escapeHtml(dateText)}${escapeHtml(timeSuffix)}<br><br>
              ${escapeHtml(ev.description)}
            </p>
          </div>
        </div>
      `;
    })
    .join('');

  // Re-wire "All Events" button to dynamically queried .hidden-event elements
  const allEvtBtn = document.getElementById('allEventsBtn');
  if (allEvtBtn) {
    const hiddenItems = eventsGrid.querySelectorAll('.hidden-event');
    if (hiddenItems.length === 0) {
      allEvtBtn.style.display = 'none';
    } else {
      allEvtBtn.style.display = 'inline-block';
      const freshBtn = allEvtBtn.cloneNode(true);
      allEvtBtn.parentNode.replaceChild(freshBtn, allEvtBtn);
      let expanded = false;
      freshBtn.addEventListener('click', () => {
        expanded = !expanded;
        eventsGrid.querySelectorAll('.hidden-event').forEach((el) => {
          el.style.display = expanded ? 'block' : 'none';
        });
        freshBtn.textContent = expanded ? 'Show Less' : 'All Events';
      });
    }
  }
}

// ============================================================================
// BOOTSTRAP PUBLIC CMS
// ============================================================================
document.addEventListener('DOMContentLoaded', async () => {
  const configured = isSupabaseConfigured();
  const supabase = configured ? getSupabaseClient() : null;

  if (supabase) {
    await Promise.allSettled([
      initWebsiteSettings(supabase),
      initBlogListing(supabase),
      initBlogArticleView(supabase),
      initGalleryPage(supabase),
      initCallDirectory(supabase),
      initEventsPage(supabase),
    ]);
  } else {
    // Still attach friendly notice on gallery upload if clicked without backend env
    await initGalleryPage(null);
  }
});
