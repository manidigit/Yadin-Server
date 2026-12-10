/**
 * Core views for Yadin Web: Login, Home Dashboard, Library (search/filter/detail/personal CRUD),
 * Progress & Achievements, and Settings & Devices.
 */

import {
  ANDROID_APK_URL,
  clear,
  dismissAndroidPrompt,
  el,
  formatFaNumber,
  formatFaWeekday,
  getAndroidInstalledStatus,
  isAndroidAppInstalledOrHandled,
  isAndroidBrowser,
  isAndroidPromptDismissed,
  markAndroidAppHandled,
  setAndroidInstalledStatus,
  speakSpanish,
  svgIcon,
} from '../core/dom.js';
import { TIER_META } from '../domain/algorithms.js';
import { canonicalKey, parseVocabularyText } from '../domain/vocabularyParser.js';
import { buildAuditExecutionPlan, scanVocabularyForAudit } from '../domain/vocabularyAudit.js';
import { analyzeGlobalDifficultyCalibration } from '../domain/vocabularyDifficultyAudit.js';
import {
  BIDIRECTIONAL_RELATION_TYPES,
  extractConceptTexts,
  getTieredAchievementGroups,
  RELATION_TYPE_LABELS,
} from '../core/reviewEngine.js';

const STAGE_LABELS = {
  DAILY: 'روزانه',
  WEEKLY: 'هفتگی',
  MONTHLY: 'ماهانه',
  LEARNED: 'یادگرفته',
};

const STAGE_META = {
  DAILY: { label: 'روزانه', tone: 'tone-blue', icon: 'calendar', fill: 'fill-blue' },
  WEEKLY: { label: 'هفتگی', tone: 'tone-purple', icon: 'calendarGrid', fill: 'fill-purple' },
  MONTHLY: { label: 'ماهانه', tone: 'tone-amber', icon: 'calendarGrid', fill: 'fill-amber' },
  LEARNED: { label: 'یادگرفته', tone: 'tone-green', icon: 'verified', fill: 'fill-green' },
};

const DIFF_LABELS = {
  EASY: 'آسان',
  MEDIUM: 'متوسط',
  HARD: 'سخت',
  VERY_HARD: 'خیلی سخت',
};

const DIFF_META_MAP = {
  EASY: { label: 'آسان', tone: 'tone-green', icon: 'checkCircle', fill: 'fill-green' },
  MEDIUM: { label: 'متوسط', tone: 'tone-amber', icon: 'sliders', fill: 'fill-amber' },
  HARD: { label: 'سخت', tone: 'tone-orange', icon: 'flame', fill: 'fill-orange' },
  VERY_HARD: { label: 'خیلی سخت', tone: 'tone-red', icon: 'bolt', fill: 'fill-red' },
};

const DIFF_BADGE = {
  EASY: 'badge-success',
  MEDIUM: 'badge-warning',
  HARD: 'badge-hard',
  VERY_HARD: 'badge-danger',
};

function geminiSectionHead(title, iconName, toneClass, rightExtra = null, subtitle = null) {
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

// =============================================================================
// 1. Login & One-Time Initial Admin Setup View
// =============================================================================

export function generateStrongPassword(length = 16) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?-_';
  const all = upper + lower + digits + symbols;
  const pick = (pool) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return pool[buf[0] % pool.length];
  };
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < Math.max(12, length)) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function renderSetupPanel(ctx) {
  const { state, actions } = ctx;

  if (state.setupResult) {
    const r = state.setupResult;
    const credsText = `آدرس: ${window.location.href}\nنام کاربری: ${r.user.username}\nایمیل: ${r.user.email || '-'}\nرمز عبور: ${r.password}`;
    return el('div', { className: 'stack' },
      el('div', { className: 'alert-success', role: 'status' },
        'دیتابیس آماده و حساب مدیر با موفقیت ساخته شد! صفحه راه‌اندازی برای همیشه قفل شد.'
      ),
      el('div', { className: 'stat-tile', style: { gap: '8px' } },
        el('div', { className: 'row-between' },
          el('span', { className: 'muted' }, 'نام کاربری:'),
          el('strong', { className: 'es-text' }, r.user.username)
        ),
        el('div', { className: 'row-between' },
          el('span', { className: 'muted' }, 'ایمیل:'),
          el('strong', { className: 'es-text' }, r.user.email || '-')
        ),
        el('div', { className: 'row-between' },
          el('span', { className: 'muted' }, 'رمز عبور:'),
          el('strong', { className: 'es-text' }, r.password)
        )
      ),
      el('p', { className: 'muted', style: { fontSize: '0.82rem', margin: 0 } },
        'لطفاً قبل از ادامه، اطلاعات ورود را کپی و در جای امن ذخیره کنید (این رمز دیگر نمایش داده نمی‌شود).'
      ),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-block',
        onClick: () => actions.copyText(credsText, 'اطلاعات ورود کپی شد.'),
      }, 'کپی کامل اطلاعات ورود 📋'),
      el('button', {
        type: 'button',
        className: 'btn btn-primary btn-block',
        disabled: state.loginBusy,
        onClick: () => actions.loginFromSetupResult(),
      }, state.loginBusy ? 'در حال ورود...' : 'ورود مستقیم به پنل مدیریت ←')
    );
  }

  const draft = state.setupDraft;
  const errBox = state.setupError
    ? el('div', { className: 'alert-error', role: 'alert' }, state.setupError)
    : null;

  const disabledWarning = state.setupStatus && !state.setupStatus.bootstrapEnabled
    ? el('div', { className: 'alert-error', role: 'alert' },
        'مقدار ADMIN_BOOTSTRAP_TOKEN در Secrets گیت‌هاب (یا .env سرور) هنوز تنظیم نشده یا کمتر از ۳۲ کاراکتر است.'
      )
    : null;

  const pwInput = el('input', {
    id: 'setup-pw',
    name: 'password',
    type: draft.showPassword ? 'text' : 'password',
    className: 'input es-text',
    required: true,
    minlength: '12',
    value: draft.password,
    onInput: (e) => { draft.password = e.target.value; },
  });

  const form = el('form', {
    onSubmit: async (e) => {
      e.preventDefault();
      await actions.runInitialSetup({
        bootstrapToken: draft.bootstrapToken.trim(),
        username: draft.username.trim(),
        email: draft.email.trim(),
        displayName: draft.displayName.trim(),
        password: draft.password,
      });
    },
  },
    disabledWarning,
    errBox,
    el('div', { className: 'field' },
      el('label', { for: 'setup-token' }, 'توکن راه‌اندازی (ADMIN_BOOTSTRAP_TOKEN)'),
      el('input', {
        id: 'setup-token',
        name: 'bootstrapToken',
        type: 'password',
        className: 'input es-text',
        required: true,
        autocomplete: 'off',
        placeholder: 'همان توکن که در Secrets گیت‌هاب گذاشته‌اید',
        value: draft.bootstrapToken,
        onInput: (e) => { draft.bootstrapToken = e.target.value; },
      })
    ),
    el('div', { className: 'field' },
      el('label', { for: 'setup-username' }, 'نام کاربری مدیر'),
      el('input', {
        id: 'setup-username',
        name: 'username',
        type: 'text',
        className: 'input es-text',
        required: true,
        value: draft.username,
        onInput: (e) => { draft.username = e.target.value; },
      })
    ),
    el('div', { className: 'field' },
      el('label', { for: 'setup-email' }, 'ایمیل مدیر'),
      el('input', {
        id: 'setup-email',
        name: 'email',
        type: 'email',
        className: 'input es-text',
        required: true,
        value: draft.email,
        onInput: (e) => { draft.email = e.target.value; },
      })
    ),
    el('div', { className: 'field' },
      el('label', { for: 'setup-display' }, 'نام نمایشی'),
      el('input', {
        id: 'setup-display',
        name: 'displayName',
        type: 'text',
        className: 'input',
        required: true,
        value: draft.displayName,
        onInput: (e) => { draft.displayName = e.target.value; },
      })
    ),
    el('div', { className: 'field' },
      el('label', { for: 'setup-pw' }, 'رمز عبور مدیر (حداقل ۱۲ کاراکتر — تولیدشده به‌صورت امن در مرورگر شما)'),
      pwInput,
      el('div', { className: 'row', style: { marginTop: '8px', flexWrap: 'wrap' } },
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => {
            draft.password = generateStrongPassword(16);
            draft.showPassword = true;
            actions.rerender();
          },
        }, 'تولید رمز تصادفی جدید 🎲'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.copyText(draft.password, 'رمز عبور کپی شد.'),
        }, 'کپی رمز 📋'),
        el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          onClick: () => {
            draft.showPassword = !draft.showPassword;
            actions.rerender();
          },
        }, draft.showPassword ? 'مخفی کردن' : 'نمایش رمز')
      )
    ),
    el('button', {
      type: 'submit',
      className: 'btn btn-primary btn-block',
      disabled: state.setupBusy,
    }, state.setupBusy ? 'در حال آماده‌سازی دیتابیس و ساخت مدیر...' : 'راه‌اندازی دیتابیس و ساخت حساب مدیر'),
    el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-block',
      style: { marginTop: '8px' },
      onClick: () => actions.toggleSetupMode(false),
    }, 'بازگشت به صفحه ورود')
  );

  return form;
}

export function buildAndroidTopInstallPill(state, actions) {
  const info = state.androidAppVersion;
  const targetVersionCode = Number(info?.versionCode || 127);
  if (!isAndroidBrowser() || isAndroidAppInstalledOrHandled(targetVersionCode)) {
    return null;
  }
  const apkUrl = (info && typeof info.apkUrl === 'string' && info.apkUrl.startsWith('https://'))
    ? info.apkUrl
    : ANDROID_APK_URL;
  const verName = info && info.versionName ? ` • v${info.versionName}` : '';

  return el('aside', {
    id: 'android-top-install-pill-element',
    className: 'android-top-install-pill',
    role: 'region',
    'aria-label': 'نصب نسخه اندروید یادین',
  },
    el('div', { className: 'android-top-install-meta' },
      el('div', { className: 'android-top-install-icon', 'aria-hidden': 'true' }, svgIcon('android', 21)),
      el('div', { className: 'android-top-install-text' },
        el('strong', { className: 'android-top-install-title' }, `نصب اپلیکیشن یادین${verName}`),
        el('span', { className: 'android-top-install-sub' }, 'yadin.manico.es')
      )
    ),
    el('div', { className: 'android-top-install-actions' },
      el('button', {
        type: 'button',
        className: 'android-top-install-installed-btn',
        title: 'این نسخه روی دستگاه من نصب است',
        'aria-label': 'این نسخه نصب است',
        onClick: () => {
          markAndroidAppHandled(targetVersionCode, true);
          const banner = document.getElementById('android-top-install-pill-element');
          if (banner) banner.remove();
          actions.showToast?.(`نسخه ${info?.versionName || 'فعلی'} به عنوان نصب‌شده ثبت شد.`, 'success');
          actions.rerender();
        },
      }, 'نصب دارم ✓'),
      el('a', {
        href: apkUrl,
        download: 'Yadin.apk',
        rel: 'noopener noreferrer',
        className: 'android-top-install-cta',
        onClick: () => {
          markAndroidAppHandled(targetVersionCode, true);
          setTimeout(() => {
            const banner = document.getElementById('android-top-install-pill-element');
            if (banner) banner.remove();
            actions.rerender();
          }, 350);
        },
      }, 'نصب'),
      el('button', {
        type: 'button',
        className: 'android-top-install-close',
        title: 'بستن برای این نسخه',
        'aria-label': 'بستن پیشنهاد نصب',
        onClick: () => {
          markAndroidAppHandled(targetVersionCode, false);
          const banner = document.getElementById('android-top-install-pill-element');
          if (banner) banner.remove();
          actions.rerender();
        },
      }, svgIcon('close', 16))
    )
  );
}

export function renderLoginView(ctx) {
  const { state, actions } = ctx;
  const setupRequired = Boolean(state.setupStatus?.setupRequired && !state.setupStatus?.adminExists);

  if (state.setupMode) {
    return el('div', { className: 'auth-page' },
      el('div', { className: 'auth-card' },
        el('div', { className: 'brand-header' },
          el('div', { className: 'brand-badge', 'aria-hidden': 'true' }, 'Y'),
          el('div', {},
            el('h1', { className: 'brand-title' }, 'راه‌اندازی اولیه یادین'),
            el('p', { className: 'brand-subtitle' }, 'آماده‌سازی یک‌باره دیتابیس و ساخت اولین حساب مدیر')
          )
        ),
        renderSetupPanel(ctx)
      )
    );
  }

  const errBox = state.loginError
    ? el('div', { className: 'alert-error', role: 'alert' }, state.loginError)
    : null;

  const setupPrompt = setupRequired
    ? el('div', {
        className: 'stat-tile',
        style: { marginBottom: '16px', gap: '10px', borderColor: 'var(--primary)' },
      },
        el('strong', {}, 'اولین اجرای سامانه یادین'),
        el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem' } },
          'هنوز حساب مدیری در دیتابیس ساخته نشده است. بدون نیاز به phpMyAdmin یا ترمینال، از اینجا سامانه را یک‌بار راه‌اندازی کنید.'
        ),
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-block',
          onClick: () => actions.toggleSetupMode(true),
        }, 'راه‌اندازی اولیه دیتابیس و ساخت مدیر 🚀')
      )
    : null;

  const form = el('form', {
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await actions.login(
        String(fd.get('identifier') || '').trim(),
        String(fd.get('password') || ''),
        Boolean(fd.get('remember'))
      );
    },
  },
    errBox,
    el('div', { className: 'field' },
      el('label', { for: 'login-id' }, 'نام کاربری یا ایمیل'),
      el('input', {
        id: 'login-id',
        name: 'identifier',
        type: 'text',
        className: 'input es-text',
        autocomplete: 'username',
        required: true,
        placeholder: 'username یا email@example.com',
      })
    ),
    el('div', { className: 'field' },
      el('label', { for: 'login-pw' }, 'رمز عبور'),
      el('input', {
        id: 'login-pw',
        name: 'password',
        type: 'password',
        className: 'input es-text',
        autocomplete: 'current-password',
        required: true,
        placeholder: '••••••••••',
      })
    ),
    el('div', { className: 'field' },
      el('label', { className: 'checkbox-row' },
        el('input', { type: 'checkbox', name: 'remember', checked: true }),
        'حفظ نشست در این مرورگر'
      )
    ),
    el('button', {
      type: 'submit',
      className: 'btn btn-primary btn-block',
      disabled: state.loginBusy,
    }, state.loginBusy ? 'در حال ورود...' : 'ورود به یادین')
  );

  return el('div', { className: 'auth-page' },
    el('div', { className: 'auth-card' },
      el('div', { className: 'brand-header' },
        el('div', { className: 'brand-badge', 'aria-hidden': 'true' }, 'Y'),
        el('div', {},
          el('h1', { className: 'brand-title' }, 'یادین | Yadin'),
          el('p', { className: 'brand-subtitle' }, 'سامانه یادگیری هوشمند اسپانیایی-فارسی با همگام‌سازی ابری')
        )
      ),
      setupPrompt,
      form,
      el('p', { className: 'muted', style: { fontSize: '0.8rem', marginTop: '18px', textAlign: 'center' } },
        'حساب‌های کاربری توسط مدیر سامانه ایجاد می‌شوند. پیشرفت شما میان نسخه اندروید و وب همگام می‌شود.'
      )
    )
  );
}

// =============================================================================
// 2. Home Dashboard View (Android GeminiTheme HomeScreen Parity)
// =============================================================================

export function renderHomeView(ctx) {
  const { state, actions } = ctx;
  const stats = state.stats;
  const user = state.user;
  const dir = state.settings.defaultDirection || 'NORMAL';
  const pCounts = stats.practiceCounts?.[dir] || { ALL: stats.totalConcepts, PRACTICED: stats.practicedCount, UNPRACTICED: 0, PRACTICED_DUE: 0 };
  const stCounts = stats.stageCounts?.[dir] || { DAILY: 0, WEEKLY: 0, MONTHLY: 0, LEARNED: 0 };
  const stDue = stats.stageDueCounts?.[dir] || { DAILY: 0, WEEKLY: 0, MONTHLY: 0, LEARNED: 0 };
  const diffCounts = stats.difficultyCounts || { EASY: 0, MEDIUM: 0, HARD: 0, VERY_HARD: 0 };

  // Brand Header (Sparkles badge + Yadin + Direction toggle on right; Streak pill on left)
  const brandHeader = el('div', { className: 'home-brand-row' },
    el('div', { className: 'home-brand-id' },
      el('div', { className: 'gemini-logo-square', 'aria-hidden': 'true' }, svgIcon('sparkles', 26)),
      el('div', {},
        el('h2', { className: 'home-brand-name' }, 'یادین'),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } },
          dir === 'NORMAL' ? 'اسپانیایی ← فارسی' : 'فارسی ← اسپانیایی'
        )
      )
    ),
    el('div', { className: 'row', style: { gap: '8px' } },
      user?.role === 'admin'
        ? el('button', {
            type: 'button',
            className: 'circle-icon-btn mobile-only',
            title: 'پنل مدیریت',
            'aria-label': 'پنل مدیریت',
            onClick: () => actions.navigate('admin'),
          }, svgIcon('shield', 20))
        : null,
      el('button', {
        type: 'button',
        className: 'streak-pill',
        title: 'مشاهده آمار و پیشرفت',
        onClick: () => actions.navigate('progress'),
      }, svgIcon('flame', 18), `${formatFaNumber(stats.streakDays)} روز`)
    )
  );

  const adminEmptySeedBanner = (user?.role === 'admin' && state.globalConcepts.length === 0 && !state.syncing)
    ? el('div', { className: 'gemini-card' },
        el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '12px' } },
          el('div', {},
            el('strong', {}, 'بانک ۱۳۳۰۷ واژگانی آماده واردسازی است'),
            el('p', { className: 'muted', style: { margin: '4px 0 0', fontSize: '0.84rem' } },
              'فایل‌های استاندارد نسخه اندروید روی سرور آماده‌اند؛ با یک کلیک وارد دیتابیس می‌شوند.'
            )
          ),
          el('button', {
            type: 'button',
            className: 'btn btn-primary',
            disabled: state.adminSeedBusy,
            onClick: () => actions.adminImportSeed(),
          }, svgIcon('download', 18), state.adminSeedBusy ? 'در حال واردسازی...' : 'واردسازی بانک واژگان')
        )
      )
    : null;

  const syncProgressBanner = state.syncProgress
    ? el('div', { className: 'sync-banner', id: 'global-sync-progress-banner' },
        el('div', { className: 'row-between' },
          el('strong', { className: 'sync-progress-label' }, state.syncProgress.label),
          el('span', { className: 'badge badge-primary sync-progress-pct' }, `${formatFaNumber(state.syncProgress.pct)}٪`)
        ),
        el('div', { className: 'progress-track' },
          el('div', { className: 'progress-fill sync-progress-fill', style: { width: `${state.syncProgress.pct}%` } })
        )
      )
    : null;

  // Card 1: Word Status Summary (خلاصه وضعیت کلمات) — 4 pastel tiles
  const summaryCard = el('div', { className: 'gemini-card' },
    geminiSectionHead('خلاصه وضعیت کلمات', 'book', 'tone-blue'),
    el('div', { className: 'pastel-grid-4' },
      ...[
        {
          val: stats.totalConcepts,
          label: 'کل کلمات',
          tone: 'tone-blue',
          icon: 'book',
          onClick: () => { state.libraryFilter.scope = 'ALL'; state.libraryFilter.stage = 'ALL'; state.libraryFilter.difficulty = 'ALL'; actions.navigate('library'); },
        },
        {
          val: pCounts.PRACTICED,
          label: 'تمرین‌شده‌ها',
          tone: 'tone-purple',
          icon: 'clipboardCheck',
          onClick: () => { state.libraryFilter.scope = 'PRACTICED'; state.libraryFilter.stage = 'ALL'; actions.navigate('library'); },
        },
        {
          val: pCounts.UNPRACTICED,
          label: 'تمرین‌نشده',
          tone: 'tone-amber',
          icon: 'hourglass',
          onClick: () => { state.libraryFilter.scope = 'UNPRACTICED'; state.libraryFilter.stage = 'ALL'; actions.navigate('library'); },
        },
        {
          val: stCounts.LEARNED,
          label: 'یادگرفته',
          tone: 'tone-green',
          icon: 'verified',
          onClick: () => { state.libraryFilter.scope = 'ALL'; state.libraryFilter.stage = 'LEARNED'; actions.navigate('library'); },
        },
      ].map((t) =>
        el('button', {
          type: 'button',
          className: `pastel-tile clickable ${t.tone}`,
          onClick: t.onClick,
        },
          svgIcon(t.icon, 20),
          el('div', { className: 'pastel-tile-val' }, formatFaNumber(t.val)),
          el('div', { className: 'pastel-tile-title' }, t.label)
        )
      )
    )
  );

  // Card 2: Leitner Learning Stages (مراحل یادگیری لایتنر) — 4 pastel tiles
  const leitnerCard = el('div', { className: 'gemini-card' },
    geminiSectionHead('مراحل یادگیری لایتنر', 'gradCap', 'tone-blue'),
    el('div', { className: 'pastel-grid-4' },
      ...['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'].map((stKey) => {
        const meta = STAGE_META[stKey];
        const ready = stDue[stKey] || 0;
        const total = stCounts[stKey] || 0;
        return el('button', {
          type: 'button',
          className: `pastel-tile clickable ${meta.tone}`,
          onClick: () => {
            state.reviewSetup.reviewType = stKey;
            state.reviewSetup.direction = dir;
            actions.navigate('review-setup');
          },
        },
          svgIcon(meta.icon, 20),
          el('div', { className: 'pastel-tile-title' }, meta.label),
          el('div', { className: 'pastel-tile-ready' }, `${formatFaNumber(ready)} آماده`),
          el('div', { className: 'pastel-tile-sub' }, `از ${formatFaNumber(total)} واژه`)
        );
      })
    )
  );

  // Card 3: Word Difficulty Spectrum (طیف دشواری کلمات) — 4 pastel tiles
  const difficultyCard = el('div', { className: 'gemini-card' },
    geminiSectionHead('طیف دشواری کلمات', 'sliders', 'tone-amber'),
    el('div', { className: 'pastel-grid-4' },
      ...['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'].map((dKey) => {
        const meta = DIFF_META_MAP[dKey];
        return el('button', {
          type: 'button',
          className: `pastel-tile clickable ${meta.tone}`,
          onClick: () => {
            state.libraryFilter.difficulty = dKey;
            state.libraryFilter.scope = 'ALL';
            state.libraryFilter.stage = 'ALL';
            state.libraryFilter.page = 1;
            actions.navigate('library');
          },
        },
          svgIcon(meta.icon, 20),
          el('div', { className: 'pastel-tile-val' }, formatFaNumber(diffCounts[dKey] || 0)),
          el('div', { className: 'pastel-tile-title' }, meta.label)
        );
      })
    )
  );

  // Card 4: Priority Focus Word Pool (مخزن کلمات مهم)
  const focusCount = Number(stats.focusedCount ?? state.focusMap?.size ?? 0);
  const focusPoolCard = el('div', { className: 'gemini-card focus-pool-card stack', style: { gap: '10px' } },
    geminiSectionHead(
      'مخزن کلمات مهم',
      'star',
      'tone-amber',
      el('span', { className: 'status-pill tone-amber' }, `${formatFaNumber(focusCount)} واژه`)
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem' } },
      focusCount > 0
        ? 'واژه‌های برگزیده‌ای که برای تمرکز بیشتر و مرور سریع نشانه‌گذاری کرده‌اید.'
        : 'در کتابخانه یا حین مرور روی آیکون ستاره بزنید تا کلمات کلیدی شما در این مخزن جمع شوند.'
    ),
    el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
      el('button', {
        type: 'button',
        className: 'btn btn-primary btn-sm',
        disabled: focusCount === 0,
        onClick: () => actions.startFocusedReview(true),
      }, svgIcon('play', 16), 'مرور آزاد کلمات مهم'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: () => {
          state.libraryFilter.onlyFocused = true;
          state.libraryFilter.scope = 'ALL';
          state.libraryFilter.stage = 'ALL';
          state.libraryFilter.difficulty = 'ALL';
          state.libraryFilter.page = 1;
          actions.navigate('library');
        },
      }, svgIcon('star', 16), 'مشاهده در کتابخانه')
    )
  );

  // Compact Quick-Start & Sync strip (keeps 1-click web review & sync handy on desktop & below cards)
  const quickActionBar = el('div', { className: 'home-quick-bar' },
    el('button', {
      type: 'button',
      className: 'review-start-cta home-quick-cta',
      onClick: () => actions.quickStartReview(dir),
    },
      svgIcon('play', 20),
      `شروع مرور سریع (${formatFaNumber(stats.dueCounts?.[dir] || 0)} سررسید امروز)`
    ),
    el('button', {
      type: 'button',
      className: 'btn btn-secondary desktop-only',
      style: { minHeight: '50px', borderRadius: '999px', padding: '0 20px' },
      onClick: () => actions.openPersonalWordModal(null),
    }, svgIcon('plus', 18), 'واژه شخصی جدید')
  );

  return el('div', { className: 'stack', style: { gap: '14px' } },
    brandHeader,
    adminEmptySeedBanner,
    syncProgressBanner,
    summaryCard,
    focusPoolCard,
    leitnerCard,
    difficultyCard,
    quickActionBar
  );
}

