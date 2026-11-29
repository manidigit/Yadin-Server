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
// 3. Library View (Search, Filter, Pagination, Personal Word CRUD)
// =============================================================================

export function renderLibraryView(ctx) {
  const { state, actions } = ctx;
  const f = state.libraryFilter;

  const filtered = filterConcepts(state);
  const pageSize = 40;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (f.page > totalPages) f.page = 1;
  const start = (f.page - 1) * pageSize;
  const slice = filtered.slice(start, start + pageSize);

  const controls = el('div', { className: 'card stack' },
    el('div', { className: 'row-between' },
      el('h2', { className: 'card-title', style: { margin: 0 } },
        `کتابخانه واژگان (${formatFaNumber(filtered.length)} از ${formatFaNumber(state.allConcepts.length)})`
      ),
      el('div', { className: 'row' },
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
          onClick: () => actions.openNewCategoryModal(),
        }, '+ دسته‌بندی شخصی'),
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          onClick: () => actions.openPersonalWordModal(null),
        }, '+ افزودن واژه شخصی')
      )
    ),
    el('div', { className: 'grid-3' },
      el('input', {
        type: 'search',
        className: 'input',
        value: f.query,
        placeholder: 'جستجوی اسپانیایی، فارسی یا یادداشت...',
        onInput: (e) => {
          f.query = e.target.value;
          f.page = 1;
          actions.rerenderLibraryListOnly();
        },
      }),
      el('select', {
        className: 'select',
        value: f.scope,
        onChange: (e) => { f.scope = e.target.value; f.page = 1; actions.rerender(); },
      },
        el('option', { value: 'ALL', selected: f.scope === 'ALL' }, 'همه (عمومی + شخصی)'),
        el('option', { value: 'GLOBAL', selected: f.scope === 'GLOBAL' }, 'بانک عمومی'),
        el('option', { value: 'PERSONAL', selected: f.scope === 'PERSONAL' }, 'واژگان شخصی من')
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
    el('div', { className: 'chips' },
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
      const ls = state.learningMap.get(`${concept.id}:NORMAL`);
      const ds = state.difficultyMap.get(`${concept.id}:NORMAL`);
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

  return state.allConcepts.filter((c) => {
    if (c.active === false) return false;
    if (f.scope === 'GLOBAL' && c.scope !== 'global') return false;
    if (f.scope === 'PERSONAL' && c.scope !== 'personal') return false;
    if (f.categoryId !== 'ALL') {
      const ids = Array.isArray(c.categoryIds) ? c.categoryIds : [];
      if (c.categoryId !== f.categoryId && !ids.includes(f.categoryId)) return false;
    }
    if (f.difficulty !== 'ALL') {
      const ds = state.difficultyMap.get(`${c.id}:NORMAL`);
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
// 4. Progress & Achievements View
// =============================================================================

export function renderProgressView(ctx) {
  const { state } = ctx;
  const stats = state.stats;
  const maxDayTotal = Math.max(1, ...stats.last7Days.map((d) => d.total));
  const groups = getTieredAchievementGroups(state.achievements);

  const summaryGrid = el('div', { className: 'grid-4 grid-2-mobile' },
    statTile(formatFaNumber(stats.totalReviews), 'کل مرورهای ثبت‌شده', 'var(--primary)'),
    statTile(`${formatFaNumber(stats.accuracy)}٪`, 'میانگین دقت پاسخ‌ها', 'var(--success)'),
    statTile(formatFaNumber(stats.streakDays), 'تداوم روزانه (روز)', 'var(--warning)'),
    statTile(formatFaNumber(stats.practicedCount), 'واژگان تمرین‌شده', 'var(--purple)')
  );

  const chartCard = el('div', { className: 'card' },
    el('h3', { className: 'card-title' }, 'فعالیت ۷ روز اخیر'),
    el('div', { className: 'chart-7d' },
      ...stats.last7Days.map((d) => {
        const hPct = Math.round((d.total / maxDayTotal) * 100);
        return el('div', { className: 'chart-col' },
          el('span', { className: 'muted', style: { fontSize: '0.75rem', fontWeight: 700 } }, formatFaNumber(d.total)),
          el('div', { className: 'chart-bar-wrap' },
            el('div', { className: 'chart-bar', style: { height: `${Math.max(4, hPct)}%` } })
          ),
          el('span', { className: 'chart-day es-text' }, d.day.slice(5))
        );
      })
    )
  );

  const dirCompare = el('div', { className: 'grid-2' },
    renderStageBreakdownCard('جهت عادی (اسپانیایی ← فارسی)', stats.stageCounts.NORMAL),
    renderStageBreakdownCard('جهت معکوس (فارسی ← اسپانیایی)', stats.stageCounts.REVERSE)
  );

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

  return el('div', { className: 'stack' }, summaryGrid, chartCard, dirCompare, achCard);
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
// 5. Settings & Devices View
// =============================================================================

export function renderSettingsView(ctx) {
  const { state, actions } = ctx;
  const s = state.settings;

  const settingsForm = el('form', {
    className: 'card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await actions.saveSettings({
        reviewAlgorithm: String(fd.get('reviewAlgorithm') || 'FSRS'),
        desiredRetention: Number(fd.get('desiredRetention') || 0.90),
        dailyGoal: Math.max(5, Math.min(200, Number(fd.get('dailyGoal') || 20))),
        defaultDirection: String(fd.get('defaultDirection') || 'NORMAL'),
        defaultMode: String(fd.get('defaultMode') || 'FLASHCARD'),
        defaultQuizLevel: String(fd.get('defaultQuizLevel') || 'NORMAL'),
        difficultyThreshold: Math.max(1, Math.min(5, Number(fd.get('difficultyThreshold') || 3))),
        themeMode: String(fd.get('themeMode') || 'SYSTEM'),
      });
    },
  },
    el('h3', { className: 'card-title' }, 'تنظیمات یادگیری و ظاهر (همگام با حساب کاربری)'),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', { for: 'st-algo' }, 'الگوریتم تکرار با فاصله'),
        el('select', { id: 'st-algo', name: 'reviewAlgorithm', className: 'select' },
          el('option', { value: 'FSRS', selected: s.reviewAlgorithm === 'FSRS' }, 'FSRS (هوشمند و مدرن — پیشنهادی)'),
          el('option', { value: 'SM2', selected: s.reviewAlgorithm === 'SM2' }, 'SM-2 (SuperMemo کلاسیک)'),
          el('option', { value: 'YADIN', selected: s.reviewAlgorithm === 'YADIN' }, 'لایتنر یادین (روزانه / هفتگی / ماهانه)')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-ret' }, `نرخ ماندگاری هدف FSRS (${Math.round((s.desiredRetention || 0.9) * 100)}٪)`),
        el('input', {
          id: 'st-ret',
          name: 'desiredRetention',
          type: 'number',
          step: '0.01',
          min: '0.75',
          max: '0.97',
          className: 'input es-text',
          value: String(s.desiredRetention ?? 0.90),
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-goal' }, 'هدف مرور روزانه'),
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
        el('label', { for: 'st-th' }, 'آستانه تغییر سطح دشواری (۱ تا ۵)'),
        el('input', {
          id: 'st-th',
          name: 'difficultyThreshold',
          type: 'number',
          min: '1',
          max: '5',
          className: 'input es-text',
          value: String(s.difficultyThreshold ?? 3),
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-dir' }, 'جهت پیش‌فرض کارت'),
        el('select', { id: 'st-dir', name: 'defaultDirection', className: 'select' },
          el('option', { value: 'NORMAL', selected: s.defaultDirection === 'NORMAL' }, 'اسپانیایی ← فارسی'),
          el('option', { value: 'REVERSE', selected: s.defaultDirection === 'REVERSE' }, 'فارسی ← اسپانیایی')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-mode' }, 'حالت پیش‌فرض مرور'),
        el('select', { id: 'st-mode', name: 'defaultMode', className: 'select' },
          el('option', { value: 'FLASHCARD', selected: s.defaultMode === 'FLASHCARD' }, 'فلش‌کارت'),
          el('option', { value: 'QUIZ', selected: s.defaultMode === 'QUIZ' }, 'کوییز ۴ گزینه‌ای')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-ql' }, 'سطح پیش‌فرض کوییز'),
        el('select', { id: 'st-ql', name: 'defaultQuizLevel', className: 'select' },
          el('option', { value: 'BEGINNER', selected: s.defaultQuizLevel === 'BEGINNER' }, 'مبتدی'),
          el('option', { value: 'NORMAL', selected: s.defaultQuizLevel === 'NORMAL' }, 'متعادل'),
          el('option', { value: 'PROFESSIONAL', selected: s.defaultQuizLevel === 'PROFESSIONAL' }, 'حرفه‌ای')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'st-theme' }, 'پوسته نمایشی'),
        el('select', { id: 'st-theme', name: 'themeMode', className: 'select' },
          el('option', { value: 'SYSTEM', selected: s.themeMode === 'SYSTEM' }, 'هماهنگ با سیستم'),
          el('option', { value: 'LIGHT', selected: s.themeMode === 'LIGHT' }, 'روشن'),
          el('option', { value: 'DARK', selected: s.themeMode === 'DARK' }, 'تاریک')
        )
      )
    ),
    el('button', { type: 'submit', className: 'btn btn-primary' }, 'ذخیره تنظیمات در حساب کاربری')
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

  return el('div', { className: 'stack' }, settingsForm, devicesCard, accountCard);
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
        el('label', { for: 'pw-type' }, 'نوع'),
        el('select', { id: 'pw-type', name: 'entryType', className: 'select' },
          ...['WORD', 'PHRASE', 'SENTENCE'].map((t) =>
            el('option', { value: t, selected: (editingConcept?.entryType || 'WORD') === t }, t)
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
