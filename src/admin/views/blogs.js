import { Editor, Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import UnderlineExt from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import LinkExt from '@tiptap/extension-link';
import ImageExt from '@tiptap/extension-image';
import TableExt from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Placeholder from '@tiptap/extension-placeholder';

import {
  debounce,
  escapeHtml,
  formatDate,
  generateSafeStoragePath,
  isValidSlug,
  sanitizeHtml,
  slugify,
  toDatetimeLocalValue,
  validateImageFile,
} from '../../shared/utils.js';
import {
  closeModal,
  confirmDialog,
  icon,
  openModal,
  renderEmptyState,
  renderIcons,
  renderSkeletonRows,
  showToast,
} from '../ui.js';

// Custom TipTap Figure extension to support images with captions natively
const FigureImage = Node.create({
  name: 'figureImage',
  group: 'block',
  content: 'inline*',
  draggable: true,
  isolating: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: '' },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'figure',
        getAttrs: (el) => {
          const img = el.querySelector('img');
          if (!img) return false;
          return {
            src: img.getAttribute('src'),
            alt: img.getAttribute('alt') || '',
          };
        },
        contentElement: 'figcaption',
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'figure',
      { class: 'blog-figure', style: 'margin:18px 0;text-align:center;' },
      [
        'img',
        mergeAttributes(HTMLAttributes, {
          style: 'max-width:100%;border-radius:10px;display:block;margin:0 auto;',
          loading: 'lazy',
        }),
      ],
      [
        'figcaption',
        { style: 'font-size:0.85rem;color:#6b7280;margin-top:6px;font-style:italic;' },
        0,
      ],
    ];
  },
});

let activeEditor = null;

function destroyActiveEditor() {
  if (activeEditor) {
    activeEditor.destroy();
    activeEditor = null;
  }
}

