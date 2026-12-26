/**
 * Home dashboard view extracted from views.js.
 */

import { el, formatFaNumber, svgIcon } from '../core/dom.js';
import { STATUS_META, formatFaUtcDate, getRemainingDailyQuota } from '../domain/subscriptionEntitlement.js';
import { DIFF_META_MAP, STAGE_META, geminiSectionHead } from './viewConstants.js';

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

