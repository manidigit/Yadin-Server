import { studySections } from '../domain/relatedReview.js';
/**
 * Review flow views: Review Setup (Android GeminiTheme Parity), Flashcard Study, Quiz Study, and Session Summary.
 */

import { el, formatDaysFa, formatFaNumber, speakSpanish, svgIcon } from '../core/dom.js';
import { pilotStage } from '../domain/priorityPilot.js';
import { isDue, todayDayString } from '../domain/clock.js';
import {
  buildPracticedConceptSet,
  classifyReviewStopReason,
  formatFaUtcDate,
  getRemainingDailyQuota,
  isConceptEntitled,
} from '../domain/subscriptionEntitlement.js';
import {
  buildQuizQuestion,
  extractConceptTexts,
  getCardIntervalPreviews,
  getPromptAndAnswer,
  RELATION_TYPE_LABELS,
  resolveActivePromptPool,
  resolveEffectiveAlgorithm,
} from '../core/reviewEngine.js';
import { hasActiveUserFilters } from '../core/reviewSelection.js';
import { buildMobileBackButton } from './viewConstants.js';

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

const DIFFICULTY_LABELS = {
  ALL: 'همه سطوح',
  EASY: 'آسان',
  MEDIUM: 'متوسط',
  HARD: 'سخت',
  VERY_HARD: 'خیلی سخت',
};

const ALL_DIFFS = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];

function getActiveDiffSet(difficultyFilter) {
  if (!difficultyFilter || difficultyFilter === 'ALL') {
    return new Set(ALL_DIFFS);
  }
  if (Array.isArray(difficultyFilter)) {
    return difficultyFilter.length > 0 ? new Set(difficultyFilter) : new Set(ALL_DIFFS);
  }
  if (difficultyFilter instanceof Set) {
    return difficultyFilter.size > 0 ? new Set(difficultyFilter) : new Set(ALL_DIFFS);
  }
  return new Set([difficultyFilter]);
}

function toggleDifficultyFilter(setup, diffId) {
  const cur = getActiveDiffSet(setup.difficultyFilter);
  if (cur.has(diffId)) {
    if (cur.size <= 1) return; // keep at least one difficulty selected
    cur.delete(diffId);
  } else {
    cur.add(diffId);
  }
  setup.difficultyFilter = cur.size === ALL_DIFFS.length ? 'ALL' : Array.from(cur);
}

/**
 * Single-pass live eligibility counter for Review Setup (mirrors Android ReviewSetupScreen counts).
 */
