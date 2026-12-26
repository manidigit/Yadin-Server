/**
 * Login, Setup Panel, and Android install pill view extracted from views.js.
 */

import { ANDROID_APK_URL, clear, el, isAndroidAppInstalledOrHandled, isAndroidBrowser, markAndroidAppHandled, svgIcon } from '../core/dom.js';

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