function statTile(val, label, color) {
  return el('div', { className: 'stat-tile' },
    el('div', { className: 'stat-value', style: { color } }, val),
    el('div', { className: 'stat-label' }, label)
  );
}

// =============================================================================
// 3. Library View (Search, 2x2 Filters, Batch Import, Smart Audit, Personal/Global CRUD)
// =============================================================================

const LIB_ENTRY_TYPES = [
  { id: 'ALL', label: 'همه انواع مدخل' },
  { id: 'WORD', label: 'واژه (WORD)' },
  { id: 'PHRASE', label: 'عبارت (PHRASE)' },
  { id: 'IDIOM', label: 'اصطلاح (IDIOM)' },
  { id: 'SENTENCE', label: 'جمله (SENTENCE)' },
  { id: 'COLLOCATION', label: 'هم‌آیی (COLLOCATION)' },
  { id: 'STRUCTURE', label: 'ساختار (STRUCTURE)' },
];

export function buildLibraryFilterModal(ctx) {
  const { state, actions } = ctx;
  const f = state.libraryFilter;

  return el('div', { className: 'modal-card stack' },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, 'فیلترهای پیشرفته کتابخانه'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
    ),
    el('div', { className: 'field' },
      el('label', {}, 'منبع واژگان'),
      el('select', {
        className: 'select',
        value: f.scope,
        onChange: (e) => { f.scope = e.target.value; f.page = 1; actions.rerender(); },
      },
        el('option', { value: 'ALL', selected: f.scope === 'ALL' }, 'همه منابع (عمومی + شخصی)'),
        el('option', { value: 'GLOBAL', selected: f.scope === 'GLOBAL' }, 'فقط بانک عمومی'),
        el('option', { value: 'PERSONAL', selected: f.scope === 'PERSONAL' }, 'فقط واژگان شخصی من'),
        el('option', { value: 'PRACTICED', selected: f.scope === 'PRACTICED' }, 'فقط واژگان تمرین‌شده'),
        el('option', { value: 'UNPRACTICED', selected: f.scope === 'UNPRACTICED' }, 'فقط واژگان تمرین‌نشده')
      )
    ),
    el('div', { className: 'field' },
      el('label', {}, 'دسته‌بندی'),
      el('select', {
        className: 'select',
        value: f.categoryId,
        onChange: (e) => { f.categoryId = e.target.value; f.page = 1; actions.rerender(); },
      },
        el('option', { value: 'ALL', selected: f.categoryId === 'ALL' }, 'همه دسته‌بندی‌ها'),
        ...state.categories.map((c) =>
          el('option', { value: c.id, selected: f.categoryId === c.id }, c.scope === 'personal' ? `${c.name} (شخصی)` : c.name)
        )
      )
    ),
    el('div', { className: 'field' },
      el('label', {}, 'مرحله یادگیری (لایتنر)'),
      el('select', {
        className: 'select',
        value: f.stage || 'ALL',
        onChange: (e) => { f.stage = e.target.value; f.page = 1; actions.rerender(); },
      },
        el('option', { value: 'ALL', selected: (f.stage || 'ALL') === 'ALL' }, 'همه مراحل یادگیری (لایتنر)'),
        el('option', { value: 'DAILY', selected: f.stage === 'DAILY' }, 'جعبه روزانه'),
        el('option', { value: 'WEEKLY', selected: f.stage === 'WEEKLY' }, 'جعبه هفتگی'),
        el('option', { value: 'MONTHLY', selected: f.stage === 'MONTHLY' }, 'جعبه ماهانه'),
        el('option', { value: 'LEARNED', selected: f.stage === 'LEARNED' }, 'تثبیت‌شده (آموخته‌شده)')
      )
    ),
    el('div', { className: 'field' },
      el('label', {}, 'نوع مدخل'),
      el('select', {
        className: 'select',
        value: f.entryType || 'ALL',
        onChange: (e) => { f.entryType = e.target.value; f.page = 1; actions.rerender(); },
      },
        ...LIB_ENTRY_TYPES.map((et) =>
          el('option', { value: et.id, selected: (f.entryType || 'ALL') === et.id }, et.label)
        )
      )
    ),
    el('div', { className: 'field' },
      el('label', {}, 'فیلترهای ویژه'),
      el('div', { className: 'chips' },
        el('button', {
          type: 'button',
          className: `chip ${f.onlyFocused ? 'active' : ''}`,
          onClick: () => { f.onlyFocused = !f.onlyFocused; f.page = 1; actions.rerender(); actions.openLibraryFilterModal(); },
        }, svgIcon(f.onlyFocused ? 'star' : 'starOutline', 15), ` فقط کلمات مهم (${formatFaNumber(state.focusMap?.size || 0)})`)
      )
    ),
    el('div', { className: 'field' },
      el('label', {}, 'سطح دشواری'),
      el('div', { className: 'chips' },
        ...['ALL', 'EASY', 'MEDIUM', 'HARD', 'VERY_HARD'].map((d) =>
          el('button', {
            type: 'button',
            className: `chip ${f.difficulty === d ? 'active' : ''}`,
            onClick: () => { f.difficulty = d; f.page = 1; actions.rerender(); actions.openLibraryFilterModal(); },
          }, d === 'ALL' ? 'همه دشواری‌ها' : DIFF_LABELS[d])
        )
      )
    ),
    el('div', { className: 'row-between', style: { marginTop: '8px' } },
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => {
          f.scope = 'ALL';
          f.categoryId = 'ALL';
          f.stage = 'ALL';
          f.entryType = 'ALL';
          f.onlyFocused = false;
          f.difficulty = 'ALL';
          f.page = 1;
          actions.closeModal();
          actions.rerender();
        },
      }, 'پاک کردن فیلترها'),
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        onClick: () => actions.closeModal(),
      }, 'اعمال و مشاهده نتایج')
    )
  );
}

export function renderLibraryView(ctx) {
  const { state, actions } = ctx;
  const f = state.libraryFilter;

  const filtered = filterConcepts(state);
  const pageSize = 40;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (f.page > totalPages) f.page = 1;
  const start = (f.page - 1) * pageSize;
  const slice = filtered.slice(start, start + pageSize);

  const personalActiveCount = state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false).length;

  // Header matching Android LibraryScreen
  const header = el('div', { className: 'screen-head' },
    el('div', { className: 'screen-head-right' },
      el('button', {
        type: 'button',
        className: 'circle-icon-btn mobile-only',
        'aria-label': 'بازگشت به خانه',
        onClick: () => actions.navigate('home'),
      }, svgIcon('arrowRight', 22)),
      el('div', {},
        el('h2', { className: 'screen-head-title' }, 'کتابخانه کلمات'),
        el('div', { className: 'screen-head-sub' },
          `${formatFaNumber(filtered.length)} واژه از ${formatFaNumber(state.allConcepts.length)}`
        )
      )
    ),
    el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
      el('button', {
        type: 'button',
        className: 'audit-pill-btn',
        onClick: () => actions.openLibraryAuditModal(),
      }, svgIcon('wand', 16), 'پالایش و ادغام'),
      el('button', {
        type: 'button',
        className: 'circle-icon-btn mobile-only',
        title: 'ابزارهای بیشتر کتابخانه',
        'aria-label': 'ابزارهای بیشتر کتابخانه',
        onClick: () => actions.openLibraryFilterModal(),
      }, svgIcon('filter', 20)),
      // Desktop toolbar actions stay clean and immediately accessible
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm desktop-only',
        onClick: () => actions.openBatchImportModal(),
      }, svgIcon('importList', 16), 'ورود گروهی'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm desktop-only',
        onClick: () => actions.openNewCategoryModal(),
      }, svgIcon('plus', 16), 'دسته‌بندی شخصی'),
      state.user?.role === 'admin'
        ? el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm desktop-only',
            onClick: () => actions.openPromotePersonalToGlobalModal(),
          }, svgIcon('upload', 16), personalActiveCount > 0 ? `انتقال شخصی به عمومی (${formatFaNumber(personalActiveCount)})` : 'انتقال شخصی به عمومی')
        : null,
      state.user?.role === 'admin'
        ? el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm desktop-only',
            onClick: () => actions.openGlobalWordModal(null),
          }, svgIcon('plus', 16), 'واژه عمومی')
        : null,
      el('button', {
        type: 'button',
        className: 'btn btn-primary btn-sm desktop-only',
        onClick: () => actions.openPersonalWordModal(null),
      }, svgIcon('plus', 16), 'واژه شخصی')
    )
  );

  // Full-width Rounded Pill Search Input
  const searchBar = el('div', { className: 'search-pill-wrap' },
    el('span', { className: 'search-pill-icon' }, svgIcon('search', 20)),
    el('input', {
      type: 'search',
      className: 'search-pill-input',
      value: f.query,
      placeholder: 'جستجو در واژه‌ها، ترجمه و یادداشت...',
      onInput: (e) => {
        f.query = e.target.value;
        f.page = 1;
        actions.rerenderLibraryListOnly();
      },
    })
  );

  // 2x2 White Rounded Filter Cards (Android LibraryScreen exact parity on Mobile & Desktop)
  const filterCards = el('div', { className: 'filter-grid-2' },
    el('div', { className: 'filter-select-card' },
      el('span', { className: 'filter-select-icon' }, svgIcon('checkCircle', 20)),
      el('div', { className: 'filter-select-body' },
        el('label', { className: 'filter-select-label', for: 'lib-f-scope' }, 'وضعیت'),
        el('select', {
          id: 'lib-f-scope',
          className: 'filter-select-native',
          value: f.scope,
          onChange: (e) => { f.scope = e.target.value; f.page = 1; actions.rerender(); },
        },
          el('option', { value: 'ALL', selected: f.scope === 'ALL' }, 'کلمات فعال'),
          el('option', { value: 'GLOBAL', selected: f.scope === 'GLOBAL' }, 'بانک عمومی'),
          el('option', { value: 'PERSONAL', selected: f.scope === 'PERSONAL' }, 'واژگان شخصی من'),
          el('option', { value: 'PRACTICED', selected: f.scope === 'PRACTICED' }, 'تمرین‌شده‌ها'),
          el('option', { value: 'UNPRACTICED', selected: f.scope === 'UNPRACTICED' }, 'تمرین‌نشده‌ها')
        )
      )
    ),
    el('div', { className: 'filter-select-card' },
      el('span', { className: 'filter-select-icon' }, svgIcon('verified', 20)),
      el('div', { className: 'filter-select-body' },
        el('label', { className: 'filter-select-label', for: 'lib-f-stage' }, 'مرحله مرور'),
        el('select', {
          id: 'lib-f-stage',
          className: 'filter-select-native',
          value: f.stage || 'ALL',
          onChange: (e) => { f.stage = e.target.value; f.page = 1; actions.rerender(); },
        },
          el('option', { value: 'ALL', selected: (f.stage || 'ALL') === 'ALL' }, 'همه مراحل'),
          el('option', { value: 'DAILY', selected: f.stage === 'DAILY' }, 'روزانه'),
          el('option', { value: 'WEEKLY', selected: f.stage === 'WEEKLY' }, 'هفتگی'),
          el('option', { value: 'MONTHLY', selected: f.stage === 'MONTHLY' }, 'ماهانه'),
          el('option', { value: 'LEARNED', selected: f.stage === 'LEARNED' }, 'یادگرفته')
        )
      )
    ),
    el('div', { className: 'filter-select-card' },
      el('span', { className: 'filter-select-icon' }, svgIcon('sliders', 20)),
      el('div', { className: 'filter-select-body' },
        el('label', { className: 'filter-select-label', for: 'lib-f-diff' }, 'سطح سختی'),
        el('select', {
          id: 'lib-f-diff',
          className: 'filter-select-native',
          value: f.difficulty || 'ALL',
          onChange: (e) => { f.difficulty = e.target.value; f.page = 1; actions.rerender(); },
        },
          el('option', { value: 'ALL', selected: (f.difficulty || 'ALL') === 'ALL' }, 'همه سطوح'),
          el('option', { value: 'EASY', selected: f.difficulty === 'EASY' }, 'آسان'),
          el('option', { value: 'MEDIUM', selected: f.difficulty === 'MEDIUM' }, 'متوسط'),
          el('option', { value: 'HARD', selected: f.difficulty === 'HARD' }, 'سخت'),
          el('option', { value: 'VERY_HARD', selected: f.difficulty === 'VERY_HARD' }, 'خیلی سخت')
        )
      )
    ),
    el('div', { className: 'filter-select-card' },
      el('span', { className: 'filter-select-icon' }, svgIcon('category', 20)),
      el('div', { className: 'filter-select-body' },
        el('label', { className: 'filter-select-label', for: 'lib-f-cat' }, 'دسته‌بندی موضوعی'),
        el('select', {
          id: 'lib-f-cat',
          className: 'filter-select-native',
          value: f.categoryId,
          onChange: (e) => { f.categoryId = e.target.value; f.page = 1; actions.rerender(); },
        },
          el('option', { value: 'ALL', selected: f.categoryId === 'ALL' }, 'همه دسته‌ها (عمومی)'),
          ...state.categories.map((c) =>
            el('option', { value: c.id, selected: f.categoryId === c.id }, c.scope === 'personal' ? `${c.name} (شخصی)` : c.name)
          )
        )
      )
    )
  );

  const quickSemanticsBar = el('div', { className: 'lib-quick-filters' },
    el('button', {
      type: 'button',
      className: `chip ${f.onlyFocused ? 'active' : ''}`,
      onClick: () => { f.onlyFocused = !f.onlyFocused; f.page = 1; actions.rerender(); },
    }, svgIcon(f.onlyFocused ? 'star' : 'starOutline', 15), ` کلمات مهم (${formatFaNumber(state.focusMap?.size || 0)})`)
  );

  // Mobile-only quick tools row (Batch import / New category / Admin draft)
  const mobileQuickTools = el('div', { className: 'row mobile-only', style: { gap: '8px', flexWrap: 'wrap' } },
    el('button', {
      type: 'button',
      className: 'chip',
      style: { minHeight: '34px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' },
      onClick: () => actions.openBatchImportModal(),
    }, svgIcon('importList', 15), 'ورود گروهی'),
    el('button', {
      type: 'button',
      className: 'chip',
      style: { minHeight: '34px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' },
      onClick: () => actions.openNewCategoryModal(),
    }, svgIcon('plus', 15), 'دسته جدید'),
    state.user?.role === 'admin'
      ? el('button', {
          type: 'button',
          className: 'chip',
          style: { minHeight: '34px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' },
          onClick: () => actions.openPromotePersonalToGlobalModal(),
        }, svgIcon('upload', 15), personalActiveCount > 0 ? `انتقال شخصی به عمومی (${formatFaNumber(personalActiveCount)})` : 'انتقال شخصی به عمومی')
      : null,
    state.user?.role === 'admin'
      ? el('button', {
          type: 'button',
          className: 'chip',
          style: { minHeight: '34px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' },
          onClick: () => actions.openGlobalWordModal(null),
        }, svgIcon('plus', 15), 'واژه عمومی')
      : null
  );

  const listWrap = el('div', { id: 'library-results-card' },
    renderLibraryRows(ctx, slice, filtered.length, f.page, totalPages)
  );

  // Floating Action Button (+) on Mobile
  const fab = el('button', {
    type: 'button',
    className: 'fab-add',
    title: 'افزودن واژه شخصی جدید',
    'aria-label': 'افزودن واژه شخصی جدید',
    onClick: () => actions.openPersonalWordModal(null),
  }, svgIcon('plus', 28));

  return el('div', { className: 'stack', style: { gap: '12px' } },
    header,
    searchBar,
    filterCards,
    quickSemanticsBar,
    mobileQuickTools,
    listWrap,
    fab
  );
}

export function renderLibraryRows(ctx, slice, totalCount, page, totalPages) {
  const { state, actions } = ctx;
  const f = state.libraryFilter;
  const dir = state.settings?.defaultDirection || 'NORMAL';

  if (slice.length === 0) {
    return el('div', { className: 'gemini-card empty-state' },
      state.allConcepts.length === 0
        ? 'هنوز واژه‌ای در حافظه محلی نیست. دکمه همگام‌سازی را بزنید یا یک واژه شخصی اضافه کنید.'
        : 'هیچ واژه‌ای با این فیلتر یافت نشد.'
    );
  }

  return el('div', { className: 'word-cards-list' },
    ...slice.map((concept) => {
      const { primaryEs, combinedFa } = extractConceptTexts(concept);
      const ls = state.learningMap.get(`${concept.id}:${dir}`);
      const ds = state.difficultyMap.get(`${concept.id}:${dir}`);
      const diffKey = ds?.currentDifficulty || concept.defaultDifficulty || 'EASY';
      const stageKey = ls?.stage || 'DAILY';
      const stageMeta = STAGE_META[stageKey] || STAGE_META.DAILY;
      const diffMeta = DIFF_META_MAP[diffKey] || DIFF_META_MAP.EASY;

      const draft = state.user?.role === 'admin' && concept.scope !== 'personal'
        ? state.adminDraftsMap?.get(concept.id) || null
        : null;
      const isFocused = Boolean(state.focusMap?.has(concept.id));
      const relCount = state.relationsByConcept?.get(concept.id)?.length || 0;

      return el('div', {
        className: `gemini-card word-card ${isFocused ? 'is-focused-card' : ''}`.trim(),
        onClick: () => actions.openWordDetailModal(concept),
      },
        el('div', { className: 'word-card-top' },
          el('div', { className: 'word-card-es-wrap' },
            el('span', { 'aria-hidden': 'true', style: { fontSize: '1.05rem', flexShrink: 0 } }, '🇪🇸'),
            el('span', { className: 'word-card-es' }, primaryEs || '—')
          ),
          el('div', { className: 'word-card-pills' },
            el('span', { className: `status-pill ${stageMeta.tone}` },
              svgIcon(stageMeta.icon, 13),
              stageMeta.label
            ),
            el('span', { className: `status-pill ${diffMeta.tone}` },
              svgIcon(diffMeta.icon, 13),
              diffMeta.label
            ),
            el('button', {
              type: 'button',
              className: `star-icon-btn ${isFocused ? 'active' : ''}`,
              title: isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
              'aria-label': isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
              'aria-pressed': isFocused ? 'true' : 'false',
              onClick: (e) => {
                e.stopPropagation();
                actions.toggleFocusConcept(concept.id);
              },
            }, svgIcon(isFocused ? 'star' : 'starOutline', 18))
          )
        ),
        el('div', { className: 'word-card-bottom' },
          el('div', { className: 'word-card-fa-wrap' },
            el('span', { 'aria-hidden': 'true', style: { fontSize: '1.05rem', flexShrink: 0, marginTop: '2px' } }, '🇮🇷'),
            el('div', { className: 'word-fa-blue' }, combinedFa || '—')
          ),
          primaryEs && state.settings.ttsEnabled !== false
            ? el('button', {
                type: 'button',
                className: 'speak-icon-btn',
                title: 'تلفظ اسپانیایی',
                'aria-label': 'تلفظ اسپانیایی',
                onClick: (e) => {
                  e.stopPropagation();
                  speakSpanish(primaryEs, state.settings);
                },
              }, svgIcon('volume', 22))
            : null
        ),
        (concept.scope === 'personal' || (concept.entryType && concept.entryType !== 'WORD') || relCount > 0 || draft)
          ? el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
              concept.scope === 'personal' ? el('span', { className: 'status-pill tone-blue' }, 'شخصی') : null,
              concept.entryType && concept.entryType !== 'WORD' ? el('span', { className: 'badge' }, concept.entryType) : null,
              relCount > 0 ? el('span', { className: 'badge badge-primary' }, svgIcon('link', 12), `${formatFaNumber(relCount)} ارتباط`) : null,
              draft?.operation === 'upsert' ? el('span', { className: 'status-pill tone-amber' }, 'در صف ویرایش') : null,
              draft?.operation === 'delete' ? el('span', { className: 'status-pill tone-red' }, 'در صف بایگانی') : null
            )
          : null
      );
    }),
    totalPages > 1
      ? el('div', { className: 'gemini-card row-between', style: { padding: '12px 16px' } },
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: page <= 1,
            onClick: () => { f.page = Math.max(1, page - 1); actions.rerender(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
          }, 'صفحه قبل'),
          el('span', { className: 'muted', style: { fontSize: '0.84rem', fontWeight: 700 } },
            `صفحه ${formatFaNumber(page)} از ${formatFaNumber(totalPages)} (${formatFaNumber(totalCount)} مورد)`
          ),
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: page >= totalPages,
            onClick: () => { f.page = Math.min(totalPages, page + 1); actions.rerender(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
          }, 'صفحه بعد')
        )
      : null
  );
}

