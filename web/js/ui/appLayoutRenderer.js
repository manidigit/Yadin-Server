/**
 * Authenticated application shell layout renderer (sidebar, topbar, bottom nav,
 * and scroll-preserving flashcard container mount).
 */

import { clear, el, formatFaNumber, svgIcon } from '../core/dom.js';
import { buildAdminPanelButton } from './viewConstants.js';
import {
  createNavIcon,
  getDesktopNavList,
  getRouteTitle,
  NAV_ITEMS,
} from './appShellChrome.js';

export function renderAuthenticatedLayout({ state, actions, ctx, appRoot, mainContent, installPill }) {
  const desktopNavList = getDesktopNavList(state.user);
  const mobileNavList = NAV_ITEMS; // Strictly 5 primary tabs on mobile bottom-nav (MOB-13)
  const activeNavId = state.route === 'study' || state.route === 'session-summary' ? 'review-setup' : state.route;
  const isMobileViewport = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 860px)').matches;

  const sidebar = el('aside', {
    className: 'sidebar',
    'aria-label': 'ناوبری اصلی',
    'aria-hidden': isMobileViewport ? 'true' : 'false',
  },
    el('div', { className: 'sidebar-brand' },
      el('div', { className: 'brand-badge', 'aria-hidden': 'true' }, svgIcon('sparkles', 22)),
      el('div', {},
        el('strong', { style: { display: 'block', fontSize: '1.05rem' } }, 'یادین'),
        el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, 'اسپانیایی ← فارسی')
      )
    ),
    ...desktopNavList.map((item) =>
      el('button', {
        type: 'button',
        className: `nav-item ${activeNavId === item.id ? 'active' : ''}`,
        onClick: () => actions.navigate(item.id),
      }, createNavIcon(item.id), el('span', {}, item.label))
    ),
    el('div', { className: 'sidebar-footer' },
      el('div', { style: { fontWeight: 700, color: 'var(--text)' } }, state.user.displayName || state.user.username),
      el('div', {}, state.user.role === 'admin' ? 'مدیر سیستم' : 'کاربر یادین')
    )
  );

  const topbar = el('header', { className: 'topbar' },
    el('h1', { className: 'topbar-title' }, getRouteTitle(state.route)),
    el('div', { className: 'topbar-actions' },
      buildAdminPanelButton(ctx),
      state.user?.role === 'admin' && state.adminDrafts.length > 0
        ? el('button', {
            type: 'button',
            className: 'btn btn-draft-pill btn-sm',
            onClick: () => {
              state.adminTab = 'content';
              state.adminPanels = { ...state.adminPanels, queue: true };
              actions.navigate('admin');
            },
          }, svgIcon('cloud', 16), `${formatFaNumber(state.adminDrafts.length)} تغییر آماده انتشار`)
        : null,
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        disabled: state.syncing,
        onClick: () => actions.syncNow(),
      }, svgIcon('sync', 16), state.syncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی')
    )
  );

  const bottomNav = el('nav', {
    className: 'bottom-nav',
    'aria-label': 'ناوبری موبایل',
    'aria-hidden': isMobileViewport ? 'false' : 'true',
  },
    ...mobileNavList.map((item) =>
      el('button', {
        type: 'button',
        className: `bottom-nav-btn ${activeNavId === item.id ? 'active' : ''}`,
        onClick: () => actions.navigate(item.id),
      },
        el('span', { className: 'bottom-nav-pill' },
          el('span', { className: 'bottom-nav-icon', 'aria-hidden': 'true' }, createNavIcon(item.id))
        ),
        el('span', {}, item.label)
      )
    )
  );

  const layout = el('div', { className: `layout ${state.route === 'study' ? 'is-study-route' : ''}`.trim() },
    sidebar,
    el('div', { className: 'main-area' },
      topbar,
      el('main', { className: 'content' }, mainContent)
    ),
    bottomNav
  );

  const previousCard = appRoot.querySelector('.flashcard');
  const sameCard = previousCard && previousCard.dataset.studyId &&
    previousCard.dataset.studyId === layout.querySelector('.flashcard')?.dataset.studyId;
  const offsets = sameCard ? ['.content', '.main-area', '.flashcard'].map((selector) =>
    [selector, appRoot.querySelector(selector)?.scrollTop || 0]) : [];
  const top = sameCard ? window.scrollY : 0;
  clear(appRoot);
  appRoot.appendChild(layout);
  for (const [selector, y] of offsets) {
    const node = layout.querySelector(selector);
    if (node) node.scrollTop = y;
  }
  if (sameCard && top) window.scrollTo(0, top);
  if (installPill) appRoot.appendChild(installPill);
}
