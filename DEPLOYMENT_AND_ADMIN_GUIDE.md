# Goradka Village – Admin Panel, Supabase & Netlify Deployment Guide

This guide explains how to configure Supabase, create your first authorized Administrator account, and deploy the complete dynamic Goradka Village website and Admin Panel to Netlify.

---

## 1. Environment Variables

Create a `.env` file locally (copied from `.env.example`) for local builds, and add these exact variables in **Netlify → Site configuration → Environment variables**:

| Variable | Description | Safe for Frontend? |
|---|---|---|
| `VITE_SUPABASE_URL` | Your Supabase Project URL (`https://<project-ref>.supabase.co`) | Yes |
| `VITE_SUPABASE_ANON_KEY` | Your Supabase `anon` public API key | Yes |
| `SITE_URL` | Your production URL (`https://goradka.netlify.app`) | Yes |

> **Security Warning:** NEVER add `SUPABASE_SERVICE_ROLE_KEY` to `.env`, `VITE_*` variables, or any frontend JavaScript file.

---

## 2. Supabase Database & Storage Setup

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase Dashboard and execute the migration scripts **in exact numerical order**:
   1. `supabase/migrations/001_initial_schema.sql` — Creates all 10 PostgreSQL tables (`admin_users`, `blog_categories`, `blog_tags`, `blog_posts`, `blog_post_tags`, `gallery_categories`, `gallery_photos`, `call_directory`, `events`, `website_settings`), indexes, security/rate-limiting triggers, and Row Level Security (RLS) policies.
   2. `supabase/migrations/002_storage_setup.sql` — Creates the 3 storage buckets (`gallery-pending` [private], `gallery-approved` [public], `site-media` [public]) and configures strict storage RLS policies.
   3. `supabase/migrations/003_seed_data.sql` — Seeds default website settings, blog & gallery categories, existing village call directory contacts, and existing village events.

---

## 3. Creating Your First Admin Account Securely

Public visitors **cannot** register as admins. To create your first Super Admin account:

1. In Supabase Dashboard, go to **Authentication → Users → Add user → Create new user**.
2. Enter your admin email address, set a strong password, and ensure **Auto Confirm User** is checked.
3. Copy the newly created user's **UUID** (`User UID`).
4. Open `supabase/migrations/004_create_first_admin_template.sql`, replace `YOUR_AUTH_USER_UUID_HERE` and `admin@example.com` with your UUID and email, and run it in the **Supabase SQL Editor**:

```sql
INSERT INTO public.admin_users (user_id, email, full_name, role, is_active)
VALUES ('YOUR_AUTH_USER_UUID_HERE'::uuid, 'admin@example.com', 'Goradka Super Admin', 'super_admin', true)
ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin', is_active = true;
```

5. Visit `/admin` (e.g., `https://goradka.netlify.app/admin`) and sign in with your email and password.

---

## 4. Supabase Auth URL Configuration (For Password Reset)

In **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL**: `https://goradka.netlify.app`
- **Redirect URLs**: Add `https://goradka.netlify.app/admin` and `https://goradka.netlify.app/admin/index.html`

---

## 5. Netlify Deployment Instructions

`netlify.toml` is already configured in the repository root:
- **Build Command**: `npm run build`
- **Publish Directory**: `dist`
- **Functions Directory**: `netlify/functions`
- **Redirects**:
  - `/admin` and `/admin/*` → `/admin/index.html` (with `X-Robots-Tag: noindex, nofollow`)
  - `/blog/:slug` → `/blog-view.html?slug=:slug`
  - `/sitemap.xml` → `/.netlify/functions/sitemap` (dynamically appends published Supabase blog posts)

### Deploy steps:
1. Push your repository to GitHub/GitLab/Bitbucket.
2. In Netlify, connect the repository (or run `netlify deploy --prod`).
3. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `SITE_URL` in Netlify Environment Variables.
4. Trigger a deploy — Netlify runs `npm run build` and publishes `dist/`.

---

## 6. Local Development & Testing

```bash
# 1. Install dependencies
npm install

# 2. Build production bundle into dist/
npm run build

# 3. Run automated security, validation, and build tests
npm test

# 4. Preview locally at http://127.0.0.1:4173
npm run dev
```
