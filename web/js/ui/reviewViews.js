/**
 * Review flow views: Review Setup (Android GeminiTheme Parity) and Study Session entry point.
 */

import { el, formatFaNumber, svgIcon } from '../core/dom.js';
import { todayDayString } from '../domain/clock.js';
import { formatFaUtcDate, getRemainingDailyQuota } from '../domain/subscriptionEntitlement.js';
import {
  computeReviewSetupCounts,
  getActiveDiffSet,
  toggleDifficultyFilter,
} from '../core/reviewSetupCounts.js';
import { buildMobileBackButton } from './viewConstants.js';
import {
  renderFlashcardBody,
  renderQuizBody,
  renderSessionSummaryView,
  sectionHeader,
} from './reviewSessionViews.js';

export { computeReviewSetupCounts, renderSessionSummaryView };

const ENTRY_TYPE_OPTIONS = [
  { id: 'ALL', label: 'همه موارد' },
  { id: 'WORD', label: 'فقط کلمات' },
  { id: 'PHRASE', label: 'عبارات' },
  { id: 'IDIOM', label: 'اصطلاحات' },
  { id: 'SENTENCE', label: 'جملات' },
  { id: 'COLLOCATION', label: 'هم‌آیی‌ها' },
  { id: 'STRUCTURE', label: 'ساختارها' },
];

const DIFF_META = [
  { id: 'EASY', label: 'آسان', tone: 'tone-green', icon: 'checkCircle' },
  { id: 'MEDIUM', label: 'متوسط', tone: 'tone-amber', icon: 'sliders' },
  { id: 'HARD', label: 'سخت', tone: 'tone-orange', icon: 'flame' },
  { id: 'VERY_HARD', label: 'خیلی سخت', tone: 'tone-red', icon: 'bolt' },
];

