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
  village_description TEXT NOT NULL DEFAULT 'Goradka – where tradition meets progress in every corner. A peaceful community built on unity, culture, and pride.',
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
  footer_about TEXT NOT NULL DEFAULT 'Goradka – where tradition meets progress in every corner. A peaceful community built on unity, culture, and pride.',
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
