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