export function renderReviewSetupView(ctx) {
  const { state, actions } = ctx;
  const setup = state.reviewSetup;
  const dir = setup.direction || 'NORMAL';
  const entitlement = actions?.getCurrentEntitlement?.() || state.subscriptionEntitlement || null;
  const activeDiffs = getActiveDiffSet(setup.difficultyFilter);
  const counts = computeReviewSetupCounts(state, entitlement);

  const isAdaptiveAlgo = setup.reviewType === 'FSRS' || setup.reviewType === 'SM2';
  const maxByQuota = Number.isFinite(counts.quota.remaining) ? counts.quota.remaining : Number(setup.limit || 20);
  const effectiveSessionCount = Math.max(0, Math.min(Number(setup.limit || 20), counts.eligibleTotal, maxByQuota));

  // Native-style top header (visible on mobile, concise subtitle on desktop)
  const screenHeader = el('div', { className: 'screen-head' },
    el('div', { className: 'screen-head-right' },
      buildMobileBackButton(actions),
      el('div', {},
        el('h2', { className: 'screen-head-title' }, 'تنظیمات مرور و تمرین')
      )
    ),
    el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
      entitlement && entitlement.isFullAccess === false && counts.quota.limit != null
        ? el('span', {
            className: `status-pill ${counts.quota.remaining > 0 ? 'tone-amber' : 'tone-red'}`,
            style: { fontSize: '0.76rem' },
          }, `سهمیه امروز: ${formatFaNumber(counts.quota.remaining)} از ${formatFaNumber(counts.quota.limit)}`)
        : null,
      el('span', {
        className: 'status-pill tone-blue',
        style: { fontSize: '0.78rem' },
      }, dir === 'NORMAL' ? 'اسپانیایی ← فارسی' : 'فارسی ← اسپانیایی')
    )
  );

  let subscriptionNotice = null;
  if (entitlement?.needsOnlineVerification) {
    subscriptionNotice = el('div', { className: 'alert-warning', style: { fontSize: '0.84rem' } },
      'برای بررسی اعتبار به اینترنت وصل شوید. هم‌اکنون دسترسی پایه برقرار است.'
    );
  } else if (entitlement?.status === 'EXPIRING_SOON' && entitlement?.isFullAccess) {
    subscriptionNotice = el('div', { className: 'alert-warning', style: { fontSize: '0.84rem' } },
      `اشتراک شما تا ${formatFaNumber(entitlement.daysRemaining)} روز دیگر (تاریخ ${formatFaUtcDate(entitlement.expiresAt, entitlement.timeZone)}) به پایان می‌رسد.`
    );
  } else if (entitlement && entitlement.isFullAccess === false && counts.quota.limit != null) {
    const maxStage = entitlement.entitlements?.maxNewPublicStage ?? 3;
    subscriptionNotice = el('div', { className: 'gemini-card', style: { padding: '12px 14px', fontSize: '0.83rem' } },
      el('div', { className: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
        el('span', {},
          `حالت پایه: تا ${formatFaNumber(counts.quota.limit)} پاسخ روزانه (باقیمانده امروز: ${formatFaNumber(counts.quota.remaining)}) • واژه‌های عمومی تازه تا مرحله ${formatFaNumber(maxStage)} و همه کلمات تمرین‌شده قبلی.`
        ),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.navigate('settings'),
        }, 'وضعیت اشتراک')
      )
    );
  }

  // Card 1: Practice Mode (حالت تمرین)
  const modeCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    sectionHeader('حالت تمرین', 'cards', 'tone-purple'),
    el('div', { className: 'mode-pair' },
      el('button', {
        type: 'button',
        className: `mode-btn ${setup.mode === 'FLASHCARD' ? 'active' : ''}`,
        onClick: () => { setup.mode = 'FLASHCARD'; actions.rerender(); },
      }, svgIcon('cards', 18), 'فلش‌کارت تعاملی'),
      el('button', {
        type: 'button',
        className: `mode-btn ${setup.mode === 'QUIZ' ? 'active' : ''}`,
        onClick: () => { setup.mode = 'QUIZ'; actions.rerender(); },
      }, svgIcon('quiz', 18), 'آزمون ۴ گزینه‌ای')
    ),
    setup.mode === 'QUIZ'
      ? el('div', { className: 'seg-row-3' },
          ...[
            { id: 'BEGINNER', label: 'مبتدی' },
            { id: 'NORMAL', label: 'نرمال' },
            { id: 'PROFESSIONAL', label: 'حرفه‌ای' },
          ].map((lvl) =>
            el('button', {
              type: 'button',
              className: `seg-btn ${setup.quizLevel === lvl.id ? 'active-purple' : ''}`,
              style: { minHeight: '40px', fontSize: '0.82rem' },
              onClick: () => { setup.quizLevel = lvl.id; actions.rerender(); },
            }, lvl.label)
          )
        )
      : null
  );

  // Card 2: Word Source & Spaced Repetition (منبع کلمات و تکرار فاصله‌دار)
  const algoToggleBtn = el('button', {
    type: 'button',
    className: 'chip',
    style: { minHeight: '32px', padding: '4px 10px', fontSize: '0.74rem' },
    onClick: () => {
      if (isAdaptiveAlgo) {
        setup.reviewType = 'DAILY';
      } else {
        setup.reviewType = state.settings.reviewAlgorithm === 'SM2' ? 'SM2' : 'FSRS';
      }
      actions.rerender();
    },
  }, isAdaptiveAlgo ? 'حالت جعبه‌های لایتنر' : `حالت ${state.settings.reviewAlgorithm === 'SM2' ? 'SM-2' : 'FSRS'}`);

  const sourceTiles = isAdaptiveAlgo
    ? el('div', { className: 'pastel-grid-3' },
        ...[
          { id: 'ALL', label: 'کل کلمات', icon: 'book', activeCls: 'active-blue', fgVar: 'var(--tile-blue-fg)' },
          { id: 'PRACTICED', label: 'تمرین‌شده‌ها', icon: 'clipboardCheck', activeCls: 'active-purple', fgVar: 'var(--tile-purple-fg)' },
          { id: 'UNPRACTICED', label: 'تمرین‌نشده‌ها', icon: 'hourglass', activeCls: 'active-amber', fgVar: 'var(--tile-amber-fg)' },
        ].map((pf) => {
          const active = (setup.practiceFilter || 'ALL') === pf.id;
          const bucket = counts.practice[pf.id];
          return el('button', {
            type: 'button',
            className: `source-tile ${active ? pf.activeCls : ''}`,
            onClick: () => { setup.practiceFilter = pf.id; actions.rerender(); },
          },
            el('div', { className: 'source-tile-head', style: { color: active ? pf.fgVar : 'var(--text-muted)' } },
              svgIcon(pf.icon, 16),
              el('span', {}, pf.label)
            ),
            el('div', { className: 'pastel-tile-ready', style: { color: pf.fgVar } },
              `${formatFaNumber(bucket.ready)} آماده`
            ),
            el('div', { className: 'pastel-tile-sub' }, `از ${formatFaNumber(bucket.total)} واژه`)
          );
        })
      )
    : el('div', { className: 'pastel-grid-4' },
        ...[
          { id: 'DAILY', label: 'روزانه', icon: 'calendar', activeCls: 'active-blue', fgVar: 'var(--tile-blue-fg)' },
          { id: 'WEEKLY', label: 'هفتگی', icon: 'calendarGrid', activeCls: 'active-purple', fgVar: 'var(--tile-purple-fg)' },
          { id: 'MONTHLY', label: 'ماهانه', icon: 'calendarGrid', activeCls: 'active-amber', fgVar: 'var(--tile-amber-fg)' },
          { id: 'LEARNED', label: 'یادگرفته', icon: 'verified', activeCls: 'active-green', fgVar: 'var(--tile-green-fg)' },
        ].map((box) => {
          const active = setup.reviewType === box.id;
          const bucket = counts.stages[box.id];
          return el('button', {
            type: 'button',
            className: `source-tile ${active ? box.activeCls : ''}`,
            onClick: () => { setup.reviewType = box.id; actions.rerender(); },
          },
            svgIcon(box.icon, 16),
            el('div', { className: 'pastel-tile-title' }, box.label),
            el('div', { className: 'pastel-tile-ready', style: { color: box.fgVar } },
              `${formatFaNumber(bucket.ready)} آماده`
            ),
            el('div', { className: 'pastel-tile-sub' }, `از ${formatFaNumber(bucket.total)}`)
          );
        })
      );

  const dropdownPair = el('div', { className: 'filter-grid-2' },
    el('div', { className: 'filter-select-card' },
      el('span', { className: 'filter-select-icon' }, svgIcon('category', 20)),
      el('div', { className: 'filter-select-body' },
        el('label', { className: 'filter-select-label', for: 'rs-cat' }, 'دسته‌بندی موضوعی'),
        el('select', {
          id: 'rs-cat',
          className: 'filter-select-native',
          value: setup.categoryId,
          onChange: (e) => { setup.categoryId = e.target.value; actions.rerender(); },
        },
          el('option', { value: 'ALL', selected: setup.categoryId === 'ALL' }, 'همه دسته‌ها (عمومی)'),
          ...state.categories.map((cat) =>
            el('option', { value: cat.id, selected: setup.categoryId === cat.id },
              cat.scope === 'personal' ? `${cat.name} (شخصی)` : cat.name
            )
          )
        )
      )
    ),
    el('div', { className: 'filter-select-card' },
      el('span', { className: 'filter-select-icon' }, svgIcon('book', 20)),
      el('div', { className: 'filter-select-body' },
        el('label', { className: 'filter-select-label', for: 'rs-etype' }, 'کلمه، اصطلاح و جمله'),
        el('select', {
          id: 'rs-etype',
          className: 'filter-select-native',
          value: setup.entryTypeFilter || 'ALL',
          onChange: (e) => { setup.entryTypeFilter = e.target.value; actions.rerender(); },
        },
          ...ENTRY_TYPE_OPTIONS.map((opt) =>
            el('option', { value: opt.id, selected: (setup.entryTypeFilter || 'ALL') === opt.id }, opt.label)
          )
        )
      )
    )
  );

  const hasActivePersonal = (state.personalConcepts || []).some((c) => c.active !== false);
  const scopePills = hasActivePersonal
    ? el('div', { className: 'seg-row-3' },
        ...[
          { id: 'ALL', label: 'همه منابع' },
          { id: 'GLOBAL', label: 'بانک عمومی' },
          { id: 'PERSONAL', label: 'کلمات شخصی' },
        ].map((sc) =>
          el('button', {
            type: 'button',
            className: `seg-btn ${setup.scope === sc.id ? 'active' : ''}`,
            style: { minHeight: '38px', fontSize: '0.8rem' },
            onClick: () => { setup.scope = sc.id; actions.rerender(); },
          }, sc.label)
        )
      )
    : null;

  const focusPoolControl = el('div', { className: 'focus-pool-banner stack', style: { gap: '8px' } },
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('div', { className: 'row', style: { gap: '6px' } },
        svgIcon(setup.onlyFocused ? 'star' : 'starOutline', 18),
        el('strong', { style: { fontSize: '0.86rem' } },
          `فقط کلمات مخزن مهم (${formatFaNumber(counts.focusedTotal)})`
        )
      ),
      el('button', {
        type: 'button',
        className: `chip ${setup.onlyFocused ? 'active' : ''}`,
        onClick: () => {
          setup.onlyFocused = !setup.onlyFocused;
          if (!setup.onlyFocused) setup.freePracticeFocus = false;
          actions.rerender();
        },
      }, setup.onlyFocused ? 'فعال ★' : 'غیرفعال')
    ),
    setup.onlyFocused
      ? el('div', { className: 'mode-pair' },
          el('button', {
            type: 'button',
            className: `seg-btn ${!setup.freePracticeFocus ? 'active' : ''}`,
            style: { minHeight: '38px', fontSize: '0.8rem' },
            onClick: () => { setup.freePracticeFocus = false; actions.rerender(); },
          }, 'مطابق سررسید عادی'),
          el('button', {
            type: 'button',
            className: `seg-btn ${setup.freePracticeFocus ? 'active' : ''}`,
            style: { minHeight: '38px', fontSize: '0.8rem' },
            onClick: () => { setup.freePracticeFocus = true; actions.rerender(); },
          }, 'مرور آزاد (همه مهم‌ها)')
        )
      : null
  );

  const sourceCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    sectionHeader('منبع کلمات و تکرار فاصله‌دار', 'book', 'tone-blue', algoToggleBtn),
    focusPoolControl,
    sourceTiles,
    dropdownPair,
    scopePills
  );

  // Card 3: Difficulty Filter (4-col pastel) + Session Limit (5-col row)
  const diffAndLimitCard = el('div', { className: 'gemini-card stack', style: { gap: '16px' } },
    el('div', {},
      sectionHeader('فیلتر سطح دشواری کلمات', 'sliders', 'tone-amber'),
      el('div', { className: 'pastel-grid-4' },
        ...DIFF_META.map((d) => {
          const isSelected = activeDiffs.has(d.id);
          return el('button', {
            type: 'button',
            className: `diff-tile ${d.tone} ${isSelected ? '' : 'inactive'}`,
            'aria-pressed': isSelected ? 'true' : 'false',
            onClick: () => {
              toggleDifficultyFilter(setup, d.id);
              actions.rerender();
            },
          },
            el('div', { className: 'diff-tile-top' },
              svgIcon(d.icon, 16),
              el('span', {}, formatFaNumber(counts.byDiff[d.id] || 0))
            ),
            el('div', { className: 'diff-tile-label' }, d.label)
          );
        })
      )
    ),
    el('div', {},
      sectionHeader('سقف تعداد کلمات جلسه', 'listNumber', 'tone-blue'),
      el('div', { className: 'seg-row-5' },
        ...[10, 20, 30, 50, 100].map((n) =>
          el('button', {
            type: 'button',
            className: `seg-btn ${Number(setup.limit) === n ? 'active' : ''}`,
            onClick: () => { setup.limit = n; actions.rerender(); },
          }, formatFaNumber(n))
        )
      )
    )
  );

  const relatedReviewControl = setup.mode === 'FLASHCARD'
    ? el('label', { className: 'row gemini-card', style: { gap: '8px' } },
        el('input', {
          type: 'checkbox',
          checked: !!setup.relatedReview,
          onChange: (event) => {
        setup.relatedReview = event.target.checked;
        try { localStorage.setItem('yadin.related.' + state.user.id, setup.relatedReview ? 'on' : 'off'); } catch {}
      },
        }),
        el('span', {}, 'مرور کلمات مرتبط پشت سر هم',
        el('small', { className: 'muted', style: { display: 'block' } },
          'اگر چند کلمهٔ مرتبط برای مرور آماده باشند، تا حد امکان پشت سر هم می‌آیند.'))
      )
    : null;

  let emptyReasonBanner = null;
  let ctaLabel = counts.eligibleTotal > effectiveSessionCount
    ? `شروع مرور (${formatFaNumber(effectiveSessionCount)} از ${formatFaNumber(counts.eligibleTotal)} واژه)`
    : `شروع مرور (${formatFaNumber(effectiveSessionCount)} واژه)`;
  if (counts.catalogPreparing) {
    ctaLabel = 'در حال آماده‌سازی فهرست فارسی…';
    emptyReasonBanner = el('div', { className: 'alert-warning', role: 'status', style: { fontSize: '0.84rem' } },
      'در حال آماده‌سازی فهرست فارسی… شمارش و صف مرور فارسی پس از ساخت فهرست دوزبانه فعال می‌شود.'
    );
  } else if (counts.stopReason === 'DAILY_QUOTA_REACHED') {
    const capNum = formatFaNumber(counts.quota.limit ?? 0);
    ctaLabel = `سقف روزانه پایه (${capNum} پاسخ) تکمیل شده است`;
    emptyReasonBanner = el('div', { className: 'alert-error', style: { fontSize: '0.84rem' } },
      `سقف ${capNum} پاسخ روزانه شما در حالت پایه پر شده است. پیشرفت قبلی و تاریخ مرور بعدی کارت‌ها محفوظ می‌ماند.`
    );
  } else if (counts.stopReason === 'STAGE_LOCKED_NO_NEW') {
    const maxStageNum = formatFaNumber(entitlement?.entitlements?.maxNewPublicStage ?? 3);
    ctaLabel = `کلمات جدید بعدی نیازمند اشتراک فعال هستند`;
    emptyReasonBanner = el('div', { className: 'alert-warning', style: { fontSize: '0.84rem' } },
      `در حالت پایه، معرفی کلمات عمومی جدید تا مرحله ${maxStageNum} مجاز است (${formatFaNumber(counts.lockedNewStageCount)} واژه در مراحل بالاتر قرار دارد). می‌توانید کلمات تمرین‌شده، مراحل ۱ تا ${maxStageNum} یا کلمات شخصی را مرور کنید.`
    );
  } else if (counts.stopReason === 'FILTER_EXCLUDED_ALL') {
    const overallNum = formatFaNumber(counts.overallReadyCount ?? 0);
    ctaLabel = 'با این فیلتر کلمه‌ای آماده نیست';
    emptyReasonBanner = el('div', { className: 'alert-warning', role: 'status', style: { fontSize: '0.84rem' } },
      `در حال حاضر ${overallNum} کلمه در این روش مرور آماده است، اما فیلترهای فعال (دسته، سطح سختی، نوع یا تمرکز) همه را کنار گذاشته‌اند.`
    );
  } else if (counts.stopReason === 'QUEUE_EMPTY' || effectiveSessionCount === 0) {
    ctaLabel = 'کلمه‌ای برای مرور آماده نیست';
    emptyReasonBanner = el('div', { className: 'gemini-card muted', role: 'status', style: { fontSize: '0.84rem', padding: '12px 16px' } },
      'در حال حاضر هیچ کلمه‌ای در این روش مرور آماده یا سررسید نشده است.'
    );
  }

  // Full-width Rounded Pill Start CTA
  const startCta = el('button', {
    type: 'button',
    className: 'review-start-cta',
    disabled: Boolean(counts.catalogPreparing || effectiveSessionCount === 0),
    onClick: () => actions.startSession(),
  },
    svgIcon('play', 22),
    ctaLabel
  );

  return el('div', { className: 'stack', style: { gap: '14px' } },
    screenHeader,
    subscriptionNotice,
    modeCard,
    sourceCard,
    diffAndLimitCard,
    relatedReviewControl,
    emptyReasonBanner,
    startCta
  );
}