export function computeReviewSetupCounts(state, entitlement = null) {
  const setup = state.reviewSetup;
  const dir = setup.direction || 'NORMAL';
  const today = todayDayString();
  const activeDiffs = getActiveDiffSet(setup.difficultyFilter);
  const reviewType = setup.reviewType || 'FSRS';
  const practiceFilter = setup.practiceFilter || 'ALL';
  const isAdaptive = reviewType === 'FSRS' || reviewType === 'SM2';
  const isLeitner = ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'].includes(reviewType);

  const quota = getRemainingDailyQuota(entitlement, state.historyRows);
  const practicedSet = buildPracticedConceptSet(state.learningMap, state.historyRows);
  const categoryMap = new Map(
    (Array.isArray(state.categories) ? state.categories : [])
      .filter((c) => c && c.id && c.name)
      .map((c) => [c.id, c.name])
  );

  const byDiff = { EASY: 0, MEDIUM: 0, HARD: 0, VERY_HARD: 0 };
  const practice = {
    ALL: { ready: 0, total: 0 },
    PRACTICED: { ready: 0, total: 0 },
    UNPRACTICED: { ready: 0, total: 0 },
  };
  const stages = {
    DAILY: { ready: 0, total: 0 },
    WEEKLY: { ready: 0, total: 0 },
    MONTHLY: { ready: 0, total: 0 },
    LEARNED: { ready: 0, total: 0 },
  };
  let eligibleTotal = 0;
  let preEntitlementEligibleTotal = 0;
  let overallReadyCount = 0;
  let focusedTotal = 0;
  let lockedNewStageCount = 0;
  const ignoreSchedulingLocks = Boolean(setup.onlyFocused && setup.freePracticeFocus);

  const { pool: setupConcepts, catalogPreparing = false } = resolveActivePromptPool({
    concepts: state.allConcepts || [],
    direction: dir,
    settings: state.settings,
    serverCutover: state.serverCutover || null,
    bilingualCatalog: state.bilingualCatalog || null,
    currentUserId: state.user?.id ?? null,
  });

  for (const c of setupConcepts) {
    if (c.active === false) continue;
    const { primaryEs, primaryFa } = extractConceptTexts(c);
    if (!primaryEs || !primaryFa) continue;

    const isFocused = Boolean(state.focusMap?.has(c.id));
    if (isFocused) focusedTotal++;

    const entitled = isConceptEntitled(c, entitlement, practicedSet, pilotStage, categoryMap);
    const ls = state.learningMap.get(`${c.id}:${dir}`);
    const stage = ls?.stage || 'DAILY';
    const reviewedToday = !ignoreSchedulingLocks && ls?.lastReviewedDay === today;
    const isPracticed = Boolean(
      ls && (
        ls.lastReviewedDay ||
        stage !== 'DAILY' ||
        (ls.sm2Repetitions || 0) > 0 ||
        (ls.fsrsReps || 0) > 0
      )
    );
    const cardIsDue = ignoreSchedulingLocks || (!reviewedToday && (isPracticed
      ? (
        (stage !== 'LEARNED' && (!ls.nextReviewDay || isDue(ls.nextReviewDay, today))) ||
        (stage === 'LEARNED' && ((ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0) && isDue(ls.nextReviewDay, today))
      )
      : true));
    const stageEligible = ignoreSchedulingLocks || (!reviewedToday && (stage === 'LEARNED'
      ? ((!ls?.nextReviewDay && !(ls?.sm2Repetitions > 0) && !(ls?.fsrsReps > 0)) || isDue(ls?.nextReviewDay, today))
      : (!ls?.nextReviewDay || isDue(ls?.nextReviewDay, today))));

    const reviewTypeReady = isAdaptive
      ? cardIsDue
      : isLeitner
        ? (stage === reviewType && stageEligible)
        : (reviewType === 'RANDOM' && !ignoreSchedulingLocks ? (stage !== 'LEARNED' && stageEligible) : true);
    if (entitled && reviewTypeReady) {
      overallReadyCount++;
    }

    if (setup.scope === 'GLOBAL' && c.scope !== 'global') continue;
    if (setup.scope === 'PERSONAL' && c.scope !== 'personal') continue;
    if (setup.categoryId && setup.categoryId !== 'ALL') {
      const cids = Array.isArray(c.categoryIds) ? c.categoryIds : [];
      if (c.categoryId !== setup.categoryId && !cids.includes(setup.categoryId)) continue;
    }
    if (setup.entryTypeFilter && setup.entryTypeFilter !== 'ALL') {
      if ((c.entryType || 'WORD') !== setup.entryTypeFilter) continue;
    }
    if (setup.onlyFocused && !isFocused) continue;

    // Check if card matches current source/stage filter for difficulty & total eligible count
    let matchesSource = true;
    if (isAdaptive) {
      if (practiceFilter === 'PRACTICED' && !isPracticed) matchesSource = false;
      if (practiceFilter === 'UNPRACTICED' && isPracticed) matchesSource = false;
      if (matchesSource && !cardIsDue) matchesSource = false;
    } else if (isLeitner) {
      if (stage !== reviewType || !stageEligible) matchesSource = false;
    }

    if (reviewType === 'RANDOM' && !ignoreSchedulingLocks) {
      matchesSource = stage !== 'LEARNED' && stageEligible;
    }
    if (setup.grammarRoleFilter && setup.grammarRoleFilter !== 'ALL'
        && (c.grammarRole || null) !== setup.grammarRoleFilter) matchesSource = false;
    if (setup.onlyNegatives && !c.isNegative) matchesSource = false;

    const ds = matchesSource ? state.difficultyMap.get(`${c.id}:${dir}`) : null;
    const effDiff = matchesSource ? (ds?.currentDifficulty || c.defaultDifficulty || 'EASY') : null;
    if (matchesSource && activeDiffs.has(effDiff)) {
      preEntitlementEligibleTotal++;
    }

    if (!entitled) {
      lockedNewStageCount++;
      continue;
    }

    // Practice buckets (for FSRS / SM2)
    practice.ALL.total++;
    if (cardIsDue) practice.ALL.ready++;
    if (isPracticed) {
      practice.PRACTICED.total++;
      if (cardIsDue) practice.PRACTICED.ready++;
    } else {
      practice.UNPRACTICED.total++;
      if (cardIsDue) practice.UNPRACTICED.ready++;
    }

    // Leitner buckets
    if (stages[stage]) {
      stages[stage].total++;
      if (stageEligible) stages[stage].ready++;
    }

    if (matchesSource) {
      if (byDiff[effDiff] !== undefined) byDiff[effDiff]++;
      if (activeDiffs.has(effDiff)) eligibleTotal++;
    }
  }

  const filtersActive = hasActiveUserFilters({
    onlyFocused: Boolean(setup.onlyFocused),
    freePracticeFocus: Boolean(setup.freePracticeFocus),
    grammarRoleFilter: setup.grammarRoleFilter || 'ALL',
    onlyNegatives: Boolean(setup.onlyNegatives),
    scope: setup.scope || 'ALL',
    categoryId: setup.categoryId || 'ALL',
    entryTypeFilter: setup.entryTypeFilter || 'ALL',
    diffSet: activeDiffs.size < ALL_DIFFS.length ? activeDiffs : null,
    practiceFilter,
  });

  const isQuotaExhausted = Boolean(
    entitlement && entitlement.isFullAccess === false && Number.isFinite(quota.remaining) && quota.remaining <= 0
  );
  const stopReason = (eligibleTotal === 0 || isQuotaExhausted)
    ? classifyReviewStopReason({
        entitlement,
        remainingQuota: quota.remaining,
        entitledPoolLength: eligibleTotal,
        preEntitlementPoolLength: preEntitlementEligibleTotal,
        filtersActive,
        overallDueCount: overallReadyCount,
      })
    : null;

  return {
    byDiff,
    practice,
    stages,
    eligibleTotal,
    overallReadyCount,
    focusedTotal,
    quota,
    stopReason,
    lockedNewStageCount,
    catalogPreparing,
  };
}

function resolveCategoryName(categories, concept) {
  if (!concept) return null;
  const targetId = concept.categoryId || (Array.isArray(concept.categoryIds) ? concept.categoryIds[0] : null);
  if (!targetId) return null;
  const found = (categories || []).find((c) => c.id === targetId);
  return found ? found.name : null;
}

function sectionHeader(title, iconName, toneClass, rightExtra = null) {
  return el('div', { className: 'section-head' },
    el('div', { className: 'section-head-main' },
      el('span', { className: `section-icon-circle ${toneClass}` }, svgIcon(iconName, 20)),
      el('h3', { className: 'section-title' }, title)
    ),
    rightExtra
  );
}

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

function renderFlashcardBody(ctx, header, session, item, concept) {
  const { state, actions } = ctx;
  const { prompt, promptDir, answerList, spanishText } = getPromptAndAnswer(concept, session.direction);
  const revealed = Boolean(state.studyCardRevealed);
  const ls = state.learningMap.get(`${concept.id}:${session.direction}`) || null;
  const ds = state.difficultyMap.get(`${concept.id}:${session.direction}`) || null;
  const algo = resolveEffectiveAlgorithm(session, state.settings);
  const previews = getCardIntervalPreviews(ls, algo, Number(state.settings.desiredRetention || 0.90));
  const categoryName = state.settings.showCategoryInReview
    ? resolveCategoryName(state.categories, concept)
    : null;

  // Auto-play TTS when enabled in settings
  if (state.settings.ttsEnabled !== false && state.settings.ttsAutoPlay && spanishText) {
    const autoKey = `${item.id}:${session.direction === 'NORMAL' ? 'prompt' : (revealed ? 'answer' : 'wait')}`;
    if (autoKey !== `${item.id}:wait` && state.lastAutoPlayedKey !== autoKey) {
      state.lastAutoPlayedKey = autoKey;
      setTimeout(() => speakSpanish(spanishText, state.settings), 80);
    }
  }

  const isFocused = Boolean(state.focusMap?.has(concept.id));
  const relations = state.relationsByConcept?.get(concept.id) || [];
  const groups = state.learningGroupsByConcept?.get(concept.id) || [];

  const cardNode = el('div', {
    className: 'flashcard gemini-card',
    dataset: { studyId: concept.id + ':' + session.currentPosition + ':' + revealed },
    role: 'button',
    tabindex: '0',
    onClick: () => {
      if (!revealed) {
        state.studyCardRevealed = true;
        actions.rerender();
      }
    },
  },
    el('div', { className: 'row-between', style: { width: '100%' } },
      el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        el('span', { className: 'badge' }, concept.entryType || 'WORD'),
        el('span', { className: 'badge badge-warning' }, DIFFICULTY_LABELS[ds?.currentDifficulty || concept.defaultDifficulty || 'EASY']),
        categoryName ? el('span', { className: 'badge badge-primary' }, svgIcon('folder', 14), categoryName) : null,
        concept.scope === 'personal' ? el('span', { className: 'badge badge-primary' }, 'شخصی') : null
      ),
      el('div', { className: 'row', style: { gap: '6px' } },
        el('button', {
          type: 'button',
          className: `star-icon-btn ${isFocused ? 'active' : ''}`,
          title: isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
          'aria-label': isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
          onClick: (e) => {
            e.stopPropagation();
            actions.toggleFocusConcept(concept.id);
          },
        }, svgIcon(isFocused ? 'star' : 'starOutline', 20)),
        spanishText && state.settings.ttsEnabled !== false ? el('button', {
          type: 'button',
          className: 'speak-icon-btn',
          title: 'تلفظ اسپانیایی',
          'aria-label': 'تلفظ اسپانیایی',
          onClick: (e) => { e.stopPropagation(); speakSpanish(spanishText, state.settings); },
        }, svgIcon('volume', 22)) : null
      )
    ),

    el('div', {
      className: `flashcard-prompt ${promptDir === 'ltr' ? 'es-text' : 'fa-text'}`,
    }, prompt),

    revealed
      ? el('div', { style: { width: '100%' } },
          el('div', { className: 'flashcard-divider' }),
          el('div', { className: 'translation-list' },
            ...answerList.map((row) =>
              el('div', { className: 'translation-item' },
                el('div', { className: `translation-item-main ${session.direction === 'REVERSE' ? 'es-text' : 'fa-text'}` }, row.text),
                row.note ? el('div', { className: 'translation-item-note' }, row.note) : null
              )
            )
          ),
          ...relatedPanels(ctx, item, concept, relations, groups)
        )
      : el('p', { className: 'muted', style: { margin: '12px 0 0', fontSize: '0.88rem' } },
          'برای مشاهده پاسخ روی کارت ضربه بزنید یا کلید Space را بفشارید'
        )
  );

  let controls;
  if (!revealed) {
    controls = el('button', {
      type: 'button',
      className: 'review-start-cta',
      onClick: () => { state.studyCardRevealed = true; actions.rerender(); },
    }, 'نمایش پاسخ');
  } else if (algo === 'YADIN' || algo === 'LEITNER') {
    controls = el('div', { className: 'rating-grid-2' },
      el('button', {
        type: 'button',
        className: 'rate-btn rate-again',
        onClick: () => actions.submitStudyAnswer('AGAIN'),
      }, 'نمی‌دانستم (۱)', el('span', { className: 'rate-sub' }, 'بازگشت به روزانه')),
      el('button', {
        type: 'button',
        className: 'rate-btn rate-easy',
        onClick: () => actions.submitStudyAnswer('GOOD'),
      }, 'بلد بودم (۲)', el('span', { className: 'rate-sub' }, 'ارتقا به مرحله بعد'))
    );
  } else {
    controls = el('div', { className: 'rating-grid-4' },
      el('button', {
        type: 'button',
        className: 'rate-btn rate-again',
        onClick: () => actions.submitStudyAnswer('AGAIN'),
      }, 'دوباره (۱)', el('span', { className: 'rate-sub' }, formatDaysFa(previews?.againDays || 1))),
      el('button', {
        type: 'button',
        className: 'rate-btn rate-hard',
        onClick: () => actions.submitStudyAnswer('HARD'),
      }, 'سخت (۲)', el('span', { className: 'rate-sub' }, formatDaysFa(previews?.hardDays || 1))),
      el('button', {
        type: 'button',
        className: 'rate-btn rate-good',
        onClick: () => actions.submitStudyAnswer('GOOD'),
      }, 'خوب (۳)', el('span', { className: 'rate-sub' }, formatDaysFa(previews?.goodDays || 2))),
      el('button', {
        type: 'button',
        className: 'rate-btn rate-easy',
        onClick: () => actions.submitStudyAnswer('EASY'),
      }, 'آسان (۴)', el('span', { className: 'rate-sub' }, formatDaysFa(previews?.easyDays || 4)))
    );
  }

  return el('div', { className: 'study-wrap' }, header, cardNode, controls);
}

