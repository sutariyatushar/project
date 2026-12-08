import {
  createIcons,
  LayoutDashboard,
  FileText,
  Images,
  CheckSquare,
  Phone,
  Calendar,
  Settings,
  User,
  LogOut,
  Menu,
  X,
  Plus,
  Search,
  Edit3,
  Trash2,
  Eye,
  Check,
  XCircle,
  Upload,
  ExternalLink,
  Shield,
  Lock,
  Mail,
  AlertTriangle,
  CheckCircle2,
  Info,
  Clock,
  Globe,
  Bold,
  Italic,
  Underline,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Link2,
  ImagePlus,
  Quote,
  Table,
  Undo2,
  Redo2,
  Sparkles,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  PhoneCall,
  Tag,
  FolderPlus,
  Send,
  KeyRound,
  Leaf,
} from 'lucide';
import { escapeHtml } from '../shared/utils.js';

const ICON_MAP = {
  LayoutDashboard,
  FileText,
  Images,
  CheckSquare,
  Phone,
  Calendar,
  Settings,
  User,
  LogOut,
  Menu,
  X,
  Plus,
  Search,
  Edit3,
  Trash2,
  Eye,
  Check,
  XCircle,
  Upload,
  ExternalLink,
  Shield,
  Lock,
  Mail,
  AlertTriangle,
  CheckCircle2,
  Info,
  Clock,
  Globe,
  Bold,
  Italic,
  Underline,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Link2,
  ImagePlus,
  Quote,
  Table,
  Undo2,
  Redo2,
  Sparkles,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  PhoneCall,
  Tag,
  FolderPlus,
  Send,
  KeyRound,
  Leaf,
};

export function renderIcons(root = document) {
  createIcons({
    icons: ICON_MAP,
    attrs: { width: '18', height: '18', 'stroke-width': '2' },
    nameAttr: 'data-lucide',
  });
}

export function icon(name, size = 18) {
  return `<i data-lucide="${escapeHtml(name)}" style="width:${size}px;height:${size}px;"></i>`;
}

export function showToast(message, type = 'success', duration = 4200) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const iconName = type === 'error' ? 'alert-triangle' : type === 'warning' ? 'info' : 'check-circle-2';
  const color = type === 'error' ? '#dc2626' : type === 'warning' ? '#d97706' : '#16a34a';

  toast.innerHTML = `
    <span style="color:${color};display:flex;">${icon(iconName, 18)}</span>
    <span style="flex:1;">${escapeHtml(message)}</span>
  `;
  container.appendChild(toast);
  renderIcons(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
    toast.style.transition = 'all 0.2s ease';
    setTimeout(() => toast.remove(), 220);
  }, duration);
}

export function closeModal() {
  const modalRoot = document.getElementById('modal-root');
  if (modalRoot) modalRoot.innerHTML = '';
}

export function openModal({ title, bodyHtml, footerHtml = '', maxWidth = '580px', onMount = null }) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="active-modal-backdrop">
      <div class="modal-dialog" style="max-width:${escapeHtml(maxWidth)};">
        <div class="modal-header">
          <h3>${escapeHtml(title)}</h3>
          <button type="button" class="btn btn-secondary btn-icon" id="modal-close-x" aria-label="Close modal">
            ${icon('x', 18)}
          </button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
      </div>
    </div>
  `;

  renderIcons(modalRoot);

  const backdrop = document.getElementById('active-modal-backdrop');
  const closeBtn = document.getElementById('modal-close-x');
  closeBtn?.addEventListener('click', closeModal);
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  if (typeof onMount === 'function') {
    onMount(modalRoot);
  }
}

export function confirmDialog({
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  danger = true,
} = {}) {
  return new Promise((resolve) => {
    openModal({
      title,
      maxWidth: '440px',
      bodyHtml: `<p style="color:var(--text-secondary);font-size:0.95rem;">${escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="confirm-cancel-btn">${escapeHtml(cancelText)}</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok-btn">${escapeHtml(confirmText)}</button>
      `,
      onMount: () => {
        document.getElementById('confirm-cancel-btn')?.addEventListener('click', () => {
          closeModal();
          resolve(false);
        });
        document.getElementById('confirm-ok-btn')?.addEventListener('click', () => {
          closeModal();
          resolve(true);
        });
      },
    });
  });
}

export function renderSkeletonCards(count = 4) {
  return `
    <div class="stats-grid">
      ${Array.from({ length: count })
        .map(
          () => `
        <div class="card">
          <div class="skeleton" style="height:14px;width:45%;margin-bottom:12px;"></div>
          <div class="skeleton" style="height:30px;width:60%;margin-bottom:10px;"></div>
          <div class="skeleton" style="height:12px;width:40%;"></div>
        </div>`
        )
        .join('')}
    </div>
  `;
}

export function renderSkeletonRows(rows = 5) {
  return `
    <div class="card">
      ${Array.from({ length: rows })
        .map(
          () => `<div class="skeleton" style="height:44px;width:100%;margin-bottom:10px;"></div>`
        )
        .join('')}
    </div>
  `;
}

export function renderEmptyState({ iconName = 'info', title, subtitle, actionHtml = '' }) {
  return `
    <div class="card empty-state">
      <div class="empty-state-icon">${icon(iconName, 26)}</div>
      <h3>${escapeHtml(title)}</h3>
      <p style="max-width:440px;margin:0 auto 16px;font-size:0.9rem;">${escapeHtml(subtitle)}</p>
      ${actionHtml}
    </div>
  `;
}