export function renderStudySessionView(ctx) {
  const { state, actions } = ctx;
  const session = state.activeSession;
  if (!session) return renderReviewSetupView(ctx);

  const idx = session.currentPosition;
  if (idx >= session.items.length) {
    return renderSessionSummaryView(ctx);
  }

  const item = session.items[idx];
  const entitlement = actions?.getCurrentEntitlement?.() || state.subscriptionEntitlement || null;
  if (item && !item.displayedAtCaptured) {
    item.displayedAtCaptured = true;
    item.displayedQuotaDay = entitlement?.quotaDay || session.quotaDay || todayDayString();
    item.displayedEntitlementTier = entitlement
      ? (entitlement.isFullAccess === false ? 'BASIC' : 'FULL')
      : (session.entitlementTier || null);
  }
  const quota = getRemainingDailyQuota(entitlement, state.historyRows);
  const concept = item.concept;
  const pct = Math.round((idx / Math.max(1, session.totalItems)) * 100);

  const header = el('div', { className: 'stack', style: { gap: '8px' } },
    el('div', { className: 'row-between' },
      el('div', { className: 'row' },
        el('span', { className: 'badge badge-primary' },
          `کارت ${formatFaNumber(idx + 1)} از ${formatFaNumber(session.totalItems)}`
        ),
        entitlement && entitlement.isFullAccess === false && quota.limit != null
          ? el('span', { className: `badge ${quota.remaining > 0 ? 'badge-warning' : 'badge-danger'}` },
              `باقیمانده امروز: ${formatFaNumber(quota.remaining)} از ${formatFaNumber(quota.limit)}`
            )
          : null,
        el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          title: 'مشاهده جزئیات واژه',
          onClick: () => actions.openWordDetailModal(concept),
        }, svgIcon('info', 16), 'جزئیات')
      ),
      el('div', { className: 'row' },
        el('span', { className: 'badge' }, session.direction === 'NORMAL' ? 'اسپانیایی ← فارسی' : 'فارسی ← اسپانیایی'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.abandonSession(),
        }, 'پایان جلسه')
      )
    ),
    el('div', { className: 'progress-track' },
      el('div', { className: 'progress-fill', style: { width: `${pct}%` } })
    )
  );

  if (session.mode === 'QUIZ') {
    return renderQuizBody(ctx, header, session, item, concept);
  }
  return renderFlashcardBody(ctx, header, session, item, concept);
}