function renderQuizBody(ctx, header, session, item, concept) {
  const { state, actions } = ctx;
  if (!state.currentQuizQuestion || state.currentQuizQuestion.itemId !== item.id) {
    const qBuilt = item.quizQuestion
      || buildQuizQuestion(
        concept,
        state.allConcepts,
        session.direction,
        session.quizLevel || 'BEGINNER',
        session.usedDistractorCounts,
        {
          v5CutoverMode: actions.getEffectiveV5CutoverMode?.() || state.settings?.v5BilingualReviewMode || 'legacy',
          bilingualCatalog: state.bilingualCatalog || null,
          promptId: concept.id,
          currentUserId: state.user?.id ?? null,
        }
      );
    if (!qBuilt) {
      session.mode = 'FLASHCARD';
      session.quizLevel = null;
      state.currentQuizQuestion = null;
      return renderFlashcardBody(ctx, header, session, item, concept);
    }
    if (qBuilt.shadowComparison) {
      actions.recordShadowComparison?.(item.id, qBuilt.shadowComparison);
    }
    state.currentQuizQuestion = {
      ...qBuilt,
      itemId: item.id,
      selectedIndex: null,
    };
  }
  const q = state.currentQuizQuestion;
  const answered = q.selectedIndex !== null;
  const categoryName = state.settings.showCategoryInReview
    ? resolveCategoryName(state.categories, concept)
    : null;

  // Auto-play TTS in quiz when prompt is Spanish (NORMAL) or when answered in REVERSE
  if (state.settings.ttsEnabled !== false && state.settings.ttsAutoPlay && q.spanishText) {
    const autoKey = `quiz:${item.id}:${session.direction === 'NORMAL' ? 'prompt' : (answered ? 'answer' : 'wait')}`;
    if (autoKey !== `quiz:${item.id}:wait` && state.lastAutoPlayedKey !== autoKey) {
      state.lastAutoPlayedKey = autoKey;
      setTimeout(() => speakSpanish(q.spanishText, state.settings), 80);
    }
  }

  const isFocused = Boolean(state.focusMap?.has(concept.id));

  const promptCard = el('div', { className: 'gemini-card', style: { textAlign: 'center', padding: '24px 20px' } },
    el('div', { className: 'row-between' },
      el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        el('span', { className: 'badge badge-primary' }, `سطح: ${session.quizLevel || 'BEGINNER'}`),
        categoryName ? el('span', { className: 'badge' }, svgIcon('folder', 14), categoryName) : null
      ),
      el('div', { className: 'row', style: { gap: '6px' } },
        el('button', {
          type: 'button',
          className: `star-icon-btn ${isFocused ? 'active' : ''}`,
          title: isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
          'aria-label': isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
          onClick: () => actions.toggleFocusConcept(concept.id),
        }, svgIcon(isFocused ? 'star' : 'starOutline', 20)),
        q.spanishText && state.settings.ttsEnabled !== false ? el('button', {
          type: 'button',
          className: 'speak-icon-btn',
          'aria-label': 'تلفظ اسپانیایی',
          onClick: () => speakSpanish(q.spanishText, state.settings),
        }, svgIcon('volume', 22)) : null
      )
    ),
    el('div', {
      className: `flashcard-prompt ${q.promptDir === 'ltr' ? 'es-text' : 'fa-text'}`,
    }, q.prompt)
  );

  const optionsNode = el('div', { className: 'quiz-options' },
    ...q.options.map((optText, i) => {
      let cls = 'quiz-option';
      if (answered) {
        if (i === q.correctIndex) cls += ' correct';
        else if (i === q.selectedIndex) cls += ' wrong';
      }
      return el('button', {
        type: 'button',
        className: cls,
        disabled: answered,
        onClick: () => actions.selectQuizOption(i),
      },
        el('span', { className: q.answerDir === 'ltr' ? 'es-text' : 'fa-text' }, optText),
        el('span', { className: 'badge' }, formatFaNumber(i + 1))
      );
    })
  );

  const autoAdvSec = Number(state.settings.quizAutoAdvanceSeconds ?? 5);
  const fullAnswerDisplay = String(q.combinedAnswerDisplay || q.answer || '').trim();
  const hasMultipleMeanings = Array.isArray(q.validAnswerTexts) && q.validAnswerTexts.length > 1;
  const answerDirAttr = q.answerDir === 'ltr' ? 'ltr' : 'rtl';
  const nextBar = answered
    ? el('div', { className: 'gemini-card row-between' },
        el('div', {},
          el('strong', { style: { color: q.selectedIndex === q.correctIndex ? 'var(--success)' : 'var(--danger)' } },
            q.selectedIndex === q.correctIndex
              ? 'پاسخ صحیح!'
              : el('span', {}, 'پاسخ درست: ', el('bdi', { dir: answerDirAttr, className: q.answerDir === 'ltr' ? 'es-text' : 'fa-text' }, fullAnswerDisplay))
          ),
          q.selectedIndex === q.correctIndex && hasMultipleMeanings
            ? el('div', { className: 'muted', style: { fontSize: '0.8rem', marginTop: '4px' } },
                'همه معانی معتبر: ',
                el('bdi', { dir: answerDirAttr, className: q.answerDir === 'ltr' ? 'es-text' : 'fa-text' }, fullAnswerDisplay)
              )
            : null,
          autoAdvSec > 0
            ? el('div', { className: 'muted', style: { fontSize: '0.78rem' } },
                `انتقال خودکار پس از ${formatFaNumber(autoAdvSec)} ثانیه...`
              )
            : null
        ),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          onClick: () => actions.advanceQuizNext(),
        }, 'سؤال بعدی')
      )
    : null;

  return el('div', { className: 'study-wrap' }, header, promptCard, optionsNode, nextBar);
}

