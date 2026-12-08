import DOMPurify from 'dompurify';

export const CALL_DIRECTORY_CATEGORIES = [
  'Gram Panchayat',
  'Sarpanch',
  'Talati',
  'Police Station',
  'Health Centre',
  'Government Services',
  'Emergency Contacts',
  'Other Important Contacts',
];

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeHtml(dirtyHtml) {
  if (!dirtyHtml) return '';
  return DOMPurify.sanitize(String(dirtyHtml), {
    ALLOWED_TAGS: [
      'h1', 'h2', 'h3', 'h4', 'p', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u',
      'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'a', 'img', 'figure',
      'figcaption', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div', 'span',
    ],
    ALLOWED_ATTR: [
      'href', 'target', 'rel', 'src', 'alt', 'title', 'width', 'height',
      'class', 'style', 'colspan', 'rowspan', 'loading',
    ],
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
}

export function slugify(input, fallbackPrefix = 'goradka-post') {
  const cleaned = String(input || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (cleaned && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleaned)) {
    return cleaned.slice(0, 120);
  }
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return `${fallbackPrefix}-${randomSuffix}`;
}

export function isValidSlug(slug) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(slug || ''));
}

export function sanitizePhoneForTel(phone) {
  return String(phone || '').replace(/[^0-9+]/g, '');
}

export function formatDate(dateInput) {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return String(dateInput);
  return date.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(dateInput) {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return String(dateInput);
  return date.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toDatetimeLocalValue(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function debounce(fn, delay = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

/**
 * Inspects file magic bytes to ensure uploaded file content actually matches JPEG, PNG, or WebP.
 */
export async function detectImageMimeFromBytes(file) {
  const slice = file.slice(0, 16);
  const buffer = await slice.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export async function validateImageFile(file, { maxSizeBytes = 5 * 1024 * 1024, allowIcons = false } = {}) {
  if (!file) {
    return { valid: false, error: 'Please select an image file.' };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'Selected file is empty.' };
  }

  if (file.size > maxSizeBytes) {
    const maxMb = (maxSizeBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '');
    return { valid: false, error: `File size exceeds the ${maxMb} MB limit.` };
  }

  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const allowedExts = allowIcons
    ? ['jpg', 'jpeg', 'png', 'webp', 'ico', 'svg']
    : ['jpg', 'jpeg', 'png', 'webp'];

  if (!allowedExts.includes(ext)) {
    return { valid: false, error: `Invalid file extension .${ext}. Allowed: ${allowedExts.join(', ').toUpperCase()}.` };
  }

  // Allow ico/svg when explicitly enabled for favicon/logo in admin
  if (allowIcons && (ext === 'ico' || ext === 'svg')) {
    return { valid: true, detectedMime: ext === 'ico' ? 'image/x-icon' : 'image/svg+xml', ext };
  }

  const detectedMime = await detectImageMimeFromBytes(file);
  if (!detectedMime) {
    return {
      valid: false,
      error: 'File content is not a valid JPG, PNG, or WebP image (magic-byte check failed).',
    };
  }

  // Verify browser can actually decode the image
  if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    const objectUrl = URL.createObjectURL(file);
    try {
      await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image decode failed'));
        img.src = objectUrl;
      });
    } catch {
      return { valid: false, error: 'The selected image file appears corrupted and cannot be decoded.' };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const normalizedExt = detectedMime === 'image/jpeg' ? 'jpg' : detectedMime === 'image/png' ? 'png' : 'webp';
  return { valid: true, detectedMime, ext: normalizedExt };
}

export function getClientFingerprint() {
  const key = 'goradka_client_fp';
  try {
    let fp = localStorage.getItem(key);
    if (!fp) {
      const rand = crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      fp = `fp_${rand.replace(/[^a-zA-Z0-9_-]/g, '')}`;
      localStorage.setItem(key, fp);
    }
    return fp;
  } catch {
    return 'fp_anonymous';
  }
}

export function generateSafeStoragePath(prefix, ext) {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const id =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}/${year}/${month}/${id}.${ext}`;
}
