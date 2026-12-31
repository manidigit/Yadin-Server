/**
 * Settings & devices view extracted from views.js.
 * Responsive layout: single-open collapsible accordions on mobile web (matching Android)
 * and a clean 2-column grid of compact dropdown/switch cards on desktop web.
 * Preserves all existing theme variables, controls, and behaviors.
 */

import { ANDROID_APK_URL, el, formatFaNumber, getAndroidInstalledStatus, setAndroidInstalledStatus, speakSpanish, svgIcon } from '../core/dom.js';
import { DEFAULT_BACKUP_OPTIONS, isFullBackupOptions, normalizeBackupOptions } from '../domain/backupMerge.js';
import { DEFAULT_POLICY, STATUS_META, formatFaUtcDate, getRemainingDailyQuota } from '../domain/subscriptionEntitlement.js';
import { buildAdminPanelButton, buildMobileBackButton } from './viewConstants.js';
import { renderSettingsAboutAndHelpCard } from './settingsGuideData.js';

const THEME_PALETTES = [
  { id: 'gemini', label: 'Gemini', color: '#1A73E8' },
  { id: 'ocean', label: 'Ocean', color: '#0284C7' },
  { id: 'emerald', label: 'Emerald', color: '#059669' },
  { id: 'sunset', label: 'Sunset', color: '#EA580C' },
  { id: 'royal', label: 'Royal', color: '#7C3AED' },
];

const THEME_MODE_LABELS = {
  SYSTEM: 'هماهنگ با سیستم',
  LIGHT: 'روشن',
  DARK: 'تاریک',
};

function buildHelpToggle(label, helpText, state, helpKey, actions) {
  const openMap = state.uiSettingsOpenHelps || (state.uiSettingsOpenHelps = {});
  const isOpen = Boolean(openMap[helpKey]);
  const btn = el('button', {
    type: 'button',
    className: 'settings-help-btn',
    title: `توضیح درباره ${label}`,
    'aria-label': `توضیح درباره ${label}`,
    'aria-expanded': isOpen ? 'true' : 'false',
    onClick: () => {
      openMap[helpKey] = !openMap[helpKey];
      actions.rerender();
    },
  }, svgIcon('info', 17));
  const popover = isOpen ? el('p', { className: 'settings-help-popover' }, helpText) : null;
  return { btn, popover };
}

function buildDropdownRow({ label, value, options, onChange, helpText, helpKey, state, actions }) {
  const help = helpText ? buildHelpToggle(label, helpText, state, helpKey, actions) : null;
  const selectEl = el('select', {
    className: 'settings-select',
    'aria-label': label,
    onChange: (e) => onChange(e.target.value),
  },
    ...options.map((opt) =>
      el('option', {
        value: String(opt.value),
        selected: String(opt.value) === String(value),
      }, opt.label)
    )
  );
  const row = el('div', { className: 'settings-row' },
    el('div', { className: 'settings-row-label-wrap' },
      el('span', { className: 'settings-row-label' }, label),
      help?.btn || null
    ),
    selectEl
  );
  if (!help?.popover) return row;
  return el('div', { className: 'stack', style: { gap: '2px' } }, row, help.popover);
}

function buildSwitchRow({ label, checked, onToggle }) {
  return el('button', {
    type: 'button',
    role: 'switch',
    'aria-checked': checked ? 'true' : 'false',
    className: `settings-switch-row ${checked ? 'active' : ''}`,
    onClick: onToggle,
  },
    el('span', { className: 'settings-row-label' }, label),
    el('span', { className: 'toggle-switch', 'aria-hidden': 'true' })
  );
}