export function renderSessionSummaryView(ctx) {
  const { state, actions } = ctx;
  const summary = state.lastSessionSummary;
  if (!summary) {
    return el('div', { className: 'gemini-card empty-state' }, 'جلسه‌ای برای نمایش وجود ندارد.');
  }

  const acc = summary.total > 0 ? Math.round((summary.correct / summary.total) * 100) : 0;

  return el('div', { className: 'study-wrap' },
    el('div', { className: 'card card-hero', style: { textAlign: 'center', padding: '32px 22px', borderRadius: '24px' } },
      el('h2', { style: { margin: '0 0 8px' } }, 'جلسه مرور با موفقیت به پایان رسید'),
      el('div', { style: { fontSize: '2.6rem', fontWeight: 900, margin: '8px 0' } }, `${formatFaNumber(acc)}٪`),
      el('p', { className: 'muted', style: { margin: 0 } },
        `${formatFaNumber(summary.correct)} پاسخ صحیح از ${formatFaNumber(summary.total)} واژه`
      )
    ),

    summary.endedEarlyReason === 'DAILY_QUOTA_REACHED'
      ? el('div', { className: 'alert-warning', style: { fontSize: '0.86rem' } },
          `ظرفیت ${formatFaNumber(summary.dailyCap ?? 0)} پاسخ روزانه شما در حالت پایه پر شد و ادامه جلسه برای حفظ سهمیه و موعد کارت‌های باقی‌مانده متوقف گردید.`
        )
      : null,

    summary.newlyUnlocked && summary.newlyUnlocked.length > 0
      ? el('div', { className: 'gemini-card stack' },
          sectionHeader('دستاوردهای جدید بازشده', 'trophy', 'tone-amber'),
          ...summary.newlyUnlocked.map((ach) =>
            el('div', { className: 'row-between' },
              el('strong', {}, ach.titleFa),
              el('span', { className: 'status-pill tone-amber' }, ach.tier)
            )
          )
        )
      : null,

    el('div', { className: 'row' },
      el('button', {
        type: 'button',
        className: 'review-start-cta',
        style: { flex: 1 },
        onClick: () => actions.startSession(),
      }, svgIcon('play', 20), 'شروع جلسه جدید'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        style: { minHeight: '54px', borderRadius: '999px', padding: '0 22px' },
        onClick: () => actions.navigate('home'),
      }, 'بازگشت به خانه')
    )
  );
}