export function filterConcepts(state) {
  const f = state.libraryFilter;
  const q = (f.query || '').trim().toLowerCase();
  const dir = state.settings?.defaultDirection || 'NORMAL';

  return state.allConcepts.filter((c) => {
    if (c.active === false) return false;
    if (f.onlyFocused && (!state.focusMap || !state.focusMap.has(c.id))) return false;
    if (f.scope === 'GLOBAL' && c.scope !== 'global') return false;
    if (f.scope === 'PERSONAL' && c.scope !== 'personal') return false;
    if (f.scope === 'PRACTICED' || f.scope === 'UNPRACTICED') {
      const ls = state.learningMap.get(`${c.id}:${dir}`);
      const isPrac = Boolean(ls && (ls.lastReviewedDay || (ls.stage && ls.stage !== 'DAILY') || (ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0));
      if (f.scope === 'PRACTICED' && !isPrac) return false;
      if (f.scope === 'UNPRACTICED' && isPrac) return false;
    }
    if (f.categoryId !== 'ALL') {
      const ids = Array.isArray(c.categoryIds) ? c.categoryIds : [];
      if (c.categoryId !== f.categoryId && !ids.includes(f.categoryId)) return false;
    }
    if (f.stage && f.stage !== 'ALL') {
      const ls = state.learningMap.get(`${c.id}:${dir}`);
      const st = ls?.stage || 'DAILY';
      if (st !== f.stage) return false;
    }
    if (f.entryType && f.entryType !== 'ALL') {
      if ((c.entryType || 'WORD') !== f.entryType) return false;
    }
    if (f.difficulty !== 'ALL') {
      const ds = state.difficultyMap.get(`${c.id}:${dir}`);
      const eff = ds?.currentDifficulty || c.defaultDifficulty || 'EASY';
      if (eff !== f.difficulty) return false;
    }
    if (q) {
      const contents = Array.isArray(c.contents) ? c.contents : [];
      const matched = contents.some((ct) =>
        String(ct.text || '').toLowerCase().includes(q)
        || String(ct.canonicalKey || '').toLowerCase().includes(q)
        || String(ct.note || '').toLowerCase().includes(q)
      );
      if (!matched) return false;
    }
    return true;
  });
}

// =============================================================================
// 4. Progress & Achievements View (Android GeminiTheme ProgressScreen Parity)
// =============================================================================

function buildRetentionDonut(retentionPct, segments) {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const radius = 50;
  const stroke = 12;
  const circ = 2 * Math.PI * radius;
  const totalVal = Math.max(1, segments.reduce((acc, s) => acc + s.value, 0));

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 132 132');
  svg.setAttribute('width', '132');
  svg.setAttribute('height', '132');
  svg.setAttribute('aria-hidden', 'true');

  const bgCircle = document.createElementNS(SVG_NS, 'circle');
  bgCircle.setAttribute('cx', '66');
  bgCircle.setAttribute('cy', '66');
  bgCircle.setAttribute('r', String(radius));
  bgCircle.setAttribute('fill', 'none');
  bgCircle.setAttribute('stroke', 'var(--surface-var)');
  bgCircle.setAttribute('stroke-width', String(stroke));
  svg.appendChild(bgCircle);

  let offsetAcc = 0;
  for (const seg of segments) {
    const frac = Math.max(0, seg.value / totalVal);
    const dashLen = frac * circ;
    const dashOffset = -offsetAcc;
    offsetAcc += dashLen;
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('cx', '66');
    c.setAttribute('cy', '66');
    c.setAttribute('r', String(radius));
    c.setAttribute('fill', 'none');
    c.setAttribute('stroke', seg.color);
    c.setAttribute('stroke-width', String(stroke));
    c.setAttribute('stroke-dasharray', `${dashLen.toFixed(2)} ${circ.toFixed(2)}`);
    c.setAttribute('stroke-dashoffset', dashOffset.toFixed(2));
    c.setAttribute('stroke-linecap', 'butt');
    c.setAttribute('transform', 'rotate(-90 66 66)');
    svg.appendChild(c);
  }

  const wrap = el('div', { className: 'donut-svg-wrap' }, svg);
  wrap.appendChild(
    el('div', { className: 'donut-center' },
      el('span', { className: 'donut-pct' }, `${formatFaNumber(retentionPct)}٪`),
      el('span', { className: 'donut-sub' }, retentionPct >= 75 ? 'عالی' : retentionPct >= 45 ? 'مناسب' : 'در حال رشد')
    )
  );
  return wrap;
}

const TIER_LEVEL_NUM = { BRONZE: 1, SILVER: 2, GOLD: 3, PLATINUM: 4 };
const TIER_FILL_CLS = { BRONZE: 'fill-bronze', SILVER: 'fill-silver', GOLD: 'fill-gold', PLATINUM: 'fill-platinum' };
const ACH_CAT_ICON = {
  VOCABULARY: 'book',
  STREAK: 'flame',
  RETENTION: 'verified',
  HARD_WORDS: 'bolt',
  QUIZ: 'trophy',
};

export function renderProgressView(ctx) {
  const { state, actions } = ctx;
  const stats = state.stats;
  const dir = state.settings.defaultDirection || 'NORMAL';
  const stCounts = stats.stageCounts?.[dir] || { DAILY: 0, WEEKLY: 0, MONTHLY: 0, LEARNED: 0 };
  const pCounts = stats.practiceCounts?.[dir] || { ALL: stats.totalConcepts, PRACTICED: stats.practicedCount, UNPRACTICED: 0 };
  const diffCounts = stats.difficultyCounts || { EASY: 0, MEDIUM: 0, HARD: 0, VERY_HARD: 0 };

  const chartDays = Number(state.progressChartDays || 7);
  const chartSlice = (stats.last30Days || stats.last7Days || []).slice(-chartDays);
  const maxDayTotal = Math.max(1, ...chartSlice.map((d) => d.total));
  const groups = getTieredAchievementGroups(state.achievements);

  const accBrk = stats.accuracyBreakdown || {
    today: { total: stats.todayReviews, correct: stats.todayCorrect, accuracy: stats.todayAccuracy },
    week: { total: stats.totalReviews, correct: stats.totalCorrect, accuracy: stats.accuracy },
    month: { total: stats.totalReviews, correct: stats.totalCorrect, accuracy: stats.accuracy },
    allTime: { total: stats.totalReviews, correct: stats.totalCorrect, accuracy: stats.accuracy },
  };
  const ret = stats.retentionMetrics || {
    overallRetention: stats.accuracy,
    matureRetention: stats.accuracy,
    youngRetention: stats.accuracy,
    matureReviews: 0,
    youngReviews: 0,
  };

  // Screen Header
  const screenHeader = el('div', { className: 'screen-head' },
    el('div', { className: 'screen-head-right' },
      el('button', {
        type: 'button',
        className: 'circle-icon-btn mobile-only',
        'aria-label': 'بازگشت به خانه',
        onClick: () => actions.navigate('home'),
      }, svgIcon('arrowRight', 22)),
      el('div', {},
        el('h2', { className: 'screen-head-title' }, 'آمار و پیشرفت')
      )
    ),
    el('span', { className: 'status-pill tone-blue' },
      dir === 'NORMAL' ? 'اسپانیایی ← فارسی' : 'فارسی ← اسپانیایی'
    )
  );

  // 1. Golden Streak Strip
  const streakStrip = el('div', { className: 'streak-strip' },
    el('div', { className: 'section-head-main' },
      el('span', { className: 'section-icon-circle tone-amber' }, svgIcon('flame', 22)),
      el('div', {},
        el('div', { className: 'streak-strip-title' },
          `رگبار متوالی: ${formatFaNumber(stats.streakDays)} روز تمرین مستمر و پیوسته`
        ),
        el('div', { className: 'streak-strip-sub' },
          `کل روزهای فعال: ${formatFaNumber(stats.activeDaysCount || stats.streakDays)} روز • مرور امروز: ${formatFaNumber(stats.todayReviews)} واژه`
        )
      )
    )
  );

  // 2. Single Gemini Card with 3 Pastel Summary Tiles (دقت کل، یادگرفته، کل تمرین‌شده)
  const topSummaryCard = el('div', { className: 'gemini-card' },
    el('div', { className: 'pastel-grid-3' },
      el('div', { className: 'pastel-tile tone-green' },
        svgIcon('checkCircle', 20),
        el('div', { className: 'pastel-tile-val' }, `${formatFaNumber(stats.accuracy)}٪`),
        el('div', { className: 'pastel-tile-title' }, 'دقت کل')
      ),
      el('div', { className: 'pastel-tile tone-teal' },
        svgIcon('verified', 20),
        el('div', { className: 'pastel-tile-val' }, formatFaNumber(stCounts.LEARNED || 0)),
        el('div', { className: 'pastel-tile-title' }, 'یادگرفته')
      ),
      el('div', { className: 'pastel-tile tone-purple' },
        svgIcon('clipboardCheck', 20),
        el('div', { className: 'pastel-tile-val' }, formatFaNumber(pCounts.PRACTICED || 0)),
        el('div', { className: 'pastel-tile-title' }, 'کل تمرین‌شده')
      )
    )
  );

  // 3. Retention & Memory Stability Donut Card (شاخص پایداری و ماندگاری حافظه)
  const learnedCnt = stCounts.LEARNED || 0;
  const inProgressCnt = (stCounts.WEEKLY || 0) + (stCounts.MONTHLY || 0);
  const currentDailyPracticed = Math.max(0, (pCounts.PRACTICED || 0) - learnedCnt - inProgressCnt);
  const newWordsCnt = pCounts.UNPRACTICED || 0;

  const donutSegments = [
    { label: 'یادگرفته', value: learnedCnt, color: 'var(--success)' },
    { label: 'در حال یادگیری', value: inProgressCnt, color: 'var(--purple)' },
    { label: 'مرورهای جاری', value: currentDailyPracticed, color: 'var(--primary)' },
    { label: 'کلمات جدید', value: newWordsCnt, color: 'var(--warning)' },
  ];

  const retentionScore = ret.retentionScore ?? ret.overallRetention ?? 0;
  const retentionPill = retentionScore >= 75
    ? { label: 'عالی', tone: 'tone-green' }
    : retentionScore >= 45
      ? { label: 'مناسب', tone: 'tone-blue' }
      : { label: 'در حال رشد', tone: 'tone-amber' };

  const retentionCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead(
      'شاخص پایداری و ماندگاری حافظه',
      'brain',
      'tone-purple',
      el('span', { className: `status-pill ${retentionPill.tone}` }, retentionPill.label)
    ),
    el('div', { className: 'donut-layout' },
      buildRetentionDonut(retentionScore, donutSegments),
      el('div', { className: 'donut-legend' },
        ...donutSegments.map((seg) =>
          el('div', { className: 'donut-legend-row' },
            el('div', { className: 'row', style: { gap: '8px' } },
              el('span', { className: 'donut-dot', style: { background: seg.color } }),
              el('span', {}, seg.label)
            ),
            el('strong', {}, `${formatFaNumber(seg.value)} واژه`)
          )
        )
      )
    ),
    el('div', { className: 'row-between muted', style: { fontSize: '0.78rem', paddingTop: '6px', borderTop: '1px solid var(--outline)', flexWrap: 'wrap', gap: '6px' } },
      el('span', {}, `واژگان فعال: ${formatFaNumber(ret.practicedActive ?? (pCounts.PRACTICED || 0))} از ${formatFaNumber(ret.totalActive ?? stats.totalConcepts)}`),
      el('span', {}, `جوان: ${formatFaNumber(ret.youngRetention)}٪ • بالغ: ${formatFaNumber(ret.matureRetention)}٪`)
    )
  );

  // 4. Review Activity Dual-Segment Capsule Bar Chart (فعالیت مرور)
  const chartCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
    geminiSectionHead(
      'فعالیت مرور',
      'chart',
      'tone-blue',
      el('div', { className: 'row', style: { gap: '6px' } },
        ...[
          { days: 7, label: 'هفتگی' },
          { days: 14, label: '۲ هفته' },
          { days: 30, label: 'ماهانه' },
        ].map((opt) =>
          el('button', {
            type: 'button',
            className: `chip ${chartDays === opt.days ? 'active' : ''}`,
            style: { minHeight: '32px', padding: '4px 10px', fontSize: '0.76rem' },
            onClick: () => {
              state.progressChartDays = opt.days;
              actions.rerender();
            },
          }, opt.label)
        )
      )
    ),
    el('div', {
      className: 'dual-chart-grid',
      style: { gridTemplateColumns: `repeat(${chartSlice.length}, minmax(0, 1fr))` },
    },
      ...chartSlice.map((d) => {
        const totalPct = Math.round((d.total / maxDayTotal) * 100);
        const correctFracOfTotal = d.total > 0 ? Math.round((d.correct / d.total) * 100) : 0;
        const labelText = chartDays <= 7 ? formatFaWeekday(d.day) : d.day.slice(8);
        return el('div', {
          className: 'dual-bar-col',
          title: `${d.day}: ${d.total} مرور (${d.correct} صحیح)`,
        },
          chartDays <= 14
            ? el('span', { className: 'muted', style: { fontSize: '0.68rem', fontWeight: 700 } }, formatFaNumber(d.total))
            : null,
          el('div', { className: 'dual-bar-track' },
            el('div', {
              className: 'dual-bar-total',
              style: {
                height: `${d.total > 0 ? Math.max(8, totalPct) : 4}%`,
                opacity: d.total === 0 ? 0.3 : 1,
              },
            },
              d.correct > 0
                ? el('div', {
                    className: 'dual-bar-correct',
                    style: { height: `${Math.max(12, correctFracOfTotal)}%` },
                  })
                : null
            )
          ),
          el('span', { className: 'dual-bar-label' }, labelText)
        );
      })
    ),
    el('div', { className: 'chart-legend-row' },
      el('span', { className: 'row', style: { gap: '6px' } },
        el('span', { className: 'donut-dot', style: { background: 'var(--primary)' } }),
        'پاسخ‌های صحیح'
      ),
      el('span', { className: 'row', style: { gap: '6px' } },
        el('span', { className: 'donut-dot', style: { background: 'rgba(26,115,232,0.28)' } }),
        'کل مرورها'
      )
    )
  );

  // 5. Upcoming Forecast 3-Column Card (پیش‌بینی موعد مرورهای آینده - تجمیعی با معوقه‌ها)
  const forecastList = stats.upcomingForecast || [];
  const fSum = stats.upcomingForecastSummary;
  const dueTomorrow = fSum ? fSum.tomorrow : (forecastList[0]?.dueCount || 0);
  const dueNext3 = fSum ? fSum.next3Days : forecastList.slice(0, 3).reduce((acc, f) => acc + (f.dueCount || 0), 0);
  const dueNext7 = fSum ? fSum.next7Days : forecastList.slice(0, 7).reduce((acc, f) => acc + (f.dueCount || 0), 0);
  const overdueCnt = fSum?.overdueCount || 0;

  const forecastCard = el('div', { className: 'gemini-card' },
    geminiSectionHead(
      'پیش‌بینی موعد مرورهای آینده',
      'calendar',
      'tone-blue',
      overdueCnt > 0
        ? el('span', { className: 'status-pill tone-amber' }, `شامل ${formatFaNumber(overdueCnt)} معوقه`)
        : null
    ),
    el('div', { className: 'forecast-3col' },
      el('div', { className: 'forecast-box' },
        el('span', { className: 'muted', style: { fontSize: '0.78rem', fontWeight: 700 } }, 'فردا'),
        el('span', { className: 'forecast-num', style: { color: 'var(--primary)' } }, formatFaNumber(dueTomorrow)),
        el('span', { className: 'muted', style: { fontSize: '0.72rem' } }, 'کلمه سررسید')
      ),
      el('div', { className: 'forecast-box' },
        el('span', { className: 'muted', style: { fontSize: '0.78rem', fontWeight: 700 } }, '۳ روز آینده'),
        el('span', { className: 'forecast-num', style: { color: 'var(--purple)' } }, formatFaNumber(dueNext3)),
        el('span', { className: 'muted', style: { fontSize: '0.72rem' } }, 'کلمه سررسید')
      ),
      el('div', { className: 'forecast-box' },
        el('span', { className: 'muted', style: { fontSize: '0.78rem', fontWeight: 700 } }, '۷ روز آینده'),
        el('span', { className: 'forecast-num', style: { color: 'var(--warning)' } }, formatFaNumber(dueNext7)),
        el('span', { className: 'muted', style: { fontSize: '0.72rem' } }, 'کلمه سررسید')
      )
    )
  );

  // 6. Leitner Stages & Difficulty Profile (Color-Coded Bars)
  const stageTotal = Math.max(1, Object.values(stCounts).reduce((a, b) => a + b, 0));
  const diffTotal = Math.max(1, Object.values(diffCounts).reduce((a, b) => a + b, 0));

  const stagesAndDiffGrid = el('div', { className: 'grid-2' },
    el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
      geminiSectionHead('مراحل یادگیری (لایتنر)', 'gradCap', 'tone-blue'),
      ...['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'].map((stKey) => {
        const meta = STAGE_META[stKey];
        const cnt = stCounts[stKey] || 0;
        const pct = Math.round((cnt / stageTotal) * 100);
        return el('div', { className: 'stack', style: { gap: '5px' } },
          el('div', { className: 'row-between', style: { fontSize: '0.85rem' } },
            el('div', { className: 'row', style: { gap: '6px' } },
              el('span', { className: `ui-icon`, style: { color: `var(--tile-${meta.tone.replace('tone-', '')}-fg)` } }, svgIcon(meta.icon, 16)),
              el('strong', {}, meta.label)
            ),
            el('span', { className: 'muted', style: { fontWeight: 700 } }, `${formatFaNumber(cnt)} (${formatFaNumber(pct)}٪)`)
          ),
          el('div', { className: 'progress-track' },
            el('div', { className: `progress-fill ${meta.fill}`, style: { width: `${pct}%` } })
          )
        );
      })
    ),
    el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
      geminiSectionHead('پروفایل سختی', 'sliders', 'tone-amber'),
      ...['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'].map((dKey) => {
        const meta = DIFF_META_MAP[dKey];
        const cnt = diffCounts[dKey] || 0;
        const pct = Math.round((cnt / diffTotal) * 100);
        return el('div', { className: 'stack', style: { gap: '5px' } },
          el('div', { className: 'row-between', style: { fontSize: '0.85rem' } },
            el('div', { className: 'row', style: { gap: '6px' } },
              el('span', { className: 'ui-icon', style: { color: `var(--tile-${meta.tone.replace('tone-', '')}-fg)` } }, svgIcon(meta.icon, 16)),
              el('strong', {}, meta.label)
            ),
            el('span', { className: 'muted', style: { fontWeight: 700 } }, `${formatFaNumber(cnt)} (${formatFaNumber(pct)}٪)`)
          ),
          el('div', { className: 'progress-track' },
            el('div', { className: `progress-fill ${meta.fill}`, style: { width: `${pct}%` } })
          )
        );
      })
    )
  );

  // 7. Study Habits (Golden Hours) & Category Mastery
  const hourBuckets = stats.studyHourBuckets || [];
  const peakBucket = hourBuckets.find((b) => b.isPeak) || null;
  const topCategories = stats.categoryMastery || [];

  const habitsAndCategoriesGrid = el('div', { className: 'grid-2' },
    el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
      geminiSectionHead('عادات مطالعه و ساعات طلایی', 'clock', 'tone-amber'),
      peakBucket
        ? el('div', { className: 'status-pill tone-amber', style: { width: '100%', justifyContent: 'center', padding: '8px 12px', borderRadius: '14px' } },
            svgIcon('sparkles', 16),
            `بهترین زمان مطالعه شما: ${peakBucket.label}`
          )
        : null,
      ...hourBuckets.map((b) =>
        el('div', { className: 'stack', style: { gap: '5px' } },
          el('div', { className: 'row-between', style: { fontSize: '0.83rem' } },
            el('strong', {}, b.label),
            el('span', { style: { fontWeight: 800, color: b.accuracy >= 80 ? 'var(--success)' : 'var(--warning)' } },
              `${formatFaNumber(b.count)} مرور • ${formatFaNumber(b.accuracy)}٪`
            )
          ),
          el('div', { className: 'progress-track' },
            el('div', { className: `progress-fill ${b.isPeak ? 'fill-amber' : 'fill-blue'}`, style: { width: `${b.accuracy}%` } })
          )
        )
      )
    ),
    el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
      geminiSectionHead('میزان تسلط به تفکیک موضوعات', 'category', 'tone-purple'),
      topCategories.length === 0
        ? el('p', { className: 'muted', style: { margin: 0 } }, 'هنوز دسته‌بندی تمرین‌شده‌ای ثبت نشده است.')
        : el('div', { className: 'stack', style: { gap: '10px' } },
            ...topCategories.map((cat) => {
              const masteryPct = cat.learnedPct ?? 0;
              const fillCls = masteryPct >= 75 ? 'fill-green' : masteryPct >= 40 ? 'fill-blue' : 'fill-amber';
              return el('div', { className: 'stack', style: { gap: '4px' } },
                el('div', { className: 'row-between', style: { fontSize: '0.83rem' } },
                  el('strong', {}, cat.name),
                  el('span', { className: 'muted', style: { fontWeight: 700 } },
                    `${formatFaNumber(cat.learned)} یادگرفته از ${formatFaNumber(cat.total)} (${formatFaNumber(masteryPct)}٪)`
                  )
                ),
                el('div', { className: 'progress-track' },
                  el('div', { className: `progress-fill ${fillCls}`, style: { width: `${masteryPct}%` } })
                )
              );
            })
          )
    )
  );

  // 8. Accuracy Breakdown Card (دقت مرور: امروز / این هفته / این ماه / مجموع کل)
  const accuracyCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
    geminiSectionHead('دقت مرور', 'checkCircle', 'tone-green'),
    ...[
      { title: 'امروز', data: accBrk.today, fill: 'fill-blue' },
      { title: 'این هفته', data: accBrk.week, fill: 'fill-teal' },
      { title: 'این ماه', data: accBrk.month, fill: 'fill-purple' },
      { title: 'مجموع کل', data: accBrk.allTime, fill: 'fill-green' },
    ].map((row) =>
      el('div', { className: 'stack', style: { gap: '4px' } },
        el('div', { className: 'row-between', style: { fontSize: '0.84rem' } },
          el('strong', {}, row.title),
          el('span', { className: 'muted', style: { fontWeight: 700 } },
            `${formatFaNumber(row.data.accuracy)}٪ (${formatFaNumber(row.data.correct)} از ${formatFaNumber(row.data.total)})`
          )
        ),
        el('div', { className: 'progress-track' },
          el('div', { className: `progress-fill ${row.fill}`, style: { width: `${row.data.accuracy}%` } })
        )
      )
    )
  );

  // 9. Tiered Achievements (دستاوردهای زنجیره‌ای)
  const unlockedCount = (state.achievements || []).filter((a) => Boolean(a.unlockedAt)).length;
  const totalAchSlots = Math.max(20, groups.length * 4);
  const overallAchPct = Math.round((unlockedCount / totalAchSlots) * 100);

  const achSummaryCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
    geminiSectionHead(
      'دستاوردهای زنجیره‌ای',
      'trophy',
      'tone-amber',
      el('span', { className: 'status-pill tone-amber' },
        `${formatFaNumber(overallAchPct)}٪ — ${formatFaNumber(unlockedCount)} از ${formatFaNumber(totalAchSlots)}`
      )
    ),
    el('div', { className: 'progress-track' },
      el('div', { className: 'progress-fill fill-gold', style: { width: `${overallAchPct}%` } })
    )
  );

  const achCardsGrid = el('div', { className: 'grid-2' },
    ...groups.map((g) => {
      const pct = Math.min(100, Math.round((g.currentProgress / Math.max(1, g.targetThreshold)) * 100));
      const tierKey = g.currentTier;
      const tierMeta = tierKey ? TIER_META[tierKey] : null;
      const tierColor = tierMeta?.color || 'var(--text-muted)';
      const tierBadge = tierMeta
        ? el('span', {
            className: 'status-pill',
            style: { background: tierColor, color: '#FFFFFF', borderColor: tierColor },
          }, `${tierMeta.titleFa} (سطح ${formatFaNumber(TIER_LEVEL_NUM[tierKey] || 1)})`)
        : el('span', { className: 'status-pill tone-blue' }, 'در مسیر برنز');

      const fillCls = tierKey ? (TIER_FILL_CLS[tierKey] || 'fill-blue') : 'fill-blue';
      const catIcon = ACH_CAT_ICON[g.category] || 'trophy';

      return el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
        el('div', { className: 'row-between' },
          el('div', { className: 'section-head-main' },
            el('span', {
              className: 'section-icon-circle',
              style: {
                background: tierKey ? `${tierColor}22` : 'var(--tile-blue-bg)',
                borderColor: tierKey ? `${tierColor}55` : 'var(--tile-blue-bd)',
                color: tierKey ? tierColor : 'var(--tile-blue-fg)',
              },
            }, svgIcon(catIcon, 20)),
            el('div', {},
              el('strong', { style: { display: 'block', fontSize: '0.94rem' } }, g.displayAchievement.titleFa),
              el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, g.displayAchievement.descFa)
            )
          ),
          tierBadge
        ),
        el('div', { className: 'progress-track' },
          el('div', { className: `progress-fill ${fillCls}`, style: { width: `${pct}%` } })
        ),
        el('div', { className: 'row-between muted', style: { fontSize: '0.78rem', fontWeight: 700 } },
          el('span', {}, `${formatFaNumber(g.currentProgress)} / ${formatFaNumber(g.targetThreshold)}`),
          el('span', {}, g.isMaxLevel ? 'حداکثر سطح' : `${formatFaNumber(pct)}٪`)
        )
      );
    })
  );

  return el('div', { className: 'stack', style: { gap: '14px' } },
    screenHeader,
    streakStrip,
    topSummaryCard,
    retentionCard,
    chartCard,
    forecastCard,
    stagesAndDiffGrid,
    habitsAndCategoriesGrid,
    accuracyCard,
    achSummaryCard,
    achCardsGrid
  );
}

