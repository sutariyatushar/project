-- ============================================================================
-- Goradka Village Dynamic CMS & Admin Panel
-- Step 4: Create First Admin User Securely
-- ============================================================================
-- INSTRUCTIONS:
-- 1. Open your Supabase Dashboard -> Authentication -> Users -> "Add user" -> "Create new user".
--    Enter your admin email and a strong password (and mark "Auto Confirm User").
-- 2. Copy the created user's UUID from the Users table.
-- 3. Replace 'YOUR_AUTH_USER_UUID_HERE' and 'admin@example.com' below,
--    then run this query in the Supabase SQL Editor.
-- ============================================================================

INSERT INTO public.admin_users (
  user_id,
  email,
  full_name,
  role,
  is_active
) VALUES (
  'YOUR_AUTH_USER_UUID_HERE'::uuid,
  'admin@example.com',
  'Goradka Super Admin',
  'super_admin',
  true
)
ON CONFLICT (user_id) DO UPDATE SET
  role = 'super_admin',
  is_active = true;