const expansion = new WeakMap();
function relatedPanels({state, actions}, item, concept, relations, groups) {
  const sections = studySections(concept.id, relations, groups, extractConceptTexts, RELATION_TYPE_LABELS);
  const small = sections.reduce((n, s) => n + s.items.length, 0) <= 3;
  if (!expansion.has(item)) expansion.set(item, new Map());
  const saved = expansion.get(item);
  return sections.map(({title, rank, items}) => {
    const current = saved.get(rank) || { open: small || rank < 3, all: false };
    saved.set(rank, current);
    const list = el('div', {});
    const heading = el('button', { type:'button', className:'related-heading', onClick: () => {
      current.open = !current.open;
      refresh();
    }});
    function refresh() {
      heading.textContent = title + ' (' + formatFaNumber(items.length) + ') ' + (current.open ? '−' : '+');
      heading.setAttribute('aria-expanded', String(current.open));
      list.replaceChildren();
      if (!current.open) return;
      for (const row of current.all ? items : items.slice(0, 3)) {
        const focused = state.focusMap?.has(row.id);
        list.appendChild(el('div', {className:'related-entry'},
          el('button', {type:'button', className:'related-word', disabled:!row.concept,
            onClick: () => actions.openWordDetailModal(row.concept)},
            el('bdi', {dir:'ltr', className:'es-text'}, row.es), row.fa ? ' — ' + row.fa : '',
            row.tags.size > 1 || row.grouped ? el('small', {className:'muted'}, [...row.tags].join(' · ')) : null,
            ...[...row.notes].map(note => el('small', {dir:'auto'}, note))),
          el('button', {type:'button', className:'btn btn-secondary btn-sm', 'aria-label':'تلفظ ' + row.es,
            onClick: () => speakSpanish(row.es, state.settings)}, svgIcon('volume', 16)),
          row.concept ? el('button', {type:'button', className:'btn btn-secondary btn-sm',
            'aria-label':'ستاره برای ' + row.es, 'aria-pressed':String(!!focused),
            onClick: () => actions.toggleFocusConcept(row.id)}, svgIcon(focused ? 'star' : 'starOutline', 16)) : null));
      }
      if (items.length > 3) list.appendChild(el('button', {type:'button', className:'chip',
        onClick: () => { current.all = !current.all; refresh(); }},
        current.all ? 'نمایش کمتر' : 'نمایش ' + formatFaNumber(items.length - 3) + ' مورد دیگر'));
    }
    refresh();
    return el('div', {className:'study-relations-box related-panel', onClick:e => e.stopPropagation()}, heading, list);
  });
}
