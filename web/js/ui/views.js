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
import { readVocabularyFile } from '../domain/fileReaders.js';
import {
  analyzeSpanishHeadword,
  isSpanishMasculineFemininePair,
  isSpanishPhrasePluralOf,
  normalizeForSearch,
  spanishGenderPartnerCandidateKeys,
  spanishSingularCandidateKeys,
} from '../domain/spanishMorphology.js';
import { extractSecondTextToNote } from '../domain/fieldValidation.js';
import {
  buildGlobalEsDraftPayloadsFromPersianPlan,
  buildUnifiedAuditExecutionPlan,
  EDITORIAL_NOISE_SUBSTRINGS,
  normalizePersianDisplay,
  resolveAuditLanguageCode,
  scanLibraryUnified,
} from '../domain/unifiedLibraryAudit.js';
import { analyzeGlobalDifficultyCalibration } from '../domain/vocabularyDifficultyAudit.js';
import {
  mergePersonalWordCategoryIds,
  mergePersonalWordContents,
} from '../domain/backupMerge.js';
import {
  DEFAULT_POLICY,
  STATUS_META,
  formatFaUtcDate,
  getRemainingDailyQuota,
} from '../domain/subscriptionEntitlement.js';
import {
  BIDIRECTIONAL_RELATION_TYPES,
  extractConceptTexts,
  getTieredAchievementGroups,
  RELATION_TYPE_LABELS,
  resolveActivePromptPool,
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
  const targetVersionCode = Number(info?.versionCode || 180);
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

let googleGsiLoadPromise = null;
let initializedGoogleClientId = null;
let activeGoogleCredentialHandler = null;

function loadGoogleIdentityScript() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('No DOM environment'));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google.accounts.id);
  }
  if (googleGsiLoadPromise) {
    return googleGsiLoadPromise;
  }
  googleGsiLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.google?.accounts?.id), { once: true });
      existing.addEventListener('error', () => {
        googleGsiLoadPromise = null;
        reject(new Error('Failed to load Google Sign-In'));
      }, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve(window.google.accounts.id);
      } else {
        googleGsiLoadPromise = null;
        reject(new Error('Google Identity API unavailable'));
      }
    };
    script.onerror = () => {
      googleGsiLoadPromise = null;
      reject(new Error('Failed to load Google Sign-In script'));
    };
    document.head.appendChild(script);
  });
  return googleGsiLoadPromise;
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
        el('strong', {}, 'اولین اجرای برنامهٔ یادین'),
        el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem' } },
          'هنوز حساب مدیری در دیتابیس ساخته نشده است. بدون نیاز به phpMyAdmin یا ترمینال، از اینجا پایگاه داده برنامه را یک‌بار راه‌اندازی کنید.'
        ),
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-block',
          onClick: () => actions.toggleSetupMode(true),
        }, 'راه‌اندازی اولیه دیتابیس و ساخت مدیر 🚀')
      )
    : null;

  const googleClientId = state.authConfig?.googleEnabled && state.authConfig?.googleClientId
    ? String(state.authConfig.googleClientId).trim()
    : '';

  let googleSection = null;
  if (googleClientId && !setupRequired) {
    activeGoogleCredentialHandler = (response) => {
      if (response?.credential) {
        void actions.loginWithGoogle(response.credential, true);
      }
    };

    const googleSlot = el('div', {
      id: 'google-signin-btn-slot',
      className: `google-signin-slot ${state.loginBusy ? 'is-busy' : ''}`.trim(),
      'aria-label': 'ورود یا ثبت‌نام رایگان با گوگل',
    },
      el('span', { className: 'muted', style: { fontSize: '0.82rem' } }, 'در حال آماده‌سازی دکمه ورود با گوگل...')
    );

    Promise.resolve().then(async () => {
      try {
        const gsi = await loadGoogleIdentityScript();
        if (!gsi || !googleSlot.isConnected) return;
        if (initializedGoogleClientId !== googleClientId) {
          gsi.initialize({
            client_id: googleClientId,
            callback: (resp) => {
              if (typeof activeGoogleCredentialHandler === 'function') {
                activeGoogleCredentialHandler(resp);
              }
            },
          });
          initializedGoogleClientId = googleClientId;
        }
        window.requestAnimationFrame(() => {
          if (!googleSlot.isConnected) return;
          clear(googleSlot);
          const isDark = typeof document !== 'undefined' && document.documentElement?.dataset?.theme === 'dark';
          const slotWidth = Math.min(380, Math.max(240, googleSlot.clientWidth || 340));
          gsi.renderButton(googleSlot, {
            theme: isDark ? 'filled_black' : 'outline',
            size: 'large',
            text: 'continue_with',
            shape: 'pill',
            locale: 'fa',
            width: slotWidth,
          });
        });
      } catch {
        if (!googleSlot.isConnected) return;
        clear(googleSlot);
        googleSlot.appendChild(
          el('span', { className: 'google-signin-fallback' },
            'دکمه گوگل در دسترس نیست؛ لطفاً اتصال اینترنت را بررسی کنید یا با نام کاربری وارد شوید.'
          )
        );
      }
    });

    googleSection = el('div', { className: 'google-signin-section' },
      el('p', { className: 'google-signin-hint' }, 'ورود سریع یا ثبت‌نام خودکار رایگان با جیمیل'),
      googleSlot,
      el('div', { className: 'auth-divider', role: 'separator' },
        el('span', {}, 'یا ورود با نام کاربری و رمز عبور')
      )
    );
  }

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
    googleSection,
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
          el('p', { className: 'brand-subtitle' }, 'برنامهٔ یادگیری هوشمند اسپانیایی-فارسی با همگام‌سازی ابری')
        )
      ),
      setupPrompt,
      form,
      el('p', { className: 'muted', style: { fontSize: '0.8rem', marginTop: '18px', textAlign: 'center', lineHeight: '1.6' } },
        googleClientId
          ? 'با ورود از طریق گوگل، حساب رایگان شما به‌طور خودکار ساخته می‌شود و پیشرفت شما میان اندروید و وب همگام می‌ماند.'
          : 'حساب‌های کاربری توسط مدیر برنامه ایجاد می‌شوند. پیشرفت شما میان نسخه اندروید و وب همگام می‌شود.'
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

  const isInitialLibraryLoading = !state.libraryChecked && !state.allConcepts?.length && !state.globalRevision;
  const accountStats = stats.account || {};
  const accountTodayReviews = Number(accountStats.todayReviews ?? stats.todayReviews ?? 0);
  const streakClassName = isInitialLibraryLoading
    ? 'streak-pill is-loading'
    : (accountTodayReviews > 0 ? 'streak-pill' : 'streak-pill is-inactive');
  const streakLabel = isInitialLibraryLoading
    ? '… روز'
    : `${formatFaNumber(accountStats.streakDays ?? stats.streakDays ?? 0)} روز`;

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
        className: streakClassName,
        title: 'رگبار متوالی حساب — مشاهده آمار و پیشرفت',
        onClick: () => actions.navigate('progress'),
      }, svgIcon('flame', 18), streakLabel)
    )
  );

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

  // A local database still being populated is not an empty library.
  if (!state.libraryChecked && !state.allConcepts?.length && !state.globalRevision) {
    return el('div', {className:'stack'}, brandHeader, syncProgressBanner ||
      el('div',{className:'card stack',role:'status'},
        state.initialLoadFailed ? 'دریافت کلمات کامل نشد. اتصال اینترنت را بررسی کنید.' : 'در حال آماده‌سازی کتابخانه…',
        state.initialLoadFailed ? el('button',{className:'btn btn-secondary',onClick:()=>actions.syncNow()},'تلاش دوباره') : null));
  }

  const entitlement = actions?.getCurrentEntitlement?.() || state.subscriptionEntitlement || null;
  const homeQuota = getRemainingDailyQuota(entitlement, state.historyRows);
  let homeSubBanner = null;
  if (entitlement?.needsOnlineVerification) {
    homeSubBanner = el('div', { className: 'alert-warning row-between', style: { flexWrap: 'wrap', gap: '8px', fontSize: '0.84rem' } },
      el('span', {}, 'برای بررسی اعتبار به اینترنت وصل شوید — دسترسی پایه برقرار است.'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.refreshSubscriptionStatus() }, 'بررسی مجدد')
    );
  } else if (entitlement?.status === 'EXPIRING_SOON' && entitlement?.isFullAccess) {
    homeSubBanner = el('div', { className: 'alert-warning row-between', style: { flexWrap: 'wrap', gap: '8px', fontSize: '0.84rem' } },
      el('span', {}, `اشتراک ${entitlement.planLabel} تا ${formatFaNumber(entitlement.daysRemaining)} روز دیگر (تاریخ ${formatFaUtcDate(entitlement.expiresAt, entitlement.timeZone)}) به پایان می‌رسد.`),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.navigate('settings') }, 'جزئیات اشتراک')
    );
  } else if (entitlement && entitlement.isFullAccess === false && homeQuota.limit != null) {
    const stMeta = STATUS_META[entitlement.status] || STATUS_META.FREE;
    homeSubBanner = el('div', { className: 'gemini-card row-between', style: { padding: '12px 16px', flexWrap: 'wrap', gap: '8px' } },
      el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        el('span', { className: `status-pill ${stMeta.tone}` }, stMeta.label),
        el('span', { style: { fontSize: '0.84rem' } },
          `سهمیه پاسخ امروز: ${formatFaNumber(homeQuota.remaining)} از ${formatFaNumber(homeQuota.limit)} • کلمات تازه تا مرحله ${formatFaNumber(entitlement.entitlements?.maxNewPublicStage ?? 3)}`
        )
      ),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.navigate('settings') }, 'وضعیت اشتراک')
    );
  }

  const accountDailyGoal = Number(accountStats.dailyGoal ?? stats.dailyGoal ?? 20);
  const accountDailyGoalPct = Number(accountStats.dailyGoalPct ?? stats.dailyGoalPct ?? 0);
  const accountBestStreak = Number(accountStats.bestStreakDays ?? stats.bestStreakDays ?? 0);
  const accountTodayBanner = el('div', { className: 'gemini-card stack', style: { gap: '8px', padding: '12px 16px' } },
    el('div', { className: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
      el('div', { className: 'row', style: { gap: '8px' } },
        svgIcon('flame', 18),
        el('strong', { style: { fontSize: '0.88rem' } }, 'پیشرفت امروز حساب (همه جهت‌ها)'),
        accountBestStreak > 0
          ? el('span', { className: 'badge' }, `بهترین رکورد: ${formatFaNumber(accountBestStreak)} روز`)
          : null
      ),
      el('span', { className: 'status-pill tone-blue', style: { fontSize: '0.78rem' } },
        `${formatFaNumber(accountTodayReviews)} از ${formatFaNumber(accountDailyGoal)} تلاش (${formatFaNumber(accountDailyGoalPct)}٪)`
      )
    ),
    el('div', { className: 'progress-track' },
      el('div', { className: 'progress-fill fill-amber', style: { width: `${accountDailyGoalPct}%` } })
    )
  );

  const catalogPreparingBanner = stats.catalogPreparing
    ? el('div', { className: 'alert-warning', role: 'status', style: { fontSize: '0.84rem' } },
        'در حال آماده‌سازی فهرست فارسی… آمار این جهت پس از ساخت فهرست دوزبانه نمایش داده می‌شود.'
      )
    : (stats.isCatalogEmpty
        ? el('div', { className: 'gemini-card muted', role: 'status', style: { fontSize: '0.84rem', padding: '12px 16px' } },
            'در جهت فعال هنوز واژه‌ای موجود نیست.'
          )
        : null);

  const masteryRatioLabel = stats.catalogPreparing
    ? 'در حال آماده‌سازی…'
    : `${formatFaNumber(stats.learnedActiveCount ?? stCounts.LEARNED ?? 0)} از ${formatFaNumber(stats.totalConcepts || 0)} (${formatFaNumber(stats.masteryPct ?? 0)}٪)`;

  // Card 1: Word Status Summary (خلاصه وضعیت کلمات) — 4 pastel tiles
  const summaryCard = el('div', { className: 'gemini-card' },
    geminiSectionHead(
      'خلاصه وضعیت کلمات جهت فعال',
      'book',
      'tone-blue',
      el('span', { className: 'status-pill tone-green', style: { fontSize: '0.76rem' } }, `تسلط: ${masteryRatioLabel}`)
    ),
    el('div', { className: 'pastel-grid-4' },
      ...[
        {
          val: stats.catalogPreparing ? '…' : formatFaNumber(stats.totalConcepts),
          label: 'کل کلمات',
          tone: 'tone-blue',
          icon: 'book',
          onClick: () => { state.libraryFilter.scope = 'ALL'; state.libraryFilter.stage = 'ALL'; state.libraryFilter.difficulty = 'ALL'; actions.navigate('library'); },
        },
        {
          val: stats.catalogPreparing ? '…' : formatFaNumber(pCounts.PRACTICED),
          label: 'تمرین‌شده‌ها',
          tone: 'tone-purple',
          icon: 'clipboardCheck',
          onClick: () => { state.libraryFilter.scope = 'PRACTICED'; state.libraryFilter.stage = 'ALL'; actions.navigate('library'); },
        },
        {
          val: stats.catalogPreparing ? '…' : formatFaNumber(pCounts.UNPRACTICED),
          label: 'تمرین‌نشده',
          tone: 'tone-amber',
          icon: 'hourglass',
          onClick: () => { state.libraryFilter.scope = 'UNPRACTICED'; state.libraryFilter.stage = 'ALL'; actions.navigate('library'); },
        },
        {
          val: stats.catalogPreparing ? '…' : formatFaNumber(stCounts.LEARNED),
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
          el('div', { className: 'pastel-tile-val' }, t.val),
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
      disabled: Boolean(stats.catalogPreparing),
      onClick: () => actions.quickStartReview(dir),
    },
      svgIcon('play', 20),
      stats.catalogPreparing
        ? 'در حال آماده‌سازی فهرست فارسی…'
        : `شروع مرور سریع (${formatFaNumber(stats.dueCounts?.[dir] || 0)} سررسید امروز)`
    ),
    el('button', {
      type: 'button',
      className: 'btn btn-secondary desktop-only',
      style: { minHeight: '50px', borderRadius: '999px', padding: '0 20px' },
      onClick: () => actions.openPersonalWordModal(null),
    }, svgIcon('plus', 18), 'کلمه شخصی جدید')
  );

  return el('div', { className: 'stack', style: { gap: '14px' } },
    brandHeader,
    syncProgressBanner,
    homeSubBanner,
    accountTodayBanner,
    catalogPreparingBanner,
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
  { id: 'ALL', label: 'همه انواع کلمه' },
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
      el('label', {}, 'منبع کلمات'),
      el('select', {
        className: 'select',
        value: f.scope,
        onChange: (e) => { f.scope = e.target.value; f.page = 1; actions.rerender(); },
      },
        el('option', { value: 'ALL', selected: f.scope === 'ALL' }, 'همه منابع (عمومی + شخصی)'),
        el('option', { value: 'GLOBAL', selected: f.scope === 'GLOBAL' }, 'فقط کتابخانهٔ عمومی'),
        el('option', { value: 'PERSONAL', selected: f.scope === 'PERSONAL' }, 'فقط کلمات شخصی من'),
        el('option', { value: 'PRACTICED', selected: f.scope === 'PRACTICED' }, 'فقط کلمات تمرین‌شده'),
        el('option', { value: 'UNPRACTICED', selected: f.scope === 'UNPRACTICED' }, 'فقط کلمات تمرین‌نشده'),
        el('option', { value: 'INACTIVE', selected: f.scope === 'INACTIVE' }, 'سطل زباله / حذف‌شده‌ها')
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
      el('label', {}, 'نوع کلمه'),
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

  const dir = state.settings?.defaultDirection || 'NORMAL';
  const { pool: activePool, catalogPreparing = false } = resolveActivePromptPool({
    concepts: state.allConcepts,
    direction: dir,
    settings: state.settings,
    serverCutover: state.serverCutover || null,
    bilingualCatalog: state.bilingualCatalog || null,
    currentUserId: state.user?.id ?? null,
  });
  const totalActiveCount = activePool.filter((c) => c.active !== false).length;
  const personalActiveCount = state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false).length;
  const trashCount = state.allConcepts.filter((c) => c.scope === 'personal' && c.active === false).length;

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
        el('h2', { className: 'screen-head-title' }, f.scope === 'INACTIVE' ? 'سطل زباله کلمات شخصی' : 'کتابخانه کلمات'),
        el('div', { className: 'screen-head-sub' },
          f.scope === 'INACTIVE'
            ? `${formatFaNumber(filtered.length)} واژه حذف‌شده از ${formatFaNumber(trashCount)}`
            : (catalogPreparing
                ? 'در حال آماده‌سازی کتابخانه فارسی…'
                : `${formatFaNumber(filtered.length)} واژه از ${formatFaNumber(totalActiveCount)}`)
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
        onClick: () => actions.openCategoryManagerModal(),
      }, svgIcon('category', 16), 'مدیریت دسته‌ها'),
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
          }, svgIcon('plus', 16), 'کلمه عمومی')
        : null,
      el('button', {
        type: 'button',
        className: 'btn btn-primary btn-sm desktop-only',
        onClick: () => actions.openPersonalWordModal(null),
      }, svgIcon('plus', 16), 'کلمه شخصی')
    )
  );

  // Full-width Rounded Pill Search Input
  const searchBar = el('div', { className: 'search-pill-wrap' },
    el('span', { className: 'search-pill-icon' }, svgIcon('search', 20)),
    el('input', {
      type: 'search',
      className: 'search-pill-input',
      value: f.query,
      placeholder: 'جستجو در واژه‌ها، ترجمه و یادداشت (بدون نیاز به اعراب اسپانیایی یا نیم‌فاصله)...',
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
          el('option', { value: 'GLOBAL', selected: f.scope === 'GLOBAL' }, 'کتابخانهٔ عمومی'),
          el('option', { value: 'PERSONAL', selected: f.scope === 'PERSONAL' }, 'کلمات شخصی من'),
          el('option', { value: 'PRACTICED', selected: f.scope === 'PRACTICED' }, 'تمرین‌شده‌ها'),
          el('option', { value: 'UNPRACTICED', selected: f.scope === 'UNPRACTICED' }, 'تمرین‌نشده‌ها'),
          el('option', { value: 'INACTIVE', selected: f.scope === 'INACTIVE' }, `سطل زباله${trashCount > 0 ? ` (${formatFaNumber(trashCount)})` : ''}`)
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
          el('option', { value: 'ALL', selected: f.categoryId === 'ALL' }, 'همه دسته‌ها (عمومی + شخصی)'),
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
    }, svgIcon(f.onlyFocused ? 'star' : 'starOutline', 15), ` کلمات مهم (${formatFaNumber(state.focusMap?.size || 0)})`),
    el('select', {
      id: 'lib-f-entrytype-desktop',
      className: 'chip desktop-entry-type-select',
      'aria-label': 'فیلتر نوع کلمه',
      value: f.entryType || 'ALL',
      onChange: (e) => { f.entryType = e.target.value; f.page = 1; actions.rerender(); },
    },
      ...LIB_ENTRY_TYPES.map((et) =>
        el('option', { value: et.id, selected: (f.entryType || 'ALL') === et.id }, et.label)
      )
    ),
    (trashCount > 0 || f.scope === 'INACTIVE')
      ? el('button', {
          type: 'button',
          className: `chip ${f.scope === 'INACTIVE' ? 'active' : ''}`,
          onClick: () => {
            f.scope = f.scope === 'INACTIVE' ? 'ALL' : 'INACTIVE';
            f.page = 1;
            actions.rerender();
          },
        }, `🗑 سطل زباله (${formatFaNumber(trashCount)})`)
      : null
  );

  // Mobile-only quick tools row (Batch import / Category manager / Admin draft)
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
      onClick: () => actions.openCategoryManagerModal(),
    }, svgIcon('category', 15), 'مدیریت دسته‌ها'),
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
        }, svgIcon('plus', 15), 'کلمه عمومی')
      : null
  );

  const listWrap = el('div', { id: 'library-results-card' },
    renderLibraryRows(ctx, slice, filtered.length, f.page, totalPages)
  );

  // Floating Action Button (+) on Mobile
  const fab = el('button', {
    type: 'button',
    className: 'fab-add',
    title: 'افزودن کلمه شخصی جدید',
    'aria-label': 'افزودن کلمه شخصی جدید',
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
  const activeCount = state.allConcepts.filter((c) => c.active !== false).length;
  const { catalogPreparing = false } = f.scope === 'INACTIVE'
    ? { catalogPreparing: false }
    : resolveActivePromptPool({
        concepts: state.allConcepts || [],
        direction: dir,
        settings: state.settings,
        serverCutover: state.serverCutover || null,
        bilingualCatalog: state.bilingualCatalog || null,
        currentUserId: state.user?.id ?? null,
      });

  if (slice.length === 0) {
    return el('div', { className: 'gemini-card empty-state' },
      f.scope === 'INACTIVE'
        ? 'سطل زباله خالی است؛ واژه‌های شخصی حذف‌شده اینجا نگهداری می‌شوند و قابل بازیابی هستند.'
        : (catalogPreparing
            ? 'در حال آماده‌سازی کتابخانه فارسی… پس از تکمیل فهرست دوزبانه، کلمات نمایش داده می‌شوند.'
            : (activeCount === 0
                ? 'هنوز واژه‌ای در حافظه محلی نیست. دکمه همگام‌سازی را بزنید یا یک واژه شخصی اضافه کنید.'
                : 'هیچ واژه‌ای با این فیلتر یافت نشد.'))
    );
  }

  return el('div', { className: 'word-cards-list' },
    ...slice.map((concept) => {
      const { primaryEs, primaryFa, combinedFa, allEsTexts, faRows, esRows } = extractConceptTexts(concept);
      const isFaPrompt = String(concept.languageCode || '').toLowerCase() === 'fa';
      const combinedEs = allEsTexts.join('، ');
      const displayFaText = isFaPrompt ? (concept.fullText || primaryFa || combinedFa) : combinedFa;
      const displayEsText = isFaPrompt ? (combinedEs || primaryEs) : primaryEs;
      const firstNote = [...faRows, ...esRows].map((r) => String(r.note || '').trim()).find(Boolean) || '';
      const ls = state.learningMap.get(`${concept.id}:${dir}`);
      const ds = state.difficultyMap.get(`${concept.id}:${dir}`);
      const diffKey = ds?.currentDifficulty || concept.defaultDifficulty || 'EASY';
      const stageKey = ls?.stage || 'DAILY';
      const stageMeta = STAGE_META[stageKey] || STAGE_META.DAILY;
      const diffMeta = DIFF_META_MAP[diffKey] || DIFF_META_MAP.EASY;

      const draft = state.user?.role === 'admin' && !isFaPrompt && concept.scope !== 'personal'
        ? state.adminDraftsMap?.get(concept.id) || null
        : null;
      const isFocused = Boolean(state.focusMap?.has(concept.id));
      const relCount = state.relationsByConcept?.get(concept.id)?.length || 0;
      const isInactivePersonal = concept.scope === 'personal' && concept.active === false;
      const isReverse = dir === 'REVERSE' || isFaPrompt;

      const speakBtn = primaryEs && state.settings.ttsEnabled !== false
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
        : null;

      return el('div', {
        className: `gemini-card word-card ${isFocused ? 'is-focused-card' : ''}`.trim(),
        onClick: () => actions.openWordDetailModal(concept),
      },
        el('div', { className: 'word-card-top' },
          isReverse
            ? el('div', { className: 'word-card-fa-wrap', style: { flex: 1, minWidth: 0 } },
                el('span', { 'aria-hidden': 'true', style: { fontSize: '1.05rem', flexShrink: 0, marginTop: '2px' } }, '🇮🇷'),
                el('div', { className: 'word-fa-blue', dir: 'rtl' }, displayFaText || '—')
              )
            : el('div', { className: 'word-card-es-wrap' },
                el('span', { 'aria-hidden': 'true', style: { fontSize: '1.05rem', flexShrink: 0 } }, '🇪🇸'),
                el('span', { className: 'word-card-es', dir: 'ltr' }, displayEsText || '—')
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
          isReverse
            ? el('div', { className: 'word-card-es-wrap' },
                el('span', { 'aria-hidden': 'true', style: { fontSize: '1.05rem', flexShrink: 0 } }, '🇪🇸'),
                el('span', { className: 'word-card-es', dir: 'ltr', style: { color: 'var(--primary)' } }, displayEsText || '—')
              )
            : el('div', { className: 'word-card-fa-wrap' },
                el('span', { 'aria-hidden': 'true', style: { fontSize: '1.05rem', flexShrink: 0, marginTop: '2px' } }, '🇮🇷'),
                el('div', { className: 'word-fa-blue', dir: 'rtl' }, displayFaText || '—')
              ),
          speakBtn
        ),
        firstNote
          ? el('div', { className: 'word-card-note muted' }, firstNote.replace(/\n+/g, ' • '))
          : null,
        (isInactivePersonal || concept.scope === 'personal' || (concept.entryType && concept.entryType !== 'WORD') || relCount > 0 || draft)
          ? el('div', { className: 'row-between', style: { gap: '6px', flexWrap: 'wrap' } },
              el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
                isInactivePersonal ? el('span', { className: 'status-pill tone-red' }, 'حذف‌شده (سطل زباله)') : null,
                concept.scope === 'personal' ? el('span', { className: 'status-pill tone-blue' }, 'شخصی') : null,
                concept.entryType && concept.entryType !== 'WORD' ? el('span', { className: 'badge' }, concept.entryType) : null,
                relCount > 0 ? el('span', { className: 'badge badge-primary' }, svgIcon('link', 12), `${formatFaNumber(relCount)} ارتباط`) : null,
                draft?.operation === 'upsert' ? el('span', { className: 'status-pill tone-amber' }, 'در صف ویرایش') : null,
                draft?.operation === 'delete' ? el('span', { className: 'status-pill tone-red' }, 'در صف بایگانی') : null
              ),
              isInactivePersonal
                ? el('button', {
                    type: 'button',
                    className: 'btn btn-secondary btn-sm',
                    style: { minHeight: '32px', padding: '4px 12px', fontSize: '0.78rem' },
                    onClick: (e) => {
                      e.stopPropagation();
                      actions.reactivatePersonalWord(concept);
                    },
                  }, 'بازیابی واژه ♻️')
                : null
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

function getConceptUpdatedTimestamp(c) {
  if (!c) return 0;
  const cu = Number(c.clientUpdatedAt || 0);
  if (cu > 0) return cu;
  if (c.updatedAt) {
    const parsed = Date.parse(c.updatedAt);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const cc = Number(c.clientCreatedAt || 0);
  if (cc > 0) return cc;
  if (c.createdAt) {
    const parsed = Date.parse(c.createdAt);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export function filterConcepts(state) {
  const f = state.libraryFilter;
  const qNorm = normalizeForSearch(f.query || '');
  const dir = state.settings?.defaultDirection || 'NORMAL';
  const showTrash = f.scope === 'INACTIVE';
  const { pool: sourceConcepts } = showTrash
    ? { pool: state.allConcepts || [] }
    : resolveActivePromptPool({
        concepts: state.allConcepts || [],
        direction: dir,
        settings: state.settings,
        serverCutover: state.serverCutover || null,
        bilingualCatalog: state.bilingualCatalog || null,
        currentUserId: state.user?.id ?? null,
      });

  const matchedList = sourceConcepts.filter((c) => {
    if (showTrash) {
      if (c.scope !== 'personal' || c.active !== false) return false;
    } else {
      if (c.active === false) return false;
    }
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
    if (qNorm) {
      const contents = Array.isArray(c.contents) ? c.contents : [];
      const matched = contents.some((ct) =>
        normalizeForSearch(ct.text || '').includes(qNorm)
        || normalizeForSearch(ct.canonicalKey || '').includes(qNorm)
        || normalizeForSearch(ct.note || '').includes(qNorm)
      );
      if (!matched) return false;
    }
    return true;
  });

  // Android parity: order recently updated/created personal entries first while preserving stable order otherwise
  return matchedList
    .map((item, idx) => ({ item, idx, ts: getConceptUpdatedTimestamp(item) }))
    .sort((a, b) => (b.ts - a.ts) || (a.idx - b.idx))
    .map((w) => w.item);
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
  const accountStats = stats.account || {};
  const dir = state.settings.defaultDirection || 'NORMAL';
  const dirLabel = dir === 'NORMAL' ? 'اسپانیایی ← فارسی' : 'فارسی ← اسپانیایی';
  const stCounts = stats.stageCounts?.[dir] || { DAILY: 0, WEEKLY: 0, MONTHLY: 0, LEARNED: 0 };
  const pCounts = stats.practiceCounts?.[dir] || { ALL: stats.totalConcepts, PRACTICED: stats.practicedCount, UNPRACTICED: 0 };
  const diffCounts = stats.difficultyCounts || { EASY: 0, MEDIUM: 0, HARD: 0, VERY_HARD: 0 };

  const accountStreakDays = Number(accountStats.streakDays ?? stats.streakDays ?? 0);
  const accountBestStreakDays = Number(accountStats.bestStreakDays ?? stats.bestStreakDays ?? 0);
  const accountActiveDaysCount = Number(accountStats.activeDaysCount ?? stats.activeDaysCount ?? 0);
  const accountTodayReviews = Number(accountStats.todayReviews ?? stats.todayReviews ?? 0);
  const accountTotalReviews = Number(accountStats.totalReviews ?? stats.accountTotalReviews ?? 0);
  const accountAccuracy = Number(accountStats.accuracy ?? stats.accountAccuracy ?? 0);

  const dirTotalReviews = Number(stats.directionReviews ?? stats.totalReviews ?? 0);
  const dirAccuracy = Number(stats.directionAccuracy ?? stats.accuracy ?? 0);
  const hasDirHistory = Boolean(stats.hasDirectionHistory ?? dirTotalReviews > 0);
  const isCatalogEmpty = Boolean(stats.isCatalogEmpty);
  const catalogPreparing = Boolean(stats.catalogPreparing);

  const chartDays = Number(state.progressChartDays || 7);
  const chartSlice = (accountStats.last30Days || stats.last30Days || stats.last7Days || []).slice(-chartDays);
  const maxDayTotal = Math.max(1, ...chartSlice.map((d) => d.total));
  const groups = getTieredAchievementGroups(state.achievements);

  const accBrk = stats.accuracyBreakdown || {
    today: { total: 0, correct: 0, accuracy: 0 },
    week: { total: 0, correct: 0, accuracy: 0 },
    month: { total: 0, correct: 0, accuracy: 0 },
    allTime: { total: dirTotalReviews, correct: stats.directionCorrect ?? 0, accuracy: dirAccuracy },
  };
  const ret = stats.retentionMetrics || {
    retentionScore: 0,
    hasSamples: hasDirHistory,
    overallRetention: hasDirHistory ? dirAccuracy : null,
    matureRetention: null,
    youngRetention: null,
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
    el('span', { className: 'status-pill tone-blue' }, dirLabel)
  );

  // =========================================================================
  // SECTION A: ACCOUNT-WIDE STATS (کل حساب — همه جهت‌ها)
  // =========================================================================
  const accountSectionTitle = el('div', { className: 'row-between', style: { padding: '2px 4px', flexWrap: 'wrap', gap: '8px' } },
    el('strong', { style: { fontSize: '0.95rem' } }, 'کل حساب — همه جهت‌ها'),
    el('span', { className: 'badge' }, 'ثابت در تغییر جهت یادگیری')
  );

  // 1. Golden/Grey Account Streak Strip
  const streakStrip = el('div', { className: `streak-strip ${accountTodayReviews > 0 ? '' : 'is-inactive'}`.trim() },
    el('div', { className: 'section-head-main' },
      el('span', { className: `section-icon-circle ${accountTodayReviews > 0 ? 'tone-amber' : ''}` }, svgIcon('flame', 22)),
      el('div', {},
        el('div', { className: 'streak-strip-title' },
          accountTodayReviews > 0
            ? `رگبار متوالی: ${formatFaNumber(accountStreakDays)} روز تمرین مستمر و پیوسته`
            : `رگبار فعلی حساب: ${formatFaNumber(accountStreakDays)} روز (امروز هنوز مروری ثبت نشده)`
        ),
        el('div', { className: 'streak-strip-sub' },
          `بهترین رکورد: ${formatFaNumber(accountBestStreakDays)} روز • کل روزهای فعال: ${formatFaNumber(accountActiveDaysCount)} روز • تلاش امروز: ${formatFaNumber(accountTodayReviews)}`
        )
      )
    )
  );

  const accountSummaryCard = el('div', { className: 'gemini-card' },
    el('div', { className: 'pastel-grid-3' },
      el('div', { className: 'pastel-tile tone-amber' },
        svgIcon('flame', 20),
        el('div', { className: 'pastel-tile-val' }, `${formatFaNumber(accountBestStreakDays)} روز`),
        el('div', { className: 'pastel-tile-title' }, 'بهترین رکورد حساب')
      ),
      el('div', { className: 'pastel-tile tone-blue' },
        svgIcon('clipboardCheck', 20),
        el('div', { className: 'pastel-tile-val' }, formatFaNumber(accountTotalReviews)),
        el('div', { className: 'pastel-tile-title' }, 'کل تلاش‌های حساب')
      ),
      el('div', { className: 'pastel-tile tone-green' },
        svgIcon('checkCircle', 20),
        el('div', { className: 'pastel-tile-val' },
          accountTotalReviews > 0 ? `${formatFaNumber(accountAccuracy)}٪` : 'بدون سابقه'
        ),
        el('div', { className: 'pastel-tile-title' }, 'دقت کل حساب')
      )
    )
  );

  // Review Activity Dual-Segment Capsule Bar Chart (فعالیت مرور — همه جهت‌ها)
  const chartCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
    geminiSectionHead(
      'فعالیت مرور حساب (همه جهت‌ها)',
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

  // =========================================================================
  // SECTION B: ACTIVE DIRECTION STATS (آمار جهت فعال)
  // =========================================================================
  const directionSectionTitle = el('div', { className: 'row-between', style: { padding: '6px 4px 2px', flexWrap: 'wrap', gap: '8px' } },
    el('strong', { style: { fontSize: '0.95rem' } }, `آمار جهت فعال — ${dirLabel}`),
    el('span', { className: 'status-pill tone-blue' },
      catalogPreparing
        ? 'در حال آماده‌سازی…'
        : isCatalogEmpty
          ? 'واژه‌ای موجود نیست'
          : `تسلط: ${formatFaNumber(stCounts.LEARNED || 0)} از ${formatFaNumber(stats.totalConcepts || 0)} (${formatFaNumber(stats.masteryPct ?? 0)}٪)`
    )
  );

  const dirNoticeBanner = catalogPreparing
    ? el('div', { className: 'alert-warning', role: 'status', style: { fontSize: '0.84rem' } },
        'در حال آماده‌سازی فهرست فارسی… آمار تخصصی این جهت پس از تکمیل فهرست دوزبانه محاسبه می‌شود.'
      )
    : (isCatalogEmpty
        ? el('div', { className: 'gemini-card muted', role: 'status', style: { fontSize: '0.84rem', padding: '12px 16px' } },
            'در جهت فعال واژه‌ای موجود نیست.'
          )
        : null);

  // 2. Single Gemini Card with 3 Pastel Summary Tiles (دقت این جهت، تمرین‌های این جهت، واژه‌های تمرین‌شده)
  const dirAccuracyDisplay = isCatalogEmpty
    ? 'واژه‌ای موجود نیست'
    : (hasDirHistory ? `${formatFaNumber(dirAccuracy)}٪` : 'بدون سابقه');

  const topSummaryCard = el('div', { className: 'gemini-card' },
    el('div', { className: 'pastel-grid-3' },
      el('div', { className: 'pastel-tile tone-green' },
        svgIcon('checkCircle', 20),
        el('div', { className: 'pastel-tile-val', style: hasDirHistory ? {} : { fontSize: '0.98rem' } }, dirAccuracyDisplay),
        el('div', { className: 'pastel-tile-title' }, 'دقت این جهت')
      ),
      el('div', { className: 'pastel-tile tone-teal' },
        svgIcon('bolt', 20),
        el('div', { className: 'pastel-tile-val' }, formatFaNumber(dirTotalReviews)),
        el('div', { className: 'pastel-tile-title' }, 'تعداد تمرین‌های این جهت')
      ),
      el('div', { className: 'pastel-tile tone-purple' },
        svgIcon('clipboardCheck', 20),
        el('div', { className: 'pastel-tile-val' }, formatFaNumber(pCounts.PRACTICED || 0)),
        el('div', { className: 'pastel-tile-title' }, 'واژه‌های تمرین‌شده')
      )
    )
  );

  // 3. Retention & Memory Stability Donut Card (شاخص پایداری و ماندگاری حافظه جهت فعال)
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

  const retentionScore = ret.retentionScore ?? 0;
  const retentionPill = !hasDirHistory
    ? { label: isCatalogEmpty ? 'واژه‌ای موجود نیست' : 'بدون سابقه', tone: 'tone-blue' }
    : retentionScore >= 75
      ? { label: 'عالی', tone: 'tone-green' }
      : retentionScore >= 45
        ? { label: 'مناسب', tone: 'tone-blue' }
        : { label: 'در حال رشد', tone: 'tone-amber' };

  const youngText = ret.youngRetention == null ? 'بدون سابقه' : `${formatFaNumber(ret.youngRetention)}٪`;
  const matureText = ret.matureRetention == null ? 'بدون سابقه' : `${formatFaNumber(ret.matureRetention)}٪`;

  const retentionCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead(
      'شاخص پایداری و ماندگاری حافظه (جهت فعال)',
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
      el('span', {}, `کلمات تمرین‌شده جهت: ${formatFaNumber(ret.practicedActive ?? (pCounts.PRACTICED || 0))} از ${formatFaNumber(ret.totalActive ?? stats.totalConcepts)} • آموخته‌شده: ${formatFaNumber(learnedCnt)}`),
      el('span', {}, `جوان: ${youngText} • بالغ: ${matureText}`)
    )
  );

  // 5. Upcoming Forecast 3-Column Card (پیش‌بینی موعد مرورهای آینده جهت فعال)
  const forecastList = stats.upcomingForecast || [];
  const fSum = stats.upcomingForecastSummary;
  const dueTomorrow = fSum ? fSum.tomorrow : (forecastList[0]?.dueCount || 0);
  const dueNext3 = fSum ? fSum.next3Days : forecastList.slice(0, 3).reduce((acc, f) => acc + (f.dueCount || 0), 0);
  const dueNext7 = fSum ? fSum.next7Days : forecastList.slice(0, 7).reduce((acc, f) => acc + (f.dueCount || 0), 0);
  const overdueCnt = fSum?.overdueCount || 0;

  const forecastCard = el('div', { className: 'gemini-card' },
    geminiSectionHead(
      'پیش‌بینی موعد مرورهای آینده (جهت فعال)',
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

  // 7. Study Habits (Golden Hours - Account-Wide) & Category Mastery (Direction-Scoped)
  const hourBuckets = accountStats.studyHourBuckets || stats.studyHourBuckets || [];
  const peakBucket = hourBuckets.find((b) => b.isPeak) || null;
  const topCategories = stats.categoryMastery || [];

  const habitsAndCategoriesGrid = el('div', { className: 'grid-2' },
    el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
      geminiSectionHead('عادات مطالعه و ساعات طلایی (کل حساب)', 'clock', 'tone-amber'),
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
            el('span', { style: { fontWeight: 800, color: b.count === 0 ? 'var(--text-muted)' : (b.accuracy >= 80 ? 'var(--success)' : 'var(--warning)') } },
              b.count > 0 ? `${formatFaNumber(b.count)} مرور • ${formatFaNumber(b.accuracy)}٪` : 'بدون سابقه'
            )
          ),
          el('div', { className: 'progress-track' },
            el('div', { className: `progress-fill ${b.isPeak ? 'fill-amber' : 'fill-blue'}`, style: { width: `${b.count > 0 ? b.accuracy : 0}%` } })
          )
        )
      )
    ),
    el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
      geminiSectionHead('میزان تسلط به تفکیک موضوعات (جهت فعال)', 'category', 'tone-purple'),
      topCategories.length === 0
        ? el('p', { className: 'muted', style: { margin: 0 } }, 'هنوز دسته‌بندی واجد شرایطی ثبت نشده است.')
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

  // 8. Accuracy Breakdown Card (دقت مرور در جهت فعال: امروز / این هفته / این ماه / مجموع کل)
  const accuracyCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
    geminiSectionHead('دقت مرور (جهت فعال)', 'checkCircle', 'tone-green'),
    isCatalogEmpty
      ? el('p', { className: 'muted', style: { margin: 0 } }, 'در این جهت واژه‌ای موجود نیست.')
      : null,
    ...[
      { title: 'امروز', data: accBrk.today, fill: 'fill-blue' },
      { title: 'این هفته', data: accBrk.week, fill: 'fill-teal' },
      { title: 'این ماه', data: accBrk.month, fill: 'fill-purple' },
      { title: 'مجموع کل', data: accBrk.allTime, fill: 'fill-green' },
    ].map((row) => {
      const hasBucketSamples = Number(row.data?.total || 0) > 0;
      return el('div', { className: 'stack', style: { gap: '4px' } },
        el('div', { className: 'row-between', style: { fontSize: '0.84rem' } },
          el('strong', {}, row.title),
          el('span', { className: 'muted', style: { fontWeight: 700 } },
            hasBucketSamples
              ? `${formatFaNumber(row.data.accuracy)}٪ (${formatFaNumber(row.data.correct)} از ${formatFaNumber(row.data.total)})`
              : 'بدون سابقه'
          )
        ),
        el('div', { className: 'progress-track' },
          el('div', { className: `progress-fill ${row.fill}`, style: { width: `${hasBucketSamples ? row.data.accuracy : 0}%` } })
        )
      );
    })
  );

  // 9. Tiered Achievements (دستاوردهای زنجیره‌ای)
  const unlockedCount = (state.achievements || []).filter((a) => Boolean(a.unlockedAt)).length;
  const totalAchSlots = Math.max(20, groups.length * 4);
  const overallAchPct = Math.round((unlockedCount / totalAchSlots) * 100);

  const achSummaryCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
    geminiSectionHead(
      'دستاوردهای زنجیره‌ای (حفظ پیشرفت قبلی هنگام تغییر جهت)',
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
    accountSectionTitle,
    streakStrip,
    accountSummaryCard,
    chartCard,
    directionSectionTitle,
    dirNoticeBanner,
    topSummaryCard,
    retentionCard,
    forecastCard,
    stagesAndDiffGrid,
    accuracyCard,
    habitsAndCategoriesGrid,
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
            `${state.user?.email || state.user?.username || ''} • نسخهٔ کتابخانه: ${formatFaNumber(state.globalRevision)}`
          )
        )
      )
    ),
    el('button', {
      type: 'button',
      className: 'btn btn-secondary',
      style: { width: '100%', minHeight: '44px', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' },
      onClick: () => actions.openEditProfileModal(),
    }, svgIcon('edit', 16), 'ویرایش پروفایل و رمز عبور'),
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

  // Card 1B: Subscription & Access Status (وضعیت اشتراک و دسترسی)
  const entitlement = actions?.getCurrentEntitlement?.() || state.subscriptionEntitlement || null;
  const subQuota = getRemainingDailyQuota(entitlement, state.historyRows);
  const subStatusMeta = STATUS_META[entitlement?.status || 'FREE'] || STATUS_META.FREE;
  const browserTz = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; }
  })();
  const planTitleWithDays = entitlement?.planDays
    ? `${entitlement.planLabel} (${formatFaNumber(entitlement.planDays)} روزه)`
    : (entitlement?.planLabel || 'پایه');

  let subDetailText = 'حساب شما از دسترسی کامل برخوردار است.';
  if (entitlement?.needsOnlineVerification) {
    subDetailText = 'برای بررسی اعتبار به اینترنت وصل شوید. تا زمان اتصال مجدد، دسترسی پایه برقرار است.';
  } else if (entitlement?.enforcementEnabled === false) {
    subDetailText = 'سیاست محدودیت اشتراک در حال حاضر غیرفعال است و همه قابلیت‌ها برای حساب شما باز هستند.';
  } else if (entitlement?.status === 'UNLIMITED') {
    subDetailText = 'اشتراک نامحدود برای حساب شما فعال است.';
  } else if (entitlement?.status === 'EXPIRING_SOON') {
    subDetailText = `اشتراک شما در تاریخ ${formatFaUtcDate(entitlement.expiresAt, entitlement.timeZone)} (${formatFaNumber(entitlement.daysRemaining)} روز دیگر) منقضی می‌شود. با تمدید پیش از پایان مهلت، دسترسی کامل بدون وقفه ادامه می‌یابد.`;
  } else if (entitlement?.status === 'ACTIVE') {
    subDetailText = `اعتبار کامل تا تاریخ ${formatFaUtcDate(entitlement.expiresAt, entitlement.timeZone)} (${formatFaNumber(entitlement.daysRemaining)} روز باقی‌مانده).`;
  } else if (entitlement?.status === 'PAUSED') {
    subDetailText = `اشتراک شما موقتاً متوقف شده و ${formatFaNumber(entitlement.daysRemaining)} روز باقی‌مانده برایتان ذخیره است. تا زمان ادامه اشتراک، دسترسی پایه فعال است.`;
  } else if (entitlement) {
    const capN = formatFaNumber(entitlement.entitlements?.maxDailyReviews ?? entitlement.policy?.dailyFreeCap ?? DEFAULT_POLICY.dailyFreeCap);
    const stageN = formatFaNumber(entitlement.entitlements?.maxNewPublicStage ?? entitlement.policy?.maxFreeStage ?? DEFAULT_POLICY.maxFreeStage);
    subDetailText = `هم‌اکنون در حالت پایه هستید: تا ${capN} پاسخ روزانه (باقیمانده امروز: ${formatFaNumber(subQuota.remaining)})، معرفی کلمات عمومی تازه تا مرحله ${stageN}، و دسترسی باز به مرور کلمات تمرین‌شده، همگام‌سازی و پشتیبان‌گیری.`;
  }

  const subscriptionCard = entitlement
    ? el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
        geminiSectionHead(
          'اشتراک و مهلت دسترسی',
          'verified',
          subStatusMeta.tone,
          el('span', { className: `status-pill ${subStatusMeta.tone}` }, subStatusMeta.label)
        ),
        el('div', { className: 'stat-tile stack', style: { gap: '6px', textAlign: 'right' } },
          el('strong', { style: { fontSize: '0.95rem' } }, planTitleWithDays),
          el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem', lineHeight: '1.65' } }, subDetailText),
          el('div', { className: 'muted', style: { fontSize: '0.78rem' } },
            `تاریخ پایان: ${entitlement.isUnlimited ? 'بدون انقضا' : formatFaUtcDate(entitlement.expiresAt, entitlement.timeZone)} • منطقه زمانی: ${entitlement.timeZone || 'UTC'}`
          )
        ),
        el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: Boolean(state.subscriptionRefreshing),
            onClick: () => actions.refreshSubscriptionStatus(),
          }, state.subscriptionRefreshing ? 'در حال بررسی...' : 'بررسی مجدد اشتراک'),
          browserTz && browserTz !== entitlement.serverTimeZone
            ? el('button', {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                onClick: () => actions.syncAccountTimeZone(browserTz),
              }, `ثبت منطقه زمانی (${browserTz})`)
            : null
        )
      )
    : null;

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
  const canActivateFsrs = entitlement ? Boolean(entitlement.entitlements?.canActivateFsrs) : true;
  const fsrsActivationLocked = !canActivateFsrs && curAlgo !== 'FSRS';
  const algoCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead('الگوریتم زمان‌بندی مرور', 'cpu', 'tone-blue'),
    el('div', { className: 'seg-row-3' },
      ...[
        { id: 'YADIN', title: 'یادین', sub: 'لایتنر کلاسیک' },
        { id: 'SM2', title: 'SM-2', sub: 'سوپرممو' },
        { id: 'FSRS', title: 'FSRS', sub: fsrsActivationLocked ? 'نیازمند اشتراک' : 'هوشمند مدرن' },
      ].map((al) => {
        const locked = al.id === 'FSRS' && fsrsActivationLocked;
        return el('button', {
          type: 'button',
          className: `seg-btn ${curAlgo === al.id ? 'active-purple' : ''}`,
          style: { minHeight: '58px', opacity: locked ? 0.65 : 1 },
          onClick: () => {
            if (locked) {
              actions.showToast?.('فعال‌سازی جدید FSRS نیازمند اشتراک فعال است.', 'info');
              return;
            }
            if (curAlgo === 'FSRS' && al.id !== 'FSRS' && !canActivateFsrs) {
              const confirmed = window.confirm(
                'الگوریتم FSRS هم‌اکنون برای شما فعال است و در حالت پایه نیز ادامه می‌یابد. اگر آن را به الگوریتم دیگری تغییر دهید، فعال‌سازی دوبارهٔ FSRS تا زمان تمدید اشتراک امکان‌پذیر نخواهد بود. آیا مطمئن هستید؟'
              );
              if (!confirmed) return;
            }
            actions.updateSettingPatch({ reviewAlgorithm: al.id }, { silent: true });
          },
        },
          el('span', {}, al.title),
          el('span', { className: 'seg-btn-sub' }, al.sub)
        );
      })
    ),
    !canActivateFsrs && curAlgo === 'FSRS'
      ? el('div', { className: 'alert-warning', style: { fontSize: '0.8rem' } },
          'FSRS پیشین شما در حالت پایه نیز بدون تغییر ادامه پیدا می‌کند؛ در صورت خروج از FSRS، بازگشت به آن نیازمند اشتراک فعال خواهد بود.'
        )
      : null,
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
      'پشتیبان JSON شامل تمام کلمات شخصی، پیشرفت لایتنر/FSRS، تاریخچه و تنظیمات است و با نسخه اندروید کاملاً سازگار است.'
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
  const currentVerCode = Number(appMeta.versionCode || 180);
  const currentVerName = appMeta.versionName || '2.6';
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
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block', whiteSpace: 'pre-line' } },
        '• یادین (لایتنر): ۴ مرحله ثابت (روزانه ۱ روز، هفتگی ۷ روز، ماهانه ۳۰ روز، یادگرفته)؛ با هر پاسخ غلط به روزانه بازمی‌گردد.\n• SM-2: زمان‌بندی پویا با ضریب آسانی (EF) اختصاصی و ۴ درجه کیفیت پاسخ.\n• FSRS مدرن: مدل سه‌مؤلفه‌ای حافظه (پایداری، دشواری و احتمال بازیابی) با نرخ ماندگاری قابل تنظیم (۸۵٪ تا ۹۵٪).'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۳. کتابخانه، سطل زباله و مدیریت دسته‌بندی‌های شخصی'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'جستجو در کتابخانه بدون نیاز به اعراب اسپانیایی (آکسان/تیلده) یا نیم‌فاصله فارسی کار می‌کند. با فیلتر «سطل زباله» می‌توانید کلمات شخصی حذف‌شده را مشاهده و با یک کلیک بازیابی کنید. در پنجره «مدیریت دسته‌ها» نیز امکان ساخت، تغییر نام و حذف دسته‌های شخصی وجود دارد.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۴. ورود گروهی هوشمند (متن و فایل‌های اکسل، CSV، JSON و TXT)'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'می‌توانید کلمات را با چسباندن متن یا آپلود فایل‌های TXT، CSV، TSV، JSON و XLSX وارد کنید؛ دسته‌های موجود در فایل به‌طور خودکار ساخته می‌شوند. پیش از ثبت نهایی، موارد مشکوک در صفحه «بازبینی دستی» (همراه با دکمه انتقال متن دوم به یادداشت) به شما نمایش داده می‌شوند و سیاست‌های ادغام، رد، جایگزینی یا ثبت جداگانه برای تکراری‌ها در دسترس است.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۵. پالایش و ادغام هوشمند کتابخانه'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'ابزار «پالایش و ادغام» به‌صورت خودکار علائم اسپانیایی (¿/¡)، نیم‌فاصله فارسی و جفت‌های تکراری (هم‌کلید، El/La، مفرد/جمع، مذکر/مؤنث) را شناسایی کرده و هنگام ادغام، بالاترین پیشرفت لایتنر/SM-2/FSRS، بیشترین سطح سختی، ستاره‌های مخزن مهم و ارتباط‌های معنایی کلمات را بدون از دست رفتن اطلاعات ترکیب می‌کند.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۶. مخزن کلمات مهم (★)، روابط معنایی و همگام‌سازی OTA'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'کلمات دشوار یا کلیدی را با ستاره (★) به مخزن کلمات مهم اضافه کنید تا هر زمان خواستید بدون دستکاری فواصل SRS تمرین آزاد انجام دهید. تمام تغییرات کتابخانه، دسته‌ها، سطل زباله و پیشرفت شما بین وب و اندروید دوطرفه همگام‌سازی می‌شوند.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۷. مسیر ۲۰ مرحله‌ای و تفاوت «اولویت مرحله‌ای» با «فیلتر کردن»'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block', marginBottom: '8px' } },
        'بیش از ۱۳٬۰۰۰ تا ۱۴٬۰۰۰ لغت، اصطلاح و جمله در یک مسیر آموزشی ۲۰ مرحله‌ای مرتب شده‌اند تا افراد مبتدی از لغات پایه شروع کنند و سردرگم نشوند. این مراحل قفل اجباری ندارند و اگر در مرحله‌ای کلمه نباشد برنامه خودکار از مرحله بعد می‌آورد. همچنین اولویت فقط ترتیب را منظم می‌کند؛ زبان‌آموزان متوسط یا پیشرفته که نمی‌خواهند از صفر شروع کنند، می‌توانند از فیلترهای بالای صفحه مرور یا کتابخانه استفاده کنند تا فقط روی موضوع، سطح سختی یا جملات دلخواه تمرکز کنند.'
      ),
      (() => {
        const phases20 = [
          {
            title: 'فاز اول: بقای زبانی، زمان حال و ارتباطات پایه (مراحل ۱ تا ۶ — سطح A1)',
            stages: [
              'مرحله ۱ (سطح ۰ تا A1 پایه): احوال‌پرسی و تعارفات ضروری، ضمایر فاعلی پایه، حروف اضافه و ربط حیاتی، اعداد ۱ تا ۲۰، رنگ‌های اصلی، اعضای درجه‌یک خانواده، نیازهای فوری روزمره و پرکاربردترین افعال فقط در حالت مصدر (بدون صرف).',
              'مرحله ۲ (سطح A1): خوراکی‌ها و نوشیدنی‌های رایج، روزهای هفته، قیدهای زمان پایه، صفت‌های دوقطبی پرکاربرد، کلمات پایه حرکت و جهت، به همراه صرف حال ساده فقط برای اول‌شخص و دوم‌شخص مفرد و عبارات ۲ تا ۴ کلمه‌ای ضروری.',
              'مرحله ۳ (سطح A1): مکان‌ها و حمل‌ونقل شهری، اعضای اصلی بدن و نیاز پزشکی فوری، وسایل ضروری منزل، به همراه صرف حال ساده برای سوم‌شخص مفرد و خطاب محترمانه، ساختارهای مکانی و دردی پایه، و مصدرهای رده دوم.',
              'مرحله ۴ (سطح A1 تکمیلی): درخواست‌های کوتاه خرید و رستوران، پوشاک پایه، آب‌وهوای روزمره و قیدهای مکان پایه، به همراه صرف حال ساده برای تمامی ضمایر جمع، افعال بازتابی ساده و صورت‌های امری خیلی کوتاه و پرتکرار روزمره.',
              'مرحله ۵ (سطح A1–A2): تکمیل کلمات خانه و شغل‌های رایج، قیدهای مقدار و تکرار، جملات پرسشی و منفی روزمره با واژه‌های پرسشی، مصدر افعال سطح متوسط، صرف افعال بی‌قاعده پرتکرار در حال ساده و ساختارهای توانی و الزامی با مصدر.',
              'مرحله ۶ (سطح A1+–A2): کلمات و عبارات متوسط آشپزی، لوازم و امور منزل، روابط خانوادگی گسترده‌تر، ترکیب‌های کوتاه «فعل و مفعول مستقیم» در موقعیت‌های روزمره و افعال بیان علاقه و احساس در سطح پایه.',
            ],
          },
          {
            title: 'فاز دوم: آینده نزدیک، استمرار و ورود به زمان‌های گذشته (مراحل ۷ تا ۱۲ — سطح A2 تا B1)',
            stages: [
              'مرحله ۷ (سطح A2 پایه): کلمات کاربردی متوسط در سفر، تفریح و محیط کار، عبارات موقعیتی کوتاه، ساختار آینده نزدیک (قصد و برنامه‌ریزی) به عنوان پل ورود به آینده و مصدر افعال سطح متوسط.',
              'مرحله ۸ (سطح A2): صفت‌های توصیفی رفتار و کیفیت اشیا، احساسات روزمره، جملات کوتاه مکالمه‌ای (تا حدود ۶ کلمه در سطح متوسط) و ساختار حال استمراری برای توصیف کارهای در حال انجام.',
              'مرحله ۹ (سطح A2 تکمیلی): قیدها و نشانه‌های گذشته نزدیک یا نامعین، ربط‌دهنده‌های پایه گفتگو، جملات مکالمه‌ای واقعی، ساختار ماضی نقلی (گذشته متصل به حال) برای تمام ضمایر و صفت‌های مفعولی بی‌قاعده پرکاربرد.',
              'مرحله ۱۰ (سطح B1 پایه): نشانه‌های زمانی گذشته قطعی و دور، تک‌واژه‌های سطح بالاتر روزمره در خوراکی‌ها و امور منزل، و صرف گذشته ساده (ماضی مطلق) برای تمام ضمایر در افعال باقاعده و بی‌قاعده اصلی.',
              'مرحله ۱۱ (سطح B1): اسم‌ها، صفت‌ها و قیدهای سطح بالاتر در مفاهیم عمومی و ویژگی‌های شخصیتی، مصدر افعال سطح بالاتر، و صرف گذشته استمراری برای تمام ضمایر جهت بیان عادت‌ها، خاطرات و توصیف پس‌زمینه.',
              'مرحله ۱۲ (سطح B1 تکمیلی): کلمات سطح بالاتر در کسب‌وکار، سفر، ورزش و سلامت غیرعامی، ربط‌دهنده‌های روایتی، صورت‌های فعلی غیرمصدر سطح بالاتر و جملات روایتی با ترکیب هم‌زمان گذشته ساده و گذشته استمراری.',
            ],
          },
          {
            title: 'فاز سوم: آینده، شرطی، وجه التزامی و عبارات پیچیده (مراحل ۱۳ تا ۱۶ — سطح B1+ تا B2)',
            stages: [
              'مرحله ۱۳ (سطح B1+): عبارت‌ها و جملات سطح بالاتر در مکالمات روزمره، تعاملات اداری، قول‌وقرارها، خرید و رستوران، به همراه صرف آینده ساده در تمام ضمایر (باقاعده و بی‌قاعده اصلی).',
              'مرحله ۱۴ (سطح B2 پایه): درخواست‌های مؤدبانه و رسمی، توصیه‌ها و هشدارها، عبارت‌های کاربردی خودرو و قوانین حرکت، به همراه صرف زمان شرطی برای تمام ضمایر و صورت‌های کامل امری رسمی و منفی.',
              'مرحله ۱۵ (سطح B2): عبارت‌های ۲ تا ۵ کلمه‌ای سطح بالاتر در کار، قراردادها، پزشکی، سفر و مقررات شهر، به همراه صرف وجه التزامی حال در تمام ضمایر و ساختارهای بیان آرزو، تردید، الزام، احساس و هدف.',
              'مرحله ۱۶ (سطح B2 تکمیلی): اصطلاحات نیمه‌شفاف رایج، عبارت‌های فعلی مرکب و هم‌آیی‌های طبیعی گفتار بومی، به همراه جملات مرکب چندبندی و ترکیب‌های فعلی استمراری و تکراری رایج.',
            ],
          },
          {
            title: 'فاز چهارم: اصطلاحات بومی، زبان رسمی، ضرب‌المثل‌ها و کلمات تخصصی (مراحل ۱۷ تا ۲۰ — سطح B2+ تا C1/C2)',
            stages: [
              'مرحله ۱۷ (سطح B2+ تا C1): اصطلاحات کنایی و غیرشفاف، تعابیر خودمانی و محاوره‌ای بومی، کاربردهای استعاری افعال و تک‌واژه‌ها و عبارات دشوار روزمره که معنای مستقیم لغوی ندارند.',
              'مرحله ۱۸ (سطح C1): کلمات و عبارت‌های کوتاه رسمی، ادبی و انتزاعی در حوزه‌های اقتصاد، حقوق، علوم، ادبیات و مفاهیم کم‌تکرار، به همراه مصدرها و صرف‌های رسمی یا ادبی مثل التزامی گذشته.',
              'مرحله ۱۹ (سطح C1–C2): جملات کامل بلند و چندبخشی در روایت‌ها و متون دقیق، ضرب‌المثل‌ها و تعابیر فرهنگی، ترکیب چند بند دستوری با ضمایر موصولی پیچیده و زمان‌های مرکب گذشته، شرطی و التزامی.',
              'مرحله ۲۰ (سطح C2 تخصصی — قله تسلط): کلمات و اصطلاحات کاملاً تخصصی و فنی دقیق (پزشکی بالینی، حقوق، فنی خودرو، مهندسی و مالی)، ساختارهای رسمی مجهول و ترکیب‌های اسمی‌شده تخصصی.',
            ],
          },
        ];

        const stagesWrap = el('div', { className: 'stack', style: { display: 'none', gap: '8px', marginTop: '8px' } },
          ...phases20.map((phase) =>
            el('div', {
              className: 'surface-card',
              style: { padding: '10px 12px', borderRadius: '10px', background: 'var(--surface)' },
            },
              el('strong', { style: { display: 'block', fontSize: '0.8rem', marginBottom: '6px', color: 'var(--primary)' } }, phase.title),
              el('div', { className: 'stack', style: { gap: '4px' } },
                ...phase.stages.map((st) =>
                  el('span', { className: 'muted', style: { fontSize: '0.75rem', lineHeight: '1.65', display: 'block' } }, st)
                )
              )
            )
          )
        );

        let stagesOpen = false;
        const toggleStagesBtn = el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          style: { borderRadius: '10px', alignSelf: 'flex-start' },
          onClick: () => {
            stagesOpen = !stagesOpen;
            stagesWrap.style.display = stagesOpen ? 'flex' : 'none';
            toggleStagesBtn.textContent = stagesOpen
              ? 'بستن جزئیات ۲۰ سطح آموزشی'
              : 'مشاهده جزئیات ۲۰ سطح آموزشی (مراحل ۱ تا ۲۰)';
          },
        }, 'مشاهده جزئیات ۲۰ سطح آموزشی (مراحل ۱ تا ۲۰)');

        return el('div', { className: 'stack', style: { gap: '6px' } }, toggleStagesBtn, stagesWrap);
      })()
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
      'یادین یک اپلیکیشن و برنامهٔ پیشرفته، جامع و کاربردی برای یادگیری کلمات، اصطلاحات و جملات زبان اسپانیایی است که بر پایه سه موتور علمی تکرار فاصله‌دار (لایتنر یادین، SuperMemo 2 و FSRS مدرن)، بیش از ۱۳٬۰۰۰ تا ۱۴٬۰۰۰ واژه در مسیر آموزشی ۲۰ مرحله‌ای، شبکه روابط معنایی و ریشه‌شناسی، و همگام‌سازی ابری دوطرفه بین اندروید و وب‌اپلیکیشن طراحی شده است.'
    ),
    el('div', { className: 'grid-2', style: { gap: '10px' } },
      el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
        el('strong', { style: { display: 'block', fontSize: '0.86rem', marginBottom: '4px' } }, '📚 بیش از ۱۳٬۰۰۰ واژه و اصطلاح'),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'بیش از ۱۳٬۰۰۰ تا ۱۴٬۰۰۰ واژه، اصطلاح و جمله در ۲۴ دسته موضوعی و مسیر ۲۰ مرحله‌ای به همراه تلفظ صوتی (TTS).')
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
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'امکان نشان‌دار کردن کلمات کلیدی برای تمرین آزاد و بدون محدودیت زمانی.')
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
    subscriptionCard,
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

  const isFaPrompt = String(concept.languageCode || '').toLowerCase() === 'fa';
  const faPromptTitle = concept.fullText || faRows[0]?.text || '';
  const detailHeading = isFaPrompt
    ? el('div', { className: 'row-between', style: { gap: '10px' } },
        el('h2', { className: 'fa-text', dir: 'rtl', style: { margin: 0, fontSize: '1.6rem' } }, faPromptTitle),
        el('span', { className: 'badge badge-primary' }, 'fa ← es')
      )
    : el('div', { className: 'row-between', style: { gap: '10px' } },
        el('h2', { className: 'es-text', dir: 'ltr', style: { margin: 0, fontSize: '1.6rem' } }, primaryEs),
        primaryEs ? el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => speakSpanish(primaryEs, state.settings),
        }, svgIcon('volume', 16), 'تلفظ') : null
      );
  const detailTranslations = isFaPrompt
    ? el('div', { className: 'translation-list' },
        ...esRows.map((row) =>
          el('div', { className: 'translation-item stack', style: { gap: '4px' } },
            el('div', { className: 'row-between', style: { gap: '8px' } },
              el('div', { className: 'translation-item-main es-text', dir: 'ltr' }, row.text),
              state.settings.ttsEnabled !== false
                ? el('button', {
                    type: 'button',
                    className: 'btn btn-secondary btn-sm',
                    'aria-label': `تلفظ ${row.text}`,
                    onClick: () => speakSpanish(row.text, state.settings),
                  }, svgIcon('volume', 14))
                : null
            ),
            row.note ? el('div', { className: 'translation-item-note' }, row.note) : null
          )
        )
      )
    : el('div', { className: 'translation-list' },
        ...faRows.map((row) =>
          el('div', { className: 'translation-item' },
            el('div', { className: 'translation-item-main', dir: 'rtl' }, row.text),
            row.note ? el('div', { className: 'translation-item-note' }, row.note) : null
          )
        )
      );

  return el('div', { className: 'modal-card stack' },
    el('div', { className: 'row-between' },
      el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        el('span', { className: 'badge' }, concept.entryType || 'WORD'),
        concept.scope === 'personal'
          ? el('span', { className: 'badge badge-primary' }, 'واژه شخصی')
          : el('span', { className: 'badge badge-success' }, isFaPrompt ? 'نسخه خواندنی دوزبانه' : 'کتابخانهٔ عمومی')
      ),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
    ),
    detailHeading,
    detailTranslations,
    (!isFaPrompt && esRows.length > 1)
      ? el('div', { className: 'text-sm text-muted', dir: 'ltr' }, `املاهای دیگر: ${esRows.slice(1).map((r) => r.text).join('، ')}`)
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
          el('strong', { style: { fontSize: '0.9rem' } }, `کلمات مرتبط (${formatFaNumber(relations.length)})`)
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
      ? el('div', { className: 'stack', style: { gap: '8px' } },
          concept.active === false
            ? el('div', { className: 'alert-warning' },
                'این واژه در سطل زباله قرار دارد و در جلسات مرور عادی شرکت داده نمی‌شود.'
              )
            : null,
          el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
            concept.active === false
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-primary',
                  onClick: () => actions.reactivatePersonalWord(concept),
                }, 'بازیابی واژه ♻️')
              : null,
            el('button', {
              type: 'button',
              className: concept.active === false ? 'btn btn-secondary' : 'btn btn-primary',
              onClick: () => actions.openPersonalWordModal(concept),
            }, 'ویرایش واژه'),
            concept.active !== false
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-danger',
                  onClick: () => actions.deletePersonalWord(concept),
                }, 'انتقال به سطل زباله')
              : null
          )
        )
      : (state.user?.role === 'admin' && !isFaPrompt)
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
                }, draft?.operation === 'upsert' ? 'ادامه ویرایش پیش‌نویس' : 'ویرایش در کتابخانهٔ عمومی'),
                el('button', {
                  type: 'button',
                  className: 'btn btn-danger',
                  onClick: () => actions.adminStageGlobalDelete(concept),
                }, 'بایگانی از کتابخانهٔ عمومی')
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

      const contents = mergePersonalWordContents(editingConcept?.contents, [
        { languageCode: 'es', contentType: 'term', text: esText, translationIndex: 0 },
        ...faLines.map((line, i) => ({
          languageCode: 'fa',
          contentType: 'translation',
          text: line,
          note: i === 0 ? note : null,
          translationIndex: i,
        })),
      ]);
      const preservedCategoryIds = mergePersonalWordCategoryIds(editingConcept, catId);

      await actions.savePersonalWord(editingConcept?.id || null, {
        entryType,
        grammarRole,
        isNegative,
        defaultDifficulty: diff,
        categoryId: catId || preservedCategoryIds[0] || null,
        categoryIds: preservedCategoryIds,
        contents,
      });
    },
  },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, isEdit ? 'ویرایش کلمه شخصی' : 'افزودن کلمه شخصی جدید'),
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
        el('label', { for: 'pw-type' }, 'نوع کلمه'),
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
    el('button', { type: 'submit', className: 'btn btn-primary' }, isEdit ? 'ذخیره تغییرات' : 'ثبت کلمه شخصی')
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
  MERGE: 'ادغام معانی جدید با واژه موجود در کتابخانهٔ عمومی / صف انتظار (پیش‌فرض)',
  REPLACE: 'جایگزینی کامل با اطلاعات جدید در صف انتظار',
  SKIP: 'رد کردن کلمات موجود در کتابخانهٔ عمومی یا صف انتظار',
  SEPARATE: 'ثبت به‌عنوان کلمه عمومی جداگانه در صف انتظار',
};

