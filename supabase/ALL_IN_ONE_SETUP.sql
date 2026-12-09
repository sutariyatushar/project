-- ============================================================================
-- Goradka Village Dynamic CMS & Admin Panel
-- Migration 001: Initial Database Schema, Indexes, Triggers & RLS Policies
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ADMIN USERS & ROLE-BASED ACCESS CONTROL
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT 'Goradka Admin',
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin', 'editor')),
  phone TEXT,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_users_user_id ON public.admin_users(user_id);
CREATE INDEX IF NOT EXISTS idx_admin_users_active ON public.admin_users(is_active);

-- Security-definer helper: checks if the current authenticated user is an active admin.
-- SET search_path = public prevents search_path hijacking.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = auth.uid()
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = auth.uid()
      AND is_active = true
      AND role = 'super_admin'
  );
$$;

-- Generic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Prevent non-super-admins from escalating their own role or active flag
CREATE OR REPLACE FUNCTION public.protect_admin_user_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    NEW.role := OLD.role;
    NEW.is_active := OLD.is_active;
    NEW.user_id := OLD.user_id;
    NEW.email := OLD.email;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_users_updated_at ON public.admin_users;
CREATE TRIGGER trg_admin_users_updated_at
  BEFORE UPDATE ON public.admin_users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_admin_users_protect ON public.admin_users;
CREATE TRIGGER trg_admin_users_protect
  BEFORE UPDATE ON public.admin_users
  FOR EACH ROW EXECUTE FUNCTION public.protect_admin_user_columns();

-- RPC helper so authenticated admins can record their own last_login_at safely
CREATE OR REPLACE FUNCTION public.record_admin_login()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_admin() THEN
    UPDATE public.admin_users
    SET last_login_at = now()
    WHERE user_id = auth.uid();
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. BLOG CATEGORIES, TAGS & POSTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.blog_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_blog_categories_updated_at ON public.blog_categories;
CREATE TRIGGER trg_blog_categories_updated_at
  BEFORE UPDATE ON public.blog_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.blog_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.blog_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  excerpt TEXT,
  content_html TEXT NOT NULL DEFAULT '',
  content_json JSONB,
  featured_image_url TEXT,
  featured_image_alt TEXT,
  category_id UUID REFERENCES public.blog_categories(id) ON DELETE SET NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  author_name TEXT NOT NULL DEFAULT 'Goradka Community',
  author_id UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  meta_title TEXT,
  meta_description TEXT,
  canonical_url TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'scheduled')),
  is_featured BOOLEAN NOT NULL DEFAULT false,
  published_at TIMESTAMPTZ,
  legacy_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_slug ON public.blog_posts(slug);
