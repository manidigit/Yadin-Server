/**
 * Core views for Yadin Web: Login, Home Dashboard, Library (search/filter/detail/personal CRUD),
 * Progress & Achievements, and Settings & Devices.
 */

import { el, formatFaNumber, speakSpanish } from '../core/dom.js';
import { TIER_META } from '../domain/algorithms.js';
import { extractConceptTexts, getTieredAchievementGroups } from '../core/reviewEngine.js';

const STAGE_LABELS = {
  DAILY: 'روزانه',
  WEEKLY: 'هفتگی',
  MONTHLY: 'ماهانه',
  LEARNED: 'تثبیت‌شده',
};

const DIFF_LABELS = {
  EASY: 'آسان',
  MEDIUM: 'متوسط',
  HARD: 'سخت',
  VERY_HARD: 'بسیار سخت',
};

const DIFF_BADGE = {
  EASY: 'badge-success',
  MEDIUM: 'badge-primary',
  HARD: 'badge-hard',
  VERY_HARD: 'badge-danger',
};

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
// 2. Home Dashboard View
// =============================================================================

export function renderHomeView(ctx) {
  const { state, actions } = ctx;
  const stats = state.stats;
  const user = state.user;
  const algo = state.settings.reviewAlgorithm || 'FSRS';

  const adminEmptySeedBanner = (user?.role === 'admin' && state.globalConcepts.length === 0 && !state.syncing)
    ? el('div', { className: 'card', style: { borderColor: 'var(--primary)' } },
        el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '12px' } },
          el('div', {},
            el('strong', {}, 'بانک ۱۳٬۳۴۲ واژگانی آماده واردسازی است'),
            el('p', { className: 'muted', style: { margin: '4px 0 0', fontSize: '0.86rem' } },
              'فایل‌های استاندارد نسخه اندروید روی سرور آماده‌اند؛ با یک کلیک و تأیید اصالت SHA-256 وارد دیتابیس می‌شوند.'
            )
          ),
          el('button', {
            type: 'button',
            className: 'btn btn-primary',
            disabled: state.adminSeedBusy,
            onClick: () => actions.adminImportSeed(),
          }, state.adminSeedBusy ? 'در حال واردسازی...' : 'واردسازی بانک ۱۳٬۳۴۲ واژگانی 📥')
        )
      )
    : null;

  const syncProgressBanner = state.syncProgress
    ? el('div', { className: 'sync-banner' },
        el('div', { className: 'row-between' },
          el('strong', {}, state.syncProgress.label),
          el('span', { className: 'badge badge-primary' }, `${formatFaNumber(state.syncProgress.pct)}٪`)
        ),
        el('div', { className: 'progress-track' },
          el('div', { className: 'progress-fill', style: { width: `${state.syncProgress.pct}%` } })
        )
      )
    : null;

  const hero = el('div', { className: 'card card-hero stack' },
    el('div', { className: 'row-between' },
      el('div', {},
        el('h2', { style: { margin: 0, fontSize: '1.35rem' } }, `سلام، ${user?.displayName || user?.username || 'کاربر'}!`),
        el('p', { className: 'muted', style: { margin: '4px 0 0', fontSize: '0.9rem' } },
          `الگوریتم فعال: ${algo} • تداوم مطالعه: ${formatFaNumber(stats.streakDays)} روز`
        )
      ),
      el('span', { className: 'badge', style: { background: 'rgba(255,255,255,0.2)', color: '#fff' } },
        `${formatFaNumber(stats.todayReviews)} / ${formatFaNumber(stats.dailyGoal)} هدف امروز`
      )
    ),
    el('div', { className: 'progress-track' },
      el('div', { className: 'progress-fill', style: { width: `${stats.dailyGoalPct}%` } })
    ),
    el('div', { className: 'row' },
      el('button', {
        type: 'button',
        className: 'btn btn-hero',
        onClick: () => actions.quickStartReview('NORMAL'),
      }, `شروع مرور اسپانیایی ← فارسی (${formatFaNumber(stats.dueCounts.NORMAL)} سررسید)`),
      el('button', {
        type: 'button',
        className: 'btn btn-hero-ghost',
        onClick: () => actions.quickStartReview('REVERSE'),
      }, `مرور معکوس (${formatFaNumber(stats.dueCounts.REVERSE)} سررسید)`),
      el('button', {
        type: 'button',
        className: 'btn btn-hero-ghost',
        onClick: () => actions.navigate('review-setup'),
      }, 'تنظیم دلخواه جلسه')
    )
  );

  const kpiGrid = el('div', { className: 'grid-4 grid-2-mobile' },
    statTile(formatFaNumber(stats.totalConcepts), 'کل واژگان در دسترس', 'var(--primary)'),
    statTile(formatFaNumber(state.personalConcepts.length), 'واژگان شخصی شما', 'var(--purple)'),
    statTile(formatFaNumber(stats.learnedNormalCount), 'واژگان تثبیت‌شده', 'var(--success)'),
    statTile(`${formatFaNumber(stats.accuracy)}٪`, 'دقت کل مرورها', 'var(--sky)')
  );

  const stageCard = el('div', { className: 'card stack' },
    el('div', { className: 'row-between' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'وضعیت جعبه‌های یادگیری (اسپانیایی ← فارسی)'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.navigate('library') }, 'مشاهده کتابخانه')
    ),
    el('div', { className: 'grid-4 grid-2-mobile' },
      ...['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'].map((st) =>
        el('div', {
          className: 'stat-tile',
          style: { cursor: 'pointer' },
          onClick: () => {
            state.reviewSetup.reviewType = st;
            actions.navigate('review-setup');
          },
        },
          el('div', { className: 'stat-value' }, formatFaNumber(stats.stageCounts.NORMAL[st] || 0)),
          el('div', { className: 'stat-label' }, STAGE_LABELS[st])
        )
      )
    )
  );

  const syncCard = el('div', { className: 'card row-between' },
    el('div', {},
      el('strong', {}, 'وضعیت همگام‌سازی ابری'),
      el('div', { className: 'muted', style: { fontSize: '0.84rem' } },
        `نسخه بانک عمومی: ${formatFaNumber(state.globalRevision)} • صف ارسال محلی: ${formatFaNumber(state.pendingOpsCount)} تغییر`
      )
    ),
    el('div', { className: 'row' },
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        disabled: state.syncing,
        onClick: () => actions.syncNow(),
      }, state.syncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی اکنون'),
      el('button', {
        type: 'button',
        className: 'btn btn-primary btn-sm',
        onClick: () => actions.openPersonalWordModal(null),
      }, '+ واژه شخصی جدید')
    )
  );

  return el('div', { className: 'stack' }, adminEmptySeedBanner, syncProgressBanner, hero, kpiGrid, stageCard, syncCard);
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
  const dir = f.direction || 'NORMAL';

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
      el('label', {}, 'جهت نمایش وضعیت'),
      el('select', {
        className: 'select',
        value: dir,
        onChange: (e) => { f.direction = e.target.value; f.page = 1; actions.rerender(); },
      },
        el('option', { value: 'NORMAL', selected: dir === 'NORMAL' }, 'نمایش وضعیت: اسپانیایی ← فارسی'),
        el('option', { value: 'REVERSE', selected: dir === 'REVERSE' }, 'نمایش وضعیت: فارسی ← اسپانیایی')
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
          f.direction = 'NORMAL';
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
  const dir = f.direction || 'NORMAL';

  const filtered = filterConcepts(state);
  const pageSize = 40;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (f.page > totalPages) f.page = 1;
  const start = (f.page - 1) * pageSize;
  const slice = filtered.slice(start, start + pageSize);

  const activeFiltersCount = [
    f.scope !== 'ALL',
    f.categoryId !== 'ALL',
    (f.stage || 'ALL') !== 'ALL',
    (f.entryType || 'ALL') !== 'ALL',
    (f.direction || 'NORMAL') !== 'NORMAL',
    f.difficulty !== 'ALL',
  ].filter(Boolean).length;

  const controls = el('div', { className: 'card stack' },
    el('div', { className: 'row-between' },
      el('h2', { className: 'card-title', style: { margin: 0 } },
        `کتابخانه واژگان (${formatFaNumber(filtered.length)} از ${formatFaNumber(state.allConcepts.length)})`
      ),
      el('div', { className: 'row', style: { flexWrap: 'wrap' } },
        state.user?.role === 'admin'
          ? el('button', {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => actions.openGlobalWordModal(null),
            }, '+ واژه عمومی (صف انتشار)')
          : null,
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.openBatchImportModal(),
        }, '📋 ورود گروهی واژگان'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.openLibraryAuditModal(),
        }, '🔍 ممیزی هوشمند'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.openNewCategoryModal(),
        }, '+ دسته‌بندی شخصی'),
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          onClick: () => actions.openPersonalWordModal(null),
        }, '+ افزودن واژه شخصی')
      )
    ),
    el('div', { className: 'row', style: { width: '100%' } },
      el('input', {
        type: 'search',
        className: 'input',
        style: { flex: 1 },
        value: f.query,
        placeholder: 'جستجوی اسپانیایی، فارسی یا یادداشت...',
        onInput: (e) => {
          f.query = e.target.value;
          f.page = 1;
          actions.rerenderLibraryListOnly();
        },
      }),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary mobile-only',
        onClick: () => actions.openLibraryFilterModal(),
      }, activeFiltersCount > 0 ? `فیلترها (${formatFaNumber(activeFiltersCount)}) ⚙️` : 'فیلترها ⚙️')
    ),
    el('div', { className: 'grid-2 desktop-only-filters' },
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
      ),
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
    el('div', { className: 'grid-3 desktop-only-filters' },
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
      ),
      el('select', {
        className: 'select',
        value: f.entryType || 'ALL',
        onChange: (e) => { f.entryType = e.target.value; f.page = 1; actions.rerender(); },
      },
        ...LIB_ENTRY_TYPES.map((et) =>
          el('option', { value: et.id, selected: (f.entryType || 'ALL') === et.id }, et.label)
        )
      ),
      el('select', {
        className: 'select',
        value: dir,
        onChange: (e) => { f.direction = e.target.value; f.page = 1; actions.rerender(); },
      },
        el('option', { value: 'NORMAL', selected: dir === 'NORMAL' }, 'نمایش وضعیت: اسپانیایی ← فارسی'),
        el('option', { value: 'REVERSE', selected: dir === 'REVERSE' }, 'نمایش وضعیت: فارسی ← اسپانیایی')
      )
    ),
    el('div', { className: 'chips desktop-only-filters' },
      ...['ALL', 'EASY', 'MEDIUM', 'HARD', 'VERY_HARD'].map((d) =>
        el('button', {
          type: 'button',
          className: `chip ${f.difficulty === d ? 'active' : ''}`,
          onClick: () => { f.difficulty = d; f.page = 1; actions.rerender(); },
        }, d === 'ALL' ? 'همه دشواری‌ها' : DIFF_LABELS[d])
      )
    )
  );

  const listCard = el('div', { className: 'card', style: { padding: 0, overflow: 'hidden' }, id: 'library-results-card' },
    renderLibraryRows(ctx, slice, filtered.length, f.page, totalPages)
  );

  return el('div', { className: 'stack' }, controls, listCard);
}

