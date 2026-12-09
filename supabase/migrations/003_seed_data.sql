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
  'Goradka – where tradition meets progress in every corner. A peaceful community built on unity, culture, and pride.',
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
  ('Rajubhai V. Solanki', 'Sarpanch', 'Sarpanch', '9737421120', 'Village Sarpanch – Goradka Gram Panchayat', 1),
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
  ('મેર બિજલભાઈ ભરવાડ', 'Villager', 'Other Important Contacts', '9924311586', 'Goradka resident', 26),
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
    'March 14 – 15, 2026',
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