CREATE INDEX IF NOT EXISTS idx_blog_posts_status_pub ON public.blog_posts(status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_blog_posts_category ON public.blog_posts(category_id);
CREATE INDEX IF NOT EXISTS idx_blog_posts_featured ON public.blog_posts(is_featured) WHERE is_featured = true;

CREATE OR REPLACE FUNCTION public.handle_blog_post_defaults()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'published' AND NEW.published_at IS NULL THEN
    NEW.published_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_blog_posts_defaults ON public.blog_posts;
CREATE TRIGGER trg_blog_posts_defaults
  BEFORE INSERT OR UPDATE ON public.blog_posts
  FOR EACH ROW EXECUTE FUNCTION public.handle_blog_post_defaults();

DROP TRIGGER IF EXISTS trg_blog_posts_updated_at ON public.blog_posts;
CREATE TRIGGER trg_blog_posts_updated_at
  BEFORE UPDATE ON public.blog_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.blog_post_tags (
  post_id UUID NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.blog_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);

-- ----------------------------------------------------------------------------
-- 3. GALLERY CATEGORIES & PHOTOS (PUBLIC SUBMISSION + ADMIN APPROVAL)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gallery_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_gallery_categories_updated_at ON public.gallery_categories;
CREATE TRIGGER trg_gallery_categories_updated_at
  BEFORE UPDATE ON public.gallery_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.gallery_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 150),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 1000),
  alt_text TEXT,
  image_url TEXT,
  storage_bucket TEXT NOT NULL DEFAULT 'gallery-pending' CHECK (storage_bucket IN ('gallery-pending', 'gallery-approved', 'local')),
  storage_path TEXT NOT NULL,
  category_id UUID REFERENCES public.gallery_categories(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  is_admin_upload BOOLEAN NOT NULL DEFAULT false,
  contributor_name TEXT CHECK (contributor_name IS NULL OR char_length(contributor_name) <= 100),
  contributor_contact TEXT CHECK (contributor_contact IS NULL OR char_length(contributor_contact) <= 120),
  client_fingerprint TEXT,
  rejection_reason TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gallery_photos_status_created ON public.gallery_photos(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gallery_photos_category ON public.gallery_photos(category_id);
CREATE INDEX IF NOT EXISTS idx_gallery_photos_order ON public.gallery_photos(display_order ASC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gallery_photos_fingerprint ON public.gallery_photos(client_fingerprint, created_at DESC);

-- Security + Rate-Limiting Trigger for Public Submissions
CREATE OR REPLACE FUNCTION public.enforce_gallery_photo_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recent_fp_count INTEGER;
  recent_global_count INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT public.is_admin() THEN
      -- Force strict pending defaults so public users can NEVER self-approve
      NEW.status := 'pending';
      NEW.is_admin_upload := false;
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
      NEW.rejection_reason := NULL;
      NEW.storage_bucket := 'gallery-pending';
      NEW.image_url := NULL; -- Never expose private pending storage URL

      IF NEW.contributor_name IS NULL OR char_length(trim(NEW.contributor_name)) < 2 THEN
        RAISE EXCEPTION 'Contributor name is required (minimum 2 characters).';
      END IF;

      -- Rate limit per client fingerprint: max 5 submissions per 15 minutes
      IF NEW.client_fingerprint IS NOT NULL AND char_length(NEW.client_fingerprint) > 0 THEN
        SELECT COUNT(*) INTO recent_fp_count
        FROM public.gallery_photos
        WHERE client_fingerprint = NEW.client_fingerprint
          AND is_admin_upload = false
          AND created_at > now() - INTERVAL '15 minutes';

        IF recent_fp_count >= 5 THEN
          RAISE EXCEPTION 'Rate limit exceeded. Please wait 15 minutes before submitting more photos.';
        END IF;
      END IF;

      -- Global burst protection: max 40 public submissions per hour
      SELECT COUNT(*) INTO recent_global_count
      FROM public.gallery_photos
      WHERE is_admin_upload = false
        AND created_at > now() - INTERVAL '1 hour';

      IF recent_global_count >= 40 THEN
        RAISE EXCEPTION 'Upload queue is currently busy. Please try again later.';
      END IF;
    ELSE
      -- Admin upload defaults
      IF NEW.status = 'approved' AND NEW.approved_at IS NULL THEN
        NEW.approved_at := now();
        NEW.approved_by := auth.uid();
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only authorized administrators can update gallery photos.';
    END IF;

    IF NEW.status = 'approved' AND OLD.status <> 'approved' THEN
      NEW.approved_at := COALESCE(NEW.approved_at, now());
      NEW.approved_by := COALESCE(NEW.approved_by, auth.uid());
      NEW.rejection_reason := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gallery_photos_security ON public.gallery_photos;
CREATE TRIGGER trg_gallery_photos_security
  BEFORE INSERT OR UPDATE ON public.gallery_photos
  FOR EACH ROW EXECUTE FUNCTION public.enforce_gallery_photo_security();

DROP TRIGGER IF EXISTS trg_gallery_photos_updated_at ON public.gallery_photos;
CREATE TRIGGER trg_gallery_photos_updated_at
  BEFORE UPDATE ON public.gallery_photos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. CALL DIRECTORY
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.call_directory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  designation TEXT,
  category TEXT NOT NULL DEFAULT 'Other Important Contacts',
  mobile_number TEXT NOT NULL CHECK (char_length(trim(mobile_number)) >= 3),
  alternate_number TEXT,
  description TEXT,
  display_order INTEGER NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_call_directory_active_order ON public.call_directory(is_active, display_order ASC, name ASC);
CREATE INDEX IF NOT EXISTS idx_call_directory_category ON public.call_directory(category);

DROP TRIGGER IF EXISTS trg_call_directory_updated_at ON public.call_directory;
CREATE TRIGGER trg_call_directory_updated_at
  BEFORE UPDATE ON public.call_directory
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. EVENTS MANAGEMENT
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  short_description TEXT,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  image_alt TEXT,
  event_date DATE,
  event_date_label TEXT,
  event_time TEXT,
  venue TEXT DEFAULT 'Goradka Village',
  category TEXT DEFAULT 'Cultural Festival',
  is_published BOOLEAN NOT NULL DEFAULT true,
  is_featured BOOLEAN NOT NULL DEFAULT false,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_events_published_order ON public.events(is_published, display_order ASC, event_date DESC);

DROP TRIGGER IF EXISTS trg_events_updated_at ON public.events;
CREATE TRIGGER trg_events_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. WEBSITE SETTINGS (SINGLETON)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.website_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_name TEXT NOT NULL DEFAULT 'Goradka',
  site_tagline TEXT NOT NULL DEFAULT 'Your Village | Your Pride',
  village_description TEXT NOT NULL DEFAULT 'Goradka â€“ where tradition meets progress in every corner. A peaceful community built on unity, culture, and pride.',
  contact_email TEXT,
  contact_phone TEXT,
  social_links JSONB NOT NULL DEFAULT '{
    "instagram": "https://www.instagram.com/goradka_nagari01?igsh=Z29pa29nMjBzdWwx",
    "facebook": "",
    "twitter": "",
    "whatsapp": "https://wa.me/919574750680",
    "youtube": ""
  }'::jsonb,
  logo_url TEXT,
  favicon_url TEXT,
  announcement_enabled BOOLEAN NOT NULL DEFAULT false,
  announcement_text TEXT,
  announcement_link TEXT,
  footer_about TEXT NOT NULL DEFAULT 'Goradka â€“ where tradition meets progress in every corner. A peaceful community built on unity, culture, and pride.',
  footer_copyright TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_website_settings_updated_at ON public.website_settings;
CREATE TRIGGER trg_website_settings_updated_at
  BEFORE UPDATE ON public.website_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_post_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_directory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_settings ENABLE ROW LEVEL SECURITY;

-- admin_users: Strictly admin-only! Public CANNOT read, list, or register.
DROP POLICY IF EXISTS "Admins can view admin_users" ON public.admin_users;
CREATE POLICY "Admins can view admin_users"
  ON public.admin_users FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update own profile" ON public.admin_users;
CREATE POLICY "Admins can update own profile"
  ON public.admin_users FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() AND public.is_admin())
  WITH CHECK (user_id = auth.uid() AND public.is_admin());

DROP POLICY IF EXISTS "Super admins can manage admin_users" ON public.admin_users;
CREATE POLICY "Super admins can manage admin_users"
  ON public.admin_users FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- blog_categories
DROP POLICY IF EXISTS "Public read blog_categories" ON public.blog_categories;
CREATE POLICY "Public read blog_categories"
  ON public.blog_categories FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin manage blog_categories" ON public.blog_categories;
CREATE POLICY "Admin manage blog_categories"
  ON public.blog_categories FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- blog_tags
DROP POLICY IF EXISTS "Public read blog_tags" ON public.blog_tags;
CREATE POLICY "Public read blog_tags"
  ON public.blog_tags FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin manage blog_tags" ON public.blog_tags;
CREATE POLICY "Admin manage blog_tags"
  ON public.blog_tags FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- blog_posts: Drafts & future scheduled posts NEVER visible publicly
DROP POLICY IF EXISTS "Public read published blog_posts" ON public.blog_posts;
CREATE POLICY "Public read published blog_posts"
  ON public.blog_posts FOR SELECT
  TO anon, authenticated
  USING (
    (status = 'published' AND (published_at IS NULL OR published_at <= now()))
    OR (status = 'scheduled' AND published_at IS NOT NULL AND published_at <= now())
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "Admin insert blog_posts" ON public.blog_posts;
CREATE POLICY "Admin insert blog_posts"
  ON public.blog_posts FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin update blog_posts" ON public.blog_posts;
CREATE POLICY "Admin update blog_posts"
  ON public.blog_posts FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin delete blog_posts" ON public.blog_posts;
CREATE POLICY "Admin delete blog_posts"
  ON public.blog_posts FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- blog_post_tags
DROP POLICY IF EXISTS "Public read published blog_post_tags" ON public.blog_post_tags;
CREATE POLICY "Public read published blog_post_tags"
  ON public.blog_post_tags FOR SELECT
  TO anon, authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.blog_posts p
      WHERE p.id = post_id
        AND (
          (p.status = 'published' AND (p.published_at IS NULL OR p.published_at <= now()))
          OR (p.status = 'scheduled' AND p.published_at IS NOT NULL AND p.published_at <= now())
        )
    )
  );

