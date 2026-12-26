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

import { DIFF_BADGE, DIFF_LABELS, DIFF_META_MAP, STAGE_LABELS, STAGE_META } from './viewConstants.js';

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


export { buildWordDetailModal } from './wordDetailModal.js';
export { buildPersonalWordModal } from './personalWordModal.js';
export { buildCategoryManagerModal } from './categoryManagerModal.js';
export { buildBatchImportModal } from './batchImportModal.js';
export { buildLibraryAuditModal } from './libraryAuditModal.js';
export {
  buildPromotePersonalToGlobalModal,
  buildGlobalWordModal,
  buildDifficultyCalibrationModal,
} from './globalWordModals.js';
export { buildEditProfileModal } from './profileModal.js';
