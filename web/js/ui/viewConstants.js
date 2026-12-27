import { el, svgIcon } from '../core/dom.js';

/**
 * Shared UI label/badge constants and small formatters used across Yadin Web views and modals.
 */

export const STAGE_LABELS = {
  DAILY: 'روزانه',
  WEEKLY: 'هفتگی',
  MONTHLY: 'ماهانه',
  LEARNED: 'یادگرفته',
};

export const STAGE_META = {
  DAILY: { label: 'روزانه', tone: 'tone-blue', icon: 'calendar', fill: 'fill-blue' },
  WEEKLY: { label: 'هفتگی', tone: 'tone-purple', icon: 'calendarGrid', fill: 'fill-purple' },
  MONTHLY: { label: 'ماهانه', tone: 'tone-amber', icon: 'calendarGrid', fill: 'fill-amber' },
  LEARNED: { label: 'یادگرفته', tone: 'tone-green', icon: 'verified', fill: 'fill-green' },
};

export const DIFF_LABELS = {
  EASY: 'آسان',
  MEDIUM: 'متوسط',
  HARD: 'سخت',
  VERY_HARD: 'خیلی سخت',
};

export const DIFF_META_MAP = {
  EASY: { label: 'آسان', tone: 'tone-green', icon: 'checkCircle', fill: 'fill-green' },
  MEDIUM: { label: 'متوسط', tone: 'tone-amber', icon: 'sliders', fill: 'fill-amber' },
  HARD: { label: 'سخت', tone: 'tone-orange', icon: 'flame', fill: 'fill-orange' },
  VERY_HARD: { label: 'خیلی سخت', tone: 'tone-red', icon: 'bolt', fill: 'fill-red' },
};

export const DIFF_BADGE = {
  EASY: 'badge-success',
  MEDIUM: 'badge-warning',
  HARD: 'badge-hard',
  VERY_HARD: 'badge-danger',
};

export const ENTRY_TYPE_LABELS = {
  WORD: 'واژه (WORD)',
  PHRASE: 'عبارت (PHRASE)',
  SENTENCE: 'جمله (SENTENCE)',
  IDIOM: 'اصطلاح (IDIOM)',
  COLLOCATION: 'هم‌آیی (COLLOCATION)',
  STRUCTURE: 'ساختار (STRUCTURE)',
};

export const DUPLICATE_POLICY_LABELS_GLOBAL = {
  MERGE: 'ادغام معانی جدید با کلمه موجود در کتابخانهٔ عمومی / صف انتظار (پیش‌فرض)',
  REPLACE: 'جایگزینی کامل با اطلاعات جدید در صف انتظار',
  SKIP: 'رد کردن کلمات موجود در کتابخانهٔ عمومی یا صف انتظار',
  SEPARATE: 'ثبت به‌عنوان کلمه عمومی جداگانه در صف انتظار',
};

export const DUPLICATE_POLICY_LABELS_PERSONAL = {
  MERGE: 'ادغام معانی جدید با کلمه شخصی موجود (پیش‌فرض)',
  REPLACE: 'جایگزینی کامل کلمه شخصی موجود با ورودی جدید',
  SKIP: 'رد کردن کلمات موجود در کتابخانه',
  SEPARATE: 'ثبت به‌عنوان کلمه جداگانه',
};

export function formatWebDueText(ls) {
  if (!ls) return 'آماده مرور (امروز)';
  const hasAlgoSchedule = Boolean(
    ls.nextReviewDay && ((ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0)
  );
  if (hasAlgoSchedule) return ls.nextReviewDay;
  if (ls.stage === 'LEARNED') return 'حافظه دائمی (مرور کامل)';
  if (ls.nextReviewDay) return ls.nextReviewDay;
  return 'سررسید امروز';
}

export function geminiSectionHead(title, iconName, toneClass, rightExtra = null, subtitle = null) {
  return el('div', { className: 'section-head' },
    el('div', { className: 'section-head-main' },
      el('span', { className: `section-icon-circle ${toneClass}` }, svgIcon(iconName, 20)),
      el('div', {},
        el('h3', { className: 'section-title' }, title),
        subtitle ? el('div', { className: 'section-sub' }, subtitle) : null
      )
    ),
    rightExtra
  );
}

export function buildMobileBackButton(actions, targetRoute = 'home', label = 'بازگشت به خانه') {
  return el('button', {
    type: 'button',
    className: 'circle-icon-btn mobile-only',
    'aria-label': label,
    title: label,
    onClick: () => actions.navigate(targetRoute),
  }, svgIcon('arrowRight', 22));
}

export function buildAdminPanelButton(ctx, { iconOnly = false, extraClass = 'mobile-only' } = {}) {
  const { state, actions } = ctx;
  if (state.user?.role !== 'admin') return null;
  if (iconOnly) {
    return el('button', {
      type: 'button',
      className: `circle-icon-btn ${extraClass}`.trim(),
      title: 'پنل مدیریت',
      'aria-label': 'پنل مدیریت',
      onClick: () => actions.navigate('admin'),
    }, svgIcon('shield', 20));
  }
  return el('button', {
    type: 'button',
    className: `btn ${state.route === 'admin' ? 'btn-primary' : 'btn-secondary'} btn-sm ${extraClass}`.trim(),
    onClick: () => actions.navigate('admin'),
  }, svgIcon('shield', 16), 'پنل مدیریت');
}

export function buildAddPersonalWordButton(
  actions,
  { label = 'کلمه شخصی جدید', variant = 'secondary', extraClass = '', style = null } = {}
) {
  const attrs = {
    type: 'button',
    className: `btn btn-${variant} ${extraClass}`.trim(),
    'data-action': 'add-personal-word',
    onClick: () => actions.openPersonalWordModal(null),
  };
  if (style) attrs.style = style;
  return el('button', attrs, svgIcon('plus', 18), label);
}


