/**
 * Shared app shell chrome helpers extracted from web/js/main.js:
 * toast notifications, theming, modal lifecycle, navigation icons/metadata,
 * fatal error fallback, and responsive ARIA synchronization.
 */

import { clear, el } from '../core/dom.js';

export const NAV_ITEMS = [
  { id: 'home', label: 'خانه' },
  { id: 'review-setup', label: 'مرور' },
  { id: 'library', label: 'کتابخانه' },
  { id: 'progress', label: 'پیشرفت' },
  { id: 'settings', label: 'تنظیمات' },
];

export const NAV_SVG_PATHS = {
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  'review-setup': 'M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82zM12 3L1 9l11 6 9-4.91V17h2V9L12 3z',
  library: 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9H9V9h10v2zm-4 4H9v-2h6v2zm4-8H9V5h10v2z',
  progress: 'M5 9.2h3V19H5zM10.6 5h2.8v14h-2.8zm5.6 8H19v6h-2.8z',
  settings: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  admin: 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z',
};

export function createNavIcon(iconId) {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const wrapper = document.createElement('span');
  wrapper.className = 'nav-svg-wrap';
  wrapper.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'nav-svg-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', NAV_SVG_PATHS[iconId] || NAV_SVG_PATHS.home);
  svg.appendChild(path);
  wrapper.appendChild(svg);
  return wrapper;
}

export function getDesktopNavList(user) {
  const list = [...NAV_ITEMS];
  if (user?.role === 'admin') {
    list.push({ id: 'admin', label: 'مدیریت' });
  }
  return list;
}

export function getRouteTitle(route) {
  switch (route) {
    case 'home': return 'داشبورد یادین';
    case 'review-setup': return 'تنظیم جلسه مرور';
    case 'study': return 'جلسه مرور فعال';
    case 'session-summary': return 'خلاصه جلسه';
    case 'library': return 'کتابخانه کلمات';
    case 'progress': return 'آمار و دستاوردها';
    case 'settings': return 'تنظیمات و دستگاه‌ها';
    case 'admin': return 'پنل مدیریت برنامه';
    default: return 'یادین';
  }
}

export function applyTheme(mode, themeId = 'gemini') {
  const m = String(mode || 'SYSTEM').toUpperCase();
  let resolved = 'light';
  if (m === 'DARK') resolved = 'dark';
  else if (m === 'SYSTEM' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    resolved = 'dark';
  }
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.palette = String(themeId || 'gemini').toLowerCase();
}

export function syncResponsiveNavAria(isMobile) {
  if (typeof document === 'undefined') return;
  const sidebar = document.querySelector('.sidebar');
  const bottomNav = document.querySelector('.bottom-nav');
  if (sidebar) sidebar.setAttribute('aria-hidden', isMobile ? 'true' : 'false');
  if (bottomNav) bottomNav.setAttribute('aria-hidden', isMobile ? 'false' : 'true');
}

export function createToastNotifier(toastRoot) {
  return function showToast(message, type = 'info') {
    const node = el('div', { className: `toast ${type}` }, message);
    toastRoot.appendChild(node);
    setTimeout(() => {
      node.remove();
    }, 3600);
  };
}

export function createModalController({ modalRoot, state, detailStack }) {
  function openModal(contentNode) {
    clear(modalRoot);
    modalRoot.appendChild(contentNode);
    modalRoot.classList.add('open');
    modalRoot.setAttribute('aria-hidden', 'false');
  }

  function closeModal() {
    const panel = modalRoot.firstElementChild;
    if (panel?.canLeave && !panel.canLeave()) return;
    if (state.openDetailConceptId && detailStack.length && state.route === 'study') {
      const previous = detailStack.pop();
      state.openDetailConceptId = previous.id;
      openModal(previous.panel);
      previous.scroll.forEach(([node, y]) => { node.scrollTop = y; });
      return;
    }
    detailStack.length = 0;
    panel?.restoreFocus?.();
    state.openDetailConceptId = null;
    modalRoot.classList.remove('open');
    modalRoot.setAttribute('aria-hidden', 'true');
    clear(modalRoot);
  }

  modalRoot.addEventListener('click', (e) => {
    if (e.target === modalRoot) closeModal();
  });

  return { openModal, closeModal };
}

export function renderFatalErrorFallback({ appRoot, state, render }, err, allowHomeReset = false) {
  try {
    console.error('[Yadin] Render/boot error:', err);
    clear(appRoot);
    const card = el('div', { className: 'auth-page' },
      el('div', { className: 'auth-card stack', style: { gap: '12px', textAlign: 'center' } },
        el('div', { className: 'brand-badge', style: { margin: '0 auto' }, 'aria-hidden': 'true' }, 'Y'),
        el('h2', { style: { margin: 0, fontSize: '1.1rem' } }, 'خطا در بارگذاری رابط کاربری'),
        el('p', { className: 'muted', style: { margin: 0, fontSize: '0.86rem' } },
          'هنگام نمایش این بخش مشکلی رخ داد. لطفاً صفحه را دوباره بارگذاری کنید.'
        ),
        el('div', { className: 'row', style: { justifyContent: 'center', gap: '8px', flexWrap: 'wrap' } },
          el('button', {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => window.location.reload(),
          }, 'بارگذاری مجدد صفحه'),
          allowHomeReset && state.route !== 'home'
            ? el('button', {
                type: 'button',
                className: 'btn btn-secondary',
                onClick: () => {
                  state.route = 'home';
                  render();
                },
              }, 'بازگشت به خانه')
            : null
        )
      )
    );
    appRoot.appendChild(card);
  } catch {
    // Last-resort no-op if DOM itself is unavailable
  }
}