DROP POLICY IF EXISTS "Admin manage blog_post_tags" ON public.blog_post_tags;
CREATE POLICY "Admin manage blog_post_tags"
  ON public.blog_post_tags FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- gallery_categories
DROP POLICY IF EXISTS "Public read gallery_categories" ON public.gallery_categories;
CREATE POLICY "Public read gallery_categories"
  ON public.gallery_categories FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin manage gallery_categories" ON public.gallery_categories;
CREATE POLICY "Admin manage gallery_categories"
  ON public.gallery_categories FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- gallery_photos:
-- 1) Public can ONLY select approved photos.
-- 2) Public can insert ONLY pending submissions into gallery-pending.
-- 3) Public can NEVER update or delete any photo.
-- 4) Only admins can view pending/rejected, approve, reject, edit, or delete.
DROP POLICY IF EXISTS "Public read approved gallery_photos" ON public.gallery_photos;
CREATE POLICY "Public read approved gallery_photos"
  ON public.gallery_photos FOR SELECT
  TO anon, authenticated
  USING (status = 'approved' OR public.is_admin());

DROP POLICY IF EXISTS "Public submit pending gallery_photos" ON public.gallery_photos;
CREATE POLICY "Public submit pending gallery_photos"
  ON public.gallery_photos FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    public.is_admin()
    OR (
      status = 'pending'
      AND is_admin_upload = false
      AND approved_at IS NULL
      AND approved_by IS NULL
      AND storage_bucket = 'gallery-pending'
      AND image_url IS NULL
    )
  );