const DUPLICATE_POLICY_LABELS_PERSONAL = {
  MERGE: 'ادغام معانی جدید با واژه شخصی موجود (پیش‌فرض)',
  REPLACE: 'جایگزینی کامل واژه شخصی موجود با ورودی جدید',
  SKIP: 'رد کردن کلمات موجود در کتابخانه',
  SEPARATE: 'ثبت به‌عنوان کلمه جداگانه',
};

function buildHeadwordLookupIndex(concepts) {
  const byCanon = new Map();
  const byAccent = new Map();

  for (const item of concepts || []) {
    const es = item.es;
    if (!es) continue;
    const ck = canonicalKey(es);
    const an = analyzeSpanishHeadword(es);
    if (ck && !byCanon.has(ck)) byCanon.set(ck, item);
    if (an.accentInsensitiveKey) {
      if (!byAccent.has(an.accentInsensitiveKey)) byAccent.set(an.accentInsensitiveKey, []);
      byAccent.get(an.accentInsensitiveKey).push({ ...item, analysis: an });
    }
  }

  return {
    findMatch(sourceText) {
      const ck = canonicalKey(sourceText);
      if (ck && byCanon.has(ck)) return { item: byCanon.get(ck), tier: 'exact' };

      const an = analyzeSpanishHeadword(sourceText);
      if (!an.accentInsensitiveKey) return null;

      const accentMatches = byAccent.get(an.accentInsensitiveKey);
      if (accentMatches && accentMatches.length > 0) {
        return { item: accentMatches[0], tier: 'accent' };
      }

      // 3. Plural -> Singular
      for (const sKey of spanishSingularCandidateKeys(an)) {
        const cands = byAccent.get(sKey) || [];
        const match = cands.find((cand) => isSpanishPhrasePluralOf(an, cand.analysis));
        if (match) return { item: match, tier: 'plural' };
      }

      // 4. Masc <-> Fem partner
      for (const gKey of spanishGenderPartnerCandidateKeys(an)) {
        const cands = byAccent.get(gKey) || [];
        const match = cands.find((cand) => isSpanishMasculineFemininePair(an, cand.analysis));
        if (match) return { item: match, tier: 'gender' };
      }

      return null;
    },
  };
}