function buildAccordionSection({ id, title, summary, icon, tone, badge, wide = false, state, actions, children }) {
  const isOpen = state.uiSettingsOpenSection === id;
  const toggleSection = () => {
    state.uiSettingsOpenSection = state.uiSettingsOpenSection === id ? null : id;
    actions.rerender();
  };
  const header = el('div', { className: 'settings-accordion-header' },
    el('button', {
      type: 'button',
      className: 'settings-accordion-trigger',
      'aria-expanded': isOpen ? 'true' : 'false',
      onClick: toggleSection,
    },
      el('div', { className: 'settings-accordion-header-main' },
        el('span', { className: `icon-badge ${tone}` }, svgIcon(icon, 20)),
        el('div', { className: 'settings-accordion-meta' },
          el('span', { className: 'settings-accordion-title' }, title),
          summary ? el('span', { className: 'settings-accordion-summary' }, summary) : null
        )
      ),
      !badge
        ? el('span', { className: 'settings-accordion-chevron', 'aria-hidden': 'true' }, svgIcon('chevronDown', 22))
        : null
    ),
    badge
      ? el('div', { className: 'settings-accordion-trailing' },
          badge,
          el('button', {
            type: 'button',
            className: 'settings-accordion-chevron-btn',
            'aria-expanded': isOpen ? 'true' : 'false',
            'aria-label': isOpen ? `بستن بخش ${title}` : `باز کردن بخش ${title}`,
            onClick: toggleSection,
          },
            el('span', { className: 'settings-accordion-chevron', 'aria-hidden': 'true' }, svgIcon('chevronDown', 22))
          )
        )
      : null
  );

  return el('section', {
    className: `gemini-card settings-accordion-card ${isOpen ? 'is-open' : ''} ${wide ? 'settings-section-wide' : ''}`,
    'data-settings-section': id,
  },
    header,
    el('div', { className: 'settings-accordion-body' }, ...children.filter(Boolean))
  );
}