DROP POLICY IF EXISTS "Admin update gallery_photos" ON public.gallery_photos;
CREATE POLICY "Admin update gallery_photos"
  ON public.gallery_photos FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin delete gallery_photos" ON public.gallery_photos;
CREATE POLICY "Admin delete gallery_photos"
  ON public.gallery_photos FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- call_directory
DROP POLICY IF EXISTS "Public read active call_directory" ON public.call_directory;
CREATE POLICY "Public read active call_directory"
  ON public.call_directory FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "Admin manage call_directory" ON public.call_directory;
CREATE POLICY "Admin manage call_directory"
  ON public.call_directory FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- events
DROP POLICY IF EXISTS "Public read published events" ON public.events;
CREATE POLICY "Public read published events"
  ON public.events FOR SELECT
  TO anon, authenticated
  USING (is_published = true OR public.is_admin());

DROP POLICY IF EXISTS "Admin manage events" ON public.events;
CREATE POLICY "Admin manage events"
  ON public.events FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- website_settings
DROP POLICY IF EXISTS "Public read website_settings" ON public.website_settings;
CREATE POLICY "Public read website_settings"
  ON public.website_settings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin manage website_settings" ON public.website_settings;
CREATE POLICY "Admin manage website_settings"
  ON public.website_settings FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());


-- ============================================================================
-- Goradka Village Dynamic CMS & Admin Panel
-- Migration 002: Supabase Storage Buckets & Storage RLS Policies
-- ============================================================================

-- 1. Create Private Bucket for Pending Public Gallery Submissions
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'gallery-pending',
  'gallery-pending',
  false,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- 2. Create Public Bucket for Approved Gallery Photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'gallery-approved',
  'gallery-approved',
  true,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- 3. Create Public Bucket for Blog Images, Event Images, Logo & Favicon
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'site-media',
  'site-media',
  true,
  10485760, -- 10 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon', 'image/svg+xml']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon', 'image/svg+xml'];

-- ============================================================================
-- STORAGE OBJECTS RLS POLICIES
-- ============================================================================

-- gallery-pending:
-- Public visitors can ONLY upload into submissions/YYYY/MM/<uuid>.<ext>.
-- Public visitors CANNOT read, list, update, or delete any pending files!
DROP POLICY IF EXISTS "Public upload to gallery-pending" ON storage.objects;
CREATE POLICY "Public upload to gallery-pending"
  ON storage.objects FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id = 'gallery-pending'
    AND (
      public.is_admin()
      OR name ~ '^submissions/[0-9]{4}/[0-9]{2}/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$'
    )
  );