/**
 * Personal Category Manager Modal (Android parity: create, rename, delete personal categories).
 */
export function buildCategoryManagerModal(ctx) {
  const { state, actions } = ctx;
  let editingId = null;
  let editingName = '';
  let busy = false;

  const host = el('div', { className: 'modal-card stack' });

  function countWordsInCategory(catId) {
    let cnt = 0;
    for (const c of state.allConcepts || []) {
      if (c.active === false) continue;
      const ids = Array.isArray(c.categoryIds) ? c.categoryIds : [];
      if (c.categoryId === catId || ids.includes(catId)) cnt++;
    }
    return cnt;
  }

  function renderBody() {
    clear(host);
    const personalCats = (state.categories || []).filter((c) => c.scope === 'personal');
    const newInput = el('input', {
      type: 'text',
      id: 'new-cat-mgr-input',
      className: 'input',
      placeholder: 'نام دسته‌بندی شخصی جدید (مثلاً اصطلاحات سفر)...',
      disabled: busy,
    });

    const createForm = el('form', {
      className: 'row',
      style: { gap: '8px', alignItems: 'stretch' },
      onSubmit: async (e) => {
        e.preventDefault();
        if (busy) return;
        const val = String(newInput.value || '').trim();
        if (!val) return;
        busy = true;
        renderBody();
        try {
          await actions.createPersonalCategoryInline(val);
        } finally {
          busy = false;
          if (host.isConnected) renderBody();
        }
      },
    },
      el('div', { style: { flex: '1 1 200px' } }, newInput),
      el('button', {
        type: 'submit',
        className: 'btn btn-primary btn-sm',
        disabled: busy,
        style: { minHeight: '44px' },
      }, svgIcon('plus', 16), 'افزودن')
    );

    const listEl = personalCats.length === 0
      ? el('div', { className: 'empty-state', style: { padding: '20px 12px' } },
          'هنوز دسته‌بندی شخصی نساخته‌اید. از کادر بالا یک دسته‌بندی جدید اضافه کنید.'
        )
      : el('div', { className: 'stack', style: { gap: '8px', maxHeight: '320px', overflowY: 'auto' } },
          ...personalCats.map((cat) => {
            const wordCount = countWordsInCategory(cat.id);
            const isEditing = editingId === cat.id;

            if (isEditing) {
              const editInput = el('input', {
                type: 'text',
                className: 'input',
                value: editingName,
                disabled: busy,
                onInput: (e) => { editingName = e.target.value; },
              });
              return el('div', { className: 'cat-manager-row' },
                el('div', { style: { flex: '1 1 180px' } }, editInput),
                el('div', { className: 'row', style: { gap: '6px' } },
                  el('button', {
                    type: 'button',
                    className: 'btn btn-primary btn-sm',
                    disabled: busy,
                    onClick: async () => {
                      const clean = String(editingName || '').trim();
                      if (!clean) return;
                      busy = true;
                      renderBody();
                      try {
                        await actions.renamePersonalCategory(cat.id, clean);
                        editingId = null;
                      } finally {
                        busy = false;
                        if (host.isConnected) renderBody();
                      }
                    },
                  }, 'ذخیره'),
                  el('button', {
                    type: 'button',
                    className: 'btn btn-ghost btn-sm',
                    disabled: busy,
                    onClick: () => { editingId = null; renderBody(); },
                  }, 'لغو')
                )
              );
            }

            return el('div', { className: 'cat-manager-row' },
              el('div', { style: { minWidth: 0, flex: 1 } },
                el('strong', { style: { display: 'block', fontSize: '0.92rem' } }, cat.name),
                el('span', { className: 'muted', style: { fontSize: '0.76rem' } },
                  `${formatFaNumber(wordCount)} واژه`
                )
              ),
              el('div', { className: 'row', style: { gap: '6px', flexShrink: 0 } },
                el('button', {
                  type: 'button',
                  className: 'btn btn-secondary btn-sm',
                  disabled: busy,
                  onClick: () => {
                    editingId = cat.id;
                    editingName = cat.name;
                    renderBody();
                  },
                }, 'ویرایش نام'),
                el('button', {
                  type: 'button',
                  className: 'btn btn-danger btn-sm',
                  disabled: busy,
                  onClick: async () => {
                    if (!window.confirm(`دسته‌بندی «${cat.name}» حذف شود؟ (کلمات داخل آن حفظ می‌شوند و فقط از این دسته جدا خواهند شد)`)) {
                      return;
                    }
                    busy = true;
                    renderBody();
                    try {
                      await actions.deletePersonalCategory(cat.id);
                    } finally {
                      busy = false;
                      if (host.isConnected) renderBody();
                    }
                  },
                }, 'حذف')
              )
            );
          })
        );

    host.appendChild(
      el('div', { className: 'row-between' },
        el('h3', { style: { margin: 0 } }, 'مدیریت دسته‌بندی‌های شخصی'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
      )
    );
    host.appendChild(
      el('p', { className: 'muted', style: { margin: 0, fontSize: '0.82rem' } },
        'دسته‌بندی‌های شخصی شما با نسخه اندروید نیز همگام‌سازی می‌شوند. هنگام حذف یک دسته، کلمات شما حذف نخواهند شد.'
      )
    );
    host.appendChild(createForm);
    host.appendChild(listEl);
  }

  renderBody();
  return host;
}

/**
 * Batch Import Modal (Android BatchImportScreen + FileReaders + FieldValidationEngine parity):
 * - Supports pasting text OR importing files (.txt, .csv, .tsv, .json, .xlsx)
 * - Inline Personal Category creation
 * - 4 duplicate policies: MERGE, REPLACE, SKIP, SEPARATE (with 4-tier smart duplicate lookup)
 * - Interactive Manual Review step for flagged entries (confidence < 0.90 or possibleCorrection or empty trans)
 *   with "انتقال متن دوم به یادداشت" (extractSecondTextToNote)
 * - Progress bar + Structured Post-Import Summary Card.
 */
export function buildBatchImportModal(ctx, options = {}) {
  const { state, actions } = ctx;
  const isAdmin = state.user?.role === 'admin';
  const initialTarget = isAdmin
    ? (options?.defaultTarget === 'PERSONAL' ? 'PERSONAL' : 'GLOBAL_QUEUE')
    : 'PERSONAL';

  // Build 4-tier lookup indexes for existing concepts
  const personalLookupItems = [];
  const globalLookupItems = [];
  const stagedLookupItems = [];
  for (const c of state.allConcepts) {
    if (c?.active === false) continue;
    const { primaryEs } = extractConceptTexts(c);
    if (!primaryEs) continue;
    if (c.scope === 'personal') personalLookupItems.push({ es: primaryEs, concept: c });
    else globalLookupItems.push({ es: primaryEs, concept: c });
  }
  if (isAdmin && Array.isArray(state.adminDrafts)) {
    for (const d of state.adminDrafts) {
      if (d?.operation !== 'upsert' || !d.payload) continue;
      const { primaryEs } = extractConceptTexts(d.payload);
      if (primaryEs) stagedLookupItems.push({ es: primaryEs, concept: d.payload });
    }
  }
  const personalIndex = buildHeadwordLookupIndex(personalLookupItems);
  const globalIndex = buildHeadwordLookupIndex(globalLookupItems);
  const stagedIndex = buildHeadwordLookupIndex(stagedLookupItems);

  let viewMode = 'INPUT'; // 'INPUT' | 'REVIEW' | 'RESULT'
  let targetValue = initialTarget;
  let rawTextValue = '';
  let selectedEntryType = 'AUTO';
  let selectedDifficulty = 'MEDIUM';
  let selectedCategoryId = '';
  let selectedPolicy = 'MERGE';
  let uploadedFileMeta = null; // { name, parsedResult, serializedText }
  let reviewItems = []; // { id, entry, sourceText, translationText, noteText, approved, reason, confidence }
  let autoReadyEntries = [];
  let importResultSummary = null;
  let isSubmitting = false;

  const rootCard = el('div', { className: 'modal-card stack', style: { maxWidth: '720px' } });

  function getActiveParsedResult() {
    if (uploadedFileMeta && rawTextValue === uploadedFileMeta.serializedText) {
      return uploadedFileMeta.parsedResult;
    }
    return parseVocabularyText(rawTextValue);
  }

  function formatEntriesAsPreviewText(entries) {
    return (entries || []).map((e) => {
      const tr = (e.translations || []).join('، ');
      const line = tr ? `${e.sourceText} - ${tr}` : e.sourceText;
      const catTag = e.categoryNames?.length ? ` [${e.categoryNames.join('، ')}]` : '';
      return `${line}${catTag}`;
    }).join('\n');
  }

  function needsManualReview(entry) {
    if (!entry) return false;
    if (!Array.isArray(entry.translations) || entry.translations.length === 0) return true;
    if (entry.possibleCorrection != null) return true;
    if (Number(entry.confidence ?? 1.0) < 0.90) return true;
    return false;
  }

  async function executeFinalImport(finalEntries, progressHooks = {}) {
    isSubmitting = true;
    if (progressHooks.onStatus) progressHooks.onStatus(0, finalEntries.length);

    try {
      const result = await actions.batchImportWords({
        rawText: rawTextValue,
        entries: finalEntries,
        entryType: selectedEntryType,
        difficulty: selectedDifficulty,
        categoryId: selectedCategoryId || null,
        duplicatePolicy: selectedPolicy,
        target: targetValue,
        stayOpenForSummary: true,
        onProgress: (done, total) => {
          if (progressHooks.onStatus) progressHooks.onStatus(done, total);
        },
      });
      if (result && result.ok) {
        importResultSummary = result;
        viewMode = 'RESULT';
      }
    } finally {
      isSubmitting = false;
      if (rootCard.isConnected) renderModal();
    }
  }

  function renderInputView() {
    const isGlobal = targetValue === 'GLOBAL_QUEUE';
    let inlineCatOpen = false;
    let inlineCatBusy = false;

    const titleEl = el('h3', { style: { margin: 0 } },
      isGlobal ? 'ورود گروهی به صف انتظار انتشار عمومی 📋' : 'ورود گروهی کلمات شخصی 📋'
    );

    const fileInput = el('input', {
      type: 'file',
      accept: '.txt,.csv,.tsv,.json,.xlsx,text/plain,text/csv,text/tab-separated-values,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      style: { display: 'none' },
      onChange: async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
          const isXlsx = file.name.toLowerCase().endsWith('.xlsx');
          const data = isXlsx ? await file.arrayBuffer() : await file.text();
          const parsedRes = await readVocabularyFile(file.name, data);
          if ((!parsedRes.entries || parsedRes.entries.length === 0) && Array.isArray(parsedRes.warnings) && parsedRes.warnings.length > 0) {
            actions.showToast?.(parsedRes.warnings[0].message || 'کلمه‌ای در فایل یافت نشد.', 'error');
            return;
          }
          const serialized = formatEntriesAsPreviewText(parsedRes.entries);
          uploadedFileMeta = {
            name: file.name,
            parsedResult: parsedRes,
            serializedText: serialized,
          };
          rawTextValue = serialized;
          textarea.value = serialized;
          updatePreview();
          actions.showToast?.(`فایل «${file.name}» خوانده شد (${formatFaNumber(parsedRes.entries.length)} کلمه).`, 'success');
        } catch (err) {
          actions.showToast?.(err?.message || 'خطا در خواندن فایل انتخاب‌شده', 'error');
        }
      },
    });

    const textarea = el('textarea', {
      id: 'bi-lines',
      name: 'rawLines',
      className: 'textarea',
      style: { minHeight: '150px' },
      value: rawTextValue,
      placeholder:
        'el desempleo\nبیکاری\nعدم اشتغال یا نداشتن کار\n\naprovechar - بهره بردن، غنیمت شمردن\nlograr: دست یافتن، موفق شدن',
    });

    const catSelect = el('select', {
      id: 'bi-cat',
      name: 'categoryId',
      className: 'select',
      onChange: (e) => { selectedCategoryId = e.target.value; },
    },
      el('option', { value: '', selected: !selectedCategoryId }, 'بدون دسته‌بندی (یا از فایل)'),
      ...(isGlobal ? state.categories.filter((c) => c.scope !== 'personal') : state.categories).map((c) =>
        el('option', { value: c.id, selected: selectedCategoryId === c.id }, c.scope === 'personal' ? `${c.name} (شخصی)` : c.name)
      )
    );

    const inlineCatBox = el('div', { className: 'batch-inline-cat', style: { display: 'none' } });
    const inlineCatInput = el('input', {
      type: 'text',
      className: 'input',
      placeholder: 'نام دسته‌بندی شخصی جدید...',
    });
    const inlineCatSaveBtn = el('button', {
      type: 'button',
      className: 'btn btn-primary btn-sm',
      onClick: async () => {
        const name = String(inlineCatInput.value || '').trim();
        if (!name || inlineCatBusy) return;
        inlineCatBusy = true;
        inlineCatSaveBtn.disabled = true;
        try {
          const created = await actions.createPersonalCategoryInline(name);
          if (created?.id) {
            selectedCategoryId = created.id;
            inlineCatOpen = false;
            renderModal();
          }
        } finally {
          inlineCatBusy = false;
          inlineCatSaveBtn.disabled = false;
        }
      },
    }, 'ایجاد و انتخاب');

    inlineCatBox.appendChild(inlineCatInput);
    inlineCatBox.appendChild(inlineCatSaveBtn);

    const policyLabels = isGlobal ? DUPLICATE_POLICY_LABELS_GLOBAL : DUPLICATE_POLICY_LABELS_PERSONAL;
    const policySelect = el('select', {
      id: 'bi-policy',
      name: 'duplicatePolicy',
      className: 'select',
      onChange: (e) => { selectedPolicy = e.target.value; updatePreview(); },
    },
      ...Object.entries(policyLabels).map(([k, lbl]) =>
        el('option', { value: k, selected: selectedPolicy === k }, lbl)
      )
    );

    const typeSelect = el('select', {
      id: 'bi-type',
      name: 'entryType',
      className: 'select',
      onChange: (e) => { selectedEntryType = e.target.value; updatePreview(); },
    },
      el('option', { value: 'AUTO', selected: selectedEntryType === 'AUTO' }, 'تشخیص خودکار (مطابق اندروید)'),
      ...Object.entries(ENTRY_TYPE_LABELS).map(([k, lbl]) =>
        el('option', { value: k, selected: selectedEntryType === k }, lbl)
      )
    );

    const diffSelect = el('select', {
      id: 'bi-diff',
      name: 'difficulty',
      className: 'select',
      onChange: (e) => { selectedDifficulty = e.target.value; },
    },
      ...Object.entries(DIFF_LABELS).map(([k, lbl]) =>
        el('option', { value: k, selected: selectedDifficulty === k }, lbl)
      )
    );

    const previewContainer = el('div', { className: 'stack' });
    const progressWrap = el('div', { className: 'batch-progress-box', style: { display: 'none' } });
    const progressTextEl = el('div', { style: { fontSize: '0.84rem', fontWeight: 700, color: 'var(--primary)' } }, '');
    const progressFillEl = el('div', { className: 'progress-fill', style: { width: '0%' } });
    progressWrap.appendChild(progressTextEl);
    progressWrap.appendChild(el('div', { className: 'progress-track' }, progressFillEl));

    const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary' }, '');

    const updatePreview = () => {
      clear(previewContainer);
      const raw = String(rawTextValue || '').trim();
      if (!raw) {
        submitBtn.disabled = false;
        submitBtn.textContent = isGlobal ? 'ارسال به صف انتظار انتشار 📥' : 'بررسی و ثبت در کلمات شخصی 📥';
        return;
      }

      const parsed = getActiveParsedResult();
      const validEntries = parsed.entries.filter(
        (entry) => entry.sourceText && Array.isArray(entry.translations) && entry.translations.length > 0
      );
      const missingCount = parsed.entries.length - validEntries.length;
      const flaggedCount = parsed.entries.filter(needsManualReview).length;

      let stagedDupCount = 0;
      let personalDupCount = 0;
      let globalDupCount = 0;

      for (const entry of validEntries) {
        const sMatch = isGlobal ? stagedIndex.findMatch(entry.sourceText) : null;
        const pMatch = personalIndex.findMatch(entry.sourceText);
        const gMatch = globalIndex.findMatch(entry.sourceText);
        if (sMatch) stagedDupCount++;
        else if (!isGlobal && pMatch) personalDupCount++;
        if (gMatch && (!sMatch || !isGlobal)) globalDupCount++;
      }

      if (!isSubmitting) {
        if (flaggedCount > 0) {
          submitBtn.textContent = `بررسی ${formatFaNumber(flaggedCount)} مورد مشکوک و ادامه (${formatFaNumber(parsed.entries.length)} کلمه)`;
        } else {
          submitBtn.textContent = isGlobal
            ? `ارسال به صف انتظار انتشار (${formatFaNumber(validEntries.length)} واژه) 📥`
            : `ثبت در کلمات شخصی (${formatFaNumber(validEntries.length)} واژه) 📥`;
        }
      }

      const summaryBadges = [
        el('span', { className: validEntries.length > 0 ? 'badge badge-success' : 'badge badge-danger' },
          `${formatFaNumber(validEntries.length)} واژه آماده ثبت`
        ),
      ];
      if (flaggedCount > 0) {
        summaryBadges.push(
          el('span', { className: 'badge badge-warning' }, `${formatFaNumber(flaggedCount)} نیازمند بازبینی دستی`)
        );
      }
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
          el('span', { className: isGlobal ? 'badge badge-warning' : 'badge badge-primary' }, `${formatFaNumber(globalDupCount)} موجود در کتابخانهٔ عمومی`)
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

      if (parsed.warnings.length > 0) {
        const shownWarnings = parsed.warnings.slice(0, 8);
        previewContainer.appendChild(
          el('div', { className: 'alert-warning stack', style: { gap: '4px', fontSize: '0.8rem' } },
            el('strong', {}, 'هشدارهای تحلیل متن/فایل:'),
            ...shownWarnings.map((w) =>
              el('div', {}, `سطر ${formatFaNumber(w.lineNumber || 0)}: ${w.message}`)
            ),
            parsed.warnings.length > shownWarnings.length
              ? el('div', { className: 'muted' }, `و ${formatFaNumber(parsed.warnings.length - shownWarnings.length)} هشدار دیگر...`)
              : null
          )
        );
      }

      if (parsed.entries.length > 0) {
        const shownEntries = parsed.entries.slice(0, 40);
        previewContainer.appendChild(
          el('div', {
            className: 'stack',
            style: { maxHeight: '210px', overflowY: 'auto', gap: '8px', padding: '2px' },
          },
            ...shownEntries.map((entry) => {
              const sMatch = isGlobal ? stagedIndex.findMatch(entry.sourceText) : null;
              const pMatch = !isGlobal ? personalIndex.findMatch(entry.sourceText) : null;
              const gMatch = globalIndex.findMatch(entry.sourceText);
              const resolvedType = selectedEntryType === 'AUTO' ? (entry.entryType || 'WORD') : selectedEntryType;
              const hasTranslations = Array.isArray(entry.translations) && entry.translations.length > 0;
              const flagged = needsManualReview(entry);

              return el('div', { className: 'stat-tile stack', style: { gap: '4px', textAlign: 'right' } },
                el('div', { className: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
                  el('span', { className: 'es-text', style: { fontWeight: 700 } }, entry.sourceText),
                  el('div', { className: 'row', style: { gap: '4px', flexWrap: 'wrap' } },
                    el('span', { className: 'badge badge-primary' }, resolvedType),
                    flagged ? el('span', { className: 'badge badge-warning' }, 'نیازمند بازبینی') : null,
                    !hasTranslations ? el('span', { className: 'badge badge-danger' }, 'بدون ترجمه') : null,
                    sMatch ? el('span', { className: 'badge badge-warning' }, 'در صف انتظار') : null,
                    gMatch ? el('span', { className: isGlobal ? 'badge badge-warning' : 'badge badge-primary' }, 'موجود در عمومی') : null,
                    pMatch ? el('span', { className: 'badge badge-warning' }, 'موجود در شخصی') : null,
                    ...(entry.categoryNames || []).map((cn) => el('span', { className: 'badge' }, cn))
                  )
                ),
                hasTranslations
                  ? el('div', { style: { fontSize: '0.84rem', lineHeight: 1.6 } }, entry.translations.join('  •  '))
                  : el('div', { className: 'muted', style: { fontSize: '0.8rem' } }, 'ترجمه فارسی ندارد و در گام بعد می‌توانید اضافه کنید.'),
                entry.note
                  ? el('div', { className: 'muted', style: { fontSize: '0.78rem' } }, `یادداشت: ${entry.note}`)
                  : null
              );
            }),
            parsed.entries.length > shownEntries.length
              ? el('div', { className: 'muted', style: { fontSize: '0.8rem', textAlign: 'center' } },
                  `نمایش ${formatFaNumber(shownEntries.length)} مورد اول از ${formatFaNumber(parsed.entries.length)} کلمه شناسایی‌شده`
                )
              : null
          )
        );
      }
    };

    let previewTimer = null;
    textarea.addEventListener('input', () => {
      rawTextValue = textarea.value;
      if (previewTimer) clearTimeout(previewTimer);
      previewTimer = setTimeout(() => {
        previewTimer = null;
        updatePreview();
      }, 180);
    });

    updatePreview();

    const form = el('form', {
      className: 'stack',
      onSubmit: async (e) => {
        e.preventDefault();
        if (isSubmitting) return;
        rawTextValue = textarea.value;
        if (!String(rawTextValue || '').trim()) return;

        const parsed = getActiveParsedResult();
        if (parsed.entries.length === 0) {
          actions.showToast?.('هیچ کلمه‌ای برای ثبت یافت نشد.', 'error');
          return;
        }

        const flagged = [];
        const cleanAuto = [];
        parsed.entries.forEach((entry, idx) => {
          if (needsManualReview(entry)) {
            flagged.push({
              id: `rev_${idx}`,
              entry,
              sourceText: entry.possibleCorrection || entry.sourceText || '',
              translationText: (entry.translations || []).join('، '),
              noteText: entry.note || '',
              approved: Array.isArray(entry.translations) && entry.translations.length > 0,
              reason: !entry.translations?.length
                ? 'بدون ترجمه فارسی — لطفاً ترجمه را وارد کنید یا رد نمایید.'
                : 'ساختار یا املای کلمه نیازمند اطمینان شماست.',
              confidence: Number(entry.confidence ?? 0.7),
            });
          } else {
            cleanAuto.push(entry);
          }
        });

        if (flagged.length > 0) {
          reviewItems = flagged;
          autoReadyEntries = cleanAuto;
          viewMode = 'REVIEW';
          renderModal();
          return;
        }

        const validEntries = cleanAuto.filter(
          (entry) => entry.sourceText && Array.isArray(entry.translations) && entry.translations.length > 0
        );
        if (validEntries.length === 0) {
          actions.showToast?.('هیچ واژه معتبری همراه با ترجمه فارسی شناسایی نشد.', 'error');
          return;
        }

        progressWrap.style.display = 'flex';
        submitBtn.disabled = true;
        await executeFinalImport(validEntries, {
          onStatus: (done, total) => {
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            progressTextEl.textContent = targetValue === 'GLOBAL_QUEUE'
              ? `در حال ارسال به صف انتظار انتشار (${formatFaNumber(done)} از ${formatFaNumber(total)})...`
              : `در حال ثبت در کتابخانه شخصی (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
            progressFillEl.style.width = `${pct}%`;
          },
        });
      },
    },
      el('div', { className: 'row-between' },
        titleEl,
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
      ),
      el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem', lineHeight: 1.65 } },
        isGlobal
          ? 'کلمات واردشده با قواعد پارسر اندروید و موتور اعتبارسنجی تحلیل شده و در «صف انتظار انتشار نسخه جدید کتابخانهٔ عمومی» ثبت می‌شوند.'
          : 'پشتیبانی کامل از ورود متنی (چندخطی یا تک‌خطی) و فایل‌های TXT / CSV / TSV / JSON / XLSX (مشابه نسخه اندروید).'
      ),
      isAdmin
        ? el('div', { className: 'field', style: { marginBottom: 0 } },
            el('label', { for: 'bi-target' }, 'محل افزودن کلمات'),
            el('select', {
              id: 'bi-target',
              name: 'target',
              className: 'select',
              onChange: (e) => {
                targetValue = e.target.value;
                renderModal();
              },
            },
              el('option', { value: 'GLOBAL_QUEUE', selected: targetValue === 'GLOBAL_QUEUE' }, 'صف انتظار انتشار کتابخانهٔ عمومی (پیش‌فرض مدیر)'),
              el('option', { value: 'PERSONAL', selected: targetValue === 'PERSONAL' }, 'کلمات شخصی من')
            )
          )
        : null,
      el('div', { className: 'batch-file-bar' },
        fileInput,
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => fileInput.click(),
        }, svgIcon('upload', 16), 'انتخاب فایل (TXT / CSV / TSV / JSON / XLSX)'),
        uploadedFileMeta
          ? el('div', { className: 'row', style: { gap: '6px' } },
              el('span', { className: 'badge badge-primary' }, uploadedFileMeta.name),
              el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                onClick: () => {
                  uploadedFileMeta = null;
                  rawTextValue = '';
                  textarea.value = '';
                  renderModal();
                },
              }, 'پاک کردن')
            )
          : el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'یا متن فهرست را در کادر زیر بچسبانید:')
      ),
      el('div', { className: 'field', style: { marginBottom: 0 } },
        el('label', { for: 'bi-lines' }, 'فهرست کلمات *'),
        textarea
      ),
      el('div', { className: 'grid-2' },
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'bi-type' }, 'نوع کلمه'),
          typeSelect
        ),
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'bi-diff' }, 'دشواری پیش‌فرض'),
          diffSelect
        )
      ),
      el('div', { className: 'grid-2' },
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('div', { className: 'row-between' },
            el('label', { for: 'bi-cat' }, 'دسته‌بندی'),
            !isGlobal
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-ghost btn-sm',
                  style: { minHeight: '26px', padding: '2px 8px', fontSize: '0.76rem' },
                  onClick: () => {
                    inlineCatOpen = !inlineCatOpen;
                    inlineCatBox.style.display = inlineCatOpen ? 'flex' : 'none';
                    if (inlineCatOpen) inlineCatInput.focus();
                  },
                }, '+ دسته جدید')
              : null
          ),
          catSelect,
          inlineCatBox
        ),
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'bi-policy' }, 'رفتار با کلمات تکراری'),
          policySelect
        )
      ),
      previewContainer,
      progressWrap,
      el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
        submitBtn,
        el('button', { type: 'button', className: 'btn btn-secondary', onClick: updatePreview }, 'پیش‌نمایش استخراج 👁'),
        el('button', { type: 'button', className: 'btn btn-ghost', onClick: () => actions.closeModal() }, 'انصراف')
      )
    );

    rootCard.appendChild(form);
  }

  function renderReviewView() {
    const progressWrap = el('div', { className: 'batch-progress-box', style: { display: 'none' } });
    const progressTextEl = el('div', { style: { fontSize: '0.84rem', fontWeight: 700, color: 'var(--primary)' } }, '');
    const progressFillEl = el('div', { className: 'progress-fill', style: { width: '0%' } });
    progressWrap.appendChild(progressTextEl);
    progressWrap.appendChild(el('div', { className: 'progress-track' }, progressFillEl));

    const confirmBtn = el('button', { type: 'button', className: 'btn btn-primary' }, '');

    function syncConfirmLabel() {
      const approvedFlagged = reviewItems.filter((it) => it.approved && String(it.translationText || '').trim()).length;
      const totalFinal = autoReadyEntries.length + approvedFlagged;
      confirmBtn.disabled = isSubmitting || totalFinal === 0;
      confirmBtn.textContent = isSubmitting
        ? 'در حال ثبت نهایی...'
        : `تأیید و ثبت نهایی (${formatFaNumber(totalFinal)} واژه)`;
    }

    const cardsWrap = el('div', { className: 'stack', style: { maxHeight: '360px', overflowY: 'auto', gap: '10px' } },
      ...reviewItems.map((it) => {
        const confPct = Math.round(Number(it.confidence || 0.7) * 100);
        const card = el('div', { className: `batch-review-card ${it.approved ? 'is-approved' : 'is-skipped'}` });

        const wordInput = el('input', {
          type: 'text',
          className: 'input es-text',
          dir: 'ltr',
          value: it.sourceText,
          onInput: (e) => { it.sourceText = e.target.value; },
        });
        const transInput = el('input', {
          type: 'text',
          className: 'input',
          dir: 'rtl',
          value: it.translationText,
          placeholder: 'ترجمه‌های فارسی (با ویرگول جدا کنید)...',
          onInput: (e) => {
            it.translationText = e.target.value;
            if (String(it.translationText || '').trim()) it.approved = true;
            syncConfirmLabel();
          },
        });
        const noteInput = el('input', {
          type: 'text',
          className: 'input',
          dir: 'rtl',
          value: it.noteText,
          placeholder: 'یادداشت (اختیاری)...',
          onInput: (e) => { it.noteText = e.target.value; },
        });

        const approveBtn = el('button', {
          type: 'button',
          className: `btn btn-sm ${it.approved ? 'btn-primary' : 'btn-secondary'}`,
          onClick: () => {
            if (!String(transInput.value || '').trim()) {
              transInput.focus();
              actions.showToast?.('برای تأیید، حداقل یک ترجمه فارسی وارد کنید.', 'error');
              return;
            }
            it.approved = true;
            renderModal();
          },
        }, 'تأیید برای ثبت ✓');

        const skipBtn = el('button', {
          type: 'button',
          className: `btn btn-sm ${!it.approved ? 'btn-danger' : 'btn-ghost'}`,
          onClick: () => {
            it.approved = false;
            renderModal();
          },
        }, 'رد کردن');

        const moveToNoteBtn = el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => {
            const res = extractSecondTextToNote({
              word: wordInput.value,
              translation: transInput.value,
              note: noteInput.value,
              originalWord: it.entry?.sourceText || '',
            });
            it.sourceText = res.newWord;
            it.translationText = res.newTranslation;
            it.noteText = res.newNote;
            wordInput.value = res.newWord;
            transInput.value = res.newTranslation;
            noteInput.value = res.newNote;
            syncConfirmLabel();
          },
        }, 'انتقال متن دوم به یادداشت');

        card.appendChild(
          el('div', { className: 'row-between', style: { gap: '6px', flexWrap: 'wrap' } },
            el('div', { className: 'row', style: { gap: '6px' } },
              el('span', { className: 'badge badge-warning' }, `اطمینان ${formatFaNumber(confPct)}٪`),
              el('span', { className: `badge ${it.approved ? 'badge-success' : 'badge-muted'}` }, it.approved ? 'تأیید‌شده' : 'ردشده')
            ),
            el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, it.reason)
          )
        );
        card.appendChild(
          el('div', { className: 'grid-2', style: { gap: '8px' } },
            el('div', {}, el('span', { className: 'audit-field-label' }, 'واژه اسپانیایی'), wordInput),
            el('div', {}, el('span', { className: 'audit-field-label' }, 'ترجمه‌های فارسی'), transInput)
          )
        );
        card.appendChild(
          el('div', {}, el('span', { className: 'audit-field-label' }, 'یادداشت'), noteInput)
        );
        card.appendChild(
          el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
            approveBtn,
            moveToNoteBtn,
            skipBtn
          )
        );
        return card;
      })
    );

    syncConfirmLabel();
    confirmBtn.addEventListener('click', async () => {
      if (isSubmitting) return;
      const reviewedEntries = reviewItems
        .filter((it) => it.approved && String(it.sourceText || '').trim() && String(it.translationText || '').trim())
        .map((it) => {
          const transList = String(it.translationText || '')
            .split(/[،,;؛\n]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          return {
            ...it.entry,
            sourceText: String(it.sourceText || '').trim(),
            translations: transList,
            note: String(it.noteText || '').trim() || null,
          };
        });
      const finalEntries = [...autoReadyEntries, ...reviewedEntries].filter(
        (e) => e.sourceText && Array.isArray(e.translations) && e.translations.length > 0
      );
      if (finalEntries.length === 0) return;

      progressWrap.style.display = 'flex';
      await executeFinalImport(finalEntries, {
        onStatus: (done, total) => {
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
          progressTextEl.textContent = `در حال ثبت نهایی (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
          progressFillEl.style.width = `${pct}%`;
        },
      });
    });

    rootCard.appendChild(
      el('div', { className: 'row-between' },
        el('h3', { style: { margin: 0 } }, 'بازبینی دستی موارد نیازمند بررسی 🔍'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => { viewMode = 'INPUT'; renderModal(); } }, 'بازگشت به متن')
      )
    );
    rootCard.appendChild(
      el('div', { className: 'alert-warning' },
        `${formatFaNumber(autoReadyEntries.length)} واژه سالم آماده ثبت خودکار هستند و ${formatFaNumber(reviewItems.length)} مورد زیر پیش از ثبت نیاز به بررسی یا تکمیل شما دارند.`
      )
    );
    rootCard.appendChild(cardsWrap);
    rootCard.appendChild(progressWrap);
    rootCard.appendChild(
      el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        confirmBtn,
        el('button', { type: 'button', className: 'btn btn-secondary', onClick: () => { viewMode = 'INPUT'; renderModal(); } }, 'ویرایش متن'),
        el('button', { type: 'button', className: 'btn btn-ghost', onClick: () => actions.closeModal() }, 'انصراف')
      )
    );
  }

  function renderResultView() {
    const res = importResultSummary || {};
    rootCard.appendChild(
      el('div', { className: 'row-between' },
        el('h3', { style: { margin: 0 } }, 'نتیجه ورود گروهی کلمات ✅'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
      )
    );
    rootCard.appendChild(
      el('div', { className: 'batch-summary-grid' },
        el('div', { className: 'stat-tile' },
          el('div', { className: 'stat-value', style: { color: 'var(--success)' } }, formatFaNumber(res.added || 0)),
          el('div', { className: 'stat-label' }, 'واژه جدید افزوده‌شده')
        ),
        el('div', { className: 'stat-tile' },
          el('div', { className: 'stat-value', style: { color: 'var(--primary)' } }, formatFaNumber(res.updated || 0)),
          el('div', { className: 'stat-label' }, 'ادغام یا جایگزینی')
        ),
        el('div', { className: 'stat-tile' },
          el('div', { className: 'stat-value', style: { color: 'var(--text-muted)' } }, formatFaNumber(res.skipped || 0)),
          el('div', { className: 'stat-label' }, 'مورد ردشده')
        )
      )
    );
    rootCard.appendChild(
      el('div', { className: 'surface-card stack', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)', gap: '4px', fontSize: '0.84rem' } },
        el('div', {}, `دسته‌بندی مقصد: ${res.categoryName || 'بدون دسته‌بندی'}`),
        el('div', {}, `دشواری پیش‌فرض: ${DIFF_LABELS[res.difficulty] || res.difficulty || 'متوسط'}`),
        (res.createdCategories?.length > 0)
          ? el('div', { style: { color: 'var(--primary)', fontWeight: 600 } },
              `دسته‌های شخصی خودکار ساخته‌شده: ${res.createdCategories.join('، ')}`
            )
          : null
      )
    );
    rootCard.appendChild(
      el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          onClick: () => { actions.closeModal(); actions.rerender(); },
        }, 'تأیید و مشاهده در کتابخانه'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary',
          onClick: () => {
            uploadedFileMeta = null;
            rawTextValue = '';
            reviewItems = [];
            autoReadyEntries = [];
            importResultSummary = null;
            viewMode = 'INPUT';
            renderModal();
          },
        }, 'ورود بسته جدید')
      )
    );
  }

  function renderModal() {
    clear(rootCard);
    if (viewMode === 'REVIEW') renderReviewView();
    else if (viewMode === 'RESULT') renderResultView();
    else renderInputView();
  }

  renderModal();
  return rootCard;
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
  const activeDirection = state.settings?.defaultDirection === 'REVERSE' ? 'REVERSE' : 'NORMAL';
  const auditLang = resolveAuditLanguageCode(activeDirection);
  const isReverse = auditLang === 'fa';
  const personalCount = isReverse
    ? Array.from(state.bilingualCatalog?.faById?.values() || []).filter((c) => c && c.scope === 'personal' && c.active !== false).length
    : state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa').length;
  const globalEsById = new Map();
  if (isReverse && isAdmin) {
    for (const c of state.allConcepts || []) {
      if (c?.id && c.scope !== 'personal' && String(c.languageCode || 'es').toLowerCase() !== 'fa') {
        globalEsById.set(c.id, c);
      }
    }
  }
  const globalCatSet = isReverse && isAdmin
    ? new Set((state.categories || []).filter((c) => c.scope !== 'personal').map((c) => c.id))
    : null;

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
    if (isReverse) {
      const allFa = Array.from(state.bilingualCatalog?.faById?.values() || []);
      return scope === 'PERSONAL'
        ? allFa.filter((fa) => fa && fa.scope === 'personal' && fa.active !== false)
        : allFa.filter((fa) => fa && fa.scope !== 'personal' && fa.active !== false);
    }
    if (scope === 'PERSONAL') {
      return state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa');
    }
    const globalMap = new Map();
    for (const c of state.allConcepts) {
      if (c && c.scope !== 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa') {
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
    const rawIds = String(state.settings?.audit_dismissed_concept_ids || '');
    const rawSigs = String(state.settings?.audit_dismissed_signatures || '');
    return new Set([
      ...rawIds.split(',').map((s) => s.trim()).filter(Boolean),
      ...rawSigs.split(',').map((s) => s.trim()).filter(Boolean),
    ]);
  }

  function computeActionCount(plan) {
    if (isReverse && selectedScope === 'GLOBAL_QUEUE' && isAdmin) {
      if (!Array.isArray(plan?.updates) || plan.updates.length === 0) return 0;
      const preview = buildGlobalEsDraftPayloadsFromPersianPlan(plan, [], {
        conceptById: globalEsById,
        existingDraftsMap: state.adminDraftsMap,
        globalCategoryIds: globalCatSet,
      });
      return preview.payloads.length;
    }
    if (isReverse) {
      return plan.updates.length;
    }
    return plan.updates.length + plan.deletes.length;
  }

  function computeApplyLabel(plan) {
    const actionCount = computeActionCount(plan);
    const dismissedCount = plan.dismissedIds.length;
    const pendingCount = reviewItems.filter((r) => r.userDecision === 'PENDING').length;
    if (isApplying) return 'در حال اعمال تغییرات...';
    if (actionCount > 0) {
      return selectedScope === 'GLOBAL_QUEUE'
        ? (isReverse
            ? `ارسال ${formatFaNumber(actionCount)} کلمه به صف انتظار انتشار`
            : `ارسال ${formatFaNumber(actionCount)} تغییر به صف انتظار انتشار`)
        : `اعمال ${formatFaNumber(actionCount)} اصلاح و ادغام روی کتابخانه شخصی`;
    }
    if (dismissedCount > 0) {
      return `ثبت ${formatFaNumber(dismissedCount)} مورد نادیده‌گرفته‌شده`;
    }
    if (pendingCount > 0) {
      return `تأیید خودکار و ثبت ${formatFaNumber(pendingCount)} مورد بازبینی`;
    }
    if (isReverse && selectedScope === 'GLOBAL_QUEUE' && Array.isArray(plan?.updates) && plan.updates.length > 0) {
      return 'تغییر واقعی برای ارسال به صف نیست';
    }
    return 'تغییری برای اعمال نیست';
  }

  /**
   * Updates counters, review tab badge, filter visibility, and sticky footer Apply CTA in-place
   * WITHOUT clearing or rebuilding the scrollable DOM (preserves exact scrollTop).
   */
  function syncLiveCounters() {
    if (!report || !liveRefs) return;
    const plan = buildUnifiedAuditExecutionPlan(report, reviewItems);
    const actionCount = computeActionCount(plan);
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
      liveRefs.applyBtn.disabled = isApplying || (actionCount === 0 && dismissedCount === 0);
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
            el('span', { className: isReverse ? '' : 'es-text', dir: isReverse ? 'rtl' : 'ltr', style: { fontWeight: 700, fontSize: '0.9rem' } }, act.title),
            el('span', { className: `badge ${act.type === 'MERGE' ? 'badge-warning' : 'badge-primary'}` },
              act.type === 'MERGE' ? 'ادغام' : 'پالایش'
            )
          ),
          el('div', { className: 'muted', dir: isReverse ? 'rtl' : 'auto', style: { fontSize: '0.78rem' } }, act.subtitle),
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
      className: isReverse ? 'input' : 'input es-text',
      dir: isReverse ? 'rtl' : 'ltr',
      style: { padding: '7px 10px', fontSize: '0.86rem' },
      value: item.suggestedWord || '',
      disabled: isApplying,
      placeholder: isReverse ? 'کلمه فارسی نهایی' : 'کلمه اسپانیایی نهایی',
      onInput: (e) => { item.suggestedWord = e.target.value; },
    });

    const transInput = el('input', {
      type: 'text',
      className: isReverse ? 'input es-text' : 'input',
      dir: isReverse ? 'ltr' : 'rtl',
      style: { padding: '7px 10px', fontSize: '0.86rem' },
      value: item.suggestedTranslation || '',
      disabled: isApplying,
      placeholder: isReverse ? 'معادل‌های اسپانیایی' : 'ترجمه‌های فارسی (با ویرگول جدا کنید)',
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

    const inlineHint = el('div', {
      style: { display: 'none', fontSize: '0.76rem', color: 'var(--danger)', fontWeight: 600 },
    }, '');

    const primaryActionBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-secondary',
      disabled: isApplying,
      onClick: () => {
        inlineHint.style.display = 'none';
        if (isDup) {
          item.userDecision = 'APPROVE_MERGE';
        } else {
          if (isReverse) {
            const origNorm = normalizePersianDisplay(item.originalWord || '');
            const nextNorm = normalizePersianDisplay(wordInput.value || '');
            const nextNote = String(noteInput.value || '').trim();
            if (!nextNorm) {
              inlineHint.textContent = 'متن فارسی خالی است؛ برای پاک کردن این مورد از دکمه «حذف این ترجمه فارسی» استفاده کنید.';
              inlineHint.style.display = 'block';
              wordInput.focus();
              return;
            }
            if (nextNorm === origNorm && !nextNote) {
              inlineHint.textContent = 'ابتدا متن فارسی یا یادداشت را اصلاح کنید؛ در غیر این صورت می‌توانید آن را حذف یا نادیده بگیرید.';
              inlineHint.style.display = 'block';
              wordInput.focus();
              return;
            }
            item.suggestedWord = wordInput.value;
            item.suggestedNote = noteInput.value;
          } else if (!String(item.suggestedTranslation || '').trim()) {
            transInput.focus();
            return;
          }
          item.userDecision = 'EDITED';
        }
        updateCardState();
        syncLiveCounters();
      },
    }, isDup ? 'تأیید ادغام' : 'ذخیره اصلاح دستی');

    const removeFaBtn = (isReverse && !isDup)
      ? el('button', {
          type: 'button',
          className: 'btn btn-sm btn-ghost',
          disabled: isApplying,
          onClick: () => {
            inlineHint.style.display = 'none';
            item.userDecision = 'REMOVE_FA_TRANSLATION';
            updateCardState();
            syncLiveCounters();
          },
        }, 'حذف این ترجمه فارسی')
      : null;

    const dismissBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-ghost',
      disabled: isApplying,
      onClick: () => {
        inlineHint.style.display = 'none';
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
        inlineHint.style.display = 'none';
        item.userDecision = 'PENDING';
        updateCardState();
        syncLiveCounters();
      },
    }, 'بازگردانی');

    const moveToNoteBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-secondary',
      disabled: isApplying,
      onClick: () => {
        inlineHint.style.display = 'none';
        const res = extractSecondTextToNote({
          word: wordInput.value,
          translation: transInput.value,
          note: noteInput.value,
          originalWord: item.originalWord || '',
          mergeTargetWord: item.partnerWord || '',
          mergeTargetTranslation: item.partnerTranslation || '',
        });
        item.suggestedWord = res.newWord;
        item.suggestedTranslation = res.newTranslation;
        item.suggestedNote = res.newNote;
        wordInput.value = res.newWord;
        transInput.value = res.newTranslation;
        noteInput.value = res.newNote;
        if (!isDup && (
          isReverse
            ? (normalizePersianDisplay(res.newWord) !== normalizePersianDisplay(item.originalWord || '') || Boolean(String(res.newNote || '').trim()))
            : String(res.newTranslation || '').trim()
        )) {
          item.userDecision = 'MOVE_TO_NOTE';
          updateCardState();
          syncLiveCounters();
        }
      },
    }, 'انتقال متن دوم به یادداشت');

    const confPct = Math.round(Number(item.confidence ?? 0.7) * 100);
    const kindLabel = isDup
      ? 'ادغام مشکوک'
      : (item.kind === 'FIELD_VALIDATION' ? 'پیشنهاد اعتبارسنجی' : 'نیازمند اصلاح');

    const cardNode = el('div', { className: 'audit-review-card' },
      el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '6px' } },
        el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
          el('span', { className: `badge ${isDup ? 'badge-warning' : 'badge-danger'}` }, kindLabel),
          el('span', { className: 'badge badge-muted' }, `اطمینان ${formatFaNumber(confPct)}٪`),
          decisionBadge
        ),
        el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, item.reason)
      ),
      el('div', { className: 'audit-compare-box' },
        el('div', { className: 'audit-compare-row' },
          el('span', { className: 'badge badge-muted', style: { fontSize: '0.7rem' } }, isDup ? 'کلمه اول' : 'کلمه فعلی'),
          el('strong', { className: isReverse ? '' : 'es-text', dir: isReverse ? 'rtl' : 'ltr' }, item.originalWord || '—'),
          item.originalTranslation
            ? el('span', { className: 'muted', dir: isReverse ? 'ltr' : 'rtl' }, `← ${item.originalTranslation}`)
            : el('span', { className: 'muted' }, isReverse ? '(بدون معادل اسپانیایی)' : '(بدون ترجمه فارسی)')
        ),
        isDup && (item.partnerWord || item.mergeTargetWord)
          ? el('div', { className: 'audit-compare-row' },
              el('span', { className: 'badge badge-muted', style: { fontSize: '0.7rem' } }, 'همتای مشکوک'),
              el('strong', { className: isReverse ? '' : 'es-text', dir: isReverse ? 'rtl' : 'ltr' }, item.partnerWord || item.mergeTargetWord),
              (item.partnerTranslation || item.mergeTargetTranslation)
                ? el('span', { className: 'muted', dir: isReverse ? 'ltr' : 'rtl' }, `← ${item.partnerTranslation || item.mergeTargetTranslation}`)
                : null
            )
          : null
      ),
      el('div', { className: 'grid-2', style: { gap: '8px' } },
        el('div', {},
          el('span', { className: 'audit-field-label' }, isReverse ? 'کلمه فارسی نهایی' : 'کلمه اسپانیایی نهایی'),
          wordInput
        ),
        el('div', {},
          el('span', { className: 'audit-field-label' }, isReverse ? 'معادل‌های اسپانیایی' : 'ترجمه‌های فارسی (با ویرگول جدا کنید)'),
          transInput
        )
      ),
      el('div', {},
        el('span', { className: 'audit-field-label' }, 'یادداشت (اختیاری)'),
        noteInput
      ),
      inlineHint,
      el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        primaryActionBtn,
        moveToNoteBtn,
        removeFaBtn,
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
      } else if (dec === 'REMOVE_FA_TRANSLATION') {
        decisionBadge.textContent = 'حذف ترجمه فارسی ثبت شد';
        decisionBadge.className = 'badge badge-danger';
        cardNode.classList.add('is-resolved');
      } else if (dec === 'EDITED' || dec === 'MOVE_TO_NOTE') {
        decisionBadge.textContent = dec === 'MOVE_TO_NOTE' ? 'انتقال به یادداشت ثبت شد' : 'اصلاح دستی ثبت شد';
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

      const primaryActive = (isDup && dec === 'APPROVE_MERGE') || (!isDup && (dec === 'EDITED' || dec === 'MOVE_TO_NOTE'));
      primaryActionBtn.className = `btn btn-sm ${primaryActive ? 'btn-primary' : 'btn-secondary'}`;
      if (removeFaBtn) {
        removeFaBtn.className = `btn btn-sm ${dec === 'REMOVE_FA_TRANSLATION' ? 'btn-danger' : 'btn-ghost'}`;
        removeFaBtn.disabled = isApplying;
      }
      dismissBtn.className = `btn btn-sm ${dec === 'KEEP_ORIGINAL_DISMISS' ? 'btn-danger' : 'btn-ghost'}`;
      resetBtn.style.display = dec !== 'PENDING' ? 'inline-flex' : 'none';

      wordInput.disabled = isApplying;
      transInput.disabled = isApplying;
      noteInput.disabled = isApplying;
      primaryActionBtn.disabled = isApplying;
      moveToNoteBtn.disabled = isApplying;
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
        const globalForOverlap = selectedScope === 'PERSONAL' && !isReverse
          ? (state.allConcepts || []).filter((c) => c.scope !== 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa')
          : [];
        const scanResult = scanLibraryUnified({
          direction: activeDirection,
          scope: selectedScope,
          esConcepts: isReverse ? [] : targets,
          bilingualCatalog: state.bilingualCatalog || null,
          learningMap: state.learningMap,
          dismissedIds: getDismissedSet(),
          globalConceptsForOverlap: globalForOverlap,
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

  function autoResolveAllReviewItems() {
    for (const item of reviewItems) {
      if (item.kind === 'SUSPICIOUS_DUPLICATE') {
        item.userDecision = 'APPROVE_MERGE';
      } else if (item.kind === 'HYGIENE_HOLD') {
        const orig = String(item.originalWord || '');
        const isNoise = Array.isArray(EDITORIAL_NOISE_SUBSTRINGS) && EDITORIAL_NOISE_SUBSTRINGS.some((s) => orig.includes(s));
        const headTrim = (item.suggestedWord || '').trim();
        if (isNoise || !headTrim) {
          item.userDecision = 'REMOVE_FA_TRANSLATION';
        } else {
          item.userDecision = 'KEEP_ORIGINAL_DISMISS';
        }
      } else {
        item.userDecision = 'KEEP_ORIGINAL_DISMISS';
      }
    }
    for (const h of reviewHandles) h.updateCardState();
    syncLiveCounters();
  }

  function dismissAllReviewItems() {
    for (const item of reviewItems) {
      item.userDecision = 'KEEP_ORIGINAL_DISMISS';
    }
    for (const h of reviewHandles) h.updateCardState();
    syncLiveCounters();
  }

  async function applyPlan() {
    if (!report || isApplying) return;
    let plan = buildUnifiedAuditExecutionPlan(report, reviewItems);
    let actionCount = computeActionCount(plan);
    if (actionCount === 0 && plan.dismissedIds.length === 0) {
      if (reviewItems.some((r) => r.userDecision === 'PENDING')) {
        autoResolveAllReviewItems();
        plan = buildUnifiedAuditExecutionPlan(report, reviewItems);
        actionCount = computeActionCount(plan);
      }
    }
    if (actionCount === 0 && plan.dismissedIds.length === 0) return;

    isApplying = true;
    progressText = actionCount > 0
      ? (selectedScope === 'GLOBAL_QUEUE'
          ? `در حال ارسال تغییرات به صف انتظار انتشار (۰ از ${formatFaNumber(actionCount)})...`
          : `در حال اعمال اصلاحات و ادغام روی کتابخانه شخصی (۰ از ${formatFaNumber(actionCount)})...`)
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
        el('option', { value: 'GLOBAL_QUEUE', selected: selectedScope === 'GLOBAL_QUEUE' }, isReverse ? 'کاتالوگ عمومی فارسی — ارسال تغییرات به صف انتظار انتشار' : 'کتابخانهٔ عمومی — ارسال تغییرات به صف انتظار انتشار (پیش‌فرض مدیر)'),
        el('option', { value: 'PERSONAL', selected: selectedScope === 'PERSONAL' }, `کتابخانه شخصی من (${formatFaNumber(personalCount)} کلمه) — اعمال مستقیم`)
      );

      bodyHost.appendChild(
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'audit-scope-select' }, 'محدوده پالایش و ادغام'),
          scopeSelect
        )
      );

      if (personalCount > 0 && !report && !isScanning && !isReverse) {
        bodyHost.appendChild(
          el('div', {
            className: 'stat-tile row-between',
            style: { padding: '8px 12px', gap: '8px', flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center' },
          },
            el('span', { className: 'muted', style: { fontSize: '0.82rem' } },
              `شما ${formatFaNumber(personalCount)} کلمه شخصی دارید که می‌توانید به‌صورت انتخابی به صف انتشار عمومی منتقل کنید.`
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
          isReverse
            ? 'در حال اسکن و تحلیل هوشمند کلمات فارسی (بررسی نگارش، نیم‌فاصله هوشمند، تکراری‌ها و حذف موارد جعلی)... لطفاً چند لحظه صبر کنید.'
            : 'در حال اسکن و تحلیل هوشمند کلمات اسپانیایی (بررسی نگارش، حروف تعریف El/La، مفرد/جمع و مذکر/مؤنث)... لطفاً چند لحظه صبر کنید.'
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
            el('strong', {}, isReverse
              ? (selectedScope === 'GLOBAL_QUEUE' ? 'آماده اسکن کاتالوگ عمومی فارسی (جهت معکوس)' : 'آماده اسکن کلمات فارسی کتابخانه شخصی')
              : (selectedScope === 'GLOBAL_QUEUE' ? 'آماده اسکن کتابخانهٔ عمومی (با لحاظ صف انتظار فعلی)' : 'آماده اسکن کتابخانه شخصی')),
            el('span', { className: 'badge badge-primary' }, `${formatFaNumber(targetList.length)} کلمه فعال`)
          ),
          el('div', { className: 'muted', style: { fontSize: '0.84rem', lineHeight: 1.7 } },
            isReverse
              ? 'این اسکن دقیقاً با الگوریتم یکپارچه سه لایه اندروید اجرا می‌شود: (۱) پالایش قطعی کاراکترهای عربی و ادغام کلمات همسان در همان محدوده، (۲) تشخیص هوشمند نیم‌فاصله بر اساس قوانین تأییدشده (مانند ادغام باقی‌مانده و روبه‌رو، تفکیک پاسخگو از پاسخ‌گو)، و (۳) صف بازبینی دستی فقط برای موارد واقعاً نامشخص یا متن‌های خراب.'
              : 'ابتدا یک اسکن امن و بدون تغییر انجام می‌شود تا گزارش کامل پالایش و ادغام را ببینید: حذف شماره‌گذاری و کاراکترهای مخفی، اصلاح علائم ¿/¡ اسپانیایی، یکسان‌سازی نگارش، ادغام هوشمند تکراری‌ها (هم‌کلید، El/La، مفرد/جمع، مذکر/مؤنث) و جداسازی موارد مشکوک برای بازبینی دستی.'
          ),
          selectedScope === 'GLOBAL_QUEUE'
            ? el('div', { style: { fontSize: '0.8rem', color: 'var(--primary)', fontWeight: 600 } },
                isReverse
                  ? 'در حالت کاتالوگ عمومی فارسی، اصلاحات و ادغام‌ها مستقیماً منتشر نمی‌شوند؛ همه تغییرات روی کلمات مرتبط در صف انتظار انتشار ثبت می‌شوند تا پس از بازبینی نهایی در تب انتشار اعمال گردند.'
                  : 'در حالت کتابخانهٔ عمومی، هیچ تغییری مستقیماً منتشر نمی‌شود؛ همه اصلاحات و بایگانی تکراری‌ها در صف انتظار انتشار ثبت می‌شوند تا پس از بازبینی نهایی منتشر کنید.'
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

    if (selectedScope === 'PERSONAL' && Array.isArray(report.globalOverlaps) && report.globalOverlaps.length > 0) {
      summaryPanel.appendChild(
        el('div', {
          className: 'audit-action-card',
          style: { padding: '10px 12px', gap: '4px', borderColor: 'var(--primary)' },
        },
          el('strong', { style: { fontSize: '0.84rem', color: 'var(--primary)' } },
            `هم‌پوشانی اطلاعاتی با کتابخانهٔ عمومی (${formatFaNumber(report.globalOverlaps.length)} کلمه)`
          ),
          el('div', { className: 'muted', style: { fontSize: '0.78rem' } },
            `نمونه: ${report.globalOverlaps.slice(0, 6).map((o) => o.sourceText).join('، ')}${report.globalOverlaps.length > 6 ? ' ...' : ''} — کلمات شخصی شما به‌صورت خودکار حذف نمی‌شوند.`
          )
        )
      );
    }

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
            el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
              el('button', {
                type: 'button',
                className: 'btn btn-primary btn-sm',
                disabled: isApplying,
                onClick: async () => {
                  autoResolveAllReviewItems();
                  await applyPlan();
                },
              }, 'تأیید و ارسال خودکار همه'),
              el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                disabled: isApplying,
                onClick: async () => {
                  dismissAllReviewItems();
                  await applyPlan();
                },
              }, 'نادیده‌گرفتن دائمی همه'),
              el('button', {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                disabled: isApplying,
                onClick: () => switchTab('REVIEW'),
              }, `مشاهده تک‌تک (${formatFaNumber(reviewItems.length)})`)
            )
          )
        )
      );
    }

    if (report.actionsPreview.length === 0 && reviewItems.length === 0) {
      summaryPanel.appendChild(
        el('div', { className: 'alert-success' }, 'عالی! هیچ کلمه تکراری، خطای نگارشی یا مورد ناقصی در این محدوده یافت نشد.')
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
                className: 'btn btn-primary btn-sm',
                disabled: isApplying,
                onClick: autoResolveAllReviewItems,
              }, 'تأیید خودکار همه'),
              el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                disabled: isApplying,
                onClick: dismissAllReviewItems,
              }, 'نادیده‌گرفتن دائمی همه'),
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

    const exportJsonBtn = (isReverse && selectedScope === 'GLOBAL_QUEUE' && typeof actions.exportPersianAuditPlanJson === 'function')
      ? el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          disabled: isApplying,
          onClick: () => actions.exportPersianAuditPlanJson(buildUnifiedAuditExecutionPlan(report, reviewItems)),
        }, 'دانلود پشتیبان JSON')
      : null;

    footHost.appendChild(progressBanner);
    footHost.appendChild(
      el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        applyBtn,
        rescanBtn,
        exportJsonBtn,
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
        el('h3', { style: { margin: 0 } }, isReverse ? 'پالایش و ادغام هوشمند کلمات فارسی (معکوس)' : 'پالایش و ادغام هوشمند کتابخانه اسپانیایی'),
        el('div', { className: 'muted', style: { fontSize: '0.8rem', marginTop: '2px' } },
          isReverse
            ? 'الگوریتم یکپارچه سه لایه فارسی: پاکسازی قطعی، نیم‌فاصله هوشمند و بازبینی محدود'
            : 'اسکن امن، پالایش نگارشی و ادغام هوشمند کلمات تکراری'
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
    progressBox.textContent = `در حال ارسال کلمات به صف انتشار عمومی (۰ از ${formatFaNumber(selectedIds.size)})...`;
    updateSummaryControls();

    try {
      await actions.promotePersonalToGlobalDrafts({
        conceptIds: Array.from(selectedIds),
        categoryId: fallbackCategoryId || null,
        duplicatePolicy,
        deletePersonalAfter,
        onProgress: (done, total) => {
          progressBox.textContent = `در حال ارسال کلمات به صف انتشار عمومی (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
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
          'کلمات انتخاب‌شده در صف انتظار انتشار ثبت می‌شوند و تا زمان انتشار دستی برای کاربران ارسال نمی‌شوند.'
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
        placeholder: 'جستجو در کلمات شخصی...',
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
          el('option', { value: 'SKIP' }, 'رد کردن واژه‌های موجود در کتابخانهٔ عمومی'),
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
      el('h3', { style: { margin: 0 } }, isEdit ? 'ویرایش واژه در کتابخانهٔ عمومی (پیش‌نویس)' : 'افزودن واژه جدید به صف کتابخانهٔ عمومی'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'انصراف')
    ),
    el('div', { className: 'alert-warning' },
      'این تغییر در «صف پیش‌نویس سرور» ذخیره می‌شود و تا زمانی که در پنل مدیریت دکمه «انتشار نسخه جدید» را نزنید، نسخه کتابخانهٔ عمومی کاربران تغییر نمی‌کند.'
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
        el('label', { for: 'gw-type' }, 'نوع کلمه'),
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
        el('h3', { style: { margin: 0 } }, 'کالیبراسیون هوشمند سطح سختی کلمات'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
      ),
      el('div', { className: 'stat-tile', style: { padding: '18px', textAlign: 'center', color: 'var(--success)', fontWeight: 700 } },
        'همه کلمات عمومی موجود (و تغییرات در صف انتشار) مطابق معیارهای D62–D69 و D95 کاملاً کالیبره هستند.'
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
      el('h3', { style: { margin: 0 } }, 'کالیبراسیون هوشمند سطح سختی کلمات'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        disabled: isSubmitting,
        onClick: () => actions.closeModal(),
      }, 'بستن')
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.85rem' } },
      'کلمات جدید و کالیبره‌نشده بر اساس قوانین رسمی یادین (D62–D69 و D95: جملات بلند بالای ۵ واژه، اصطلاحات فنی آیین‌نامه DGT، شبه‌دوست‌ها، جفت‌های کمینه، صرف فعل و اصطلاحات C1/C2) سطح‌بندی شده‌اند. هیچ واژه «سخت» یا «خیلی سخت»ی تنزل سطح داده نمی‌شود و سابقه کارت‌های تمرین‌شده کاربران حفظ خواهد شد.'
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

export { buildEditProfileModal } from './profileModal.js';