export function renderSettingsView(ctx) {
  const { state, actions } = ctx;
  const s = state.settings;
  const isCurrentlyDark = document.documentElement.dataset.theme === 'dark';

  const screenHeader = el('div', { className: 'screen-head' },
    el('div', { className: 'screen-head-right' },
      buildMobileBackButton(actions),
      el('div', {},
        el('h2', { className: 'screen-head-title' }, 'تنظیمات')
      )
    ),
    buildAdminPanelButton(ctx)
  );

  // Shared entitlement & account info
  const entitlement = actions?.getCurrentEntitlement?.() || state.subscriptionEntitlement || null;
  const subQuota = getRemainingDailyQuota(entitlement, state.historyRows);
  const subStatusMeta = STATUS_META[entitlement?.status || 'FREE'] || STATUS_META.FREE;
  const browserTz = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; }
  })();
  const planTitleWithDays = entitlement?.enforcementEnabled === false
    ? 'دسترسی کامل (محدودیت غیرفعال)'
    : entitlement?.planDays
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
    subDetailText = `هم‌اکنون در حالت پایه هستید: باقیمانده امروز: ${formatFaNumber(subQuota.remaining)} از ${capN} پاسخ، معرفی کلمات عمومی تازه تا مرحله ${stageN}، و دسترسی باز به مرور کلمات تمرین‌شده، همگام‌سازی و پشتیبان‌گیری.`;
  }

  // 1. Account, Subscription & Connected Devices
  const avatarChar = (state.user?.displayName || state.user?.username || 'Y').trim().charAt(0).toUpperCase();
  const displayName = state.user?.displayName || state.user?.username || 'کاربر یادین';
  const syncLabel = state.pendingOpsCount > 0 ? `${formatFaNumber(state.pendingOpsCount)} در صف` : 'همگام است';
  const accountSummary = [displayName, syncLabel, entitlement ? subStatusMeta.label : null].filter(Boolean).join(' • ');

  const accountBlock = el('div', { className: 'stack', style: { gap: '10px' } },
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '10px' } },
      el('div', { className: 'section-head-main' },
        el('div', { className: 'account-avatar', 'aria-hidden': 'true' }, avatarChar),
        el('div', {},
          el('strong', { style: { display: 'block', fontSize: '0.95rem' } }, displayName),
          el('div', { className: 'muted', style: { fontSize: '0.78rem' } },
            `${state.user?.email || state.user?.username || ''} • نسخهٔ کتابخانه: ${formatFaNumber(state.globalRevision)}`
          )
        )
      ),
      el('span', { className: 'status-pill tone-green' }, syncLabel)
    ),
    el('div', { className: 'seg-row-2' },
      el('button', {
        type: 'button',
        className: 'review-start-cta',
        style: { minHeight: '44px', fontSize: '0.86rem' },
        disabled: state.syncing,
        onClick: () => actions.syncNow(),
      }, svgIcon('sync', 17), state.syncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی الان'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        style: { minHeight: '44px', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '0.84rem' },
        onClick: () => actions.openEditProfileModal(),
      }, svgIcon('edit', 15), 'ویرایش پروفایل و رمز')
    ),
    el('div', { className: 'seg-row-2' },
      el('button', {
        type: 'button',
        className: 'btn btn-outline-danger btn-sm',
        style: { borderRadius: '12px', minHeight: '40px' },
        onClick: () => actions.logout(),
      }, svgIcon('logout', 15), 'خروج از حساب'),
      el('button', {
        type: 'button',
        className: 'btn btn-danger btn-sm',
        style: { borderRadius: '12px', minHeight: '40px' },
        onClick: () => actions.logoutAll(),
      }, 'خروج از همه دستگاه‌ها')
    )
  );

  const subscriptionBlock = entitlement
    ? el('div', { className: 'stat-tile stack', style: { gap: '8px', textAlign: 'right' } },
        el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '6px' } },
          el('strong', { style: { fontSize: '0.92rem' } }, planTitleWithDays),
          el('span', { className: `status-pill ${subStatusMeta.tone}` }, subStatusMeta.label)
        ),
        el('p', { className: 'muted', style: { margin: 0, fontSize: '0.8rem', lineHeight: '1.6' } }, subDetailText),
        el('div', { className: 'muted', style: { fontSize: '0.76rem' } },
          `تاریخ پایان: ${entitlement.isUnlimited ? 'بدون انقضا' : formatFaUtcDate(entitlement.expiresAt, entitlement.timeZone)} • منطقه زمانی: ${entitlement.timeZone || 'UTC'}`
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

  const devicesDetails = el('details', { className: 'settings-sub-details' },
    el('summary', {},
      el('span', {}, `دستگاه‌های متصل (${formatFaNumber((state.devices || []).length)})`),
      el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'باز / بستن')
    ),
    el('div', { className: 'stack', style: { gap: '8px', paddingBottom: '6px' } },
      el('div', { className: 'row-between', style: { gap: '8px' } },
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'نشست‌های فعال حساب شما'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.loadDevices() }, 'بروزرسانی')
      ),
      (state.devices || []).length === 0
        ? el('p', { className: 'muted', style: { margin: 0, fontSize: '0.82rem' } }, 'دستگاهی بارگذاری نشده است.')
        : el('div', { className: 'stack', style: { gap: '6px' } },
            ...state.devices.map((dev) =>
              el('div', { className: 'row-between', style: { padding: '6px 0', borderTop: '1px solid var(--outline)' } },
                el('div', {},
                  el('strong', { style: { fontSize: '0.84rem' } }, dev.deviceName || 'دستگاه بدون نام'),
                  el('div', { className: 'muted', style: { fontSize: '0.76rem' } },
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
    )
  );

  const accountSection = buildAccordionSection({
    id: 'account',
    title: 'حساب و اشتراک',
    summary: accountSummary,
    icon: 'cloudCheck',
    tone: 'tone-green',
    badge: entitlement ? el('span', { className: `status-pill ${subStatusMeta.tone}` }, subStatusMeta.label) : null,
    wide: true,
    state,
    actions,
    children: [
      el('div', { className: subscriptionBlock ? 'settings-account-split' : 'stack', style: { gap: '12px' } },
        accountBlock,
        subscriptionBlock
      ),
      devicesDetails,
    ],
  });

  // 2. Review & Quiz
  const dailyGoalVal = Number(s.dailyGoal ?? 20);
  const sessionLimitVal = Number(s.defaultSessionLimit ?? 20);
  const autoAdvVal = Number(s.quizAutoAdvanceSeconds ?? 5);
  const goalOptions = Array.from(new Set([10, 20, 30, 50, 100, dailyGoalVal])).sort((a, b) => a - b);
  const limitOptions = Array.from(new Set([10, 20, 30, 50, 100, sessionLimitVal])).sort((a, b) => a - b);
  const autoAdvOptions = Array.from(new Set([0, 1, 2, 3, 5, autoAdvVal])).sort((a, b) => a - b);

  const dirShort = s.defaultDirection === 'REVERSE' ? 'fa → es' : 'es → fa';
  const modeShort = s.defaultMode === 'QUIZ' ? 'آزمون ۴ گزینه‌ای' : 'فلش‌کارت';
  const levelMap = { BEGINNER: 'مبتدی', NORMAL: 'نرمال', PROFESSIONAL: 'حرفه‌ای' };
  const reviewSummary = `${dirShort} • ${modeShort} • ${levelMap[s.defaultQuizLevel] || 'مبتدی'} • ${formatFaNumber(dailyGoalVal)} کارت`;

  const reviewSection = buildAccordionSection({
    id: 'review',
    title: 'مرور و آزمون',
    summary: reviewSummary,
    icon: 'quiz',
    tone: 'tone-purple',
    state,
    actions,
    children: [
      buildDropdownRow({
        label: 'جهت پیش‌فرض کارت‌ها',
        value: s.defaultDirection || 'NORMAL',
        options: [
          { value: 'NORMAL', label: '🇪🇸 اسپانیایی ← فارسی (عادی)' },
          { value: 'REVERSE', label: '🇮🇷 فارسی ← اسپانیایی (معکوس)' },
        ],
        onChange: (val) => actions.updateSettingPatch({ defaultDirection: val }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      buildDropdownRow({
        label: 'حالت پیش‌فرض مرور',
        value: s.defaultMode || 'FLASHCARD',
        options: [
          { value: 'FLASHCARD', label: 'فلش‌کارت تعاملی' },
          { value: 'QUIZ', label: 'آزمون ۴ گزینه‌ای' },
        ],
        onChange: (val) => actions.updateSettingPatch({ defaultMode: val }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      buildDropdownRow({
        label: 'سطح پیش‌فرض آزمون',
        value: s.defaultQuizLevel || 'BEGINNER',
        options: [
          { value: 'BEGINNER', label: 'مبتدی' },
          { value: 'NORMAL', label: 'نرمال' },
          { value: 'PROFESSIONAL', label: 'حرفه‌ای' },
        ],
        onChange: (val) => actions.updateSettingPatch({ defaultQuizLevel: val }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      buildDropdownRow({
        label: 'رفتن خودکار به سؤال بعد',
        value: autoAdvVal,
        options: autoAdvOptions.map((sec) => ({
          value: sec,
          label: sec === 0 ? 'خاموش' : `${formatFaNumber(sec)} ثانیه`,
        })),
        onChange: (val) => actions.updateSettingPatch({ quizAutoAdvanceSeconds: Number(val) }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      buildDropdownRow({
        label: 'هدف مرور روزانه',
        value: dailyGoalVal,
        options: goalOptions.map((g) => ({ value: g, label: `${formatFaNumber(g)} کارت` })),
        onChange: (val) => actions.updateSettingPatch({ dailyGoal: Number(val) }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      buildDropdownRow({
        label: 'سقف کارت در هر جلسه',
        value: sessionLimitVal,
        options: limitOptions.map((n) => ({ value: n, label: `${formatFaNumber(n)} کارت` })),
        onChange: (val) => actions.updateSettingPatch({ defaultSessionLimit: Number(val) }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      buildSwitchRow({
        label: 'نمایش دسته‌بندی روی کارت مرور و آزمون',
        checked: Boolean(s.showCategoryInReview),
        onToggle: () => actions.updateSettingPatch({ showCategoryInReview: !Boolean(s.showCategoryInReview) }, { silent: true }),
      }),
    ],
  });

  // 3. Audio (TTS)
  const curRate = Number(s.ttsSpeechRate ?? 1.0);
  const rateOptions = [0.75, 0.9, 1.0, 1.25];
  const matchedRate = rateOptions.find((r) => Math.abs(curRate - r) < 0.02) ?? 1.0;
  const audioSummary = `${s.ttsEnabled !== false ? 'تلفظ روشن' : 'تلفظ خاموش'} • ${matchedRate}x`;

  const audioSection = buildAccordionSection({
    id: 'audio',
    title: 'صدا',
    summary: audioSummary,
    icon: 'volume',
    tone: 'tone-blue',
    state,
    actions,
    children: [
      buildSwitchRow({
        label: 'دکمهٔ تلفظ صوتی',
        checked: s.ttsEnabled !== false,
        onToggle: () => actions.updateSettingPatch({ ttsEnabled: !(s.ttsEnabled !== false) }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      buildSwitchRow({
        label: 'پخش خودکار تلفظ در شروع کارت',
        checked: Boolean(s.ttsAutoPlay),
        onToggle: () => actions.updateSettingPatch({ ttsAutoPlay: !Boolean(s.ttsAutoPlay) }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      buildDropdownRow({
        label: 'سرعت خواندن',
        value: matchedRate,
        options: rateOptions.map((rt) => ({ value: rt, label: `${rt}x` })),
        onChange: (val) => actions.updateSettingPatch({ ttsSpeechRate: Number(val) }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      el('div', { className: 'settings-row' },
        el('span', { className: 'settings-row-label muted', style: { fontSize: '0.82rem' } }, 'آزمایش صدای اسپانیایی'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          style: { borderRadius: '999px', minHeight: '40px' },
          onClick: () => speakSpanish('Hola, bienvenido a Yadin', s),
        }, svgIcon('volume', 16), 'تست تلفظ')
      ),
    ],
  });

  // 4. Appearance & Language
  const activeThemeId = s.themeId || 'gemini';
  const activePalette = THEME_PALETTES.find((p) => p.id === activeThemeId) || THEME_PALETTES[0];
  const appearanceSummary = `${activePalette.label} • ${THEME_MODE_LABELS[s.themeMode] || (isCurrentlyDark ? 'تاریک' : 'روشن')}`;

  const appearanceSection = buildAccordionSection({
    id: 'appearance',
    title: 'ظاهر و پوسته',
    summary: appearanceSummary,
    icon: 'palette',
    tone: 'tone-blue',
    badge: el('button', {
      type: 'button',
      className: 'circle-icon-btn',
      title: isCurrentlyDark ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک',
      'aria-label': isCurrentlyDark ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک',
      onClick: (e) => {
        e.stopPropagation();
        actions.updateSettingPatch({ themeMode: isCurrentlyDark ? 'LIGHT' : 'DARK' }, { silent: true });
      },
    }, svgIcon(isCurrentlyDark ? 'sun' : 'moon', 18)),
    state,
    actions,
    children: [
      buildDropdownRow({
        label: 'حالت نمایش',
        value: s.themeMode || 'SYSTEM',
        options: [
          { value: 'SYSTEM', label: 'هماهنگ با سیستم' },
          { value: 'LIGHT', label: 'روشن' },
          { value: 'DARK', label: 'تاریک' },
        ],
        onChange: (val) => actions.updateSettingPatch({ themeMode: val }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      el('div', { className: 'stack', style: { gap: '8px', padding: '6px 0' } },
        el('span', { className: 'settings-row-label muted', style: { fontSize: '0.82rem' } }, 'پالت رنگی برنامه'),
        el('div', { className: 'theme-pill-grid' },
          ...THEME_PALETTES.map((p) => {
            const active = activeThemeId === p.id;
            return el('button', {
              type: 'button',
              className: `theme-chip-btn ${active ? 'active' : ''}`,
              onClick: () => actions.updateSettingPatch({ themeId: p.id }, { silent: true }),
            },
              el('span', { className: 'swatch-dot', style: { background: p.color } }),
              el('span', {}, p.label)
            );
          })
        )
      ),
    ],
  });

  // 5. Advanced: Algorithm & Threshold
  const curAlgo = (s.reviewAlgorithm || 'FSRS').toUpperCase();
  const curRetPct = Math.round((Number(s.desiredRetention || 0.90)) * 100);
  const canActivateFsrs = entitlement ? Boolean(entitlement.entitlements?.canActivateFsrs) : true;
  const fsrsActivationLocked = !canActivateFsrs && curAlgo !== 'FSRS';
  const thresholdVal = Number(s.difficultyThreshold ?? 2);
  const algoLabelMap = { YADIN: 'یادین', SM2: 'SM-2', FSRS: `FSRS (${formatFaNumber(curRetPct)}٪)` };
  const advancedSummary = `${algoLabelMap[curAlgo] || curAlgo} • آستانه ${formatFaNumber(thresholdVal)}`;

  const advancedSection = buildAccordionSection({
    id: 'advanced',
    title: 'پیشرفته: الگوریتم و آستانه',
    summary: advancedSummary,
    icon: 'cpu',
    tone: 'tone-amber',
    state,
    actions,
    children: [
      buildDropdownRow({
        label: 'آستانه تغییر سطح سختی',
        value: thresholdVal,
        options: [1, 2, 3, 4, 5].map((n) => ({ value: n, label: formatFaNumber(n) })),
        helpText: 'تعداد پاسخ‌های درست یا غلط متوالی برای تغییر خودکار سطح سختی کلمه.',
        helpKey: 'threshold',
        state,
        actions,
        onChange: (val) => actions.updateSettingPatch({ difficultyThreshold: Number(val) }, { silent: true }),
      }),
      el('div', { className: 'settings-divider' }),
      buildDropdownRow({
        label: 'الگوریتم مرور',
        value: curAlgo,
        options: [
          { value: 'YADIN', label: 'یادین (لایتنر کلاسیک)' },
          { value: 'SM2', label: 'SM-2 (سوپرممو)' },
          { value: 'FSRS', label: fsrsActivationLocked ? 'FSRS (نیازمند اشتراک)' : 'FSRS (هوشمند مدرن)' },
        ],
        helpText: 'یادین (لایتنر ۴ مرحله‌ای)، SM-2 (فواصل پویا با ضریب آسانی) یا FSRS (مدل هوشمند پایداری حافظه).',
        helpKey: 'algorithm',
        state,
        actions,
        onChange: (nextAlgo) => {
          if (nextAlgo === 'FSRS' && fsrsActivationLocked) {
            actions.showToast?.('فعال‌سازی جدید FSRS نیازمند اشتراک فعال است.', 'info');
            actions.rerender();
            return;
          }
          if (curAlgo === 'FSRS' && nextAlgo !== 'FSRS' && !canActivateFsrs) {
            const confirmed = window.confirm(
              'الگوریتم FSRS هم‌اکنون برای شما فعال است و در حالت پایه نیز ادامه می‌یابد. اگر آن را به الگوریتم دیگری تغییر دهید، فعال‌سازی دوبارهٔ FSRS تا زمان تمدید اشتراک امکان‌پذیر نخواهد بود. آیا مطمئن هستید؟'
            );
            if (!confirmed) {
              actions.rerender();
              return;
            }
          }
          actions.updateSettingPatch({ reviewAlgorithm: nextAlgo }, { silent: true });
        },
      }),
      !canActivateFsrs && curAlgo === 'FSRS'
        ? el('div', { className: 'alert-warning', style: { fontSize: '0.78rem', marginTop: '4px' } },
            'FSRS پیشین شما در حالت پایه نیز بدون تغییر ادامه پیدا می‌کند؛ در صورت خروج از FSRS، بازگشت به آن نیازمند اشتراک فعال خواهد بود.'
          )
        : null,
      curAlgo === 'FSRS' ? el('div', { className: 'settings-divider' }) : null,
      curAlgo === 'FSRS'
        ? buildDropdownRow({
            label: 'هدف ماندگاری FSRS',
            value: [0.85, 0.90, 0.95].find((r) => Math.abs(Number(s.desiredRetention || 0.90) - r) < 0.02) ?? 0.90,
            options: [
              { value: 0.85, label: '۸۵٪ (مرور کمتر)' },
              { value: 0.90, label: '۹۰٪ (متعادل)' },
              { value: 0.95, label: '۹۵٪ (حداکثری)' },
            ],
            helpText: 'هر چه درصد بالاتر باشد، احتمال یادآوری بیشتر می‌شود و تعداد مرورها افزایش می‌یابد.',
            helpKey: 'retention',
            state,
            actions,
            onChange: (val) => actions.updateSettingPatch({ desiredRetention: Number(val) }, { silent: true }),
          })
        : null,
    ],
  });

  // 6. Data (Backup & Restore + CSV)
  state.backupOptions = normalizeBackupOptions(state.backupOptions || DEFAULT_BACKUP_OPTIONS);
  const backupOpts = state.backupOptions;
  const isFullBackup = isFullBackupOptions(backupOpts);

  const backupOptionItems = [
    { key: 'includeVocabulary', label: 'کلمات و ترجمه‌های شخصی' },
    { key: 'includeCategories', label: 'دسته‌بندی‌های شخصی' },
    { key: 'includeFocusWords', label: 'فهرست کلمات مهم (★)' },
    { key: 'includeDifficulty', label: 'سطوح دشواری کارت‌ها' },
    { key: 'includeReviewStats', label: 'مراحل مرور (لایتنر / SM-2 / FSRS)' },
    { key: 'includeStreakAndProgress', label: 'استریک روزانه، تقویم و دستاوردها' },
    { key: 'includeProcessHistory', label: 'تاریخچه کامل جلسات و پاسخ‌ها' },
    { key: 'includeSettings', label: 'تنظیمات و ترجیحات برنامه' },
  ];

  const updateBackupOption = (patch) => {
    state.backupOptions = normalizeBackupOptions({ ...state.backupOptions, ...patch });
    actions.rerender();
  };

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

  const dataSection = buildAccordionSection({
    id: 'data',
    title: 'داده‌ها',
    summary: isFullBackup ? 'پشتیبان کامل، بازیابی و اکسل' : 'پشتیبان انتخابی، بازیابی و اکسل',
    icon: 'cloud',
    tone: 'tone-blue',
    badge: el('span', { className: 'status-pill tone-green' }, 'سازگار با اندروید'),
    wide: true,
    state,
    actions,
    children: [
      buildSwitchRow({
        label: 'پشتیبان‌گیری کامل از همه بخش‌ها',
        checked: isFullBackup,
        onToggle: () => {
          const nextVal = !isFullBackup;
          updateBackupOption({
            includeVocabulary: nextVal,
            includeCategories: nextVal,
            includeFocusWords: nextVal,
            includeDifficulty: nextVal,
            includeStreakAndProgress: nextVal,
            includeReviewStats: nextVal,
            includeProcessHistory: nextVal,
            includeSettings: nextVal,
          });
        },
      }),
      el('details', { className: 'settings-sub-details', open: !isFullBackup ? true : undefined },
        el('summary', {},
          el('span', {}, 'انتخاب بخش‌های دلخواه پشتیبان'),
          el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'جزئیات')
        ),
        el('div', { className: 'grid-2', style: { paddingBottom: '8px' } },
          ...backupOptionItems.map((item) =>
            el('button', {
              type: 'button',
              className: `toggle-pill-btn ${backupOpts[item.key] ? 'active' : ''}`,
              onClick: () => updateBackupOption({ [item.key]: !backupOpts[item.key] }),
            },
              el('span', { style: { fontSize: '0.78rem' } }, item.label),
              el('span', { className: 'toggle-switch', 'aria-hidden': 'true' })
            )
          )
        )
      ),
      fileInput,
      el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px', paddingTop: '6px' } },
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          style: { borderRadius: '14px', minHeight: '42px' },
          disabled: !Object.values(backupOpts).some(Boolean),
          onClick: () => actions.exportFullJsonBackup(state.backupOptions),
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
          onClick: () => actions.exportVocabularyCsv(state.backupOptions),
        }, svgIcon('table', 17), 'خروجی اکسل (CSV)')
      ),
    ],
  });

  // 7. Help, About & Android App
  const appMeta = state.androidAppVersion || {};
  const androidStatus = getAndroidInstalledStatus();
  const currentVerCode = Number(appMeta.versionCode || 180);
  const currentVerName = appMeta.versionName || '2.6';
  const isInstalledOnDevice = Boolean(androidStatus.isInstalled || (androidStatus.handledVersionCode >= currentVerCode));

  const androidBlock = el('div', { className: 'stat-tile stack', style: { gap: '8px', textAlign: 'right' } },
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('div', { className: 'row', style: { gap: '8px' } },
        svgIcon('android', 18),
        el('strong', { style: { fontSize: '0.9rem' } }, `اپلیکیشن اندروید یادین • نسخه ${currentVerName} (ساخت ${formatFaNumber(currentVerCode)})`)
      ),
      el('span', { className: `status-pill ${isInstalledOnDevice ? 'tone-green' : 'tone-amber'}` },
        isInstalledOnDevice ? 'نصب‌شده' : 'آماده نصب'
      )
    ),
    el('span', { className: 'muted', style: { fontSize: '0.78rem' } },
      isInstalledOnDevice
        ? 'اپلیکیشن اندروید روی دستگاه شما ثبت شده و اعلان نصب در وب خاموش است.'
        : 'می‌توانید نسخه اندروید را نصب کنید یا وضعیت را به نصب‌شده تغییر دهید.'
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
  );

  const embeddedAbout = renderSettingsAboutAndHelpCard(currentVerName);
  embeddedAbout.classList.add('settings-embedded-card');

  const helpSection = buildAccordionSection({
    id: 'help',
    title: 'راهنما و درباره',
    summary: `راهنمای جامع، اپلیکیشن اندروید و نسخه ${currentVerName}`,
    icon: 'info',
    tone: 'tone-purple',
    badge: el('span', { className: 'status-pill tone-blue' }, `نسخه ${currentVerName}`),
    wide: true,
    state,
    actions,
    children: [
      androidBlock,
      el('div', { className: 'settings-divider' }),
      embeddedAbout,
    ],
  });

  return el('div', { className: 'stack', style: { gap: '12px' } },
    screenHeader,
    el('div', { className: 'settings-layout-grid' },
      accountSection,
      reviewSection,
      audioSection,
      appearanceSection,
      advancedSection,
      dataSection,
      helpSection
    )
  );
}