// =============================================================================
// 5. Settings, Backup/Restore & Devices View (Android GeminiTheme Parity)
// =============================================================================

const THEME_PALETTES = [
  { id: 'gemini', label: 'Gemini', color: '#1A73E8' },
  { id: 'ocean', label: 'Ocean', color: '#0284C7' },
  { id: 'emerald', label: 'Emerald', color: '#059669' },
  { id: 'sunset', label: 'Sunset', color: '#EA580C' },
  { id: 'royal', label: 'Royal', color: '#7C3AED' },
];

export function renderSettingsView(ctx) {
  const { state, actions } = ctx;
  const s = state.settings;
  const isCurrentlyDark = document.documentElement.dataset.theme === 'dark';

  const screenHeader = el('div', { className: 'screen-head' },
    el('div', { className: 'screen-head-right' },
      el('button', {
        type: 'button',
        className: 'circle-icon-btn mobile-only',
        'aria-label': 'بازگشت به خانه',
        onClick: () => actions.navigate('home'),
      }, svgIcon('arrowRight', 22)),
      el('div', {},
        el('h2', { className: 'screen-head-title' }, 'تنظیمات')
      )
    ),
    state.user?.role === 'admin'
      ? el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm mobile-only',
          onClick: () => actions.navigate('admin'),
        }, svgIcon('shield', 16), 'پنل مدیریت')
      : null
  );

  // Card 1: Cloud Account & Sync (حساب کاربری و همگام‌سازی ابری)
  const avatarChar = (state.user?.displayName || state.user?.username || 'Y').trim().charAt(0).toUpperCase();
  const accountSyncCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead(
      'حساب کاربری و همگام‌سازی ابری',
      'cloudCheck',
      'tone-green',
      el('span', { className: 'status-pill tone-green' },
        state.pendingOpsCount > 0 ? `${formatFaNumber(state.pendingOpsCount)} در صف` : 'همگام'
      )
    ),
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '10px' } },
      el('div', { className: 'section-head-main' },
        el('div', { className: 'account-avatar', 'aria-hidden': 'true' }, avatarChar),
        el('div', {},
          el('strong', { style: { display: 'block', fontSize: '0.96rem' } }, state.user?.displayName || state.user?.username || 'کاربر یادین'),
          el('div', { className: 'muted', style: { fontSize: '0.8rem' } },
            `${state.user?.email || state.user?.username || ''} • نسخه بانک: ${formatFaNumber(state.globalRevision)}`
          )
        )
      )
    ),
    el('button', {
      type: 'button',
      className: 'review-start-cta',
      style: { minHeight: '46px', fontSize: '0.92rem' },
      disabled: state.syncing,
      onClick: () => actions.syncNow(),
    }, svgIcon('sync', 18), state.syncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی الان'),
    el('div', { className: 'seg-row-2' },
      el('button', {
        type: 'button',
        className: 'btn btn-outline-danger btn-sm',
        style: { borderRadius: '14px', minHeight: '42px' },
        onClick: () => actions.logout(),
      }, svgIcon('logout', 16), 'خروج از حساب'),
      el('button', {
        type: 'button',
        className: 'btn btn-danger btn-sm',
        style: { borderRadius: '14px', minHeight: '42px' },
        onClick: () => actions.logoutAll(),
      }, 'خروج از همه دستگاه‌ها')
    )
  );

  // Card 2: Appearance & Theme Palette (ظاهر و پوسته برنامه)
  const themeCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead(
      'ظاهر و پوسته برنامه',
      'palette',
      'tone-blue',
      el('button', {
        type: 'button',
        className: 'circle-icon-btn',
        title: isCurrentlyDark ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک',
        'aria-label': isCurrentlyDark ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک',
        onClick: () => actions.updateSettingPatch({
          themeMode: isCurrentlyDark ? 'LIGHT' : 'DARK',
        }, { silent: true }),
      }, svgIcon(isCurrentlyDark ? 'sun' : 'moon', 20))
    ),
    el('div', { className: 'theme-pill-grid' },
      ...THEME_PALETTES.map((p) => {
        const active = (s.themeId || 'gemini') === p.id;
        return el('button', {
          type: 'button',
          className: `theme-chip-btn ${active ? 'active' : ''}`,
          onClick: () => actions.updateSettingPatch({ themeId: p.id }, { silent: true }),
        },
          el('span', { className: 'swatch-dot', style: { background: p.color } }),
          el('span', {}, p.label)
        );
      })
    ),
    el('div', { className: 'seg-row-3' },
      ...[
        { id: 'SYSTEM', label: 'هماهنگ با سیستم' },
        { id: 'LIGHT', label: 'روشن' },
        { id: 'DARK', label: 'تاریک' },
      ].map((m) =>
        el('button', {
          type: 'button',
          className: `seg-btn ${s.themeMode === m.id ? 'active' : ''}`,
          style: { minHeight: '40px', fontSize: '0.82rem' },
          onClick: () => actions.updateSettingPatch({ themeMode: m.id }, { silent: true }),
        }, m.label)
      )
    )
  );

  // Card 3: Difficulty Threshold 1..5 (آستانه پاسخ‌های متوالی تغییر سطح سختی)
  const thresholdCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
    geminiSectionHead(
      'آستانه پاسخ‌های متوالی تغییر سطح سختی',
      'sliders',
      'tone-amber',
      null,
      'تعداد پاسخ‌های درست یا غلط متوالی برای تغییر خودکار سطح سختی واژه'
    ),
    el('div', { className: 'seg-row-5' },
      ...[1, 2, 3, 4, 5].map((n) =>
        el('button', {
          type: 'button',
          className: `seg-btn ${Number(s.difficultyThreshold ?? 2) === n ? 'active-amber' : ''}`,
          onClick: () => actions.updateSettingPatch({ difficultyThreshold: n }, { silent: true }),
        }, formatFaNumber(n))
      )
    )
  );

  // Card 4: Review Scheduling Algorithm (الگوریتم زمان‌بندی مرور)
  const curAlgo = (s.reviewAlgorithm || 'FSRS').toUpperCase();
  const curRetPct = Math.round((Number(s.desiredRetention || 0.90)) * 100);
  const algoCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead('الگوریتم زمان‌بندی مرور', 'cpu', 'tone-blue'),
    el('div', { className: 'seg-row-3' },
      ...[
        { id: 'YADIN', title: 'یادین', sub: 'لایتنر کلاسیک' },
        { id: 'SM2', title: 'SM-2', sub: 'سوپرممو' },
        { id: 'FSRS', title: 'FSRS', sub: 'هوشمند مدرن' },
      ].map((al) =>
        el('button', {
          type: 'button',
          className: `seg-btn ${curAlgo === al.id ? 'active-purple' : ''}`,
          style: { minHeight: '58px' },
          onClick: () => actions.updateSettingPatch({ reviewAlgorithm: al.id }, { silent: true }),
        },
          el('span', {}, al.title),
          el('span', { className: 'seg-btn-sub' }, al.sub)
        )
      )
    ),
    curAlgo === 'FSRS'
      ? el('div', { className: 'stack', style: { gap: '6px' } },
          el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } },
            `نرخ ماندگاری هدف FSRS (${formatFaNumber(curRetPct)}٪)`
          ),
          el('div', { className: 'seg-row-3' },
            ...[
              { val: 0.85, label: '۸۵٪', sub: 'مرور کمتر' },
              { val: 0.90, label: '۹۰٪', sub: 'متعادل' },
              { val: 0.95, label: '۹۵٪', sub: 'حداکثری' },
            ].map((r) =>
              el('button', {
                type: 'button',
                className: `seg-btn ${curRetPct === Math.round(r.val * 100) ? 'active' : ''}`,
                onClick: () => actions.updateSettingPatch({ desiredRetention: r.val }, { silent: true }),
              },
                el('span', {}, r.label),
                el('span', { className: 'seg-btn-sub' }, r.sub)
              )
            )
          )
        )
      : null
  );

  // Card 5: Default Study Direction (جهت پیش‌فرض مطالعه کارت‌ها)
  const dirCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
    geminiSectionHead('جهت پیش‌فرض مطالعه کارت‌ها', 'translate', 'tone-blue'),
    el('div', { className: 'seg-row-2' },
      el('button', {
        type: 'button',
        className: `seg-btn ${s.defaultDirection === 'NORMAL' ? 'active' : ''}`,
        style: { minHeight: '56px' },
        onClick: () => actions.updateSettingPatch({ defaultDirection: 'NORMAL' }, { silent: true }),
      },
        el('span', {}, '🇪🇸 اسپانیایی ← 🇮🇷 فارسی'),
        el('span', { className: 'seg-btn-sub' }, 'حالت عادی')
      ),
      el('button', {
        type: 'button',
        className: `seg-btn ${s.defaultDirection === 'REVERSE' ? 'active' : ''}`,
        style: { minHeight: '56px' },
        onClick: () => actions.updateSettingPatch({ defaultDirection: 'REVERSE' }, { silent: true }),
      },
        el('span', {}, '🇮🇷 فارسی ← 🇪🇸 اسپانیایی'),
        el('span', { className: 'seg-btn-sub' }, 'حالت معکوس')
      )
    )
  );

  // Card 6: TTS Settings (تنظیمات تلفظ صوتی)
  const curRate = Number(s.ttsSpeechRate ?? 1.0);
  const ttsCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead(
      'تنظیمات تلفظ صوتی (TTS)',
      'volume',
      'tone-blue',
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        style: { borderRadius: '999px' },
        onClick: () => speakSpanish('Hola, bienvenido a Yadin', s),
      }, svgIcon('volume', 16), 'تست تلفظ')
    ),
    el('div', { className: 'grid-2' },
      el('button', {
        type: 'button',
        className: `toggle-pill-btn ${s.ttsEnabled !== false ? 'active' : ''}`,
        onClick: () => actions.updateSettingPatch({ ttsEnabled: !(s.ttsEnabled !== false) }, { silent: true }),
      },
        el('span', {}, 'فعال‌سازی دکمه تلفظ صوتی'),
        el('span', { className: 'toggle-switch', 'aria-hidden': 'true' })
      ),
      el('button', {
        type: 'button',
        className: `toggle-pill-btn ${Boolean(s.ttsAutoPlay) ? 'active' : ''}`,
        onClick: () => actions.updateSettingPatch({ ttsAutoPlay: !Boolean(s.ttsAutoPlay) }, { silent: true }),
      },
        el('span', {}, 'پخش خودکار تلفظ در شروع کارت'),
        el('span', { className: 'toggle-switch', 'aria-hidden': 'true' })
      )
    ),
    el('div', { className: 'stack', style: { gap: '6px' } },
      el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } }, 'سرعت تلفظ اسپانیایی'),
      el('div', { className: 'seg-row-4' },
        ...[0.75, 0.9, 1.0, 1.25].map((rt) =>
          el('button', {
            type: 'button',
            className: `seg-btn es-text ${Math.abs(curRate - rt) < 0.02 ? 'active' : ''}`,
            onClick: () => actions.updateSettingPatch({ ttsSpeechRate: rt }, { silent: true }),
          }, `${rt}x`)
        )
      )
    )
  );

  // Card 7: Review & Quiz Preferences (ترجیحات مرور و آزمون)
  const prefsCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead('ترجیحات مرور و آزمون', 'quiz', 'tone-purple'),
    el('button', {
      type: 'button',
      className: `toggle-pill-btn ${Boolean(s.showCategoryInReview) ? 'active' : ''}`,
      onClick: () => actions.updateSettingPatch({ showCategoryInReview: !Boolean(s.showCategoryInReview) }, { silent: true }),
    },
      el('span', {}, 'نمایش دسته‌بندی روی کارت مرور و آزمون'),
      el('span', { className: 'toggle-switch', 'aria-hidden': 'true' })
    ),
    el('div', { className: 'stack', style: { gap: '6px' } },
      el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } }, 'حالت پیش‌فرض تمرین'),
      el('div', { className: 'mode-pair' },
        el('button', {
          type: 'button',
          className: `mode-btn ${s.defaultMode === 'FLASHCARD' ? 'active' : ''}`,
          onClick: () => actions.updateSettingPatch({ defaultMode: 'FLASHCARD' }, { silent: true }),
        }, svgIcon('cards', 17), 'فلش‌کارت تعاملی'),
        el('button', {
          type: 'button',
          className: `mode-btn ${s.defaultMode === 'QUIZ' ? 'active' : ''}`,
          onClick: () => actions.updateSettingPatch({ defaultMode: 'QUIZ' }, { silent: true }),
        }, svgIcon('quiz', 17), 'آزمون ۴ گزینه‌ای')
      )
    ),
    el('div', { className: 'stack', style: { gap: '6px' } },
      el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } }, 'سطح پیش‌فرض آزمون ۴ گزینه‌ای'),
      el('div', { className: 'seg-row-3' },
        ...[
          { id: 'BEGINNER', label: 'مبتدی' },
          { id: 'NORMAL', label: 'نرمال' },
          { id: 'PROFESSIONAL', label: 'حرفه‌ای' },
        ].map((ql) =>
          el('button', {
            type: 'button',
            className: `seg-btn ${s.defaultQuizLevel === ql.id ? 'active-purple' : ''}`,
            onClick: () => actions.updateSettingPatch({ defaultQuizLevel: ql.id }, { silent: true }),
          }, ql.label)
        )
      )
    ),
    el('div', { className: 'stack', style: { gap: '6px' } },
      el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } }, 'رفتن خودکار به سؤال بعدی آزمون'),
      el('div', { className: 'seg-row-5' },
        ...[
          { val: 0, label: 'خاموش' },
          { val: 1, label: '۱ ثانیه' },
          { val: 2, label: '۲ ثانیه' },
          { val: 3, label: '۳ ثانیه' },
          { val: 5, label: '۵ ثانیه' },
        ].map((aa) =>
          el('button', {
            type: 'button',
            className: `seg-btn ${Number(s.quizAutoAdvanceSeconds ?? 5) === aa.val ? 'active' : ''}`,
            style: { fontSize: '0.76rem' },
            onClick: () => actions.updateSettingPatch({ quizAutoAdvanceSeconds: aa.val }, { silent: true }),
          }, aa.label)
        )
      )
    ),
    el('div', { className: 'stack', style: { gap: '6px' } },
      el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } }, `هدف مرور روزانه (${formatFaNumber(s.dailyGoal ?? 20)} واژه)`),
      el('div', { className: 'seg-row-5' },
        ...[10, 20, 30, 50, 100].map((g) =>
          el('button', {
            type: 'button',
            className: `seg-btn ${Number(s.dailyGoal ?? 20) === g ? 'active' : ''}`,
            onClick: () => actions.updateSettingPatch({ dailyGoal: g }, { silent: true }),
          }, formatFaNumber(g))
        )
      )
    )
  );

  // Card 8: Backup & Restore (پشتیبان‌گیری و بازیابی اطلاعات)
  const fileInput = el('input', {
    type: 'file',
    accept: '.json,application/json',
    style: { display: 'none' },
    onChange: (e) => {
      const file = e.target.files?.[0];
      if (file) {
        actions.importFullJsonBackup(file);
        e.target.value = '';
      }
    },
  });

  const backupCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead(
      'پشتیبان‌گیری و بازیابی اطلاعات',
      'cloud',
      'tone-blue',
      el('span', { className: 'status-pill tone-green' }, 'سازگار با اندروید')
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.82rem' } },
      'پشتیبان JSON شامل تمام واژگان شخصی، پیشرفت لایتنر/FSRS، تاریخچه و تنظیمات است و با نسخه اندروید کاملاً سازگار است.'
    ),
    fileInput,
    el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
      el('button', {
        type: 'button',
        className: 'btn btn-primary btn-sm',
        style: { borderRadius: '14px', minHeight: '42px' },
        onClick: () => actions.exportFullJsonBackup(),
      }, svgIcon('download', 17), 'دانلود پشتیبان (JSON)'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        style: { borderRadius: '14px', minHeight: '42px' },
        onClick: () => fileInput.click(),
      }, svgIcon('upload', 17), 'بازیابی از فایل (JSON)'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        style: { borderRadius: '14px', minHeight: '42px' },
        onClick: () => actions.exportVocabularyCsv(),
      }, svgIcon('table', 17), 'خروجی اکسل (CSV)')
    )
  );

  // Card 9: Connected Devices (دستگاه‌های متصل به حساب شما)
  const devicesCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
    geminiSectionHead(
      'دستگاه‌های متصل به حساب شما',
      'devices',
      'tone-blue',
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.loadDevices() }, 'بروزرسانی')
    ),
    (state.devices || []).length === 0
      ? el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem' } }, 'دستگاهی بارگذاری نشده است.')
      : el('div', { className: 'stack', style: { gap: '8px' } },
          ...state.devices.map((dev) =>
            el('div', { className: 'row-between', style: { padding: '8px 0', borderBottom: '1px solid var(--outline)' } },
              el('div', {},
                el('strong', {}, dev.deviceName || 'دستگاه بدون نام'),
                el('div', { className: 'muted', style: { fontSize: '0.78rem' } },
                  `پلتفرم: ${dev.platform || 'نامشخص'} • آخرین فعالیت: ${dev.lastSeenAt || '—'}`
                )
              ),
              dev.id === state.currentDeviceId
                ? el('span', { className: 'status-pill tone-green' }, 'این دستگاه')
                : el('button', {
                    type: 'button',
                    className: 'btn btn-outline-danger btn-sm',
                    onClick: () => actions.revokeDevice(dev.id),
                  }, 'لغو دسترسی')
            )
          )
        )
  );

  // Card 10: Android Native App Status & Download (اپلیکیشن اندروید)
  const appMeta = state.androidAppVersion || {};
  const androidStatus = getAndroidInstalledStatus();
  const currentVerCode = Number(appMeta.versionCode || 127);
  const currentVerName = appMeta.versionName || '2.5.5';
  const isInstalledOnDevice = Boolean(androidStatus.isInstalled || (androidStatus.handledVersionCode >= currentVerCode));

  const androidAppCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead(
      'اپلیکیشن اندروید یادین',
      'android',
      'tone-green',
      el('span', { className: `status-pill ${isInstalledOnDevice ? 'tone-green' : 'tone-amber'}` },
        isInstalledOnDevice ? 'نصب‌شده' : 'آماده نصب'
      )
    ),
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('div', {},
        el('strong', { style: { display: 'block', fontSize: '0.92rem' } }, `نسخه ${currentVerName} (ساخت ${formatFaNumber(currentVerCode)})`),
        el('span', { className: 'muted', style: { fontSize: '0.8rem' } },
          isInstalledOnDevice
            ? 'اپلیکیشن اندروید روی دستگاه شما ثبت شده و اعلان نصب در وب خاموش است.'
            : 'می‌توانید نسخه اندروید را نصب کنید یا وضعیت را به نصب‌شده تغییر دهید.'
        )
      ),
      el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        el('button', {
          type: 'button',
          className: `btn ${isInstalledOnDevice ? 'btn-secondary' : 'btn-primary'} btn-sm`,
          onClick: () => {
            if (isInstalledOnDevice) {
              setAndroidInstalledStatus(false);
              actions.showToast?.('اعلان نصب مجدداً فعال شد.', 'info');
            } else {
              setAndroidInstalledStatus(true, currentVerCode);
              actions.showToast?.(`نسخه ${currentVerName} به عنوان نصب‌شده ثبت شد.`, 'success');
            }
            actions.rerender();
          },
        }, isInstalledOnDevice ? 'تغییر به نصب‌نشده' : 'علامت‌گذاری به عنوان نصب‌شده ✓'),
        el('a', {
          href: appMeta.apkUrl || ANDROID_APK_URL,
          download: 'Yadin.apk',
          rel: 'noopener noreferrer',
          className: 'btn btn-secondary btn-sm',
        }, svgIcon('download', 16), 'دانلود مستقیم APK')
      )
    )
  );

  // Card 11: About & Help (درباره و راهنمای جامع یادین)
  const webGuideWrap = el('div', { className: 'stack', style: { display: 'none', gap: '10px', paddingTop: '6px' } },
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۱. شروع سریع در ۳ گام'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'در تنظیمات، جهت مطالعه (اسپانیایی ↔ فارسی) و موتور مرور (یادین، SM-2 یا FSRS) را انتخاب کنید؛ سپس از تب «مرور» حالت فلش‌کارت یا آزمون ۴ گزینه‌ای و سقف کلمات جلسه را مشخص کرده و تمرین را شروع کنید.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۲. تفاوت ۳ موتور تکرار فاصله‌دار (یادین، SM-2، FSRS)'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        '• یادین (لایتنر): ۴ مرحله ثابت (روزانه ۱ روز، هفتگی ۷ روز، ماهانه ۳۰ روز، یادگرفته)؛ با هر پاسخ غلط به روزانه بازمی‌گردد.\n• SM-2: زمان‌بندی پویا با ضریب آسانی (EF) اختصاصی و ۴ درجه کیفیت پاسخ.\n• FSRS مدرن: مدل سه‌مؤلفه‌ای حافظه (پایداری، دشواری و احتمال بازیابی) با نرخ ماندگاری قابل تنظیم (۸۵٪ تا ۹۵٪).'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۳. مخزن کلمات مهم (★) و روابط معنایی'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'واژگان دشوار یا کلیدی را با ستاره (★) به مخزن کلمات مهم اضافه کنید تا هر زمان خواستید بدون دستکاری فواصل SRS تمرین آزاد انجام دهید. در جزئیات هر واژه و پشت فلش‌کارت نیز پیوندهای هم‌خانواده، مشتقات و هم‌آیی‌ها نمایش داده می‌شوند.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۴. همگام‌سازی ابری و به‌روزرسانی خودکار اندروید (OTA)'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'پیشرفت شما در وب و اپلیکیشن اندروید به‌طور دوطرفه و ایمن همگام‌سازی می‌شود. همچنین اپلیکیشن اندروید نسخه‌های جدید قرارگرفته روی سرور را به‌طور خودکار شناسایی و با راستی‌آزمایی SHA-256 نصب می‌کند.'
      )
    )
  );
  let guideOpen = false;
  const toggleGuideBtn = el('button', {
    type: 'button',
    className: 'btn btn-secondary btn-sm',
    style: { borderRadius: '12px' },
    onClick: () => {
      guideOpen = !guideOpen;
      webGuideWrap.style.display = guideOpen ? 'flex' : 'none';
      toggleGuideBtn.textContent = guideOpen ? 'بستن راهنمای جامع' : 'مشاهده راهنمای جامع یادین';
    },
  }, 'مشاهده راهنمای جامع یادین');

  const aboutAndHelpCard = el('div', { className: 'gemini-card stack', style: { gap: '14px' } },
    geminiSectionHead(
      'درباره و راهنمای جامع یادین',
      'sparkles',
      'tone-purple',
      el('span', { className: 'status-pill tone-blue' }, `نسخه ${currentVerName}`)
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.86rem', lineHeight: '1.7' } },
      'یادین یک سامانه پیشرفته، جامع و مدرن برای یادگیری واژگان زبان اسپانیایی است که بر پایه سه موتور علمی تکرار فاصله‌دار (لایتنر یادین، SuperMemo 2 و FSRS مدرن)، بانک ۱۳,۳۰۷ واژه استاندارد، شبکه روابط معنایی و ریشه‌شناسی، و همگام‌سازی ابری دوطرفه بین اندروید و وب‌اپلیکیشن طراحی شده است.'
    ),
    el('div', { className: 'grid-2', style: { gap: '10px' } },
      el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
        el('strong', { style: { display: 'block', fontSize: '0.86rem', marginBottom: '4px' } }, '📚 بانک واژگان استاندارد'),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, '۱۳,۳۰۷ واژه کاربردی در ۲۴ دسته موضوعی به همراه تلفظ صوتی (TTS) و روابط معنایی.')
      ),
      el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
        el('strong', { style: { display: 'block', fontSize: '0.86rem', marginBottom: '4px' } }, '🧠 الگوریتم‌های سه‌گانه SRS'),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'امکان انتخاب آزاد میان لایتنر ۴ مرحله‌ای، SM-2 پویا، و FSRS با مدل پایداری حافظه (DSR).')
      ),
      el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
        el('strong', { style: { display: 'block', fontSize: '0.86rem', marginBottom: '4px' } }, '☁️ همگام‌سازی ابری دوطرفه'),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'پشتیبانی از چندین دستگاه، ذخیره امن ابری پیشرفت، و هماهنگی بلادرنگ وب با اندروید.')
      ),
      el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
        el('strong', { style: { display: 'block', fontSize: '0.86rem', marginBottom: '4px' } }, '⭐ مخزن کلمات مهم'),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'امکان نشان‌دار کردن واژگان کلیدی برای تمرین آزاد و بدون محدودیت زمانی.')
      )
    ),
    webGuideWrap,
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px', paddingTop: '4px' } },
      el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'توسعه‌داده‌شده توسط manidigit • yadin.manico.es'),
      el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        toggleGuideBtn,
        el('a', {
          href: 'https://github.com/manidigit/Yadin-Server',
          target: '_blank',
          rel: 'noopener noreferrer',
          className: 'btn btn-secondary btn-sm',
          style: { borderRadius: '12px' }
        }, svgIcon('sparkles', 15), 'گیت‌هاب پروژه')
      )
    )
  );

  return el('div', { className: 'stack', style: { gap: '14px' } },
    screenHeader,
    accountSyncCard,
    themeCard,
    thresholdCard,
    algoCard,
    dirCard,
    ttsCard,
    prefsCard,
    backupCard,
    devicesCard,
    androidAppCard,
    aboutAndHelpCard
  );
}