DROP POLICY IF EXISTS "Admin read gallery-pending" ON storage.objects;
CREATE POLICY "Admin read gallery-pending"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'gallery-pending' AND public.is_admin());

DROP POLICY IF EXISTS "Admin delete gallery-pending" ON storage.objects;
CREATE POLICY "Admin delete gallery-pending"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'gallery-pending' AND public.is_admin());

DROP POLICY IF EXISTS "Admin update gallery-pending" ON storage.objects;
CREATE POLICY "Admin update gallery-pending"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'gallery-pending' AND public.is_admin())
  WITH CHECK (bucket_id = 'gallery-pending' AND public.is_admin());

-- gallery-approved:
-- Public read-only; admin full management.
DROP POLICY IF EXISTS "Public read gallery-approved" ON storage.objects;
CREATE POLICY "Public read gallery-approved"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'gallery-approved');

DROP POLICY IF EXISTS "Admin manage gallery-approved insert" ON storage.objects;
CREATE POLICY "Admin manage gallery-approved insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'gallery-approved' AND public.is_admin());

DROP POLICY IF EXISTS "Admin manage gallery-approved update" ON storage.objects;
CREATE POLICY "Admin manage gallery-approved update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'gallery-approved' AND public.is_admin())
  WITH CHECK (bucket_id = 'gallery-approved' AND public.is_admin());

DROP POLICY IF EXISTS "Admin manage gallery-approved delete" ON storage.objects;
CREATE POLICY "Admin manage gallery-approved delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'gallery-approved' AND public.is_admin());

-- site-media:
-- Public read-only; admin full management.
DROP POLICY IF EXISTS "Public read site-media" ON storage.objects;
CREATE POLICY "Public read site-media"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'site-media');

DROP POLICY IF EXISTS "Admin manage site-media insert" ON storage.objects;
CREATE POLICY "Admin manage site-media insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'site-media' AND public.is_admin());

DROP POLICY IF EXISTS "Admin manage site-media update" ON storage.objects;
CREATE POLICY "Admin manage site-media update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'site-media' AND public.is_admin())
  WITH CHECK (bucket_id = 'site-media' AND public.is_admin());

DROP POLICY IF EXISTS "Admin manage site-media delete" ON storage.objects;
CREATE POLICY "Admin manage site-media delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'site-media' AND public.is_admin());


-- ============================================================================
-- Goradka Village Dynamic CMS & Admin Panel
-- Migration 003: Initial Seed Data (Preserving Existing Village Content)
-- ============================================================================

-- 1. Website Settings (Singleton id = 1)
INSERT INTO public.website_settings (
  id,
  site_name,
  site_tagline,
  village_description,
  contact_email,
  contact_phone,
  social_links,
  announcement_enabled,
  announcement_text,
  announcement_link,
  footer_about,
  footer_copyright
) VALUES (
  1,
  'Goradka',
  'Your Village | Your Pride',
  'Goradka is a peaceful village in Gadhada Taluka, Botad District, Gujarat (364765). Explore temples, events, culture, and village life.',
  'info@goradka.example',
  '+91 97374 21120',
  '{
    "instagram": "https://www.instagram.com/goradka_nagari01?igsh=Z29pa29nMjBzdWwx",
    "facebook": "",
    "twitter": "",
    "whatsapp": "https://wa.me/919574750680",
    "youtube": ""
  }'::jsonb,
  false,
  '',
  '',
  'Goradka â€“ where tradition meets progress in every corner. A peaceful community built on unity, culture, and pride.',
  'Created by Tushar Sutariya'
)
ON CONFLICT (id) DO NOTHING;

-- 2. Blog Categories
INSERT INTO public.blog_categories (name, slug, description) VALUES
  ('Community & Lifestyle', 'community-lifestyle', 'Stories about daily life, unity, and residents of Goradka.'),
  ('Culture & Heritage', 'culture-heritage', 'Temples, festivals, folk traditions, and history of Goradka.'),
  ('Village Development', 'village-development', 'Infrastructure, Smart Village updates, and digital services.'),
  ('Agriculture & Farming', 'agriculture-farming', 'Farming practices, seasonal crops, and rural economy.'),
  ('Announcements & Guides', 'announcements-guides', 'Important village notices, safety guides, and local updates.')