export async function renderBlogsView(container, ctx, options = {}) {
  destroyActiveEditor();
  const { supabase, adminProfile } = ctx;

  let posts = [];
  let categories = [];
  let searchQuery = '';
  let statusFilter = 'all';
  let categoryFilter = 'all';

  async function loadListData() {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>Blog Management</h2>
          <p>Create, edit, schedule, and publish SEO-ready village articles.</p>
        </div>
        <button class="btn btn-primary" id="new-blog-btn">${icon('plus', 16)} New Blog Post</button>
      </div>
      ${renderSkeletonRows(6)}
    `;
    renderIcons(container);
    document.getElementById('new-blog-btn')?.addEventListener('click', () => openEditor(null));

    const [postsRes, catsRes] = await Promise.all([
      supabase
        .from('blog_posts')
        .select('*, blog_categories(id, name, slug)')
        .order('updated_at', { ascending: false }),
      supabase.from('blog_categories').select('*').order('name'),
    ]);

    if (postsRes.error) {
      showToast(`Failed to load blog posts: ${postsRes.error.message}`, 'error');
      return;
    }
    posts = postsRes.data || [];
    categories = catsRes.data || [];

    if (options.openEditor) {
      options.openEditor = false;
      openEditor(null);
      return;
    }

    drawList();
  }

  function getFilteredPosts() {
    return posts.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const match =
          (p.title || '').toLowerCase().includes(q) ||
          (p.slug || '').toLowerCase().includes(q) ||
          (p.author_name || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }

  function drawList() {
    const filtered = getFilteredPosts();
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>Blog Management</h2>
          <p>Create, edit, schedule, and publish SEO-ready village articles.</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-secondary" id="manage-blog-cats-btn">${icon('tag', 16)} Categories</button>
          <button class="btn btn-primary" id="new-blog-btn">${icon('plus', 16)} New Blog Post</button>
        </div>
      </div>

      <div class="toolbar-bar card" style="padding:14px 16px;">
        <div class="toolbar-filters">
          <div class="search-input-wrap">
            ${icon('search', 16)}
            <input type="text" id="blog-search-input" class="form-control" placeholder="Search title, slug, author..." value="${escapeHtml(searchQuery)}" />
          </div>
          <select id="blog-status-filter" class="form-control" style="width:auto;min-width:140px;">
            <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>All Statuses</option>
            <option value="published" ${statusFilter === 'published' ? 'selected' : ''}>Published</option>
            <option value="draft" ${statusFilter === 'draft' ? 'selected' : ''}>Draft</option>
            <option value="scheduled" ${statusFilter === 'scheduled' ? 'selected' : ''}>Scheduled</option>
          </select>
          <select id="blog-cat-filter" class="form-control" style="width:auto;min-width:170px;">
            <option value="all" ${categoryFilter === 'all' ? 'selected' : ''}>All Categories</option>
            ${categories.map((c) => `<option value="${escapeHtml(c.id)}" ${categoryFilter === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
          </select>
        </div>
        <div style="font-size:0.85rem;color:var(--muted);font-weight:500;">
          Showing ${filtered.length} of ${posts.length} posts
        </div>
      </div>

      <div id="blog-table-slot">
        ${
          filtered.length === 0
            ? renderEmptyState({
                iconName: 'file-text',
                title: 'No Blog Posts Found',
                subtitle: posts.length === 0 ? 'Publish your first Goradka Village story using the rich text editor.' : 'Try adjusting your search or filter criteria.',
                actionHtml: `<button class="btn btn-primary" id="empty-new-blog">${icon('plus', 16)} Create Blog Post</button>`,
              })
            : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Article</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Published / Updated</th>
                    <th style="text-align:right;">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered
                    .map((p) => {
                      const badgeCls =
                        p.status === 'published'
                          ? 'badge-success'
                          : p.status === 'scheduled'
                          ? 'badge-info'
                          : 'badge-neutral';
                      const publicHref = p.legacy_path ? `../${p.legacy_path}` : `../blog-view.html?slug=${encodeURIComponent(p.slug)}`;
                      return `
                        <tr>
                          <td>
                            <div style="display:flex;align-items:center;gap:12px;">
                              ${
                                p.featured_image_url
                                  ? `<img src="${escapeHtml(p.featured_image_url)}" alt="${escapeHtml(p.featured_image_alt || p.title)}" style="width:54px;height:40px;object-fit:cover;border-radius:6px;flex-shrink:0;" />`
                                  : `<div style="width:54px;height:40px;background:var(--brand-soft);border-radius:6px;display:flex;align-items:center;justify-content:center;color:var(--brand);flex-shrink:0;">${icon('file-text', 18)}</div>`
                              }
                              <div>
                                <div style="font-weight:600;color:var(--text);">${escapeHtml(p.title)}</div>
                                <div style="font-size:0.78rem;color:var(--muted);">/${escapeHtml(p.slug)} · By ${escapeHtml(p.author_name)}</div>
                              </div>
                            </div>
                          </td>
                          <td>${escapeHtml(p.blog_categories?.name || 'Uncategorized')}</td>
                          <td>
                            <span class="badge ${badgeCls}">${escapeHtml(p.status)}</span>
                            ${p.is_featured ? `<span class="badge badge-warning" style="margin-left:4px;">Featured</span>` : ''}
                          </td>
                          <td style="font-size:0.82rem;color:var(--muted);">
                            ${p.published_at ? escapeHtml(formatDate(p.published_at)) : escapeHtml(formatDate(p.updated_at))}
                          </td>
                          <td>
                            <div class="row-actions" style="justify-content:flex-end;">
                              ${
                                p.status === 'published'
                                  ? `<a href="${publicHref}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" title="View Live">${icon('external-link', 14)}</a>`
                                  : ''
                              }
                              <button class="btn btn-soft btn-sm toggle-pub-btn" data-id="${escapeHtml(p.id)}" title="${p.status === 'published' ? 'Unpublish to Draft' : 'Publish Now'}">
                                ${p.status === 'published' ? 'Unpublish' : 'Publish'}
                              </button>
                              <button class="btn btn-secondary btn-sm edit-post-btn" data-id="${escapeHtml(p.id)}" title="Edit">${icon('edit-3', 14)}</button>
                              <button class="btn btn-danger-soft btn-sm delete-post-btn" data-id="${escapeHtml(p.id)}" title="Delete">${icon('trash-2', 14)}</button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
        }
      </div>
    `;
    renderIcons(container);

    document.getElementById('new-blog-btn')?.addEventListener('click', () => openEditor(null));
    document.getElementById('empty-new-blog')?.addEventListener('click', () => openEditor(null));
    document.getElementById('manage-blog-cats-btn')?.addEventListener('click', openCategoryManager);

    document.getElementById('blog-search-input')?.addEventListener(
      'input',
      debounce((e) => {
        searchQuery = e.target.value;
        drawList();
      }, 180)
    );
    document.getElementById('blog-status-filter')?.addEventListener('change', (e) => {
      statusFilter = e.target.value;
      drawList();
    });
    document.getElementById('blog-cat-filter')?.addEventListener('change', (e) => {
      categoryFilter = e.target.value;
      drawList();
    });

    container.querySelectorAll('.edit-post-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const post = posts.find((x) => x.id === btn.dataset.id);
        if (post) openEditor(post);
      });
    });

    container.querySelectorAll('.toggle-pub-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const post = posts.find((x) => x.id === btn.dataset.id);
        if (!post) return;
        const nextStatus = post.status === 'published' ? 'draft' : 'published';
        const payload = {
          status: nextStatus,
          published_at: nextStatus === 'published' && !post.published_at ? new Date().toISOString() : post.published_at,
        };
        const { error } = await supabase.from('blog_posts').update(payload).eq('id', post.id);
        if (error) {
          showToast(error.message, 'error');
          return;
        }
        showToast(nextStatus === 'published' ? 'Blog post published!' : 'Blog post moved to Draft.');
        loadListData();
      });
    });

    container.querySelectorAll('.delete-post-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const post = posts.find((x) => x.id === btn.dataset.id);
        if (!post) return;
        const ok = await confirmDialog({
          title: 'Delete Blog Post',
          message: `Permanently delete "${post.title}"? This action cannot be undone.`,
          confirmText: 'Delete Post',
        });
        if (!ok) return;
        const { error } = await supabase.from('blog_posts').delete().eq('id', post.id);
        if (error) {
          showToast(error.message, 'error');
          return;
        }
        showToast('Blog post deleted.');
        loadListData();
      });
    });
  }

  function openCategoryManager() {
    openModal({
      title: 'Blog Categories',
      maxWidth: '500px',
      bodyHtml: `
        <form id="new-blog-cat-form" style="display:flex;gap:8px;margin-bottom:16px;">
          <input type="text" id="new-cat-name" class="form-control" placeholder="New category name..." required />
          <button type="submit" class="btn btn-primary">${icon('plus', 15)} Add</button>
        </form>
        <div id="cat-list-items" style="display:flex;flex-direction:column;gap:8px;">
          ${categories
            .map(
              (c) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border);border-radius:8px;">
              <div>
                <strong>${escapeHtml(c.name)}</strong>
                <div style="font-size:0.75rem;color:var(--muted);">/${escapeHtml(c.slug)}</div>
              </div>
              <button type="button" class="btn btn-danger-soft btn-sm del-cat-btn" data-id="${escapeHtml(c.id)}">${icon('trash-2', 14)}</button>
            </div>
          `
            )
            .join('')}
        </div>
      `,
      onMount: (modalRoot) => {
        document.getElementById('new-blog-cat-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const name = document.getElementById('new-cat-name').value.trim();
          if (!name) return;
          const slug = slugify(name, 'cat');
          const { data, error } = await supabase
            .from('blog_categories')
            .insert({ name, slug })
            .select()
            .single();
          if (error) {
            showToast(error.message, 'error');
            return;
          }
          categories.push(data);
          showToast('Category added.');
          closeModal();
          drawList();
        });

        modalRoot.querySelectorAll('.del-cat-btn').forEach((b) => {
          b.addEventListener('click', async () => {
            const { error } = await supabase.from('blog_categories').delete().eq('id', b.dataset.id);
            if (error) {
              showToast(error.message, 'error');
              return;
            }
            categories = categories.filter((c) => c.id !== b.dataset.id);
            showToast('Category removed.');
            closeModal();
            drawList();
          });
        });
      },
    });
  }

  function openEditor(existingPost) {
    destroyActiveEditor();
    const isEdit = Boolean(existingPost);
    let slugManuallyEdited = isEdit;
    let featuredImageUrl = existingPost?.featured_image_url || '';

    const initialTags = Array.isArray(existingPost?.tags) ? existingPost.tags.join(', ') : '';
    const initialPubDate = existingPost?.published_at
      ? toDatetimeLocalValue(existingPost.published_at)
      : toDatetimeLocalValue(new Date().toISOString());

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2>${isEdit ? 'Edit Blog Post' : 'Write New Blog Post'}</h2>
          <p>WordPress-style rich editor with TipTap, SEO metadata &amp; instant preview.</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary" id="back-to-blogs-btn">← All Posts</button>
          <button type="button" class="btn btn-soft" id="preview-post-btn">${icon('eye', 16)} Preview</button>
          <button type="button" class="btn btn-secondary" id="save-draft-btn">Save Draft</button>
          <button type="button" class="btn btn-primary" id="publish-post-btn">${icon('check', 16)} ${isEdit && existingPost.status === 'published' ? 'Update Post' : 'Publish'}</button>
        </div>
      </div>

      <div class="blog-editor-layout">
        <!-- Main Editor Column -->
        <div style="display:flex;flex-direction:column;gap:18px;">
          <div class="card">
            <div class="form-group">
              <label class="form-label" for="post-title">Post Title *</label>
              <input id="post-title" type="text" class="form-control" style="font-size:1.15rem;font-weight:600;" required placeholder="Enter an engaging article title..." value="${escapeHtml(existingPost?.title || '')}" />
            </div>

            <div class="form-group">
              <label class="form-label" for="post-slug">URL Slug *</label>
              <div style="display:flex;gap:8px;align-items:center;">
                <span style="font-size:0.85rem;color:var(--muted);white-space:nowrap;">/blog/</span>
                <input id="post-slug" type="text" class="form-control" required placeholder="seo-friendly-url-slug" value="${escapeHtml(existingPost?.slug || '')}" />
                <button type="button" class="btn btn-secondary btn-sm" id="regen-slug-btn" title="Generate from title">${icon('refresh-cw', 14)}</button>
              </div>
              <div id="slug-status-msg" class="form-hint">Lowercase letters, numbers, and hyphens only.</div>
            </div>

            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="post-excerpt">Short Excerpt / Summary</label>
              <textarea id="post-excerpt" class="form-control" rows="2" placeholder="Brief summary shown on the blog listing page...">${escapeHtml(existingPost?.excerpt || '')}</textarea>
            </div>
          </div>

          <!-- TipTap Rich Text Editor -->
          <div class="tiptap-wrapper">
            <div class="tiptap-toolbar" id="tiptap-toolbar">
              <button type="button" class="editor-tool-btn" data-cmd="bold" title="Bold">${icon('bold', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="italic" title="Italic">${icon('italic', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="underline" title="Underline">${icon('underline', 15)}</button>
              <div class="toolbar-divider"></div>
              <button type="button" class="editor-tool-btn" data-cmd="h1" title="Heading 1">${icon('heading-1', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="h2" title="Heading 2">${icon('heading-2', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="h3" title="Heading 3">${icon('heading-3', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="paragraph" title="Paragraph">P</button>
              <div class="toolbar-divider"></div>
              <button type="button" class="editor-tool-btn" data-cmd="bulletList" title="Bullet List">${icon('list', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="orderedList" title="Ordered List">${icon('list-ordered', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="blockquote" title="Blockquote">${icon('quote', 15)}</button>
              <div class="toolbar-divider"></div>
              <button type="button" class="editor-tool-btn" data-cmd="alignLeft" title="Align Left">${icon('align-left', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="alignCenter" title="Align Center">${icon('align-center', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="alignRight" title="Align Right">${icon('align-right', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="alignJustify" title="Justify">${icon('align-justify', 15)}</button>
              <div class="toolbar-divider"></div>
              <button type="button" class="editor-tool-btn" data-cmd="link" title="Insert / Edit Link">${icon('link-2', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="image" title="Insert Image with Caption">${icon('image-plus', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="table" title="Insert Table">${icon('table', 15)}</button>
              <div class="toolbar-divider"></div>
              <button type="button" class="editor-tool-btn" data-cmd="undo" title="Undo">${icon('undo-2', 15)}</button>
              <button type="button" class="editor-tool-btn" data-cmd="redo" title="Redo">${icon('redo-2', 15)}</button>
            </div>
            <div id="table-controls-bar" style="display:none;padding:6px 12px;background:#f0fdf4;border-bottom:1px solid var(--border);gap:6px;flex-wrap:wrap;font-size:0.78rem;">
              <span style="font-weight:600;color:var(--brand-dark);align-self:center;">Table:</span>
              <button type="button" class="btn btn-secondary btn-sm" data-tcmd="addRowAfter">+ Row</button>
              <button type="button" class="btn btn-secondary btn-sm" data-tcmd="deleteRow">- Row</button>
              <button type="button" class="btn btn-secondary btn-sm" data-tcmd="addColumnAfter">+ Col</button>
              <button type="button" class="btn btn-secondary btn-sm" data-tcmd="deleteColumn">- Col</button>
              <button type="button" class="btn btn-danger-soft btn-sm" data-tcmd="deleteTable">Delete Table</button>
            </div>
            <div class="tiptap-editor-area" id="tiptap-editor-mount"></div>
          </div>

          <!-- SEO Settings Card -->
          <div class="card">
            <h3 style="font-size:1rem;font-weight:700;margin-bottom:12px;">SEO &amp; Search Metadata</h3>
            <div class="form-group">
              <label class="form-label" for="post-meta-title">SEO Meta Title <span id="meta-title-count" style="font-weight:400;color:var(--muted);">(0/60)</span></label>
              <input id="post-meta-title" type="text" class="form-control" maxlength="120" placeholder="Optimized title for Google search results" value="${escapeHtml(existingPost?.meta_title || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="post-meta-desc">SEO Meta Description <span id="meta-desc-count" style="font-weight:400;color:var(--muted);">(0/160)</span></label>
              <textarea id="post-meta-desc" class="form-control" rows="2" maxlength="320" placeholder="Compelling 140-160 character summary for search engines">${escapeHtml(existingPost?.meta_description || '')}</textarea>
            </div>
            <div class="serp-preview">
              <div class="serp-url" id="serp-preview-url">https://goradka.netlify.app/blog/${escapeHtml(existingPost?.slug || 'article-slug')}</div>
              <div class="serp-title" id="serp-preview-title">${escapeHtml(existingPost?.meta_title || existingPost?.title || 'Goradka Village Article Title')}</div>
              <div class="serp-desc" id="serp-preview-desc">${escapeHtml(existingPost?.meta_description || existingPost?.excerpt || 'Your article meta description will appear here in Google search results.')}</div>
            </div>
          </div>
        </div>

        <!-- Sidebar Settings Column -->
        <div style="display:flex;flex-direction:column;gap:18px;">
          <div class="card">
            <h3 style="font-size:0.98rem;font-weight:700;margin-bottom:12px;">Publishing Options</h3>
            <div class="form-group">
              <label class="form-label" for="post-status">Status</label>
              <select id="post-status" class="form-control">
                <option value="draft" ${existingPost?.status === 'draft' ? 'selected' : ''}>Draft (Hidden)</option>
                <option value="published" ${!existingPost || existingPost?.status === 'published' ? 'selected' : ''}>Published (Public)</option>
                <option value="scheduled" ${existingPost?.status === 'scheduled' ? 'selected' : ''}>Scheduled (Auto-publish at date)</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="post-pub-date">Publication Date &amp; Time</label>
              <input id="post-pub-date" type="datetime-local" class="form-control" value="${escapeHtml(initialPubDate)}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="post-author">Author Name</label>
              <input id="post-author" type="text" class="form-control" value="${escapeHtml(existingPost?.author_name || adminProfile.full_name || 'Goradka Community')}" />
            </div>
            <label class="checkbox-row">
              <input type="checkbox" id="post-featured" ${existingPost?.is_featured ? 'checked' : ''} />
              Feature this article on Blog page
            </label>
          </div>

          <div class="card">
            <h3 style="font-size:0.98rem;font-weight:700;margin-bottom:12px;">Featured Image</h3>
            <div id="featured-img-preview" style="margin-bottom:12px;">
              ${
                featuredImageUrl
                  ? `<img src="${escapeHtml(featuredImageUrl)}" alt="Featured" style="width:100%;height:170px;object-fit:cover;border-radius:10px;border:1px solid var(--border);" />`
                  : `<div style="height:120px;border:1px dashed var(--border);border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:0.85rem;">No featured image</div>`
              }
            </div>
            <input type="file" id="featured-img-file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" style="display:none;" />
            <div style="display:flex;gap:8px;margin-bottom:12px;">
              <button type="button" class="btn btn-soft btn-sm" id="upload-featured-btn" style="flex:1;">${icon('upload', 15)} Upload Image</button>
              ${featuredImageUrl ? `<button type="button" class="btn btn-danger-soft btn-sm" id="remove-featured-btn">${icon('trash-2', 14)}</button>` : ''}
            </div>
            <div class="form-group" style="margin-bottom:10px;">
              <label class="form-label" for="featured-img-url-input">Or Image URL</label>
              <input id="featured-img-url-input" type="text" class="form-control" placeholder="https://..." value="${escapeHtml(featuredImageUrl)}" />
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="featured-img-alt">Image Alt Text (SEO)</label>
              <input id="featured-img-alt" type="text" class="form-control" placeholder="Describe the image for accessibility & SEO" value="${escapeHtml(existingPost?.featured_image_alt || '')}" />
            </div>
          </div>

          <div class="card">
            <h3 style="font-size:0.98rem;font-weight:700;margin-bottom:12px;">Category &amp; Tags</h3>
            <div class="form-group">
              <label class="form-label" for="post-category">Category</label>
              <div style="display:flex;gap:6px;">
                <select id="post-category" class="form-control">
                  <option value="">— Uncategorized —</option>
                  ${categories.map((c) => `<option value="${escapeHtml(c.id)}" ${existingPost?.category_id === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
                </select>
                <button type="button" class="btn btn-secondary btn-sm" id="quick-add-cat-btn" title="Quick add category">${icon('plus', 15)}</button>
              </div>
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="post-tags">Tags (comma separated)</label>
              <input id="post-tags" type="text" class="form-control" placeholder="e.g. Goradka, Culture, Smart Village" value="${escapeHtml(initialTags)}" />
            </div>
          </div>
        </div>
      </div>
    `;
    renderIcons(container);

    // Initialize TipTap Editor
    activeEditor = new Editor({
      element: document.getElementById('tiptap-editor-mount'),
      extensions: [
        StarterKit,
        UnderlineExt,
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        LinkExt.configure({ openOnClick: false, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } }),
        ImageExt.configure({ HTMLAttributes: { loading: 'lazy' } }),
        FigureImage,
        TableExt.configure({ resizable: false }),
        TableRow,
        TableHeader,
        TableCell,
        Placeholder.configure({ placeholder: 'Write your Goradka Village article here...' }),
      ],
      content: existingPost?.content_html || '',
      onSelectionUpdate: updateToolbarState,
      onUpdate: updateToolbarState,
    });

    function updateToolbarState() {
      if (!activeEditor) return;
      const toolbar = document.getElementById('tiptap-toolbar');
      if (!toolbar) return;
      const stateMap = {
        bold: activeEditor.isActive('bold'),
        italic: activeEditor.isActive('italic'),
        underline: activeEditor.isActive('underline'),
        h1: activeEditor.isActive('heading', { level: 1 }),
        h2: activeEditor.isActive('heading', { level: 2 }),
        h3: activeEditor.isActive('heading', { level: 3 }),
        paragraph: activeEditor.isActive('paragraph'),
        bulletList: activeEditor.isActive('bulletList'),
        orderedList: activeEditor.isActive('orderedList'),
        blockquote: activeEditor.isActive('blockquote'),
        alignLeft: activeEditor.isActive({ textAlign: 'left' }),
        alignCenter: activeEditor.isActive({ textAlign: 'center' }),
        alignRight: activeEditor.isActive({ textAlign: 'right' }),
        alignJustify: activeEditor.isActive({ textAlign: 'justify' }),
        link: activeEditor.isActive('link'),
      };
      toolbar.querySelectorAll('.editor-tool-btn').forEach((btn) => {
        const cmd = btn.dataset.cmd;
        btn.classList.toggle('is-active', Boolean(stateMap[cmd]));
      });
      const tableBar = document.getElementById('table-controls-bar');
      if (tableBar) {
        tableBar.style.display = activeEditor.isActive('table') ? 'flex' : 'none';
      }
    }

    document.getElementById('tiptap-toolbar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.editor-tool-btn');
      if (!btn || !activeEditor) return;
      const cmd = btn.dataset.cmd;
      const chain = activeEditor.chain().focus();

      switch (cmd) {
        case 'bold': chain.toggleBold().run(); break;
        case 'italic': chain.toggleItalic().run(); break;
        case 'underline': chain.toggleUnderline().run(); break;
        case 'h1': chain.toggleHeading({ level: 1 }).run(); break;
        case 'h2': chain.toggleHeading({ level: 2 }).run(); break;
        case 'h3': chain.toggleHeading({ level: 3 }).run(); break;
        case 'paragraph': chain.setParagraph().run(); break;
        case 'bulletList': chain.toggleBulletList().run(); break;
        case 'orderedList': chain.toggleOrderedList().run(); break;
        case 'blockquote': chain.toggleBlockquote().run(); break;
        case 'alignLeft': chain.setTextAlign('left').run(); break;
        case 'alignCenter': chain.setTextAlign('center').run(); break;
        case 'alignRight': chain.setTextAlign('right').run(); break;
        case 'alignJustify': chain.setTextAlign('justify').run(); break;
        case 'undo': chain.undo().run(); break;
        case 'redo': chain.redo().run(); break;
        case 'table':
          chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
          break;
        case 'link':
          openLinkModal();
          break;
        case 'image':
          openInlineImageModal();
          break;
      }
    });

    document.getElementById('table-controls-bar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tcmd]');
      if (!btn || !activeEditor) return;
      const chain = activeEditor.chain().focus();
      const tcmd = btn.dataset.tcmd;
      if (typeof chain[tcmd] === 'function') chain[tcmd]().run();
    });

    function openLinkModal() {
      const existingHref = activeEditor.getAttributes('link').href || '';
      openModal({
        title: 'Insert / Edit Link',
        maxWidth: '440px',
        bodyHtml: `
          <div class="form-group">
            <label class="form-label" for="tiptap-link-url">Destination URL</label>
            <input id="tiptap-link-url" type="url" class="form-control" placeholder="https://..." value="${escapeHtml(existingHref)}" />
          </div>
        `,
        footerHtml: `
          ${existingHref ? `<button type="button" class="btn btn-danger-soft" id="remove-link-btn">Remove Link</button>` : ''}
          <button type="button" class="btn btn-primary" id="apply-link-btn">Apply Link</button>
        `,
        onMount: () => {
          document.getElementById('remove-link-btn')?.addEventListener('click', () => {
            activeEditor.chain().focus().unsetLink().run();
            closeModal();
          });
          document.getElementById('apply-link-btn')?.addEventListener('click', () => {
            const url = document.getElementById('tiptap-link-url').value.trim();
            if (!url) {
              activeEditor.chain().focus().unsetLink().run();
            } else {
              activeEditor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
            }
            closeModal();
          });
        },
      });
    }

    function openInlineImageModal() {
      openModal({
        title: 'Insert Image into Article',
        maxWidth: '500px',
        bodyHtml: `
          <div class="form-group">
            <label class="form-label">Upload Image File (JPG, PNG, WebP · Max 5MB)</label>
            <input type="file" id="inline-img-file" class="form-control" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" />
          </div>
          <div class="form-group">
            <label class="form-label" for="inline-img-url">Or Paste Image URL</label>
            <input type="url" id="inline-img-url" class="form-control" placeholder="https://..." />
          </div>
          <div class="form-group">
            <label class="form-label" for="inline-img-alt">Alt Text (SEO &amp; Accessibility)</label>
            <input type="text" id="inline-img-alt" class="form-control" placeholder="Describe what is in this photo" />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="inline-img-caption">Image Caption (Optional)</label>
            <input type="text" id="inline-img-caption" class="form-control" placeholder="Caption shown below the image" />
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" id="cancel-inline-img">Cancel</button>
          <button type="button" class="btn btn-primary" id="insert-inline-img">${icon('upload', 15)} Insert Image</button>
        `,
        onMount: () => {
          document.getElementById('cancel-inline-img')?.addEventListener('click', closeModal);
          document.getElementById('insert-inline-img')?.addEventListener('click', async () => {
            const file = document.getElementById('inline-img-file').files[0];
            let url = document.getElementById('inline-img-url').value.trim();
            const alt = document.getElementById('inline-img-alt').value.trim() || 'Goradka Village photo';
            const caption = document.getElementById('inline-img-caption').value.trim();
            const btn = document.getElementById('insert-inline-img');

            if (file) {
              const check = await validateImageFile(file);
              if (!check.valid) {
                showToast(check.error, 'error');
                return;
              }
              btn.disabled = true;
              btn.textContent = 'Uploading...';
              const storagePath = generateSafeStoragePath('blogs/inline', check.ext);
              const { error: upErr } = await supabase.storage
                .from('site-media')
                .upload(storagePath, file, { contentType: check.detectedMime, upsert: false });
              if (upErr) {
                btn.disabled = false;
                showToast(`Upload failed: ${upErr.message}`, 'error');
                return;
              }
              const { data: pub } = supabase.storage.from('site-media').getPublicUrl(storagePath);
              url = pub.publicUrl;
            }

            if (!url) {
              showToast('Please select a file or enter an image URL.', 'error');
              return;
            }

            if (caption) {
              activeEditor
                .chain()
                .focus()
                .insertContent({
                  type: 'figureImage',
                  attrs: { src: url, alt },
                  content: [{ type: 'text', text: caption }],
                })
                .run();
            } else {
              activeEditor.chain().focus().setImage({ src: url, alt }).run();
            }
            closeModal();
          });
        },
      });
    }

    // Featured Image Upload
    const featFileInput = document.getElementById('featured-img-file');
    document.getElementById('upload-featured-btn')?.addEventListener('click', () => featFileInput?.click());
    document.getElementById('remove-featured-btn')?.addEventListener('click', () => {
      featuredImageUrl = '';
      document.getElementById('featured-img-url-input').value = '';
      document.getElementById('featured-img-preview').innerHTML =
        `<div style="height:120px;border:1px dashed var(--border);border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:0.85rem;">No featured image</div>`;
    });
    document.getElementById('featured-img-url-input')?.addEventListener('input', (e) => {
      featuredImageUrl = e.target.value.trim();
      if (featuredImageUrl) {
        document.getElementById('featured-img-preview').innerHTML =
          `<img src="${escapeHtml(featuredImageUrl)}" alt="Featured" style="width:100%;height:170px;object-fit:cover;border-radius:10px;border:1px solid var(--border);" />`;
      }
    });
    featFileInput?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const check = await validateImageFile(file);
      if (!check.valid) {
        showToast(check.error, 'error');
        return;
      }
      const btn = document.getElementById('upload-featured-btn');
      btn.disabled = true;
      btn.textContent = 'Uploading...';
      const storagePath = generateSafeStoragePath('blogs/featured', check.ext);
      const { error } = await supabase.storage
        .from('site-media')
        .upload(storagePath, file, { contentType: check.detectedMime, upsert: false });
      btn.disabled = false;
      btn.innerHTML = `${icon('upload', 15)} Upload Image`;
      renderIcons(btn);

      if (error) {
        showToast(`Featured image upload failed: ${error.message}`, 'error');
        return;
      }
      const { data: pub } = supabase.storage.from('site-media').getPublicUrl(storagePath);
      featuredImageUrl = pub.publicUrl;
      document.getElementById('featured-img-url-input').value = featuredImageUrl;
      document.getElementById('featured-img-preview').innerHTML =
        `<img src="${escapeHtml(featuredImageUrl)}" alt="Featured" style="width:100%;height:170px;object-fit:cover;border-radius:10px;border:1px solid var(--border);" />`;
      showToast('Featured image uploaded.');
    });

    // Slug & SERP live updates
    const titleInput = document.getElementById('post-title');
    const slugInput = document.getElementById('post-slug');
    const metaTitleInput = document.getElementById('post-meta-title');
    const metaDescInput = document.getElementById('post-meta-desc');
    const excerptInput = document.getElementById('post-excerpt');

    function syncSerpPreview() {
      const slugVal = slugInput.value.trim() || 'article-slug';
      const mTitle = metaTitleInput.value.trim() || titleInput.value.trim() || 'Goradka Village Article Title';
      const mDesc = metaDescInput.value.trim() || excerptInput.value.trim() || 'Your article meta description will appear here.';
      document.getElementById('serp-preview-url').textContent = `https://goradka.netlify.app/blog/${slugVal}`;
      document.getElementById('serp-preview-title').textContent = mTitle;
      document.getElementById('serp-preview-desc').textContent = mDesc;
      document.getElementById('meta-title-count').textContent = `(${metaTitleInput.value.length}/60)`;
      document.getElementById('meta-desc-count').textContent = `(${metaDescInput.value.length}/160)`;
    }

    titleInput?.addEventListener('input', () => {
      if (!slugManuallyEdited) {
        slugInput.value = slugify(titleInput.value);
      }
      syncSerpPreview();
    });
    slugInput?.addEventListener('input', () => {
      slugManuallyEdited = true;
      syncSerpPreview();
    });
    document.getElementById('regen-slug-btn')?.addEventListener('click', () => {
      slugInput.value = slugify(titleInput.value);
      slugManuallyEdited = false;
      syncSerpPreview();
    });
    [metaTitleInput, metaDescInput, excerptInput].forEach((el) => el?.addEventListener('input', syncSerpPreview));
    syncSerpPreview();

    // Quick add category
    document.getElementById('quick-add-cat-btn')?.addEventListener('click', () => {
      openModal({
        title: 'New Blog Category',
        maxWidth: '400px',
        bodyHtml: `
          <div class="form-group">
            <label class="form-label" for="quick-cat-name">Category Name</label>
            <input id="quick-cat-name" type="text" class="form-control" placeholder="e.g. Education & Youth" />
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-primary" id="save-quick-cat">Create Category</button>
        `,
        onMount: () => {
          document.getElementById('save-quick-cat')?.addEventListener('click', async () => {
            const name = document.getElementById('quick-cat-name').value.trim();
            if (!name) return;
            const { data, error } = await supabase
              .from('blog_categories')
              .insert({ name, slug: slugify(name, 'cat') })
              .select()
              .single();
            if (error) {
              showToast(error.message, 'error');
              return;
            }
            categories.push(data);
            const sel = document.getElementById('post-category');
            const opt = document.createElement('option');
            opt.value = data.id;
            opt.textContent = data.name;
            opt.selected = true;
            sel.appendChild(opt);
            closeModal();
            showToast('Category created.');
          });
        },
      });
    });

    // Preview Modal
    document.getElementById('preview-post-btn')?.addEventListener('click', () => {
      const title = titleInput.value.trim() || 'Untitled Article';
      const author = document.getElementById('post-author').value.trim() || 'Goradka Community';
      const safeContent = sanitizeHtml(activeEditor.getHTML());
      openModal({
        title: 'Article Preview',
        maxWidth: '820px',
        bodyHtml: `
          <article style="font-family:'Poppins','Segoe UI',sans-serif;">
            ${featuredImageUrl ? `<img src="${escapeHtml(featuredImageUrl)}" alt="${escapeHtml(document.getElementById('featured-img-alt').value)}" style="width:100%;max-height:320px;object-fit:cover;border-radius:12px;margin-bottom:20px;" />` : ''}
            <h1 style="font-family:'Playfair Display',serif;font-size:2rem;color:#0d3b13;margin-bottom:8px;">${escapeHtml(title)}</h1>
            <p style="font-size:0.9rem;color:#6b7280;margin-bottom:22px;">By ${escapeHtml(author)} · Preview Mode</p>
            <div class="ProseMirror" style="border-top:1px solid var(--border);padding-top:18px;">
              ${safeContent || '<p style="color:#9ca3af;">No content written yet.</p>'}
            </div>
          </article>
        `,
        footerHtml: `<button type="button" class="btn btn-primary" id="close-preview-btn">Close Preview</button>`,
        onMount: () => {
          document.getElementById('close-preview-btn')?.addEventListener('click', closeModal);
        },
      });
    });

    // Save / Publish handler
    async function savePost(forcedStatus = null) {
      const title = titleInput.value.trim();
      let slug = slugInput.value.trim().toLowerCase();
      if (!title) {
        showToast('Article title is required.', 'error');
        titleInput.focus();
        return;
      }
      if (!slug) {
        slug = slugify(title);
        slugInput.value = slug;
      }
      if (!isValidSlug(slug)) {
        showToast('Slug may only contain lowercase letters, numbers, and single hyphens.', 'error');
        slugInput.focus();
        return;
      }

      const contentHtml = sanitizeHtml(activeEditor.getHTML());
      if (!activeEditor.getText().trim() && !contentHtml.includes('<img')) {
        showToast('Please write some article content before saving.', 'error');
        return;
      }

      // Check duplicate slug
      let dupQuery = supabase.from('blog_posts').select('id').eq('slug', slug);
      if (isEdit) dupQuery = dupQuery.neq('id', existingPost.id);
      const { data: dupRows } = await dupQuery;
      if (dupRows && dupRows.length > 0) {
        showToast(`Slug "/${slug}" is already used by another post. Please customize it.`, 'error');
        slugInput.focus();
        return;
      }

      const statusSelect = document.getElementById('post-status').value;
      const finalStatus = forcedStatus || statusSelect;
      const pubDateRaw = document.getElementById('post-pub-date').value;
      const publishedAt = pubDateRaw
        ? new Date(pubDateRaw).toISOString()
        : finalStatus === 'published'
        ? new Date().toISOString()
        : null;

      if (finalStatus === 'scheduled' && (!publishedAt || new Date(publishedAt) <= new Date())) {
        showToast('Scheduled posts require a future publication date and time.', 'error');
        return;
      }

      const tagsRaw = document.getElementById('post-tags').value;
      const tags = tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const payload = {
        title,
        slug,
        excerpt: excerptInput.value.trim() || null,
        content_html: contentHtml,
        content_json: activeEditor.getJSON(),
        featured_image_url: document.getElementById('featured-img-url-input').value.trim() || null,
        featured_image_alt: document.getElementById('featured-img-alt').value.trim() || null,
        category_id: document.getElementById('post-category').value || null,
        tags,
        author_name: document.getElementById('post-author').value.trim() || 'Goradka Community',
        author_id: existingPost?.author_id || adminProfile.id,
        meta_title: metaTitleInput.value.trim() || title,
        meta_description: metaDescInput.value.trim() || excerptInput.value.trim() || null,
        status: finalStatus,
        is_featured: document.getElementById('post-featured').checked,
        published_at: publishedAt,
      };

      const pubBtn = document.getElementById('publish-post-btn');
      const draftBtn = document.getElementById('save-draft-btn');
      pubBtn.disabled = true;
      draftBtn.disabled = true;

      let res;
      if (isEdit) {
        res = await supabase.from('blog_posts').update(payload).eq('id', existingPost.id).select().single();
      } else {
        res = await supabase.from('blog_posts').insert(payload).select().single();
      }

      pubBtn.disabled = false;
      draftBtn.disabled = false;

      if (res.error) {
        showToast(`Failed to save post: ${res.error.message}`, 'error');
        return;
      }

      // Sync blog_tags table lightly in background
      for (const tagName of tags) {
        await supabase.from('blog_tags').upsert({ name: tagName, slug: slugify(tagName, 'tag') }, { onConflict: 'slug' });
      }

      showToast(
        finalStatus === 'published'
          ? 'Blog post published!'
          : finalStatus === 'scheduled'
          ? 'Blog post scheduled!'
          : 'Draft saved.'
      );
      destroyActiveEditor();
      loadListData();
    }

    document.getElementById('back-to-blogs-btn')?.addEventListener('click', () => {
      destroyActiveEditor();
      loadListData();
    });
    document.getElementById('save-draft-btn')?.addEventListener('click', () => savePost('draft'));
    document.getElementById('publish-post-btn')?.addEventListener('click', () => {
      const sel = document.getElementById('post-status').value;
      savePost(sel === 'scheduled' ? 'scheduled' : 'published');
    });
  }

  await loadListData();
}