// =============================================================================
// 6. Modals (Word Detail & Add/Edit Personal Word)
// =============================================================================

function formatWebDueText(ls) {
  if (!ls) return 'آماده مرور (امروز)';
  const hasAlgoSchedule = Boolean(
    ls.nextReviewDay && ((ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0)
  );
  if (hasAlgoSchedule) return ls.nextReviewDay;
  if (ls.stage === 'LEARNED') return 'حافظه دائمی (مرور کامل)';
  if (ls.nextReviewDay) return ls.nextReviewDay;
  return 'سررسید امروز';
}

export function buildWordDetailModal(ctx, concept) {
  const { state, actions } = ctx;
  const { esRows, faRows, primaryEs } = extractConceptTexts(concept);
  const lsN = state.learningMap.get(`${concept.id}:NORMAL`);
  const lsR = state.learningMap.get(`${concept.id}:REVERSE`);
  const dsN = state.difficultyMap.get(`${concept.id}:NORMAL`);
  const dsR = state.difficultyMap.get(`${concept.id}:REVERSE`);
  const focusEntry = state.focusMap?.get(concept.id) || null;
  const isFocused = Boolean(focusEntry);
  const relations = state.relationsByConcept?.get(concept.id) || [];

  const focusNoteInput = el('input', {
    type: 'text',
    className: 'input',
    value: focusEntry?.note || '',
    placeholder: 'یادداشت تمرکز شخصی (اختیاری)...',
  });

  // Inline relation builder state & DOM nodes
  let selectedTarget = null;
  let relType = 'SYNONYM';
  let relBidirectional = true;
  let showAddRelation = false;

  const pickerResultsBox = el('div', { className: 'relation-picker-results' });
  const selectedTargetLabel = el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } }, 'هنوز واژه مقصدی انتخاب نشده است.');
  const bidirCheckbox = el('input', {
    type: 'checkbox',
    checked: relBidirectional,
    onChange: (e) => { relBidirectional = Boolean(e.target.checked); },
  });
  const relNoteInput = el('input', {
    type: 'text',
    className: 'input',
    placeholder: 'توضیح کوتاه ارتباط (اختیاری)...',
  });

  const refreshTargetPicker = (queryText) => {
    clear(pickerResultsBox);
    const q = String(queryText || '').trim().toLowerCase();
    if (!q) {
      pickerResultsBox.appendChild(
        el('div', { className: 'muted', style: { fontSize: '0.78rem', padding: '6px 8px' } }, 'برای یافتن واژه مقصد، بخشی از متن اسپانیایی یا فارسی را بنویسید.')
      );
      return;
    }
    const matches = [];
    for (const cand of state.allConcepts || []) {
      if (!cand || cand.active === false || cand.id === concept.id) continue;
      const { primaryEs: cEs, combinedFa: cFa } = extractConceptTexts(cand);
      if (
        String(cEs || '').toLowerCase().includes(q)
        || String(cFa || '').toLowerCase().includes(q)
      ) {
        matches.push({ concept: cand, es: cEs, fa: cFa });
        if (matches.length >= 12) break;
      }
    }
    if (matches.length === 0) {
      pickerResultsBox.appendChild(
        el('div', { className: 'muted', style: { fontSize: '0.78rem', padding: '6px 8px' } }, 'واژه‌ای یافت نشد.')
      );
      return;
    }
    for (const m of matches) {
      const isSelected = selectedTarget?.id === m.concept.id;
      pickerResultsBox.appendChild(
        el('button', {
          type: 'button',
          className: `relation-picker-item ${isSelected ? 'active' : ''}`,
          onClick: () => {
            selectedTarget = m.concept;
            selectedTargetLabel.textContent = `مقصد انتخاب‌شده: ${m.es} (${m.fa})`;
            refreshTargetPicker(queryText);
          },
        },
          el('span', { className: 'es-text', style: { fontWeight: 700 } }, m.es),
          el('span', { className: 'muted', style: { fontSize: '0.8rem' } }, m.fa)
        )
      );
    }
  };
  refreshTargetPicker('');

  const addRelFormWrap = el('div', { className: 'focus-pool-banner stack', style: { display: 'none', gap: '8px' } },
    el('div', { className: 'row-between' },
      el('strong', { style: { fontSize: '0.86rem' } }, 'اتصال جدید به واژه دیگر'),
      el('button', {
        type: 'button',
        className: 'btn btn-ghost btn-sm',
        onClick: () => { showAddRelation = false; addRelFormWrap.style.display = 'none'; },
      }, 'بستن')
    ),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', {}, 'نوع ارتباط'),
        el('select', {
          className: 'select',
          value: relType,
          onChange: (e) => {
            relType = e.target.value;
            relBidirectional = BIDIRECTIONAL_RELATION_TYPES.has(relType);
            bidirCheckbox.checked = relBidirectional;
          },
        },
          ...Object.entries(RELATION_TYPE_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: relType === k }, lbl)
          )
        )
      ),
      el('div', { className: 'field', style: { justifyContent: 'flex-end' } },
        el('label', { className: 'toggle-check-card' },
          bidirCheckbox,
          el('span', {}, 'ارتباط دوطرفه (متقابل)')
        )
      )
    ),
    el('input', {
      type: 'search',
      className: 'input',
      placeholder: 'جستجوی واژه مقصد (اسپانیایی یا فارسی)...',
      onInput: (e) => refreshTargetPicker(e.target.value),
    }),
    pickerResultsBox,
    selectedTargetLabel,
    relNoteInput,
    el('button', {
      type: 'button',
      className: 'btn btn-primary btn-sm',
      onClick: async () => {
        if (!selectedTarget) return;
        await actions.addPersonalRelation({
          sourceConceptId: concept.id,
          targetConceptId: selectedTarget.id,
          relationType: relType,
          isBidirectional: relBidirectional,
          note: relNoteInput.value,
        });
      },
    }, svgIcon('link', 15), 'ثبت ارتباط معنایی')
  );

  return el('div', { className: 'modal-card stack' },
    el('div', { className: 'row-between' },
      el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        el('span', { className: 'badge' }, concept.entryType || 'WORD'),
        concept.scope === 'personal'
          ? el('span', { className: 'badge badge-primary' }, 'واژه شخصی')
          : el('span', { className: 'badge badge-success' }, 'بانک عمومی')
      ),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
    ),
    el('div', { className: 'row-between', style: { gap: '10px' } },
      el('h2', { className: 'es-text', style: { margin: 0, fontSize: '1.6rem' } }, primaryEs),
      primaryEs ? el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: () => speakSpanish(primaryEs, state.settings),
      }, svgIcon('volume', 16), 'تلفظ') : null
    ),
    el('div', { className: 'translation-list' },
      ...faRows.map((row) =>
        el('div', { className: 'translation-item' },
          el('div', { className: 'translation-item-main' }, row.text),
          row.note ? el('div', { className: 'translation-item-note' }, row.note) : null
        )
      )
    ),
    esRows.length > 1
      ? el('div', { className: 'muted', style: { fontSize: '0.84rem' } },
          'صورت‌های دیگر: ',
          el('span', { className: 'es-text' }, esRows.slice(1).map((r) => r.text).join(' / '))
        )
      : null,
    el('div', { className: 'focus-pool-banner stack', style: { gap: '8px' } },
      el('div', { className: 'row-between' },
        el('div', { className: 'row', style: { gap: '6px' } },
          svgIcon(isFocused ? 'star' : 'starOutline', 17),
          el('strong', { style: { fontSize: '0.86rem' } },
            isFocused ? 'این واژه در مخزن کلمات مهم است' : 'افزودن به مخزن کلمات مهم'
          )
        ),
        el('button', {
          type: 'button',
          className: `btn btn-sm ${isFocused ? 'btn-secondary' : 'btn-primary'}`,
          onClick: () => actions.toggleFocusConcept(concept.id),
        }, isFocused ? 'برداشتن تیک مهم' : 'تیک‌زدن مهم ★')
      ),
      el('div', { className: 'row', style: { gap: '8px' } },
        focusNoteInput,
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.saveFocusNote(concept.id, focusNoteInput.value),
        }, 'ذخیره یادداشت')
      )
    ),
    el('div', { className: 'stack', style: { gap: '8px' } },
      el('div', { className: 'row-between' },
        el('div', { className: 'row', style: { gap: '6px' } },
          svgIcon('link', 17),
          el('strong', { style: { fontSize: '0.9rem' } }, `واژگان مرتبط (${formatFaNumber(relations.length)})`)
        ),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => {
            showAddRelation = !showAddRelation;
            addRelFormWrap.style.display = showAddRelation ? 'flex' : 'none';
          },
        }, svgIcon('plus', 15), 'افزودن ارتباط')
      ),
      addRelFormWrap,
      relations.length > 0
        ? el('div', { className: 'relation-list' },
            ...relations.map((rel) => {
              const typeLabel = RELATION_TYPE_LABELS[rel.relationType] || rel.relationType;
              const dirLabel = rel.isBidirectional ? 'متقابل' : (rel.isIncoming ? 'ورودی' : 'خروجی');
              return el('div', { className: 'relation-row' },
                el('div', { className: 'relation-row-main' },
                  el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
                    el('span', { className: 'status-pill tone-purple' }, typeLabel),
                    el('span', { className: 'badge' },
                      rel.isBidirectional ? svgIcon('bidirectional', 12) : null,
                      dirLabel
                    ),
                    rel.source === 'USER' ? el('span', { className: 'status-pill tone-blue' }, 'شخصی') : null
                  ),
                  el('button', {
                    type: 'button',
                    className: 'relation-target-btn',
                    disabled: !rel.relatedConcept,
                    onClick: () => rel.relatedConcept && actions.openWordDetailModal(rel.relatedConcept),
                  },
                    el('span', { className: 'es-text', style: { fontWeight: 700 } }, rel.relatedEs || rel.relatedConceptId),
                    rel.relatedFa ? el('span', { className: 'muted', style: { fontSize: '0.8rem' } }, ` — ${rel.relatedFa}`) : null
                  ),
                  rel.note ? el('div', { className: 'muted', style: { fontSize: '0.76rem' } }, rel.note) : null
                ),
                el('div', { className: 'row', style: { gap: '4px', flexShrink: 0 } },
                  rel.relatedEs
                    ? el('button', {
                        type: 'button',
                        className: 'speak-icon-btn',
                        title: 'تلفظ',
                        'aria-label': 'تلفظ واژه مرتبط',
                        onClick: () => speakSpanish(rel.relatedEs, state.settings),
                      }, svgIcon('volume', 18))
                    : null,
                  rel.source === 'USER'
                    ? el('button', {
                        type: 'button',
                        className: 'btn btn-ghost btn-sm',
                        style: { color: 'var(--danger)' },
                        onClick: () => actions.deletePersonalRelation(rel.id),
                      }, 'حذف')
                    : null
                )
              );
            })
          )
        : el('div', { className: 'muted', style: { fontSize: '0.82rem' } },
            'هنوز ارتباط معنایی برای این واژه ثبت نشده است.'
          )
    ),
    el('div', { className: 'grid-2' },
      el('div', { className: 'stat-tile' },
        el('div', { className: 'stat-label' }, 'اسپانیایی ← فارسی'),
        el('strong', {}, STAGE_LABELS[lsN?.stage || 'DAILY']),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, `مرور بعدی: ${formatWebDueText(lsN)}`),
        el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, `دشواری: ${DIFF_LABELS[dsN?.currentDifficulty || concept.defaultDifficulty || 'EASY']}`)
      ),
      el('div', { className: 'stat-tile' },
        el('div', { className: 'stat-label' }, 'فارسی ← اسپانیایی'),
        el('strong', {}, STAGE_LABELS[lsR?.stage || 'DAILY']),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, `مرور بعدی: ${formatWebDueText(lsR)}`),
        el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, `دشواری: ${DIFF_LABELS[dsR?.currentDifficulty || concept.defaultDifficulty || 'EASY']}`)
      )
    ),
    concept.scope === 'personal'
      ? el('div', { className: 'row' },
          el('button', {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => actions.openPersonalWordModal(concept),
          }, 'ویرایش واژه'),
          el('button', {
            type: 'button',
            className: 'btn btn-danger',
            onClick: () => actions.deletePersonalWord(concept),
          }, 'حذف واژه')
        )
      : state.user?.role === 'admin'
        ? (() => {
            const draft = state.adminDraftsMap?.get(concept.id) || null;
            return el('div', { className: 'stack' },
              draft
                ? el('div', { className: 'alert-warning row-between' },
                    el('span', {},
                      draft.operation === 'delete'
                        ? 'این واژه در صف بایگانی نسخه بعدی قرار دارد (هنوز منتشر نشده است).'
                        : 'این واژه در صف ویرایش نسخه بعدی قرار دارد (هنوز برای کاربران منتشر نشده است).'
                    ),
                    el('button', {
                      type: 'button',
                      className: 'btn btn-ghost btn-sm',
                      onClick: () => actions.adminRemoveDraft(concept.id, true),
                    }, 'لغو پیش‌نویس')
                  )
                : null,
              el('div', { className: 'row' },
                el('button', {
                  type: 'button',
                  className: 'btn btn-primary',
                  onClick: () => actions.openGlobalWordModal(concept),
                }, draft?.operation === 'upsert' ? 'ادامه ویرایش پیش‌نویس' : 'ویرایش در بانک عمومی'),
                el('button', {
                  type: 'button',
                  className: 'btn btn-danger',
                  onClick: () => actions.adminStageGlobalDelete(concept),
                }, 'بایگانی از بانک عمومی')
              )
            );
          })()
        : null
  );
}

export function buildPersonalWordModal(ctx, editingConcept) {
  const { state, actions } = ctx;
  const isEdit = Boolean(editingConcept);
  const { primaryEs, faRows } = isEdit ? extractConceptTexts(editingConcept) : { primaryEs: '', faRows: [] };

  const form = el('form', {
    className: 'modal-card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const esText = String(fd.get('es') || '').trim();
      const faLines = String(fd.get('fa') || '').split('\n').map((s) => s.trim()).filter(Boolean);
      const note = String(fd.get('note') || '').trim() || null;
      const entryType = String(fd.get('entryType') || 'WORD');
      const grammarRole = editingConcept?.grammarRole || null;
      const isNegative = Boolean(editingConcept?.isNegative);
      const diff = String(fd.get('difficulty') || 'MEDIUM');
      const catId = String(fd.get('categoryId') || '') || null;
      if (!esText || faLines.length === 0) return;

      const contents = [
        { languageCode: 'es', contentType: 'term', text: esText, translationIndex: 0 },
        ...faLines.map((line, i) => ({
          languageCode: 'fa',
          contentType: 'translation',
          text: line,
          note: i === 0 ? note : null,
          translationIndex: i,
        })),
      ];

      await actions.savePersonalWord(editingConcept?.id || null, {
        entryType,
        grammarRole,
        isNegative,
        defaultDifficulty: diff,
        categoryId: catId,
        categoryIds: catId ? [catId] : [],
        contents,
      });
    },
  },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, isEdit ? 'ویرایش واژه شخصی' : 'افزودن واژه شخصی جدید'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'انصراف')
    ),
    el('div', { className: 'field' },
      el('label', { for: 'pw-es' }, 'عبارت اسپانیایی *'),
      el('input', { id: 'pw-es', name: 'es', className: 'input es-text', required: true, value: primaryEs, placeholder: 'مثلاً aprovechar' })
    ),
    el('div', { className: 'field' },
      el('label', { for: 'pw-fa' }, 'ترجمه‌های فارسی (هر ترجمه در یک خط) *'),
      el('textarea', {
        id: 'pw-fa',
        name: 'fa',
        className: 'textarea',
        required: true,
        value: faRows.map((r) => r.text).join('\n'),
        placeholder: 'بهره بردن\nغنمیت شمردن',
      })
    ),
    el('div', { className: 'field' },
      el('label', { for: 'pw-note' }, 'یادداشت یا مثال (اختیاری)'),
      el('input', { id: 'pw-note', name: 'note', className: 'input', value: faRows[0]?.note || '', placeholder: 'نکته گرامری یا مثال کاربردی' })
    ),
    el('div', { className: 'grid-3' },
      el('div', { className: 'field' },
        el('label', { for: 'pw-type' }, 'نوع مدخل'),
        el('select', { id: 'pw-type', name: 'entryType', className: 'select' },
          ...Object.entries(ENTRY_TYPE_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: (editingConcept?.entryType || 'WORD') === k }, lbl)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pw-diff' }, 'دشواری'),
        el('select', { id: 'pw-diff', name: 'difficulty', className: 'select' },
          ...Object.entries(DIFF_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: (editingConcept?.defaultDifficulty || 'MEDIUM') === k }, lbl)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pw-cat' }, 'دسته‌بندی'),
        el('select', { id: 'pw-cat', name: 'categoryId', className: 'select' },
          el('option', { value: '' }, 'بدون دسته‌بندی'),
          ...state.categories.map((c) =>
            el('option', { value: c.id, selected: editingConcept?.categoryId === c.id }, c.scope === 'personal' ? `${c.name} (شخصی)` : c.name)
          )
        )
      )
    ),
    el('button', { type: 'submit', className: 'btn btn-primary' }, isEdit ? 'ذخیره تغییرات' : 'ثبت واژه شخصی')
  );

  return form;
}

const ENTRY_TYPE_LABELS = {
  WORD: 'واژه (WORD)',
  PHRASE: 'عبارت (PHRASE)',
  SENTENCE: 'جمله (SENTENCE)',
  IDIOM: 'اصطلاح (IDIOM)',
  COLLOCATION: 'هم‌آیی (COLLOCATION)',
  STRUCTURE: 'ساختار (STRUCTURE)',
};

const DUPLICATE_POLICY_LABELS_GLOBAL = {
  MERGE: 'ادغام معانی جدید با واژه موجود در بانک عمومی / صف انتظار (پیش‌فرض)',
  SKIP: 'رد کردن واژگان موجود در بانک عمومی یا صف انتظار',
  SEPARATE: 'ثبت به‌عنوان مدخل عمومی جداگانه در صف انتظار',
};

const DUPLICATE_POLICY_LABELS_PERSONAL = {
  MERGE: 'ادغام معانی جدید با واژه شخصی موجود (پیش‌فرض)',
  SKIP: 'رد کردن واژگان موجود در کتابخانه',
  SEPARATE: 'ثبت به‌عنوان مدخل جداگانه',
};

/**
 * Batch Import Modal (Android VocabularyParser parity):
 * - For Admin users: defaults to staging entries into the server-side Pending Global Release Queue
 *   (`admin_vocabulary_drafts`) with an optional toggle to Personal Library.
 * - For non-admin users: saves entries to Personal Library.
 */