export function renderLibraryRows(ctx, slice, totalCount, page, totalPages) {
  const { state, actions } = ctx;
  const f = state.libraryFilter;
  const dir = f.direction || 'NORMAL';

  if (slice.length === 0) {
    return el('div', { className: 'empty-state' },
      state.allConcepts.length === 0
        ? 'هنوز واژه‌ای در حافظه محلی نیست. دکمه همگام‌سازی را بزنید یا یک واژه شخصی اضافه کنید.'
        : 'هیچ واژه‌ای با این فیلتر یافت نشد.'
    );
  }

  return el('div', {},
    ...slice.map((concept) => {
      const { primaryEs, combinedFa } = extractConceptTexts(concept);
      const ls = state.learningMap.get(`${concept.id}:${dir}`);
      const ds = state.difficultyMap.get(`${concept.id}:${dir}`);
      const diff = ds?.currentDifficulty || concept.defaultDifficulty || 'EASY';
      const stage = ls?.stage || 'DAILY';

      const draft = state.user?.role === 'admin' && concept.scope !== 'personal'
        ? state.adminDraftsMap?.get(concept.id) || null
        : null;

      return el('div', {
        className: 'word-row',
        onClick: () => actions.openWordDetailModal(concept),
      },
        el('div', { style: { minWidth: 0, flex: 1 } },
          el('div', { className: 'row' },
            el('span', { className: 'word-es' }, primaryEs),
            concept.entryType && concept.entryType !== 'WORD'
              ? el('span', { className: 'badge' }, concept.entryType)
              : null,
            concept.scope === 'personal' ? el('span', { className: 'badge badge-primary' }, 'شخصی') : null,
            draft?.operation === 'upsert'
              ? el('span', { className: 'badge badge-warning' }, 'در صف ویرایش')
              : null,
            draft?.operation === 'delete'
              ? el('span', { className: 'badge badge-danger' }, 'در صف بایگانی')
              : null
          ),
          el('div', { className: 'word-fa' }, combinedFa || '—')
        ),
        el('div', { className: 'row' },
          primaryEs && state.settings.ttsEnabled !== false
            ? el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                title: 'تلفظ',
                onClick: (e) => {
                  e.stopPropagation();
                  speakSpanish(primaryEs, state.settings);
                },
              }, '🔊')
            : null,
          el('span', { className: `badge ${DIFF_BADGE[diff] || ''}` }, DIFF_LABELS[diff] || diff),
          el('span', { className: 'badge' }, STAGE_LABELS[stage] || stage)
        )
      );
    }),
    totalPages > 1
      ? el('div', { className: 'row-between', style: { padding: '12px 16px', borderTop: '1px solid var(--outline)' } },
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: page <= 1,
            onClick: () => { f.page = Math.max(1, page - 1); actions.rerender(); },
          }, 'صفحه قبل'),
          el('span', { className: 'muted', style: { fontSize: '0.86rem' } },
            `صفحه ${formatFaNumber(page)} از ${formatFaNumber(totalPages)} (${formatFaNumber(totalCount)} مورد)`
          ),
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: page >= totalPages,
            onClick: () => { f.page = Math.min(totalPages, page + 1); actions.rerender(); },
          }, 'صفحه بعد')
        )
      : null
  );
}