ON CONFLICT (slug) DO NOTHING;

-- 3. Gallery Categories
INSERT INTO public.gallery_categories (name, slug, description, display_order) VALUES
  ('Village Life', 'village-life', 'Everyday moments and community life in Goradka.', 1),
  ('Temples & Heritage', 'temples-heritage', 'Sacred temples including Shiv Mandir and village shrines.', 2),
  ('Festivals & Events', 'festivals-events', 'Navratri, Diwali, Holi, Janmashtami, and cultural programs.', 3),
  ('Nature & Farming', 'nature-farming', 'Green landscapes, farms, and Keri River surroundings.', 4),
  ('Development & Facilities', 'development-facilities', 'Village library, school, panchayat, and public spaces.', 5)
ON CONFLICT (slug) DO NOTHING;

-- Ensure 3-digit emergency numbers like 108 / 112 are allowed even on existing tables
ALTER TABLE public.call_directory DROP CONSTRAINT IF EXISTS call_directory_mobile_number_check;
ALTER TABLE public.call_directory ADD CONSTRAINT call_directory_mobile_number_check CHECK (char_length(trim(mobile_number)) >= 3);

-- 4. Call Directory (Seeding existing directory contacts from script.js & contact.html)
INSERT INTO public.call_directory (name, designation, category, mobile_number, description, display_order, is_active)
SELECT v.name, v.designation, v.category, v.mobile_number, v.description, v.display_order, true
FROM (VALUES
  ('Rajubhai V. Solanki', 'Sarpanch', 'Sarpanch', '9737421120', 'Village Sarpanch â€“ Goradka Gram Panchayat', 1),
  ('Anilbhai Rangpra', 'Library Handler & Community Leader', 'Other Important Contacts', '9924026014', 'Goradka Village Library & community support', 2),
  ('Tushar Sutariya', 'Website Creator & Social Worker', 'Other Important Contacts', '8780805275', 'Digital services, website queries & community support', 3),
  ('Jay Baraiya', 'Social Media Handler', 'Other Important Contacts', '9099236428', 'Goradka digital media & community updates', 4),
  ('Romin Sutariya', 'Marketer & Coordinator', 'Other Important Contacts', '6352946201', 'Village promotions & coordination', 5),
  ('Jay v. Yadav', 'Villager', 'Other Important Contacts', '7096970615', 'Goradka resident', 10),
  ('Rajubhai B. Sutariya', 'Villager', 'Other Important Contacts', '9904818098', 'Goradka resident', 11),
  ('Pradip Solanki', 'Villager', 'Other Important Contacts', '9313604900', 'Goradka resident', 12),
  ('Ronak Solanki', 'Villager', 'Other Important Contacts', '9537925155', 'Goradka resident', 13),
  ('Milan Sutariya', 'Villager', 'Other Important Contacts', '6353599200', 'Goradka resident', 14),
  ('Mer Dhaval Bharwad', 'Villager', 'Other Important Contacts', '7096543858', 'Goradka resident', 15),
  ('Khodidas Gopani', 'Villager', 'Other Important Contacts', '9825776857', 'Goradka resident', 16),
  ('Pragnesh Vallabhbhai Sutariya', 'Villager', 'Other Important Contacts', '9924483782', 'Goradka resident', 17),
  ('Kishan Sorathiya', 'Villager', 'Other Important Contacts', '9558394296', 'Goradka resident', 18),
  ('Rangpara Ankit Bhai', 'Villager', 'Other Important Contacts', '7622939396', 'Goradka resident', 19),
  ('Ranjit Samjibhai Solanki', 'Villager', 'Other Important Contacts', '7096455843', 'Goradka resident', 20),
  ('Pravinbhai Sarvaiya', 'Villager', 'Other Important Contacts', '9924249804', 'Goradka resident', 21),
  ('Thakarshibhai Gopani', 'Villager', 'Other Important Contacts', '9925880060', 'Goradka resident', 22),
  ('Jaydip Chauhan', 'Villager', 'Other Important Contacts', '7284989855', 'Goradka resident', 23),
  ('Solanki amart', 'Villager', 'Other Important Contacts', '8799620249', 'Goradka resident', 24),
  ('Subhas Rangpra', 'Villager', 'Other Important Contacts', '9624180557', 'Goradka resident', 25),
  ('àª®à«‡àª° àª¬àª¿àªœàª²àª­àª¾àªˆ àª­àª°àªµàª¾àª¡', 'Villager', 'Other Important Contacts', '9924311586', 'Goradka resident', 26),
  ('DILIP OLAKIYA', 'Villager', 'Other Important Contacts', '9898867072', 'Goradka resident', 27),
  ('Solanki sureshbhai g', 'Villager', 'Other Important Contacts', '9904393144', 'Goradka resident', 28),
  ('GOHIL VIJAYBHAI NAGJIBHAI', 'Villager', 'Other Important Contacts', '9662191667', 'Goradka resident', 29),
  ('Gopal.R Mer', 'Villager', 'Other Important Contacts', '7096584896', 'Goradka resident', 30),
  ('Bharat.M Yadav', 'Villager', 'Other Important Contacts', '9904367436', 'Goradka resident', 31),
  ('Darshan.D Gohil', 'Villager', 'Other Important Contacts', '9316021319', 'Goradka resident', 32),
  ('Budhabhai Mer', 'Villager', 'Other Important Contacts', '9904846410', 'Goradka resident', 33),
  ('Emergency Helpline (108 / 112)', 'Emergency Dispatch', 'Emergency Contacts', '112', 'National Emergency & Ambulance Helpline', 34)
) AS v(name, designation, category, mobile_number, description, display_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.call_directory c WHERE c.mobile_number = v.mobile_number AND c.name = v.name
);