export function buildBatchImportModal(ctx, options = {}) {
  const { state, actions } = ctx;
  const isAdmin = state.user?.role === 'admin';
  const initialTarget = isAdmin
    ? (options?.defaultTarget === 'PERSONAL' ? 'PERSONAL' : 'GLOBAL_QUEUE')
    : 'PERSONAL';

  // Build quick lookup maps for existing concepts (personal vs global vs staged drafts)
  const personalKeys = new Set();
  const globalKeys = new Set();
  const stagedKeys = new Set();
  for (const c of state.allConcepts) {
    if (c?.active === false) continue;
    const { primaryEs } = extractConceptTexts(c);
    const key = canonicalKey(primaryEs);
    if (!key) continue;
    if (c.scope === 'personal') personalKeys.add(key);
    else globalKeys.add(key);
  }
  if (isAdmin && Array.isArray(state.adminDrafts)) {
    for (const d of state.adminDrafts) {
      if (d?.operation !== 'upsert' || !d.payload) continue;
      const { primaryEs } = extractConceptTexts(d.payload);
      const key = canonicalKey(primaryEs);
      if (key) stagedKeys.add(key);
    }
  }

  const titleEl = el('h3', { style: { margin: 0 } }, '');
  const hintEl = el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem', lineHeight: 1.65 } }, '');

  const targetSelect = isAdmin
    ? el('select', { id: 'bi-target', name: 'target', className: 'select' },
        el('option', { value: 'GLOBAL_QUEUE', selected: initialTarget === 'GLOBAL_QUEUE' }, 'صف انتظار انتشار بانک عمومی (پیش‌فرض مدیر)'),
        el('option', { value: 'PERSONAL', selected: initialTarget === 'PERSONAL' }, 'واژگان شخصی من')
      )
    : null;

  const getCurrentTarget = () => (isAdmin ? (targetSelect?.value || initialTarget) : 'PERSONAL');

  const textarea = el('textarea', {
    id: 'bi-lines',
    name: 'rawLines',
    className: 'textarea',
    style: { minHeight: '160px' },
    required: true,
    placeholder:
      'el desempleo\nبیکاری\nعدم اشتغال یا نداشتن کار\n\naprovechar - بهره بردن، غنیمت شمردن\nlograr: دست یافتن، موفق شدن',
  });

  const typeSelect = el('select', { id: 'bi-type', name: 'entryType', className: 'select' },
    el('option', { value: 'AUTO', selected: true }, 'تشخیص خودکار (مطابق اندروید)'),
    ...Object.entries(ENTRY_TYPE_LABELS).map(([k, lbl]) =>
      el('option', { value: k }, lbl)
    )
  );

  const catSelect = el('select', { id: 'bi-cat', name: 'categoryId', className: 'select' });
  const policySelect = el('select', { id: 'bi-policy', name: 'duplicatePolicy', className: 'select' });
  const previewContainer = el('div', { className: 'stack' });
  const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary' }, '');

  let isSubmitting = false;

  const syncTargetDependentControls = () => {
    const isGlobal = getCurrentTarget() === 'GLOBAL_QUEUE';
    titleEl.textContent = isGlobal
      ? 'ورود گروهی به صف انتظار انتشار عمومی 📋'
      : 'ورود گروهی واژگان شخصی 📋';
    hintEl.textContent = isGlobal
      ? 'واژگان واردشده با قواعد پارسر اندروید (چندخطی یا تک‌خطی) تحلیل و در «صف انتظار انتشار نسخه جدید بانک عمومی» ثبت می‌شوند تا پس از بازبینی توسط شما برای همه کاربران منتشر شوند.'
      : 'پشتیبانی کامل از قواعد نسخه اندروید: می‌توانید واژه‌ها را به صورت چندخطی (خط اول اسپانیایی و خطوط بعدی معانی فارسی با یک خط خالی بین بلوک‌ها) یا تک‌خطی با جداکننده‌های -، :، =، ->، Tab و یادداشت توضیحی وارد کنید.';

    // Refresh categories dropdown: global-only for GLOBAL_QUEUE, all for PERSONAL
    const prevCat = catSelect.value;
    clear(catSelect);
    catSelect.appendChild(el('option', { value: '' }, 'بدون دسته‌بندی'));
    const allowedCats = isGlobal
      ? state.categories.filter((c) => c.scope !== 'personal')
      : state.categories;
    for (const c of allowedCats) {
      catSelect.appendChild(
        el(
          'option',
          { value: c.id, selected: prevCat === c.id },
          c.scope === 'personal' ? `${c.name} (شخصی)` : c.name
        )
      );
    }

    // Refresh duplicate policy labels for the active target
    const prevPolicy = policySelect.value || 'MERGE';
    clear(policySelect);
    const labels = isGlobal ? DUPLICATE_POLICY_LABELS_GLOBAL : DUPLICATE_POLICY_LABELS_PERSONAL;
    for (const [k, lbl] of Object.entries(labels)) {
      policySelect.appendChild(
        el('option', { value: k, selected: prevPolicy === k }, lbl)
      );
    }
  };

  const getSubmitIdleLabel = (count = 0) => {
    const isGlobal = getCurrentTarget() === 'GLOBAL_QUEUE';
    if (count > 0) {
      return isGlobal
        ? `ارسال به صف انتظار انتشار (${formatFaNumber(count)} واژه) 📥`
        : `ثبت در واژگان شخصی (${formatFaNumber(count)} واژه) 📥`;
    }
    return isGlobal ? 'ارسال به صف انتظار انتشار 📥' : 'ثبت در واژگان شخصی 📥';
  };

  const updatePreview = () => {
    clear(previewContainer);
    const raw = textarea.value.trim();
    if (!raw) {
      if (!isSubmitting) submitBtn.textContent = getSubmitIdleLabel(0);
      return;
    }

    const parsed = parseVocabularyText(raw);
    const validEntries = parsed.entries.filter(
      (entry) => entry.sourceText && Array.isArray(entry.translations) && entry.translations.length > 0
    );
    const missingCount = parsed.entries.length - validEntries.length;
    const selectedType = typeSelect.value;
    const isGlobal = getCurrentTarget() === 'GLOBAL_QUEUE';

    let stagedDupCount = 0;
    let personalDupCount = 0;
    let globalDupCount = 0;
    for (const entry of validEntries) {
      const k = canonicalKey(entry.sourceText);
      if (isGlobal && stagedKeys.has(k)) stagedDupCount++;
      else if (!isGlobal && personalKeys.has(k)) personalDupCount++;
      else if (globalKeys.has(k)) globalDupCount++;
      else if (isGlobal && personalKeys.has(k)) personalDupCount++;
    }

    if (!isSubmitting) {
      submitBtn.textContent = getSubmitIdleLabel(validEntries.length);
    }

    // Summary row
    const summaryBadges = [
      el('span', { className: validEntries.length > 0 ? 'badge badge-success' : 'badge badge-danger' },
        `${formatFaNumber(validEntries.length)} واژه آماده ثبت`
      ),
    ];
    if (missingCount > 0) {
      summaryBadges.push(
        el('span', { className: 'badge badge-danger' }, `${formatFaNumber(missingCount)} بدون ترجمه`)
      );
    }
    if (stagedDupCount > 0) {
      summaryBadges.push(
        el('span', { className: 'badge badge-warning' }, `${formatFaNumber(stagedDupCount)} در صف انتظار`)
      );
    }
    if (globalDupCount > 0) {
      summaryBadges.push(
        el('span', { className: isGlobal ? 'badge badge-warning' : 'badge badge-primary' }, `${formatFaNumber(globalDupCount)} موجود در عمومی`)
      );
    }
    if (personalDupCount > 0 && !isGlobal) {
      summaryBadges.push(
        el('span', { className: 'badge badge-warning' }, `${formatFaNumber(personalDupCount)} موجود در شخصی`)
      );
    }
    if (parsed.warnings.length > 0) {
      summaryBadges.push(
        el('span', { className: 'badge badge-warning' }, `${formatFaNumber(parsed.warnings.length)} هشدار`)
      );
    }

    previewContainer.appendChild(
      el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '6px' } }, ...summaryBadges)
    );

    // Warnings list
    if (parsed.warnings.length > 0) {
      const shownWarnings = parsed.warnings.slice(0, 8);
      previewContainer.appendChild(
        el('div', { className: 'alert-warning stack', style: { gap: '4px', fontSize: '0.8rem' } },
          el('strong', {}, 'هشدارهای تحلیل متن:'),
          ...shownWarnings.map((w) =>
            el('div', {}, `خط ${formatFaNumber(w.lineNumber)}: ${w.message}`)
          ),
          parsed.warnings.length > shownWarnings.length
            ? el('div', { className: 'muted' }, `و ${formatFaNumber(parsed.warnings.length - shownWarnings.length)} هشدار دیگر...`)
            : null
        )
      );
    }

    // Extracted entries preview list
    if (parsed.entries.length > 0) {
      const shownEntries = parsed.entries.slice(0, 40);
      previewContainer.appendChild(
        el('div', {
          className: 'stack',
          style: { maxHeight: '220px', overflowY: 'auto', gap: '8px', padding: '2px' },
        },
          ...shownEntries.map((entry) => {
            const k = canonicalKey(entry.sourceText);
            const inStaged = isGlobal && stagedKeys.has(k);
            const inGlobal = !inStaged && globalKeys.has(k);
            const inPersonal = !isGlobal && personalKeys.has(k);
            const resolvedType = selectedType === 'AUTO' ? (entry.entryType || 'WORD') : selectedType;
            const hasTranslations = Array.isArray(entry.translations) && entry.translations.length > 0;

            return el('div', { className: 'stat-tile stack', style: { gap: '4px', textAlign: 'right' } },
              el('div', { className: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
                el('span', { className: 'es-text', style: { fontWeight: 700 } }, entry.sourceText),
                el('div', { className: 'row', style: { gap: '4px', flexWrap: 'wrap' } },
                  el('span', { className: 'badge badge-primary' }, resolvedType),
                  !hasTranslations ? el('span', { className: 'badge badge-danger' }, 'بدون ترجمه') : null,
                  inStaged ? el('span', { className: 'badge badge-warning' }, 'در صف انتظار') : null,
                  inGlobal ? el('span', { className: isGlobal ? 'badge badge-warning' : 'badge badge-primary' }, 'موجود در عمومی') : null,
                  inPersonal ? el('span', { className: 'badge badge-warning' }, 'موجود در شخصی') : null
                )
              ),
              hasTranslations
                ? el('div', { style: { fontSize: '0.84rem', lineHeight: 1.6 } },
                    entry.translations.join('  •  ')
                  )
                : el('div', { className: 'muted', style: { fontSize: '0.8rem' } }, 'ترجمه فارسی ندارد و ثبت نخواهد شد.'),
              entry.note
                ? el('div', { className: 'muted', style: { fontSize: '0.78rem' } }, `یادداشت: ${entry.note}`)
                : null
            );
          }),
          parsed.entries.length > shownEntries.length
            ? el('div', { className: 'muted', style: { fontSize: '0.8rem', textAlign: 'center' } },
                `نمایش ${formatFaNumber(shownEntries.length)} مورد اول از ${formatFaNumber(parsed.entries.length)} مدخل شناسایی‌شده`
              )
            : null
        )
      );
    }
  };

  syncTargetDependentControls();
  submitBtn.textContent = getSubmitIdleLabel(0);

  let previewTimer = null;
  const schedulePreview = () => {
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      previewTimer = null;
      updatePreview();
    }, 180);
  };

  textarea.addEventListener('input', schedulePreview);
  typeSelect.addEventListener('change', updatePreview);
  if (targetSelect) {
    targetSelect.addEventListener('change', () => {
      syncTargetDependentControls();
      updatePreview();
    });
  }

  return el('form', {
    className: 'modal-card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      if (isSubmitting) return;
      const fd = new FormData(e.target);
      const rawText = String(fd.get('rawLines') || '').trim();
      const entryType = String(fd.get('entryType') || 'AUTO');
      const difficulty = String(fd.get('difficulty') || 'MEDIUM');
      const categoryId = String(fd.get('categoryId') || '') || null;
      const duplicatePolicy = String(fd.get('duplicatePolicy') || 'MERGE');
      const target = getCurrentTarget();
      if (!rawText) return;

      isSubmitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = target === 'GLOBAL_QUEUE'
        ? 'در حال ارسال به صف انتظار...'
        : 'در حال ذخیره واژگان...';

      try {
        await actions.batchImportWords({
          rawText,
          entryType,
          difficulty,
          categoryId,
          duplicatePolicy,
          target,
          onProgress: (done, total) => {
            submitBtn.textContent = `در حال ارسال به صف انتظار (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
          },
        });
      } finally {
        isSubmitting = false;
        submitBtn.disabled = false;
        updatePreview();
      }
    },
  },
    el('div', { className: 'row-between' },
      titleEl,
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
    ),
    hintEl,
    targetSelect
      ? el('div', { className: 'field' },
          el('label', { for: 'bi-target' }, 'مقصد واردسازی'),
          targetSelect
        )
      : null,
    el('div', { className: 'field' },
      el('label', { for: 'bi-lines' }, 'فهرست واژگان *'),
      textarea
    ),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', { for: 'bi-type' }, 'نوع مدخل'),
        typeSelect
      ),
      el('div', { className: 'field' },
        el('label', { for: 'bi-diff' }, 'دشواری پیش‌فرض'),
        el('select', { id: 'bi-diff', name: 'difficulty', className: 'select' },
          ...Object.entries(DIFF_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: k === 'MEDIUM' }, lbl)
          )
        )
      )
    ),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', { for: 'bi-cat' }, 'دسته‌بندی'),
        catSelect
      ),
      el('div', { className: 'field' },
        el('label', { for: 'bi-policy' }, 'رفتار با واژگان تکراری'),
        policySelect
      )
    ),
    previewContainer,
    el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
      submitBtn,
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: updatePreview }, 'پیش‌نمایش استخراج 👁'),
      el('button', { type: 'button', className: 'btn btn-ghost', onClick: () => actions.closeModal() }, 'انصراف')
    )
  );
}

/**
 * Smart Library Audit & Merge Modal (Android VocabularyAuditService + LibraryAuditDialog parity):
 * Two-stage safe Pre-Scan -> Interactive Manual Review -> Scope-aware Apply.
 * - Admin: can scan GLOBAL_QUEUE (overlaying active admin_vocabulary_drafts and staging cleanups/merges/archives)
 *          or PERSONAL (applying directly to IndexedDB + two-way sync).
 * - Regular users: scan & clean/merge PERSONAL library directly while preserving highest Leitner progress.
 */
export function buildLibraryAuditModal(ctx) {
  const { state, actions } = ctx;
  const isAdmin = state.user?.role === 'admin';
  const personalCount = state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false).length;

  let selectedScope = isAdmin ? 'GLOBAL_QUEUE' : 'PERSONAL';
  let report = null;
  let reviewItems = [];
  let reviewHandles = [];
  let isScanning = false;
  let isApplying = false;
  let progressText = '';
  let activeTab = 'SUMMARY'; // 'SUMMARY' | 'REVIEW'
  let previewTab = 'ALL'; // 'ALL' | 'MERGE' | 'CLEAN'
  let showPendingOnly = false;

  const bodyHost = el('div', { className: 'audit-modal-body' });
  const footHost = el('div', { className: 'audit-modal-foot' });
  const closeTopBtn = el('button', {
    type: 'button',
    className: 'btn btn-secondary btn-sm',
    onClick: () => { if (!isApplying) actions.closeModal(); },
  }, 'بستن');

  // Dynamic live references for zero-scroll-jump updates
  let liveRefs = null;

  function buildTargetConcepts(scope) {
    if (scope === 'PERSONAL') {
      return state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false);
    }
    const globalMap = new Map();
    for (const c of state.allConcepts) {
      if (c && c.scope !== 'personal' && c.active !== false) {
        globalMap.set(c.id, c);
      }
    }
    for (const d of (state.adminDrafts || [])) {
      if (!d?.conceptId) continue;
      if (d.operation === 'delete') {
        globalMap.delete(d.conceptId);
      } else if (d.operation === 'upsert' && d.payload) {
        const base = globalMap.get(d.conceptId) || {};
        globalMap.set(d.conceptId, {
          ...base,
          ...d.payload,
          id: d.conceptId,
          scope: 'global',
          active: true,
        });
      }
    }
    return Array.from(globalMap.values());
  }

  function getDismissedSet() {
    const raw = String(state.settings?.audit_dismissed_concept_ids || '');
    return new Set(raw.split(',').map((s) => s.trim()).filter(Boolean));
  }

  function computeApplyLabel(plan) {
    const totalOps = plan.updates.length + plan.deletes.length;
    const dismissedCount = plan.dismissedIds.length;
    if (isApplying) return 'در حال اعمال تغییرات...';
    if (totalOps > 0) {
      return selectedScope === 'GLOBAL_QUEUE'
        ? `ارسال ${formatFaNumber(totalOps)} تغییر به صف انتظار انتشار`
        : `اعمال ${formatFaNumber(totalOps)} اصلاح و ادغام روی کتابخانه شخصی`;
    }
    if (dismissedCount > 0) {
      return `ثبت ${formatFaNumber(dismissedCount)} مورد نادیده‌گرفته‌شده`;
    }
    return 'تغییری برای اعمال نیست';
  }

  /**
   * Updates counters, review tab badge, filter visibility, and sticky footer Apply CTA in-place
   * WITHOUT clearing or rebuilding the scrollable DOM (preserves exact scrollTop).
   */
  function syncLiveCounters() {
    if (!report || !liveRefs) return;
    const plan = buildAuditExecutionPlan(report, reviewItems);
    const totalOps = plan.updates.length + plan.deletes.length;
    const dismissedCount = plan.dismissedIds.length;
    const pendingCount = reviewItems.filter((r) => r.userDecision === 'PENDING').length;

    if (liveRefs.reviewTabBadge) {
      liveRefs.reviewTabBadge.textContent = formatFaNumber(pendingCount);
      liveRefs.reviewTabBadge.className = `badge ${pendingCount > 0 ? 'badge-warning' : 'badge-success'}`;
    }
    if (liveRefs.pendingStatusText) {
      liveRefs.pendingStatusText.textContent = pendingCount > 0
        ? `${formatFaNumber(pendingCount)} مورد در انتظار تصمیم (از ${formatFaNumber(reviewItems.length)})`
        : `همه ${formatFaNumber(reviewItems.length)} مورد بازبینی تعیین تکلیف شدند`;
    }
    if (liveRefs.summaryReviewBannerText) {
      liveRefs.summaryReviewBannerText.textContent = pendingCount > 0
        ? `${formatFaNumber(pendingCount)} مورد نیاز به بررسی و تصمیم دستی شما دارد.`
        : `همه ${formatFaNumber(reviewItems.length)} مورد بازبینی دستی تعیین تکلیف شدند.`;
    }
    if (liveRefs.applyBtn) {
      liveRefs.applyBtn.disabled = isApplying || (totalOps === 0 && dismissedCount === 0);
      liveRefs.applyBtn.textContent = computeApplyLabel(plan);
    }

    for (const h of reviewHandles) {
      h.syncVisibility();
    }
  }

  function switchTab(nextTab) {
    activeTab = nextTab;
    if (!liveRefs) return;
    if (liveRefs.summaryTabBtn) {
      liveRefs.summaryTabBtn.classList.toggle('active', nextTab === 'SUMMARY');
    }
    if (liveRefs.reviewTabBtn) {
      liveRefs.reviewTabBtn.classList.toggle('active', nextTab === 'REVIEW');
    }
    if (liveRefs.summaryPanel) {
      liveRefs.summaryPanel.style.display = nextTab === 'SUMMARY' ? 'flex' : 'none';
    }
    if (liveRefs.reviewPanel) {
      liveRefs.reviewPanel.style.display = nextTab === 'REVIEW' ? 'flex' : 'none';
    }
    bodyHost.scrollTop = 0;
  }

  function renderPreviewItemsInto(listNode) {
    clear(listNode);
    if (!report) return;
    const filteredPreview = previewTab === 'ALL'
      ? report.actionsPreview
      : report.actionsPreview.filter((a) => a.type === previewTab);
    const visiblePreview = filteredPreview.slice(0, 60);

    for (const act of visiblePreview) {
      listNode.appendChild(
        el('div', { className: 'audit-action-card' },
          el('div', { className: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
            el('span', { className: 'es-text', dir: 'ltr', style: { fontWeight: 700, fontSize: '0.9rem' } }, act.title),
            el('span', { className: `badge ${act.type === 'MERGE' ? 'badge-warning' : 'badge-primary'}` },
              act.type === 'MERGE' ? 'ادغام' : 'پالایش'
            )
          ),
          el('div', { className: 'muted', style: { fontSize: '0.78rem' } }, act.subtitle),
          act.detail
            ? el('div', { style: { fontSize: '0.75rem', color: 'var(--primary)', fontWeight: 600 } }, act.detail)
            : null
        )
      );
    }

    if (filteredPreview.length > visiblePreview.length) {
      listNode.appendChild(
        el('div', { className: 'muted', style: { fontSize: '0.78rem', textAlign: 'center', padding: '6px' } },
          `و ${formatFaNumber(filteredPreview.length - visiblePreview.length)} تغییر دیگر...`
        )
      );
    }
  }

  function createReviewCardHandle(item) {
    const isDup = item.kind === 'SUSPICIOUS_DUPLICATE';

    const decisionBadge = el('span', { className: 'badge badge-warning' }, '');

    const wordInput = el('input', {
      type: 'text',
      className: 'input es-text',
      dir: 'ltr',
      style: { padding: '7px 10px', fontSize: '0.86rem' },
      value: item.suggestedWord || '',
      disabled: isApplying,
      placeholder: 'واژه اسپانیایی نهایی',
      onInput: (e) => { item.suggestedWord = e.target.value; },
    });

    const transInput = el('input', {
      type: 'text',
      className: 'input',
      dir: 'rtl',
      style: { padding: '7px 10px', fontSize: '0.86rem' },
      value: item.suggestedTranslation || '',
      disabled: isApplying,
      placeholder: 'ترجمه‌های فارسی (با ویرگول جدا کنید)',
      onInput: (e) => { item.suggestedTranslation = e.target.value; },
    });

    const noteInput = el('input', {
      type: 'text',
      className: 'input',
      dir: 'rtl',
      style: { padding: '7px 10px', fontSize: '0.82rem' },
      value: item.suggestedNote || '',
      disabled: isApplying,
      placeholder: 'یادداشت (اختیاری)',
      onInput: (e) => { item.suggestedNote = e.target.value; },
    });

    const primaryActionBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-secondary',
      disabled: isApplying,
      onClick: () => {
        if (isDup) {
          item.userDecision = 'APPROVE_MERGE';
        } else {
          if (!String(item.suggestedTranslation || '').trim()) {
            transInput.focus();
            return;
          }
          item.userDecision = 'EDITED';
        }
        updateCardState();
        syncLiveCounters();
      },
    }, isDup ? 'تأیید ادغام' : 'ذخیره اصلاح دستی');

    const dismissBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-ghost',
      disabled: isApplying,
      onClick: () => {
        item.userDecision = 'KEEP_ORIGINAL_DISMISS';
        updateCardState();
        syncLiveCounters();
      },
    }, 'نادیده‌گرفتن / حفظ بدون تغییر');

    const resetBtn = el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-sm',
      disabled: isApplying,
      onClick: () => {
        item.userDecision = 'PENDING';
        updateCardState();
        syncLiveCounters();
      },
    }, 'بازگردانی');

    const cardNode = el('div', { className: 'audit-review-card' },
      el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '6px' } },
        el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
          el('span', { className: `badge ${isDup ? 'badge-warning' : 'badge-danger'}` }, isDup ? 'ادغام مشکوک' : 'نیازمند اصلاح'),
          decisionBadge
        ),
        el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, item.reason)
      ),
      el('div', { className: 'audit-compare-box' },
        el('div', { className: 'audit-compare-row' },
          el('span', { className: 'badge badge-muted', style: { fontSize: '0.7rem' } }, isDup ? 'مدخل اول' : 'مدخل فعلی'),
          el('strong', { className: 'es-text', dir: 'ltr' }, item.originalWord || '—'),
          item.originalTranslation
            ? el('span', { className: 'muted', dir: 'rtl' }, `← ${item.originalTranslation}`)
            : el('span', { className: 'muted' }, '(بدون ترجمه فارسی)')
        ),
        isDup && item.partnerWord
          ? el('div', { className: 'audit-compare-row' },
              el('span', { className: 'badge badge-muted', style: { fontSize: '0.7rem' } }, 'همتای مشکوک'),
              el('strong', { className: 'es-text', dir: 'ltr' }, item.partnerWord),
              item.partnerTranslation
                ? el('span', { className: 'muted', dir: 'rtl' }, `← ${item.partnerTranslation}`)
                : null
            )
          : null
      ),
      el('div', { className: 'grid-2', style: { gap: '8px' } },
        el('div', {},
          el('span', { className: 'audit-field-label' }, 'واژه اسپانیایی نهایی'),
          wordInput
        ),
        el('div', {},
          el('span', { className: 'audit-field-label' }, 'ترجمه‌های فارسی (با ویرگول جدا کنید)'),
          transInput
        )
      ),
      el('div', {},
        el('span', { className: 'audit-field-label' }, 'یادداشت (اختیاری)'),
        noteInput
      ),
      el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        primaryActionBtn,
        dismissBtn,
        resetBtn
      )
    );

    function updateCardState() {
      const dec = item.userDecision;
      cardNode.classList.remove('is-resolved', 'is-dismissed');

      if (dec === 'APPROVE_MERGE') {
        decisionBadge.textContent = 'تأیید ادغام';
        decisionBadge.className = 'badge badge-success';
        cardNode.classList.add('is-resolved');
      } else if (dec === 'EDITED') {
        decisionBadge.textContent = 'اصلاح دستی ثبت شد';
        decisionBadge.className = 'badge badge-success';
        cardNode.classList.add('is-resolved');
      } else if (dec === 'KEEP_ORIGINAL_DISMISS') {
        decisionBadge.textContent = 'نادیده گرفته شد';
        decisionBadge.className = 'badge badge-muted';
        cardNode.classList.add('is-dismissed');
      } else {
        decisionBadge.textContent = 'در انتظار تصمیم';
        decisionBadge.className = 'badge badge-warning';
      }

      const primaryActive = (isDup && dec === 'APPROVE_MERGE') || (!isDup && dec === 'EDITED');
      primaryActionBtn.className = `btn btn-sm ${primaryActive ? 'btn-primary' : 'btn-secondary'}`;
      dismissBtn.className = `btn btn-sm ${dec === 'KEEP_ORIGINAL_DISMISS' ? 'btn-danger' : 'btn-ghost'}`;
      resetBtn.style.display = dec !== 'PENDING' ? 'inline-flex' : 'none';

      wordInput.disabled = isApplying;
      transInput.disabled = isApplying;
      noteInput.disabled = isApplying;
      primaryActionBtn.disabled = isApplying;
      dismissBtn.disabled = isApplying;
      resetBtn.disabled = isApplying;
    }

    function syncVisibility() {
      if (showPendingOnly && item.userDecision !== 'PENDING') {
        cardNode.style.display = 'none';
      } else {
        cardNode.style.display = 'flex';
      }
    }

    updateCardState();
    syncVisibility();

    return { cardNode, updateCardState, syncVisibility };
  }

  function runScan() {
    if (isScanning || isApplying) return;
    isScanning = true;
    progressText = '';
    renderAll();

    setTimeout(() => {
      try {
        const targets = buildTargetConcepts(selectedScope);
        const scanResult = scanVocabularyForAudit(targets, {
          learningMap: state.learningMap,
          dismissedIds: getDismissedSet(),
        });
        report = scanResult;
        reviewItems = (scanResult.reviewItems || []).map((item) => ({ ...item }));
        previewTab = 'ALL';
        activeTab = 'SUMMARY';
        showPendingOnly = false;
      } finally {
        isScanning = false;
        renderAll();
      }
    }, 20);
  }

  async function applyPlan() {
    if (!report || isApplying) return;
    const plan = buildAuditExecutionPlan(report, reviewItems);
    const totalOps = plan.updates.length + plan.deletes.length;
    if (totalOps === 0 && plan.dismissedIds.length === 0) return;

    isApplying = true;
    progressText = totalOps > 0
      ? (selectedScope === 'GLOBAL_QUEUE'
          ? `در حال ارسال تغییرات به صف انتظار انتشار (۰ از ${formatFaNumber(totalOps)})...`
          : `در حال اعمال اصلاحات و ادغام روی کتابخانه شخصی (۰ از ${formatFaNumber(totalOps)})...`)
      : 'در حال ذخیره تصمیم‌های بازبینی دستی...';

    closeTopBtn.disabled = true;
    for (const h of reviewHandles) h.updateCardState();
    if (liveRefs?.progressBanner) {
      liveRefs.progressBanner.style.display = 'block';
      liveRefs.progressBanner.textContent = progressText;
    }
    if (liveRefs?.rescanBtn) liveRefs.rescanBtn.disabled = true;
    if (liveRefs?.closeFootBtn) liveRefs.closeFootBtn.disabled = true;
    syncLiveCounters();

    try {
      await actions.applyLibraryAuditPlan({
        scope: selectedScope,
        plan,
        onProgress: (done, total) => {
          progressText = selectedScope === 'GLOBAL_QUEUE'
            ? `در حال ارسال تغییرات به صف انتظار انتشار (${formatFaNumber(done)} از ${formatFaNumber(total)})...`
            : `در حال اعمال اصلاحات و ادغام (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
          if (liveRefs?.progressBanner) {
            liveRefs.progressBanner.textContent = progressText;
          }
        },
      });
    } finally {
      isApplying = false;
      closeTopBtn.disabled = false;
      if (bodyHost.isConnected) {
        renderAll();
      }
    }
  }

  function renderAll() {
    clear(bodyHost);
    clear(footHost);
    reviewHandles = [];
    liveRefs = {};
    closeTopBtn.disabled = isApplying;

    // Scope selector bar (Admin sees GLOBAL_QUEUE + PERSONAL)
    if (isAdmin) {
      const scopeSelect = el('select', {
        id: 'audit-scope-select',
        className: 'select',
        disabled: isScanning || isApplying,
        onChange: (e) => {
          selectedScope = e.target.value;
          report = null;
          reviewItems = [];
          progressText = '';
          renderAll();
        },
      },
        el('option', { value: 'GLOBAL_QUEUE', selected: selectedScope === 'GLOBAL_QUEUE' }, 'بانک عمومی — ارسال تغییرات به صف انتظار انتشار (پیش‌فرض مدیر)'),
        el('option', { value: 'PERSONAL', selected: selectedScope === 'PERSONAL' }, `کتابخانه شخصی من (${formatFaNumber(personalCount)} واژه) — اعمال مستقیم`)
      );

      bodyHost.appendChild(
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'audit-scope-select' }, 'محدوده پالایش و ادغام'),
          scopeSelect
        )
      );

      if (personalCount > 0 && !report && !isScanning) {
        bodyHost.appendChild(
          el('div', {
            className: 'stat-tile row-between',
            style: { padding: '8px 12px', gap: '8px', flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center' },
          },
            el('span', { className: 'muted', style: { fontSize: '0.82rem' } },
              `شما ${formatFaNumber(personalCount)} واژه شخصی دارید که می‌توانید به‌صورت انتخابی به صف انتشار عمومی منتقل کنید.`
            ),
            el('button', {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              disabled: isApplying,
              onClick: () => actions.openPromotePersonalToGlobalModal(),
            }, svgIcon('upload', 15), 'انتقال کتابخانه شخصی به صف عمومی')
          )
        );
      }
    }

    // State 1: Scanning
    if (isScanning) {
      bodyHost.appendChild(
        el('div', { className: 'empty-state', style: { padding: '32px 16px' } },
          'در حال اسکن و تحلیل هوشمند واژگان (بررسی نگارش، نیم‌فاصله، حروف تعریف El/La، مفرد/جمع و مذکر/مؤنث)... لطفاً چند لحظه صبر کنید.'
        )
      );
      footHost.appendChild(
        el('div', { className: 'row', style: { gap: '8px' } },
          el('button', { type: 'button', className: 'btn btn-ghost', disabled: true }, 'در حال اسکن...')
        )
      );
      return;
    }

    // State 2: Pre-scan Landing
    if (!report) {
      const targetList = buildTargetConcepts(selectedScope);
      bodyHost.appendChild(
        el('div', { className: 'audit-action-card', style: { padding: '14px', gap: '8px' } },
          el('div', { className: 'row-between' },
            el('strong', {}, selectedScope === 'GLOBAL_QUEUE' ? 'آماده اسکن بانک عمومی (با لحاظ صف انتظار فعلی)' : 'آماده اسکن کتابخانه شخصی'),
            el('span', { className: 'badge badge-primary' }, `${formatFaNumber(targetList.length)} واژه فعال`)
          ),
          el('div', { className: 'muted', style: { fontSize: '0.84rem', lineHeight: 1.7 } },
            'ابتدا یک اسکن امن و بدون تغییر انجام می‌شود تا گزارش کامل پالایش و ادغام را ببینید: حذف شماره‌گذاری و کاراکترهای مخفی، اصلاح علائم ¿/¡ اسپانیایی، یکسان‌سازی نگارش و نیم‌فاصله فارسی، ادغام هوشمند تکراری‌ها (هم‌کلید، El/La، مفرد/جمع، مذکر/مؤنث) و جداسازی موارد مشکوک برای بازبینی دستی.'
          ),
          selectedScope === 'GLOBAL_QUEUE'
            ? el('div', { style: { fontSize: '0.8rem', color: 'var(--primary)', fontWeight: 600 } },
                'در حالت بانک عمومی، هیچ تغییری مستقیماً منتشر نمی‌شود؛ همه اصلاحات و بایگانی تکراری‌ها در صف انتظار انتشار ثبت می‌شوند تا پس از بازبینی نهایی منتشر کنید.'
              )
            : null
        )
      );

      footHost.appendChild(
        el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          el('button', {
            type: 'button',
            className: 'btn btn-primary',
            disabled: targetList.length === 0,
            onClick: runScan,
          }, svgIcon('wand', 16), 'شروع اسکن و تحلیل هوشمند'),
          el('button', {
            type: 'button',
            className: 'btn btn-ghost',
            onClick: () => actions.closeModal(),
          }, 'بستن')
        )
      );
      return;
    }

    // State 3: Report, Tabbed Preview + Zero-Jump Review Cards, Sticky Apply Footer
    const kpiCard = (val, label, color) => el('div', { className: 'audit-kpi-card' },
      el('div', { className: 'audit-kpi-val', style: { color } }, val),
      el('div', { className: 'audit-kpi-lbl' }, label)
    );

    bodyHost.appendChild(
      el('div', { className: 'audit-kpi-grid' },
        kpiCard(formatFaNumber(report.totalScanned), 'تعداد بررسی‌شده', 'var(--text)'),
        kpiCard(formatFaNumber(report.mergedCount), 'قابل ادغام', report.mergedCount > 0 ? 'var(--warning)' : 'var(--success)'),
        kpiCard(formatFaNumber(report.cleanedCount), 'پالایش نگارشی', report.cleanedCount > 0 ? 'var(--primary)' : 'var(--success)'),
        kpiCard(formatFaNumber(reviewItems.length), 'بازبینی دستی', reviewItems.length > 0 ? 'var(--danger)' : 'var(--success)')
      )
    );

    // Segmented Tab Bar (only shown if there are manual review items so users have clean separation)
    const reviewTabBadge = el('span', { className: 'badge badge-warning' }, formatFaNumber(reviewItems.length));
    const summaryTabBtn = el('button', {
      type: 'button',
      className: `audit-tab-btn ${activeTab === 'SUMMARY' ? 'active' : ''}`,
      onClick: () => switchTab('SUMMARY'),
    }, `خلاصه و تغییرات قطعی (${formatFaNumber(report.actionsPreview.length)})`);

    const reviewTabBtn = reviewItems.length > 0
      ? el('button', {
          type: 'button',
          className: `audit-tab-btn ${activeTab === 'REVIEW' ? 'active' : ''}`,
          onClick: () => switchTab('REVIEW'),
        }, 'صف بازبینی دستی', reviewTabBadge)
      : null;

    if (reviewTabBtn) {
      bodyHost.appendChild(
        el('div', { className: 'audit-tabs' },
          summaryTabBtn,
          reviewTabBtn
        )
      );
    }

    // --- Tab 1: Summary & Deterministic Actions Preview ---
    const summaryPanel = el('div', {
      className: 'stack',
      style: { gap: '10px', display: activeTab === 'SUMMARY' ? 'flex' : 'none' },
    });

    const summaryReviewBannerText = el('span', { style: { fontSize: '0.84rem', fontWeight: 600 } }, '');
    if (reviewItems.length > 0) {
      summaryPanel.appendChild(
        el('div', {
          className: 'audit-action-card',
          style: {
            borderColor: 'var(--warning)',
            background: 'var(--tile-amber-bg, var(--surface))',
            padding: '12px',
            gap: '8px',
          },
        },
          el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
            summaryReviewBannerText,
            el('button', {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => switchTab('REVIEW'),
            }, `باز کردن صف بازبینی دستی (${formatFaNumber(reviewItems.length)})`)
          )
        )
      );
    }

    if (report.actionsPreview.length === 0 && reviewItems.length === 0) {
      summaryPanel.appendChild(
        el('div', { className: 'alert-success' }, 'عالی! هیچ واژه تکراری، خطای نگارشی یا مورد ناقصی در این محدوده یافت نشد.')
      );
    } else if (report.actionsPreview.length === 0) {
      summaryPanel.appendChild(
        el('div', { className: 'empty-state', style: { padding: '20px 12px' } },
          'تغییر قطعی خودکاری یافت نشد؛ برای بررسی موارد مشکوک به تب «صف بازبینی دستی» بروید.'
        )
      );
    } else {
      const previewListNode = el('div', { className: 'stack', style: { gap: '8px' } });
      const chipAll = el('button', { type: 'button', className: 'chip active', style: { minHeight: '30px', fontSize: '0.75rem' } }, `همه (${formatFaNumber(report.actionsPreview.length)})`);
      const chipMerge = el('button', { type: 'button', className: 'chip', style: { minHeight: '30px', fontSize: '0.75rem' } }, `ادغام‌ها (${formatFaNumber(report.mergedGroups.length)})`);
      const chipClean = el('button', { type: 'button', className: 'chip', style: { minHeight: '30px', fontSize: '0.75rem' } }, `پالایش‌ها (${formatFaNumber(report.cleanedSingles.length)})`);

      const setPreviewTab = (next) => {
        previewTab = next;
        chipAll.classList.toggle('active', next === 'ALL');
        chipMerge.classList.toggle('active', next === 'MERGE');
        chipClean.classList.toggle('active', next === 'CLEAN');
        renderPreviewItemsInto(previewListNode);
      };

      chipAll.addEventListener('click', () => setPreviewTab('ALL'));
      chipMerge.addEventListener('click', () => setPreviewTab('MERGE'));
      chipClean.addEventListener('click', () => setPreviewTab('CLEAN'));

      renderPreviewItemsInto(previewListNode);

      summaryPanel.appendChild(
        el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
          el('strong', {}, 'پیش‌نمایش تغییرات قطعی'),
          el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } }, chipAll, chipMerge, chipClean)
        )
      );
      summaryPanel.appendChild(previewListNode);
    }

    bodyHost.appendChild(summaryPanel);

    // --- Tab 2: Manual Review Queue (Zero Scroll-Jump In-Place Updates) ---
    let reviewPanel = null;
    const pendingStatusText = el('span', { className: 'muted', style: { fontSize: '0.82rem', fontWeight: 600 } }, '');
    if (reviewItems.length > 0) {
      reviewPanel = el('div', {
        className: 'stack',
        style: { gap: '10px', display: activeTab === 'REVIEW' ? 'flex' : 'none' },
      });

      const pendingToggleCheckbox = el('input', {
        type: 'checkbox',
        checked: showPendingOnly,
        style: { width: '16px', height: '16px', accentColor: 'var(--primary)' },
        onChange: (e) => {
          showPendingOnly = e.target.checked;
          syncLiveCounters();
        },
      });

      reviewPanel.appendChild(
        el('div', {
          className: 'audit-action-card',
          style: { padding: '10px 12px', gap: '8px' },
        },
          el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
            pendingStatusText,
            el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
              el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                disabled: isApplying,
                onClick: () => {
                  for (const item of reviewItems) {
                    if (item.userDecision === 'PENDING') {
                      item.userDecision = 'KEEP_ORIGINAL_DISMISS';
                    }
                  }
                  for (const h of reviewHandles) h.updateCardState();
                  syncLiveCounters();
                },
              }, 'نادیده‌گرفتن باقی‌مانده‌ها'),
              el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                disabled: isApplying,
                onClick: () => {
                  for (const item of reviewItems) {
                    item.userDecision = 'PENDING';
                  }
                  for (const h of reviewHandles) h.updateCardState();
                  syncLiveCounters();
                },
              }, 'بازگردانی همه')
            )
          ),
          el('label', {
            className: 'row',
            style: { gap: '6px', cursor: 'pointer', fontSize: '0.78rem', color: 'var(--text-muted)' },
          },
            pendingToggleCheckbox,
            'فقط نمایش موارد در انتظار تصمیم'
          )
        )
      );

      for (const item of reviewItems) {
        const handle = createReviewCardHandle(item);
        reviewHandles.push(handle);
        reviewPanel.appendChild(handle.cardNode);
      }

      bodyHost.appendChild(reviewPanel);
    }

    // Sticky Footer
    const progressBanner = el('div', {
      id: 'audit-progress-text',
      className: 'stat-tile',
      style: {
        display: isApplying && progressText ? 'block' : 'none',
        padding: '8px 12px',
        color: 'var(--primary)',
        fontWeight: 700,
        fontSize: '0.84rem',
      },
    }, progressText || '');

    const applyBtn = el('button', {
      type: 'button',
      className: 'btn btn-primary',
      onClick: applyPlan,
    }, '');

    const rescanBtn = el('button', {
      type: 'button',
      className: 'btn btn-secondary',
      disabled: isApplying,
      onClick: runScan,
    }, 'اسکن مجدد');

    const closeFootBtn = el('button', {
      type: 'button',
      className: 'btn btn-ghost',
      disabled: isApplying,
      onClick: () => actions.closeModal(),
    }, 'بستن');

    footHost.appendChild(progressBanner);
    footHost.appendChild(
      el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        applyBtn,
        rescanBtn,
        closeFootBtn
      )
    );

    liveRefs = {
      reviewTabBadge,
      summaryTabBtn,
      reviewTabBtn,
      summaryPanel,
      reviewPanel,
      pendingStatusText,
      summaryReviewBannerText,
      progressBanner,
      applyBtn,
      rescanBtn,
      closeFootBtn,
    };
    syncLiveCounters();
  }

  renderAll();

  return el('div', { className: 'modal-card audit-modal-card' },
    el('div', { className: 'audit-modal-head' },
      el('div', {},
        el('h3', { style: { margin: 0 } }, 'پالایش و ادغام هوشمند کتابخانه'),
        el('div', { className: 'muted', style: { fontSize: '0.8rem', marginTop: '2px' } },
          'اسکن امن، پالایش نگارشی و ادغام هوشمند واژگان تکراری'
        )
      ),
      closeTopBtn
    ),
    bodyHost,
    footHost
  );
}