export function filterConcepts(state) {
  const f = state.libraryFilter;
  const q = (f.query || '').trim().toLowerCase();
  const dir = f.direction || 'NORMAL';

  return state.allConcepts.filter((c) => {
    if (c.active === false) return false;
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
// 4. Progress & Achievements View (Full Android ProgressScreen Parity)
// =============================================================================

export function renderProgressView(ctx) {
  const { state, actions } = ctx;
  const stats = state.stats;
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

  // 1. Streak Hero Banner + Top KPIs
  const streakBanner = el('div', { className: 'card card-hero row-between', style: { flexWrap: 'wrap', gap: '14px' } },
    el('div', {},
      el('div', { style: { fontSize: '0.9rem', opacity: 0.9 } }, 'رگبار متوالی مطالعه (Streak)'),
      el('div', { style: { fontSize: '2.1rem', fontWeight: 900, margin: '4px 0' } },
        `🔥 ${formatFaNumber(stats.streakDays)} روز متوالی`
      ),
      el('div', { style: { fontSize: '0.84rem', opacity: 0.88 } },
        `کل روزهای فعال مطالعه: ${formatFaNumber(stats.activeDaysCount || stats.streakDays)} روز • مرور امروز: ${formatFaNumber(stats.todayReviews)} واژه`
      )
    ),
    el('div', { className: 'row' },
      el('button', {
        type: 'button',
        className: 'btn btn-hero',
        onClick: () => actions.quickStartReview(state.settings.defaultDirection || 'NORMAL'),
      }, 'ثبت مرور امروز ⚡')
    )
  );

  const summaryGrid = el('div', { className: 'grid-4 grid-2-mobile' },
    statTile(formatFaNumber(stats.totalReviews), 'کل مرورهای ثبت‌شده', 'var(--primary)'),
    statTile(`${formatFaNumber(stats.accuracy)}٪`, 'میانگین دقت کل', 'var(--success)'),
    statTile(formatFaNumber(stats.practicedCount), 'واژگان تمرین‌شده', 'var(--purple)'),
    statTile(formatFaNumber(stats.learnedNormalCount), 'واژگان تثبیت‌شده', 'var(--sky)')
  );

  // 2. Accuracy Breakdown Card (Today / Week / Month / All-time)
  const accuracyCard = el('div', { className: 'card stack' },
    el('h3', { className: 'card-title', style: { margin: 0 } }, 'تفکیک دقت و عملکرد در بازه‌های زمانی'),
    el('div', { className: 'grid-4 grid-2-mobile' },
      ...[
        { title: 'امروز', data: accBrk.today, color: 'var(--primary)' },
        { title: '۷ روز اخیر', data: accBrk.week, color: 'var(--sky)' },
        { title: '۳۰ روز اخیر', data: accBrk.month, color: 'var(--purple)' },
        { title: 'مجموع کل', data: accBrk.allTime, color: 'var(--success)' },
      ].map((b) =>
        el('div', { className: 'stat-tile' },
          el('div', { className: 'stat-label' }, b.title),
          el('div', { className: 'stat-value', style: { color: b.color } }, `${formatFaNumber(b.data.accuracy)}٪`),
          el('div', { className: 'muted', style: { fontSize: '0.78rem' } },
            `${formatFaNumber(b.data.correct)} صحیح از ${formatFaNumber(b.data.total)} مرور`
          )
        )
      )
    )
  );

  // 3. Interactive Daily Review Chart (7 / 14 / 30 Days)
  const chartCard = el('div', { className: 'card stack' },
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('h3', { className: 'card-title', style: { margin: 0 } }, `نمودار فعالیت مرور (${formatFaNumber(chartDays)} روز اخیر)`),
      el('div', { className: 'chips' },
        ...[7, 14, 30].map((dCount) =>
          el('button', {
            type: 'button',
            className: `chip ${chartDays === dCount ? 'active' : ''}`,
            onClick: () => {
              state.progressChartDays = dCount;
              actions.rerender();
            },
          }, `${formatFaNumber(dCount)} روز`)
        )
      )
    ),
    el('div', {
      className: 'chart-7d',
      style: { gridTemplateColumns: `repeat(${chartSlice.length}, 1fr)`, overflowX: 'auto' },
    },
      ...chartSlice.map((d) => {
        const hPct = Math.round((d.total / maxDayTotal) * 100);
        const dayAcc = d.total > 0 ? Math.round((d.correct / d.total) * 100) : 0;
        return el('div', {
          className: 'chart-col',
          title: `${d.day}: ${d.total} مرور (${d.correct} صحیح - ${dayAcc}%)`,
        },
          el('span', { className: 'muted', style: { fontSize: '0.7rem', fontWeight: 700 } }, formatFaNumber(d.total)),
          el('div', { className: 'chart-bar-wrap' },
            el('div', {
              className: 'chart-bar',
              style: {
                height: `${Math.max(4, hPct)}%`,
                opacity: d.total === 0 ? 0.25 : 1,
              },
            })
          ),
          el('span', { className: 'chart-day es-text', style: { fontSize: chartDays > 14 ? '0.62rem' : '0.74rem' } }, d.day.slice(5))
        );
      })
    )
  );

  // 4. Deep Retention Metrics + Upcoming 7-Day Forecast
  const forecastList = stats.upcomingForecast || [];
  const maxForecast = Math.max(1, ...forecastList.map((f) => f.dueCount));

  const retentionAndForecastGrid = el('div', { className: 'grid-2' },
    el('div', { className: 'card stack' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'شاخص ماندگاری حافظه (Retention)'),
      el('p', { className: 'muted', style: { margin: 0, fontSize: '0.83rem' } },
        'مقایسه نرخ یادآوری موفق در واژگان تازه در برابر واژگان بالغ (ماهانه و تثبیت‌شده)'
      ),
      el('div', { className: 'grid-3' },
        statTile(`${formatFaNumber(ret.overallRetention)}٪`, 'ماندگاری کل', 'var(--primary)'),
        statTile(`${formatFaNumber(ret.youngRetention)}٪`, 'کارت‌های جوان', 'var(--sky)'),
        statTile(`${formatFaNumber(ret.matureRetention)}٪`, 'کارت‌های بالغ', 'var(--success)')
      ),
      el('div', { className: 'row-between muted', style: { fontSize: '0.8rem' } },
        el('span', {}, `مرور کارت‌های جوان: ${formatFaNumber(ret.youngReviews)}`),
        el('span', {}, `مرور کارت‌های بالغ: ${formatFaNumber(ret.matureReviews)}`)
      )
    ),
    el('div', { className: 'card stack' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'پیش‌بینی سررسید ۷ روز آینده'),
      el('p', { className: 'muted', style: { margin: 0, fontSize: '0.83rem' } },
        'تعداد کارت‌های تمرین‌شده‌ای که در روزهای آینده موعد مرورشان فرا می‌رسد'
      ),
      el('div', { className: 'chart-7d', style: { height: '128px' } },
        ...forecastList.map((f) => {
          const hPct = Math.round((f.dueCount / maxForecast) * 100);
          return el('div', { className: 'chart-col' },
            el('span', { className: 'muted', style: { fontSize: '0.75rem', fontWeight: 700 } }, formatFaNumber(f.dueCount)),
            el('div', { className: 'chart-bar-wrap' },
              el('div', {
                className: 'chart-bar',
                style: {
                  height: `${Math.max(4, hPct)}%`,
                  opacity: f.dueCount === 0 ? 0.25 : 1,
                },
              })
            ),
            el('span', { className: 'chart-day es-text' }, f.day.slice(5))
          );
        })
      )
    )
  );

  // 5. Study Habits (Golden Hours) + Category Mastery
  const hourBuckets = stats.studyHourBuckets || [];
  const topCategories = (stats.categoryMastery || []).slice(0, 6);

  const habitsAndCategoriesGrid = el('div', { className: 'grid-2' },
    el('div', { className: 'card stack' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'عادت‌های مطالعه و ساعات طلایی'),
      ...hourBuckets.map((b) =>
        el('div', { className: 'stat-tile', style: { gap: '6px' } },
          el('div', { className: 'row-between' },
            el('div', { className: 'row' },
              el('strong', {}, b.label),
              b.isPeak ? el('span', { className: 'badge badge-warning' }, 'ساعت طلایی 🌟') : null
            ),
            el('span', { className: 'muted', style: { fontSize: '0.82rem' } },
              `${formatFaNumber(b.count)} مرور • دقت ${formatFaNumber(b.accuracy)}٪`
            )
          ),
          el('div', { className: 'progress-track' },
            el('div', { className: 'progress-fill', style: { width: `${b.accuracy}%` } })
          )
        )
      )
    ),
    el('div', { className: 'card stack' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'پیشرفت و تسلط بر دسته‌بندی‌ها'),
      topCategories.length === 0
        ? el('p', { className: 'muted' }, 'هنوز دسته‌بندی تمرین‌شده‌ای ثبت نشده است.')
        : el('div', { className: 'stack', style: { gap: '10px' } },
            ...topCategories.map((cat) =>
              el('div', { className: 'stack', style: { gap: '4px' } },
                el('div', { className: 'row-between', style: { fontSize: '0.84rem' } },
                  el('strong', {}, cat.name),
                  el('span', { className: 'muted' },
                    `${formatFaNumber(cat.practiced)} تمرین‌شده از ${formatFaNumber(cat.total)} (${formatFaNumber(cat.progressPct)}٪)`
                  )
                ),
                el('div', { className: 'progress-track' },
                  el('div', { className: 'progress-fill', style: { width: `${cat.progressPct}%` } })
                )
              )
            )
          )
    )
  );

  // 6. Stage Breakdown in Normal & Reverse Directions
  const dirCompare = el('div', { className: 'grid-2' },
    renderStageBreakdownCard('جهت عادی (اسپانیایی ← فارسی)', stats.stageCounts.NORMAL),
    renderStageBreakdownCard('جهت معکوس (فارسی ← اسپانیایی)', stats.stageCounts.REVERSE)
  );

  // 7. Tiered Achievements
  const achCard = el('div', { className: 'card stack' },
    el('h3', { className: 'card-title', style: { margin: 0 } }, 'نشان‌ها و دستاوردها'),
    el('div', { className: 'grid-2' },
      ...groups.map((g) => {
        const pct = Math.min(100, Math.round((g.currentProgress / Math.max(1, g.targetThreshold)) * 100));
        const tierBadge = g.currentTier
          ? el('span', {
              className: 'badge',
              style: { background: TIER_META[g.currentTier].color, color: '#fff' },
            }, TIER_META[g.currentTier].titleFa)
          : el('span', { className: 'badge' }, 'در مسیر برنز');

        return el('div', { className: 'stat-tile', style: { gap: '8px' } },
          el('div', { className: 'row-between' },
            el('strong', {}, g.displayAchievement.titleFa),
            tierBadge
          ),
          el('div', { className: 'muted', style: { fontSize: '0.82rem' } }, g.displayAchievement.descFa),
          el('div', { className: 'progress-track' },
            el('div', { className: 'progress-fill', style: { width: `${pct}%` } })
          ),
          el('div', { className: 'row-between muted', style: { fontSize: '0.78rem' } },
            el('span', {}, `${formatFaNumber(g.currentProgress)} / ${formatFaNumber(g.targetThreshold)}`),
            el('span', {}, g.isMaxLevel ? 'حداکثر سطح' : `${formatFaNumber(pct)}٪`)
          )
        );
      })
    )
  );

  return el(
    'div',
    { className: 'stack' },
    streakBanner,
    summaryGrid,
    accuracyCard,
    chartCard,
    retentionAndForecastGrid,
    habitsAndCategoriesGrid,
    dirCompare,
    achCard
  );
}

function renderStageBreakdownCard(title, counts) {
  const total = Math.max(1, Object.values(counts).reduce((a, b) => a + b, 0));
  return el('div', { className: 'card stack' },
    el('h3', { className: 'card-title', style: { margin: 0 } }, title),
    ...['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'].map((st) => {
      const cnt = counts[st] || 0;
      const pct = Math.round((cnt / total) * 100);
      return el('div', { className: 'stack', style: { gap: '4px' } },
        el('div', { className: 'row-between', style: { fontSize: '0.85rem' } },
          el('span', {}, STAGE_LABELS[st]),
          el('strong', {}, `${formatFaNumber(cnt)} (${formatFaNumber(pct)}٪)`)
        ),
        el('div', { className: 'progress-track' },
          el('div', { className: 'progress-fill', style: { width: `${pct}%` } })
        )
      );
    })
  );
}

// =============================================================================
// 5. Settings, Backup/Restore & Devices View (Full Android SettingsScreen Parity)
// =============================================================================

const THEME_PALETTES = [
  { id: 'gemini', label: 'پوسته Gemini (هوش مصنوعی — پیش‌فرض)' },
  { id: 'ocean', label: 'پوسته Ocean (اقیانوس آبی)' },
  { id: 'emerald', label: 'پوسته Emerald (زمرد سبز)' },
  { id: 'sunset', label: 'پوسته Sunset (غروب گرم)' },
  { id: 'royal', label: 'پوسته Royal (بنفش سلطنتی)' },
];

export function renderSettingsView(ctx) {
  const { state, actions } = ctx;
  const s = state.settings;

  const settingsForm = el('form', {
    className: 'card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const reviewAlgorithm = String(fd.get('reviewAlgorithm') || 'FSRS');
      const desiredRetention = Number(fd.get('desiredRetention') || 0.90);
      const dailyGoal = Math.max(5, Math.min(200, Number(fd.get('dailyGoal') || 20)));
      const defaultDirection = String(fd.get('defaultDirection') || 'NORMAL');
      const defaultMode = String(fd.get('defaultMode') || 'FLASHCARD');
      const defaultQuizLevel = String(fd.get('defaultQuizLevel') || 'NORMAL');
      const difficultyThreshold = Math.max(1, Math.min(5, Number(fd.get('difficultyThreshold') || 3)));
      const themeId = String(fd.get('themeId') || 'gemini');
      const themeMode = String(fd.get('themeMode') || 'SYSTEM');
      const isDark = themeMode === 'DARK';
      const showCategoryInReview = Boolean(fd.get('showCategoryInReview'));
      const ttsEnabled = Boolean(fd.get('ttsEnabled'));
      const ttsAutoPlay = Boolean(fd.get('ttsAutoPlay'));
      const ttsSpeechRate = Number(fd.get('ttsSpeechRate') || 1.0);
      const quizAutoAdvanceSeconds = Number(fd.get('quizAutoAdvanceSeconds') ?? 1);

      await actions.saveSettings({
        reviewAlgorithm,
        desiredRetention,
        fsrsDesiredRetention: desiredRetention,
        dailyGoal,
        defaultDirection,
        appLanguageDirection: defaultDirection,
        defaultMode,
        defaultReviewMode: defaultMode,
        defaultQuizLevel,
        difficultyThreshold,
        themeId,
        themeMode,
        isDark,
        showCategoryInReview,
        ttsEnabled,
        ttsAutoPlay,
        ttsSpeechRate,
        quizAutoAdvanceSeconds,
      });
    },
  },
    el('div', { className: 'row-between' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'تنظیمات جامع برنامه (همگام با نسخه اندروید)'),
      el('span', { className: 'badge badge-primary' }, 'همگام‌سازی ابری دوطرفه')
    ),

    // Section A: Appearance & Theme Palette
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', { for: 'st-palette' }, 'پالت رنگی اختصاصی (پوسته برنامه)'),
        el('select', { id: 'st-palette', name: 'themeId', className: 'select' },
          ...THEME_PALETTES.map((p) =>
            el('option', { value: p.id, selected: (s.themeId || 'gemini') === p.id }, p.label)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-theme' }, 'حالت روشنایی / تاریکی'),
        el('select', { id: 'st-theme', name: 'themeMode', className: 'select' },
          el('option', { value: 'SYSTEM', selected: s.themeMode === 'SYSTEM' }, 'هماهنگ با سیستم'),
          el('option', { value: 'LIGHT', selected: s.themeMode === 'LIGHT' }, 'روشن (Light)'),
          el('option', { value: 'DARK', selected: s.themeMode === 'DARK' }, 'تاریک (Dark)')
        )
      )
    ),

    // Section B: Scheduling Algorithm & FSRS Retention
    el('div', { className: 'grid-3' },
      el('div', { className: 'field' },
        el('label', { for: 'st-algo' }, 'الگوریتم زمان‌بندی مرور'),
        el('select', { id: 'st-algo', name: 'reviewAlgorithm', className: 'select' },
          el('option', { value: 'FSRS', selected: s.reviewAlgorithm === 'FSRS' }, 'FSRS (هوشمند و مدرن — پیشنهادی)'),
          el('option', { value: 'SM2', selected: s.reviewAlgorithm === 'SM2' }, 'SM-2 (SuperMemo کلاسیک)'),
          el('option', { value: 'YADIN', selected: s.reviewAlgorithm === 'YADIN' }, 'لایتنر یادین (روزانه / هفتگی / ماهانه)')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-ret' }, `نرخ ماندگاری هدف FSRS (${Math.round((s.desiredRetention || 0.9) * 100)}٪)`),
        el('select', { id: 'st-ret', name: 'desiredRetention', className: 'select' },
          el('option', { value: '0.85', selected: Math.round((s.desiredRetention || 0.9) * 100) === 85 }, '۸۵٪ (فاصله‌های بلندتر / مرور کمتر)'),
          el('option', { value: '0.9', selected: Math.round((s.desiredRetention || 0.9) * 100) === 90 }, '۹۰٪ (متعادل و پیشنهادی)'),
          el('option', { value: '0.95', selected: Math.round((s.desiredRetention || 0.9) * 100) === 95 }, '۹۵٪ (فشرده / ماندگاری حداکثری)')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-th' }, 'آستانه پاسخ‌های متوالی تغییر سختی (۱ تا ۵)'),
        el('select', { id: 'st-th', name: 'difficultyThreshold', className: 'select' },
          ...[1, 2, 3, 4, 5].map((n) =>
            el('option', { value: String(n), selected: Number(s.difficultyThreshold ?? 3) === n },
              `${formatFaNumber(n)} پاسخ متوالی${n === 3 ? ' (پیشنهادی)' : ''}`
            )
          )
        )
      )
    ),

    // Section C: Direction, Mode, Quiz Level, Auto-Advance & Daily Goal
    el('div', { className: 'grid-3' },
      el('div', { className: 'field' },
        el('label', { for: 'st-dir' }, 'جهت پیش‌فرض کارت‌ها'),
        el('select', { id: 'st-dir', name: 'defaultDirection', className: 'select' },
          el('option', { value: 'NORMAL', selected: s.defaultDirection === 'NORMAL' }, 'اسپانیایی ← فارسی (عادی)'),
          el('option', { value: 'REVERSE', selected: s.defaultDirection === 'REVERSE' }, 'فارسی ← اسپانیایی (معکوس)')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-mode' }, 'حالت پیش‌فرض جلسه مرور'),
        el('select', { id: 'st-mode', name: 'defaultMode', className: 'select' },
          el('option', { value: 'FLASHCARD', selected: s.defaultMode === 'FLASHCARD' }, 'فلش‌کارت'),
          el('option', { value: 'QUIZ', selected: s.defaultMode === 'QUIZ' }, 'کوییز ۴ گزینه‌ای')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-ql' }, 'سطح پیش‌فرض کوییز'),
        el('select', { id: 'st-ql', name: 'defaultQuizLevel', className: 'select' },
          el('option', { value: 'BEGINNER', selected: s.defaultQuizLevel === 'BEGINNER' }, 'مبتدی (گزینه‌های متمایز)'),
          el('option', { value: 'NORMAL', selected: s.defaultQuizLevel === 'NORMAL' }, 'متعادل (پیشنهادی)'),
          el('option', { value: 'PROFESSIONAL', selected: s.defaultQuizLevel === 'PROFESSIONAL' }, 'حرفه‌ای (گزینه‌های نزدیک)')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-autoadv' }, 'رفتن خودکار به سؤال بعدی کوییز'),
        el('select', { id: 'st-autoadv', name: 'quizAutoAdvanceSeconds', className: 'select' },
          el('option', { value: '0', selected: Number(s.quizAutoAdvanceSeconds ?? 1) === 0 }, 'خاموش (دستی)'),
          el('option', { value: '1', selected: Number(s.quizAutoAdvanceSeconds ?? 1) === 1 }, 'پس از ۱ ثانیه'),
          el('option', { value: '2', selected: Number(s.quizAutoAdvanceSeconds ?? 1) === 2 }, 'پس از ۲ ثانیه'),
          el('option', { value: '3', selected: Number(s.quizAutoAdvanceSeconds ?? 1) === 3 }, 'پس از ۳ ثانیه'),
          el('option', { value: '5', selected: Number(s.quizAutoAdvanceSeconds ?? 1) === 5 }, 'پس از ۵ ثانیه')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-goal' }, 'هدف مرور روزانه (تعداد کارت)'),
        el('input', {
          id: 'st-goal',
          name: 'dailyGoal',
          type: 'number',
          min: '5',
          max: '200',
          className: 'input es-text',
          value: String(s.dailyGoal ?? 20),
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-tts-rate' }, 'سرعت تلفظ صوتی اسپانیایی (TTS)'),
        el('select', { id: 'st-tts-rate', name: 'ttsSpeechRate', className: 'select' },
          el('option', { value: '0.75', selected: Number(s.ttsSpeechRate ?? 1.0) === 0.75 }, '۰.۷۵x (آهسته و آموزشی)'),
          el('option', { value: '0.9', selected: Number(s.ttsSpeechRate ?? 1.0) === 0.9 }, '۰.۹x (کمی آهسته)'),
          el('option', { value: '1', selected: Number(s.ttsSpeechRate ?? 1.0) === 1.0 }, '۱.۰x (طبیعی)'),
          el('option', { value: '1.25', selected: Number(s.ttsSpeechRate ?? 1.0) === 1.25 }, '۱.۲۵x (سریع)')
        )
      )
    ),

    // Section D: Checkboxes (showCategoryInReview, ttsEnabled, ttsAutoPlay)
    el('div', { className: 'grid-3' },
      el('label', { className: 'checkbox-row stat-tile' },
        el('input', { type: 'checkbox', name: 'showCategoryInReview', checked: Boolean(s.showCategoryInReview) }),
        'نمایش دسته‌بندی واژه هنگام مرور'
      ),
      el('label', { className: 'checkbox-row stat-tile' },
        el('input', { type: 'checkbox', name: 'ttsEnabled', checked: s.ttsEnabled !== false }),
        'فعال بودن تلفظ صوتی اسپانیایی (TTS)'
      ),
      el('label', { className: 'checkbox-row stat-tile' },
        el('input', { type: 'checkbox', name: 'ttsAutoPlay', checked: Boolean(s.ttsAutoPlay) }),
        'پخش خودکار تلفظ هنگام نمایش کارت'
      )
    ),

    el('div', { className: 'row' },
      el('button', { type: 'submit', className: 'btn btn-primary' }, 'ذخیره و همگام‌سازی تنظیمات 💾'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => speakSpanish('Hola, bienvenido a Yadin', s),
      }, 'تست تلفظ اسپانیایی 🔊')
    )
  );

  // Backup, Restore & Excel/CSV Export Card (Full Android BackupRepository Parity)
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

  const backupCard = el('div', { className: 'card stack' },
    el('div', { className: 'row-between' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'پشتیبان‌گیری، بازیابی و خروجی اکسل (CSV / JSON)'),
      el('span', { className: 'badge badge-success' }, 'سازگار با نسخه اندروید')
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.85rem' } },
      'می‌توانید از تمام واژگان شخصی، وضعیت جعبه‌ها، تاریخچه مرورها، رگبار و تنظیمات خود فایل پشتیبان JSON تهیه کنید، فایل پشتیبان اندروید را در وب بازیابی نمایید، یا جدول کامل واژگان را با فرمت Excel (CSV) دریافت کنید.'
    ),
    fileInput,
    el('div', { className: 'row', style: { flexWrap: 'wrap' } },
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        onClick: () => actions.exportFullJsonBackup(),
      }, 'دانلود فایل پشتیبان کامل (JSON) 📥'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => fileInput.click(),
      }, 'بازیابی از فایل پشتیبان (JSON) 📤'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => actions.exportVocabularyCsv(),
      }, 'خروجی اکسل / CSV از واژگان 📊')
    )
  );

  const devicesCard = el('div', { className: 'card stack' },
    el('div', { className: 'row-between' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'دستگاه‌های متصل به حساب شما'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.loadDevices() }, 'بروزرسانی')
    ),
    (state.devices || []).length === 0
      ? el('p', { className: 'muted' }, 'دستگاهی بارگذاری نشده است.')
      : el('div', { className: 'stack' },
          ...state.devices.map((dev) =>
            el('div', { className: 'row-between', style: { padding: '10px 0', borderBottom: '1px solid var(--outline)' } },
              el('div', {},
                el('strong', {}, dev.deviceName || 'دستگاه بدون نام'),
                el('div', { className: 'muted', style: { fontSize: '0.82rem' } },
                  `پلتفرم: ${dev.platform || 'نامشخص'} • آخرین فعالیت: ${dev.lastSeenAt || '—'}`
                )
              ),
              dev.id === state.currentDeviceId
                ? el('span', { className: 'badge badge-success' }, 'این دستگاه')
                : el('button', {
                    type: 'button',
                    className: 'btn btn-danger btn-sm',
                    onClick: () => actions.revokeDevice(dev.id),
                  }, 'لغو دسترسی')
            )
          )
        )
  );

  const accountCard = el('div', { className: 'card row-between' },
    el('div', {},
      el('strong', {}, `${state.user?.displayName || ''} (${state.user?.username || ''})`),
      el('div', { className: 'muted', style: { fontSize: '0.84rem' } }, state.user?.email || 'بدون ایمیل')
    ),
    el('div', { className: 'row' },
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: () => actions.logout() }, 'خروج از این دستگاه'),
      el('button', { type: 'button', className: 'btn btn-danger', onClick: () => actions.logoutAll() }, 'خروج از همه دستگاه‌ها')
    )
  );

  return el('div', { className: 'stack' }, settingsForm, backupCard, devicesCard, accountCard);
}

// =============================================================================
// 6. Modals (Word Detail & Add/Edit Personal Word)
// =============================================================================

export function buildWordDetailModal(ctx, concept) {
  const { state, actions } = ctx;
  const { esRows, faRows, primaryEs } = extractConceptTexts(concept);
  const lsN = state.learningMap.get(`${concept.id}:NORMAL`);
  const lsR = state.learningMap.get(`${concept.id}:REVERSE`);
  const dsN = state.difficultyMap.get(`${concept.id}:NORMAL`);

  return el('div', { className: 'modal-card stack' },
    el('div', { className: 'row-between' },
      el('div', { className: 'row' },
        el('span', { className: 'badge' }, concept.entryType || 'WORD'),
        concept.scope === 'personal'
          ? el('span', { className: 'badge badge-primary' }, 'واژه شخصی')
          : el('span', { className: 'badge badge-success' }, 'بانک عمومی')
      ),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
    ),
    el('div', { className: 'row-between' },
      el('h2', { className: 'es-text', style: { margin: 0, fontSize: '1.6rem' } }, primaryEs),
      primaryEs ? el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: () => speakSpanish(primaryEs),
      }, 'تلفظ 🔊') : null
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
    el('div', { className: 'grid-2' },
      el('div', { className: 'stat-tile' },
        el('div', { className: 'stat-label' }, 'اسپانیایی ← فارسی'),
        el('strong', {}, STAGE_LABELS[lsN?.stage || 'DAILY']),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, `مرور بعدی: ${lsN?.nextReviewDay || 'امروز'}`)
      ),
      el('div', { className: 'stat-tile' },
        el('div', { className: 'stat-label' }, 'فارسی ← اسپانیایی'),
        el('strong', {}, STAGE_LABELS[lsR?.stage || 'DAILY']),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, `دشواری: ${DIFF_LABELS[dsN?.currentDifficulty || concept.defaultDifficulty || 'EASY']}`)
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

/**
 * Batch Import Modal (Android VocabularyParser parity):
 * Parses multi-line text where each line is `spanish - persian1، persian2` (or separated by `=`, `:`, or Tab).
 */
export function buildBatchImportModal(ctx) {
  const { state, actions } = ctx;

  return el('form', {
    className: 'modal-card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const rawText = String(fd.get('rawLines') || '').trim();
      const entryType = String(fd.get('entryType') || 'WORD');
      const difficulty = String(fd.get('difficulty') || 'MEDIUM');
      const categoryId = String(fd.get('categoryId') || '') || null;
      if (!rawText) return;

      await actions.batchImportPersonalWords({
        rawText,
        entryType,
        difficulty,
        categoryId,
      });
    },
  },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, 'ورود گروهی واژگان شخصی 📋'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem' } },
      'در هر خط یک واژه را به فرمت «اسپانیایی - ترجمه فارسی» (یا با جداکننده = و : و Tab) وارد کنید. برای چند ترجمه فارسی از ویرگول «،» استفاده کنید.'
    ),
    el('div', { className: 'field' },
      el('label', { for: 'bi-lines' }, 'فهرست واژگان (هر خط یک واژه) *'),
      el('textarea', {
        id: 'bi-lines',
        name: 'rawLines',
        className: 'textarea',
        style: { minHeight: '150px' },
        required: true,
        placeholder: 'aprovechar - بهره بردن، غنیمت شمردن\nlograr - دست یافتن، موفق شدن\ndesarrollo - توسعه، پیشرفت',
      })
    ),
    el('div', { className: 'grid-3' },
      el('div', { className: 'field' },
        el('label', { for: 'bi-type' }, 'نوع مدخل'),
        el('select', { id: 'bi-type', name: 'entryType', className: 'select' },
          ...Object.entries(ENTRY_TYPE_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: k === 'WORD' }, lbl)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'bi-diff' }, 'دشواری پیش‌فرض'),
        el('select', { id: 'bi-diff', name: 'difficulty', className: 'select' },
          ...Object.entries(DIFF_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: k === 'MEDIUM' }, lbl)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'bi-cat' }, 'دسته‌بندی'),
        el('select', { id: 'bi-cat', name: 'categoryId', className: 'select' },
          el('option', { value: '' }, 'بدون دسته‌بندی'),
          ...state.categories.map((c) =>
            el('option', { value: c.id }, c.scope === 'personal' ? `${c.name} (شخصی)` : c.name)
          )
        )
      )
    ),
    el('div', { className: 'row' },
      el('button', { type: 'submit', className: 'btn btn-primary' }, 'شروع واردسازی گروهی 📥'),
      el('button', { type: 'button', className: 'btn btn-ghost', onClick: () => actions.closeModal() }, 'انصراف')
    )
  );
}