-- 5. Events (Seeding existing 4 events from events.html)
INSERT INTO public.events (title, short_description, description, image_url, image_alt, event_date, event_date_label, venue, category, is_published, is_featured, display_order)
SELECT v.title, v.short_description, v.description, v.image_url, v.image_alt, v.event_date, v.event_date_label, v.venue, v.category, true, v.is_featured, v.display_order
FROM (VALUES
  (
    'HOLI',
    'Festival of Colors & Joy',
    'Holi in Goradka is celebrated with great enthusiasm, happiness, and togetherness. The festival begins with Holika Dahan, where villagers gather in the evening to light the sacred fire symbolizing the victory of good over evil. Elders share traditional stories while children and youth sing devotional songs around the fire.',
    'img/holi.webp',
    'Holi Festival in Goradka',
    DATE '2026-03-14',
    'March 14 â€“ 15, 2026',
    'Village Chowk, Goradka',
    'Cultural Festival',
    true,
    1
  ),
  (
    'DIWALI',
    'Festival of lights',
    'Diwali in Goradka is celebrated with great joy, devotion, and togetherness. Homes are beautifully decorated with diyas and rangoli, and families gather to perform Lakshmi Puja for prosperity and happiness. The village lights up with smiles, sweets, and fireworks, creating a festive and unforgettable atmosphere.',
    'img/eventm (2).webp',
    'Diwali Celebration in Goradka',
    DATE '2026-11-08',
    'Diwali Day',
    'Goradka Village',
    'Cultural Festival',
    true,
    2
  ),
  (
    'UTARAYAN',
    'Kite flying festival',
    'Utrayan in Goradka is celebrated with great excitement and colorful kites filling the sky. From early morning, villagers gather on rooftops flying kites, enjoying traditional food like undhiyu and chikki, and sharing joyful moments with family and friends. The entire village comes alive with music, laughter, and friendly kite-flying competitions.',
    'img/eventm (3).webp',
    'Utarayan Kite Festival in Goradka',
    DATE '2026-01-14',
    'January 14',
    'Open Grounds, Goradka',
    'Cultural Festival',
    true,
    3
  ),
  (
    'INDEPENDENCE DAY',
    'National celebration',
    'Independence Day in Goradka is celebrated with pride and patriotism. The national flag is hoisted in the village school or main ground, followed by cultural programs, patriotic songs, and speeches by students and elders.',
    'img/eventm (1).webp',
    'Independence Day Celebration in Goradka',
    DATE '2026-08-15',
    'August 15',
    'School Ground, Goradka',
    'National Celebration',
    false,
    4
  )
) AS v(title, short_description, description, image_url, image_alt, event_date, event_date_label, venue, category, is_featured, display_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.events e WHERE e.title = v.title
);