/**
 * Admin-only modal for selectively promoting Personal Library words into the
 * server-side Pending Global Release Queue (admin_vocabulary_drafts).
 */
export function buildPromotePersonalToGlobalModal(ctx) {
  const { state, actions } = ctx;
  const personalConcepts = state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false);
  const globalCategories = state.categories.filter((c) => c.scope !== 'personal');

  // Lookup sets for displaying whether each personal word already exists globally or in staged drafts
  const globalKeys = new Set();
  for (const c of state.allConcepts) {
    if (c && c.scope !== 'personal' && c.active !== false) {
      const k = canonicalKey(extractConceptTexts(c).primaryEs);
      if (k) globalKeys.add(k);
    }
  }
  const stagedKeys = new Set();
  for (const d of (state.adminDrafts || [])) {
    if (d?.operation === 'upsert' && d.payload) {
      const k = canonicalKey(extractConceptTexts(d.payload).primaryEs);
      if (k) stagedKeys.add(k);
    }
  }

  if (personalConcepts.length === 0) {
    return el('div', { className: 'modal-card stack' },
      el('div', { className: 'row-between' },
        el('h3', { style: { margin: 0 } }, 'انتقال کتابخانه شخصی به صف انتشار عمومی'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
      ),
      el('div', { className: 'empty-state', style: { padding: '24px 14px' } },
        'در حال حاضر هیچ واژه فعالی در کتابخانه شخصی شما وجود ندارد.'
      ),
      el('button', { type: 'button', className: 'btn btn-primary', onClick: () => actions.closeModal() }, 'متوجه شدم')
    );
  }

  // All personal words pre-selected by default so admin can promote the whole personal library in one click
  const selectedIds = new Set(personalConcepts.map((c) => c.id));
  let searchQuery = '';
  let fallbackCategoryId = '';
  let duplicatePolicy = 'MERGE';
  let deletePersonalAfter = false;
  let isSubmitting = false;

  const listWrap = el('div', {
    className: 'stack',
    style: { gap: '6px', maxHeight: '250px', overflowY: 'auto', paddingLeft: '4px' },
  });
  const counterBadge = el('span', { className: 'badge badge-primary' }, '');
  const toggleAllBtn = el('button', { type: 'button', className: 'btn btn-secondary btn-sm' }, '');
  const progressBox = el('div', {
    className: 'stat-tile',
    style: { display: 'none', color: 'var(--primary)', fontWeight: 700, fontSize: '0.84rem' },
  }, '');
  const submitBtn = el('button', { type: 'button', className: 'btn btn-primary' }, '');

  function getFilteredConcepts() {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return personalConcepts;
    return personalConcepts.filter((c) => {
      const { primaryEs, allFaTexts } = extractConceptTexts(c);
      return primaryEs.toLowerCase().includes(q)
        || allFaTexts.some((t) => t.toLowerCase().includes(q));
    });
  }

  function updateSummaryControls() {
    const filtered = getFilteredConcepts();
    const allFilteredSelected = filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));
    counterBadge.textContent = `${formatFaNumber(selectedIds.size)} از ${formatFaNumber(personalConcepts.length)} واژه انتخاب شده`;
    toggleAllBtn.textContent = allFilteredSelected ? 'لغو انتخاب همه' : 'انتخاب همه';
    toggleAllBtn.disabled = isSubmitting || filtered.length === 0;
    submitBtn.disabled = isSubmitting || selectedIds.size === 0;
    submitBtn.textContent = isSubmitting
      ? 'در حال ارسال به صف انتظار...'
      : `ارسال ${formatFaNumber(selectedIds.size)} واژه به صف انتشار عمومی`;
  }

  function renderList() {
    clear(listWrap);
    const filtered = getFilteredConcepts();
    if (filtered.length === 0) {
      listWrap.appendChild(
        el('div', { className: 'empty-state', style: { padding: '16px' } }, 'واژه‌ای مطابق جستجو یافت نشد.')
      );
      updateSummaryControls();
      return;
    }

    for (const c of filtered) {
      const { primaryEs, allFaTexts } = extractConceptTexts(c);
      const cKey = canonicalKey(primaryEs);
      const inStaged = cKey && stagedKeys.has(cKey);
      const inGlobal = cKey && globalKeys.has(cKey);
      const statusBadge = inStaged
        ? el('span', { className: 'badge badge-primary' }, 'در صف انتظار')
        : inGlobal
          ? el('span', { className: 'badge badge-warning' }, 'موجود در عمومی')
          : el('span', { className: 'badge badge-success' }, 'جدید در عمومی');

      const checkbox = el('input', {
        type: 'checkbox',
        checked: selectedIds.has(c.id),
        disabled: isSubmitting,
        style: { width: '18px', height: '18px', accentColor: 'var(--primary)', flexShrink: 0 },
        onChange: (e) => {
          if (e.target.checked) selectedIds.add(c.id);
          else selectedIds.delete(c.id);
          updateSummaryControls();
        },
      });

      listWrap.appendChild(
        el('label', {
          className: 'stat-tile row-between',
          style: { padding: '8px 10px', gap: '10px', cursor: 'pointer', textAlign: 'right' },
        },
          el('div', { className: 'row', style: { gap: '10px', minWidth: 0, flex: 1 } },
            checkbox,
            el('div', { style: { minWidth: 0, flex: 1 } },
              el('div', { className: 'es-text', style: { fontWeight: 700, fontSize: '0.9rem' } }, primaryEs || '—'),
              el('div', { className: 'muted', style: { fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } },
                allFaTexts.join('، ') || 'بدون ترجمه فارسی'
              )
            )
          ),
          statusBadge
        )
      );
    }

    updateSummaryControls();
  }

  toggleAllBtn.addEventListener('click', () => {
    const filtered = getFilteredConcepts();
    const allSelected = filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));
    for (const c of filtered) {
      if (allSelected) selectedIds.delete(c.id);
      else selectedIds.add(c.id);
    }
    renderList();
  });

  submitBtn.addEventListener('click', async () => {
    if (isSubmitting || selectedIds.size === 0) return;
    isSubmitting = true;
    progressBox.style.display = 'block';
    progressBox.textContent = `در حال ارسال واژگان به صف انتشار عمومی (۰ از ${formatFaNumber(selectedIds.size)})...`;
    updateSummaryControls();

    try {
      await actions.promotePersonalToGlobalDrafts({
        conceptIds: Array.from(selectedIds),
        categoryId: fallbackCategoryId || null,
        duplicatePolicy,
        deletePersonalAfter,
        onProgress: (done, total) => {
          progressBox.textContent = `در حال ارسال واژگان به صف انتشار عمومی (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
        },
      });
    } finally {
      isSubmitting = false;
      if (submitBtn.isConnected) {
        progressBox.style.display = 'none';
        updateSummaryControls();
      }
    }
  });

  renderList();

  return el('div', { className: 'modal-card stack', style: { maxWidth: '700px' } },
    el('div', { className: 'row-between' },
      el('div', {},
        el('h3', { style: { margin: 0 } }, 'انتقال کتابخانه شخصی به صف انتشار عمومی'),
        el('div', { className: 'muted', style: { fontSize: '0.8rem', marginTop: '2px' } },
          'واژگان انتخاب‌شده در صف انتظار انتشار ثبت می‌شوند و تا زمان انتشار دستی برای کاربران ارسال نمی‌شوند.'
        )
      ),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: () => { if (!isSubmitting) actions.closeModal(); },
      }, 'بستن')
    ),
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('input', {
        type: 'search',
        className: 'input',
        style: { flex: 1, minWidth: '180px', padding: '7px 12px', fontSize: '0.86rem' },
        placeholder: 'جستجو در واژگان شخصی...',
        onInput: (e) => {
          searchQuery = e.target.value;
          renderList();
        },
      }),
      el('div', { className: 'row', style: { gap: '8px' } },
        counterBadge,
        toggleAllBtn
      )
    ),
    listWrap,
    el('div', { className: 'grid-2', style: { gap: '10px' } },
      el('div', { className: 'field', style: { marginBottom: 0 } },
        el('label', { for: 'promote-cat' }, 'دسته‌بندی عمومی جایگزین (اختیاری)'),
        el('select', {
          id: 'promote-cat',
          className: 'select',
          onChange: (e) => { fallbackCategoryId = e.target.value; },
        },
          el('option', { value: '' }, 'حفظ دسته عمومی فعلی / بدون دسته'),
          ...globalCategories.map((c) => el('option', { value: c.id }, c.name))
        )
      ),
      el('div', { className: 'field', style: { marginBottom: 0 } },
        el('label', { for: 'promote-policy' }, 'سیاست برخورد با تکراری‌ها'),
        el('select', {
          id: 'promote-policy',
          className: 'select',
          onChange: (e) => { duplicatePolicy = e.target.value; },
        },
          el('option', { value: 'MERGE', selected: true }, 'ادغام ترجمه‌ها در واژه عمومی هم‌نام (پیشنهادی)'),
          el('option', { value: 'SKIP' }, 'رد کردن واژه‌های موجود در بانک عمومی'),
          el('option', { value: 'SEPARATE' }, 'ثبت به‌عنوان واژه جدید جداگانه در صف')
        )
      )
    ),
    el('label', {
      className: 'row',
      style: { gap: '8px', cursor: 'pointer', fontSize: '0.84rem', color: 'var(--text-muted)' },
    },
      el('input', {
        type: 'checkbox',
        checked: false,
        style: { width: '17px', height: '17px', accentColor: 'var(--danger)' },
        onChange: (e) => { deletePersonalAfter = e.target.checked; },
      }),
      'حذف نسخه شخصی از کتابخانه من پس از ثبت موفق در صف انتشار'
    ),
    progressBox,
    el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
      submitBtn,
      el('button', {
        type: 'button',
        className: 'btn btn-ghost',
        onClick: () => { if (!isSubmitting) actions.closeModal(); },
      }, 'انصراف')
    )
  );
}

/**
 * Admin-only modal for staging an edit to an existing global vocabulary concept
 * or staging a new global concept into the server-side Pending Release Queue.
 */
export function buildGlobalWordModal(ctx, sourceConcept) {
  const { state, actions } = ctx;
  const existingDraft = sourceConcept?.id ? state.adminDraftsMap?.get(sourceConcept.id) : null;
  const effectiveSource = existingDraft?.operation === 'upsert' && existingDraft.payload
    ? existingDraft.payload
    : sourceConcept;

  const isEdit = Boolean(effectiveSource?.id);
  const { esRows, faRows } = effectiveSource
    ? extractConceptTexts(effectiveSource)
    : { esRows: [], faRows: [] };

  const primaryEs = esRows[0]?.text || '';
  const altEsLines = esRows.slice(1).map((r) => r.text).join('\n');
  const otherContents = Array.isArray(effectiveSource?.contents)
    ? effectiveSource.contents.filter((ct) => ct.languageCode !== 'es' && ct.languageCode !== 'fa')
    : [];

  const rowsData = faRows.length > 0
    ? faRows.map((r) => ({ id: r.id || null, text: r.text || '', note: r.note || '' }))
    : [{ id: null, text: '', note: '' }];

  const rowsContainer = el('div', { className: 'translation-editor-list' });

  const renderTranslationRows = () => {
    while (rowsContainer.firstChild) rowsContainer.removeChild(rowsContainer.firstChild);
    rowsData.forEach((item, idx) => {
      const rowNode = el('div', { className: 'translation-editor-row' },
        el('input', {
          type: 'text',
          className: 'input',
          required: idx === 0,
          value: item.text,
          placeholder: `ترجمه فارسی ${formatFaNumber(idx + 1)} *`,
          onInput: (e) => { item.text = e.target.value; },
        }),
        el('input', {
          type: 'text',
          className: 'input',
          value: item.note,
          placeholder: 'یادداشت یا مثال این ترجمه (اختیاری)',
          onInput: (e) => { item.note = e.target.value; },
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-danger btn-sm',
          disabled: rowsData.length <= 1,
          onClick: () => {
            if (rowsData.length <= 1) return;
            rowsData.splice(idx, 1);
            renderTranslationRows();
          },
        }, 'حذف')
      );
      rowsContainer.appendChild(rowNode);
    });
  };
  renderTranslationRows();

  const globalCategories = state.categories.filter((c) => c.scope !== 'personal');

  return el('form', {
    className: 'modal-card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const mainEs = String(fd.get('es') || '').trim();
      const extraEs = String(fd.get('altEs') || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const entryType = String(fd.get('entryType') || 'WORD');
      const grammarRole = effectiveSource?.grammarRole || null;
      const isNegative = Boolean(effectiveSource?.isNegative);
      const diff = String(fd.get('difficulty') || 'MEDIUM');
      const catId = String(fd.get('categoryId') || '') || null;

      const cleanedFa = rowsData
        .map((r) => ({ id: r.id, text: String(r.text || '').trim(), note: String(r.note || '').trim() || null }))
        .filter((r) => r.text !== '');

      if (!mainEs || cleanedFa.length === 0) return;

      const contents = [
        {
          ...(esRows[0]?.id ? { id: esRows[0].id } : {}),
          languageCode: 'es',
          contentType: 'term',
          text: mainEs,
          translationIndex: 0,
        },
        ...extraEs.map((txt, idx) => ({
          languageCode: 'es',
          contentType: 'term',
          text: txt,
          translationIndex: idx + 1,
        })),
        ...cleanedFa.map((item, idx) => ({
          ...(item.id ? { id: item.id } : {}),
          languageCode: 'fa',
          contentType: 'translation',
          text: item.text,
          note: item.note,
          translationIndex: idx,
        })),
        ...otherContents.map((ct, idx) => ({
          ...(ct.id ? { id: ct.id } : {}),
          languageCode: ct.languageCode,
          contentType: ct.contentType || 'note',
          text: ct.text,
          note: ct.note || null,
          translationIndex: ct.translationIndex ?? idx,
        })),
      ];

      const conceptPayload = {
        ...(isEdit ? { id: effectiveSource.id } : {}),
        entryType,
        grammarRole,
        isNegative,
        defaultDifficulty: diff,
        categoryId: catId,
        categoryIds: catId ? [catId] : [],
        contents,
      };

      await actions.adminStageGlobalUpsert(conceptPayload);
    },
  },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, isEdit ? 'ویرایش واژه در بانک عمومی (پیش‌نویس)' : 'افزودن واژه جدید به صف بانک عمومی'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'انصراف')
    ),
    el('div', { className: 'alert-warning' },
      'این تغییر در «صف پیش‌نویس سرور» ذخیره می‌شود و تا زمانی که در پنل مدیریت دکمه «انتشار نسخه جدید» را نزنید، نسخه بانک عمومی کاربران تغییر نمی‌کند.'
    ),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', { for: 'gw-es' }, 'عبارت اصلی اسپانیایی *'),
        el('input', { id: 'gw-es', name: 'es', className: 'input es-text', required: true, value: primaryEs, placeholder: 'مثلاً aprovechar' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'gw-cat' }, 'دسته‌بندی عمومی'),
        el('select', { id: 'gw-cat', name: 'categoryId', className: 'select' },
          el('option', { value: '' }, 'بدون دسته‌بندی'),
          ...globalCategories.map((c) =>
            el('option', { value: c.id, selected: effectiveSource?.categoryId === c.id }, c.name)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'gw-type' }, 'نوع مدخل'),
        el('select', { id: 'gw-type', name: 'entryType', className: 'select' },
          ...Object.entries(ENTRY_TYPE_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: (effectiveSource?.entryType || 'WORD') === k }, lbl)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'gw-diff' }, 'دشواری پیش‌فرض'),
        el('select', { id: 'gw-diff', name: 'difficulty', className: 'select' },
          ...Object.entries(DIFF_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: (effectiveSource?.defaultDifficulty || 'MEDIUM') === k }, lbl)
          )
        )
      )
    ),
    el('div', { className: 'field' },
      el('div', { className: 'row-between' },
        el('label', {}, 'ترجمه‌های فارسی و یادداشت هر ترجمه *'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => {
            rowsData.push({ id: null, text: '', note: '' });
            renderTranslationRows();
          },
        }, '+ افزودن ترجمه دیگر')
      ),
      rowsContainer
    ),
    el('div', { className: 'field' },
      el('label', { for: 'gw-alt-es' }, 'صورت‌های دیگر اسپانیایی (اختیاری — هر مورد در یک خط)'),
      el('textarea', {
        id: 'gw-alt-es',
        name: 'altEs',
        className: 'textarea es-text',
        style: { minHeight: '60px' },
        value: altEsLines,
        placeholder: 'صورت جایگزین اسپانیایی در صورت وجود',
      })
    ),
    el('div', { className: 'row' },
      el('button', { type: 'submit', className: 'btn btn-primary' }, 'ذخیره در صف انتشار نسخه جدید'),
      el('button', { type: 'button', className: 'btn btn-ghost', onClick: () => actions.closeModal() }, 'انصراف')
    )
  );
}

/**
 * Interactive Admin Modal for auditing & staging D62-D69 / D95 difficulty calibration
 * across uncalibrated global vocabulary entries (without ever downgrading existing progress).
 */
export function buildDifficultyCalibrationModal(ctx) {
  const { state, actions } = ctx;
  const audit = analyzeGlobalDifficultyCalibration(
    state.allConcepts,
    state.adminDrafts,
    extractConceptTexts
  );

  if (audit.totalCount === 0) {
    return el('div', { className: 'modal-card stack' },
      el('div', { className: 'row-between' },
        el('h3', { style: { margin: 0 } }, 'کالیبراسیون هوشمند سطح سختی واژگان'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
      ),
      el('div', { className: 'stat-tile', style: { padding: '18px', textAlign: 'center', color: 'var(--success)', fontWeight: 700 } },
        'همه واژگان عمومی موجود (و تغییرات در صف انتشار) مطابق معیارهای D62–D69 و D95 کاملاً کالیبره هستند.'
      ),
      el('button', { type: 'button', className: 'btn btn-primary', onClick: () => actions.closeModal() }, 'تأیید و بستن')
    );
  }

  const transitionLabels = {
    ALL: 'همه تغییرات',
    'EASY->MEDIUM': 'آسان ← متوسط',
    'EASY->HARD': 'آسان ← سخت',
    'EASY->VERY_HARD': 'آسان ← خیلی سخت',
    'MEDIUM->HARD': 'متوسط ← سخت',
    'MEDIUM->VERY_HARD': 'متوسط ← خیلی سخت',
  };

  const selectedIds = new Set(audit.items.map((it) => it.conceptId));
  let activeFilter = 'ALL';
  let searchQuery = '';
  let isSubmitting = false;

  const listWrap = el('div', {
    className: 'stack',
    style: { gap: '6px', maxHeight: '300px', overflowY: 'auto', paddingLeft: '4px' },
  });
  const filterRow = el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '6px' } });
  const counterBadge = el('span', { className: 'badge badge-primary' }, '');
  const toggleAllBtn = el('button', { type: 'button', className: 'btn btn-secondary btn-sm' }, '');
  const progressBox = el('div', {
    className: 'stat-tile',
    style: { display: 'none', color: 'var(--primary)', fontWeight: 700, fontSize: '0.84rem' },
  }, '');
  const submitBtn = el('button', { type: 'button', className: 'btn btn-primary' }, '');

  function getFilteredItems() {
    const q = searchQuery.trim().toLowerCase();
    return audit.items.filter((it) => {
      if (activeFilter !== 'ALL' && it.transitionKey !== activeFilter) return false;
      if (!q) return true;
      return it.primaryEs.toLowerCase().includes(q)
        || it.summaryFa.toLowerCase().includes(q)
        || it.reasonFa.toLowerCase().includes(q);
    });
  }

  function updateSummaryControls() {
    const filtered = getFilteredItems();
    const allFilteredSelected = filtered.length > 0 && filtered.every((it) => selectedIds.has(it.conceptId));
    counterBadge.textContent = `${formatFaNumber(selectedIds.size)} از ${formatFaNumber(audit.totalCount)} واژه انتخاب شده`;
    toggleAllBtn.textContent = allFilteredSelected ? 'لغو انتخاب موارد فیلترشده' : 'انتخاب همه موارد فیلترشده';
    toggleAllBtn.disabled = isSubmitting || filtered.length === 0;
    submitBtn.disabled = isSubmitting || selectedIds.size === 0;
    submitBtn.textContent = isSubmitting
      ? 'در حال ارسال به صف انتشار...'
      : `ارسال ${formatFaNumber(selectedIds.size)} واژه به صف انتشار سرور`;
  }

  function renderFilterChips() {
    clear(filterRow);
    const keys = ['ALL', 'EASY->MEDIUM', 'EASY->HARD', 'EASY->VERY_HARD', 'MEDIUM->HARD', 'MEDIUM->VERY_HARD'];
    for (const key of keys) {
      const count = key === 'ALL' ? audit.totalCount : (audit.countsByTransition[key] || 0);
      if (key !== 'ALL' && count === 0) continue;
      const active = activeFilter === key;
      filterRow.appendChild(
        el('button', {
          type: 'button',
          className: `btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`,
          disabled: isSubmitting,
          onClick: () => {
            activeFilter = key;
            renderFilterChips();
            renderList(false);
          },
        }, `${transitionLabels[key]} (${formatFaNumber(count)})`)
      );
    }
  }

  function renderList(preserveScroll = true) {
    const prevTop = preserveScroll ? listWrap.scrollTop : 0;
    clear(listWrap);
    const filtered = getFilteredItems();
    if (filtered.length === 0) {
      listWrap.appendChild(
        el('div', { className: 'empty-state', style: { padding: '16px' } }, 'واژه‌ای مطابق فیلتر فعلی یافت نشد.')
      );
      updateSummaryControls();
      return;
    }

    const preview = filtered.slice(0, 150);
    for (const it of preview) {
      const checkbox = el('input', {
        type: 'checkbox',
        checked: selectedIds.has(it.conceptId),
        disabled: isSubmitting,
        style: { width: '18px', height: '18px', accentColor: 'var(--primary)', flexShrink: 0 },
        onChange: (e) => {
          if (e.target.checked) selectedIds.add(it.conceptId);
          else selectedIds.delete(it.conceptId);
          updateSummaryControls();
        },
      });

      listWrap.appendChild(
        el('label', {
          className: 'stat-tile row-between',
          style: { padding: '8px 10px', gap: '10px', cursor: 'pointer', textAlign: 'right' },
        },
          el('div', { className: 'row', style: { gap: '10px', minWidth: 0, flex: 1 } },
            checkbox,
            el('div', { style: { minWidth: 0, flex: 1 } },
              el('div', { className: 'es-text', style: { fontWeight: 700, fontSize: '0.9rem' } }, it.primaryEs || '—'),
              el('div', { className: 'muted', style: { fontSize: '0.78rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } },
                it.summaryFa || '—'
              ),
              el('div', { className: 'muted', style: { fontSize: '0.74rem', marginTop: '2px' } }, it.reasonFa)
            )
          ),
          el('div', { className: 'row', style: { gap: '4px', flexShrink: 0 } },
            el('span', { className: `badge ${DIFF_BADGE[it.fromDifficulty] || ''}` }, DIFF_LABELS[it.fromDifficulty] || it.fromDifficulty),
            el('span', { style: { fontSize: '0.78rem' } }, '←'),
            el('span', { className: `badge ${DIFF_BADGE[it.toDifficulty] || ''}` }, DIFF_LABELS[it.toDifficulty] || it.toDifficulty)
          )
        )
      );
    }

    if (filtered.length > preview.length) {
      listWrap.appendChild(
        el('div', { className: 'muted', style: { fontSize: '0.78rem', textAlign: 'center', padding: '6px' } },
          `نمایش ${formatFaNumber(preview.length)} مورد اول از ${formatFaNumber(filtered.length)} مورد فیلترشده (همه موارد انتخاب‌شده ارسال می‌شوند).`
        )
      );
    }

    listWrap.scrollTop = prevTop;
    updateSummaryControls();
  }

  toggleAllBtn.addEventListener('click', () => {
    const filtered = getFilteredItems();
    const allSelected = filtered.length > 0 && filtered.every((it) => selectedIds.has(it.conceptId));
    for (const it of filtered) {
      if (allSelected) selectedIds.delete(it.conceptId);
      else selectedIds.add(it.conceptId);
    }
    renderList(true);
  });

  submitBtn.addEventListener('click', async () => {
    if (isSubmitting || selectedIds.size === 0) return;
    isSubmitting = true;
    progressBox.style.display = 'block';
    progressBox.textContent = 'در حال آماده‌سازی بسته کالیبراسیون...';
    renderFilterChips();
    renderList(true);

    const chosen = audit.items.filter((it) => selectedIds.has(it.conceptId));
    try {
      await actions.stageDifficultyCalibrationBatch({
        items: chosen,
        onProgress: (done, total) => {
          progressBox.textContent = `در حال ثبت دسته‌ای در صف سرور (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
        },
      });
    } finally {
      isSubmitting = false;
      renderFilterChips();
      updateSummaryControls();
    }
  });

  renderFilterChips();
  renderList(false);

  return el('div', { className: 'modal-card stack', style: { maxWidth: '720px' } },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, 'کالیبراسیون هوشمند سطح سختی واژگان'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        disabled: isSubmitting,
        onClick: () => actions.closeModal(),
      }, 'بستن')
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.85rem' } },
      'واژگان جدید و کالیبره‌نشده بر اساس قوانین رسمی یادین (D62–D69 و D95: جملات بلند بالای ۵ واژه، اصطلاحات فنی آیین‌نامه DGT، شبه‌دوست‌ها، جفت‌های کمینه، صرف فعل و اصطلاحات C1/C2) سطح‌بندی شده‌اند. هیچ واژه «سخت» یا «خیلی سخت»ی تنزل سطح داده نمی‌شود و سابقه کارت‌های تمرین‌شده کاربران حفظ خواهد شد.'
    ),
    filterRow,
    el('div', { className: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
      el('input', {
        type: 'search',
        className: 'input',
        style: { flex: '1 1 200px' },
        placeholder: 'جستجو بر اساس واژه اسپانیایی، فارسی یا علت...',
        onInput: (e) => {
          searchQuery = e.target.value || '';
          renderList(false);
        },
      }),
      el('div', { className: 'row', style: { gap: '8px' } },
        counterBadge,
        toggleAllBtn
      )
    ),
    listWrap,
    progressBox,
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      submitBtn,
      el('button', {
        type: 'button',
        className: 'btn btn-ghost',
        disabled: isSubmitting,
        onClick: () => actions.closeModal(),
      }, 'انصراف')
    )
  );
}