/**
 * Smart Library Audit Modal (Android LibraryAuditEngine parity):
 * Scans concepts for duplicate Spanish terms, missing Persian translations, or uncategorized personal entries.
 */
export function buildLibraryAuditModal(ctx) {
  const { state, actions } = ctx;
  const esMap = new Map();
  const missingFa = [];
  const uncategorizedPersonal = [];

  for (const c of state.allConcepts) {
    if (c.active === false) continue;
    const { primaryEs, primaryFa } = extractConceptTexts(c);
    const normEs = primaryEs.trim().toLowerCase();
    if (normEs) {
      const list = esMap.get(normEs) || [];
      list.push(c);
      esMap.set(normEs, list);
    }
    if (!primaryFa) {
      missingFa.push(c);
    }
    if (c.scope === 'personal' && !c.categoryId && (!Array.isArray(c.categoryIds) || c.categoryIds.length === 0)) {
      uncategorizedPersonal.push(c);
    }
  }

  const duplicates = Array.from(esMap.entries())
    .filter(([, list]) => list.length > 1)
    .slice(0, 30);

  return el('div', { className: 'modal-card stack' },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, 'گزارش ممیزی هوشمند کتابخانه 🔍'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
    ),
    el('div', { className: 'grid-3' },
      statTile(formatFaNumber(duplicates.length), 'مدخل‌های اسپانیایی هم‌نام', duplicates.length > 0 ? 'var(--warning)' : 'var(--success)'),
      statTile(formatFaNumber(missingFa.length), 'بدون ترجمه فارسی', missingFa.length > 0 ? 'var(--danger)' : 'var(--success)'),
      statTile(formatFaNumber(uncategorizedPersonal.length), 'واژه شخصی بدون دسته', 'var(--primary)')
    ),
    duplicates.length > 0
      ? el('div', { className: 'stack', style: { maxHeight: '260px', overflowY: 'auto' } },
          el('strong', {}, 'نمونه واژگان هم‌نام شناسایی‌شده:'),
          ...duplicates.map(([esKey, list]) =>
            el('div', {
              className: 'stat-tile row-between',
              style: { cursor: 'pointer' },
              onClick: () => {
                actions.closeModal();
                state.libraryFilter.query = esKey;
                state.libraryFilter.page = 1;
                actions.rerender();
              },
            },
              el('span', { className: 'es-text', style: { fontWeight: 700 } }, esKey),
              el('span', { className: 'badge badge-warning' }, `${formatFaNumber(list.length)} رکورد (مشاهده در کتابخانه)`)
            )
          )
        )
      : el('div', { className: 'alert-success' }, 'هیچ واژه تکراری یا ناقصی در کتابخانه یافت نشد!'),
    el('button', { type: 'button', className: 'btn btn-primary', onClick: () => actions.closeModal() }, 'متوجه شدم')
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
