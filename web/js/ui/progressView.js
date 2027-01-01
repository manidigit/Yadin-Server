/**
 * Progress & achievements view extracted from views.js.
 */

import { el, formatFaNumber, formatFaWeekday, svgIcon } from '../core/dom.js';
import { getTieredAchievementGroups } from '../core/reviewEngine.js';
import { TIER_META } from '../domain/achievements.js';
import { buildMobileBackButton, DIFF_META_MAP, STAGE_META, geminiSectionHead } from './viewConstants.js';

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

  const activeTab = ['summary', 'activity', 'mastery', 'achievements'].includes(state.uiProgressTab)
    ? state.uiProgressTab
    : 'summary';
  const activeScope = state.uiProgressScope === 'direction' ? 'direction' : 'account';
  const categoriesExpanded = Boolean(state.uiProgressCategoriesExpanded);
  const selectedAchGroup = state.uiProgressSelectedAchCategory
    ? groups.find((g) => g.category === state.uiProgressSelectedAchCategory) || null
    : null;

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
      buildMobileBackButton(actions),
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

  const CATEGORY_INITIAL_LIMIT = 4;
  const hasMoreCategories = topCategories.length > CATEGORY_INITIAL_LIMIT;
  const visibleCategories = (categoriesExpanded || !hasMoreCategories)
    ? topCategories
    : topCategories.slice(0, CATEGORY_INITIAL_LIMIT);

  const habitsCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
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
  );

  const categoryMasteryCard = el('div', { className: 'gemini-card stack', style: { gap: '10px' } },
    geminiSectionHead('میزان تسلط به تفکیک موضوعات (جهت فعال)', 'category', 'tone-purple'),
    topCategories.length === 0
      ? el('p', { className: 'muted', style: { margin: 0 } }, 'هنوز دسته‌بندی واجد شرایطی ثبت نشده است.')
      : el('div', { className: 'stack', style: { gap: '10px' } },
          ...visibleCategories.map((cat) => {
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
          }),
          hasMoreCategories
            ? el('button', {
                type: 'button',
                className: 'btn btn-secondary progress-show-all-btn',
                onClick: () => {
                  state.uiProgressCategoriesExpanded = !categoriesExpanded;
                  actions.rerender();
                },
              }, categoriesExpanded ? 'نمایش کمتر' : `نمایش همه (${formatFaNumber(topCategories.length)})`)
            : null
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

  const achCardsGrid = el('div', { className: 'progress-ach-grid' },
    ...groups.map((g) => {
      const pct = Math.min(100, Math.round((g.currentProgress / Math.max(1, g.targetThreshold)) * 100));
      const tierKey = g.currentTier;
      const tierMeta = tierKey ? TIER_META[tierKey] : null;
      const tierColor = tierMeta?.color || 'var(--text-muted)';
      const tierBadge = tierMeta
        ? el('span', {
            className: 'status-pill progress-ach-tier-badge',
            style: { background: tierColor, color: '#FFFFFF', borderColor: tierColor },
          }, `${tierMeta.titleFa} (سطح ${formatFaNumber(TIER_LEVEL_NUM[tierKey] || 1)})`)
        : el('span', { className: 'status-pill tone-blue progress-ach-tier-badge' }, 'در مسیر برنز');

      const fillCls = tierKey ? (TIER_FILL_CLS[tierKey] || 'fill-blue') : 'fill-blue';
      const catIcon = ACH_CAT_ICON[g.category] || 'trophy';

      return el('button', {
        type: 'button',
        className: 'gemini-card progress-ach-tile',
        'aria-label': `${g.displayAchievement.titleFa} — لمس برای جزئیات`,
        onClick: () => {
          state.uiProgressSelectedAchCategory = g.category;
          actions.rerender();
        },
      },
        el('span', {
          className: 'section-icon-circle',
          style: {
            background: tierKey ? `${tierColor}22` : 'var(--tile-blue-bg)',
            borderColor: tierKey ? `${tierColor}55` : 'var(--tile-blue-bd)',
            color: tierKey ? tierColor : 'var(--tile-blue-fg)',
          },
        }, svgIcon(catIcon, 20)),
        el('strong', { className: 'progress-ach-tile-title' }, g.displayAchievement.titleFa),
        tierBadge,
        el('div', { className: 'progress-track', style: { width: '100%' } },
          el('div', { className: `progress-fill ${fillCls}`, style: { width: `${pct}%` } })
        ),
        el('span', { className: 'progress-ach-tile-ratio' },
          g.isMaxLevel
            ? 'حداکثر سطح'
            : `${formatFaNumber(g.currentProgress)} / ${formatFaNumber(g.targetThreshold)}`
        ),
        el('span', { className: 'muted progress-ach-tile-hint' }, 'لمس برای جزئیات')
      );
    })
  );

  let achDetailModal = null;
  if (selectedAchGroup) {
    const g = selectedAchGroup;
    const pct = Math.min(100, Math.round((g.currentProgress / Math.max(1, g.targetThreshold)) * 100));
    const tierKey = g.currentTier;
    const tierMeta = tierKey ? TIER_META[tierKey] : null;
    const tierColor = tierMeta?.color || 'var(--text-muted)';
    const fillCls = tierKey ? (TIER_FILL_CLS[tierKey] || 'fill-blue') : 'fill-blue';
    const catIcon = ACH_CAT_ICON[g.category] || 'trophy';
    const closeModal = () => {
      state.uiProgressSelectedAchCategory = null;
      actions.rerender();
    };
    const primaryCloseBtn = el('button', {
      type: 'button',
      className: 'btn btn-primary',
      style: { width: '100%', minHeight: '48px' },
      onClick: closeModal,
    }, 'بستن');
    achDetailModal = el('div', {
      className: 'progress-ach-modal-backdrop',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': g.displayAchievement.titleFa,
      onClick: (e) => {
        if (e.target === e.currentTarget) closeModal();
      },
      onKeydown: (e) => {
        if (e.key === 'Escape') closeModal();
      },
    },
      el('div', { className: 'gemini-card stack progress-ach-modal-card', style: { gap: '12px' } },
        el('div', { className: 'row-between' },
          el('div', { className: 'section-head-main' },
            el('span', {
              className: 'section-icon-circle',
              style: {
                background: tierKey ? `${tierColor}22` : 'var(--tile-blue-bg)',
                borderColor: tierKey ? `${tierColor}55` : 'var(--tile-blue-bd)',
                color: tierKey ? tierColor : 'var(--tile-blue-fg)',
              },
            }, svgIcon(catIcon, 22)),
            el('div', {},
              el('strong', { style: { display: 'block', fontSize: '1rem' } }, g.displayAchievement.titleFa),
              tierMeta
                ? el('span', { className: 'muted', style: { fontSize: '0.78rem', fontWeight: 700, color: tierColor } },
                    `${tierMeta.titleFa} (سطح ${formatFaNumber(TIER_LEVEL_NUM[tierKey] || 1)})`
                  )
                : el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'در مسیر برنز')
            )
          ),
          el('button', {
            type: 'button',
            className: 'circle-icon-btn',
            'aria-label': 'بستن',
            onClick: closeModal,
          }, svgIcon('close', 18))
        ),
        el('p', { className: 'muted', style: { margin: 0, fontSize: '0.88rem', lineHeight: 1.65 } }, g.displayAchievement.descFa),
        el('div', { className: 'progress-track' },
          el('div', { className: `progress-fill ${fillCls}`, style: { width: `${pct}%` } })
        ),
        el('div', { className: 'row-between muted', style: { fontSize: '0.82rem', fontWeight: 700 } },
          el('span', {}, `${formatFaNumber(g.currentProgress)} / ${formatFaNumber(g.targetThreshold)}`),
          el('span', {}, g.isMaxLevel ? 'حداکثر سطح' : `${formatFaNumber(pct)}٪`)
        ),
        primaryCloseBtn
      )
    );
    queueMicrotask(() => {
      if (achDetailModal.isConnected) {
        primaryCloseBtn.focus();
      }
    });
  }

  const progressTabBar = el('div', { className: 'progress-tab-bar', role: 'tablist', 'aria-label': 'بخش‌های پیشرفت' },
    ...[
      { id: 'summary', label: 'خلاصه' },
      { id: 'activity', label: 'فعالیت' },
      { id: 'mastery', label: 'تسلط' },
      { id: 'achievements', label: 'دستاوردها' },
    ].map((t) =>
      el('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': activeTab === t.id ? 'true' : 'false',
        className: `progress-tab-btn ${activeTab === t.id ? 'active' : ''}`,
        onClick: () => {
          state.uiProgressTab = t.id;
          actions.rerender();
        },
      }, t.label)
    )
  );

  const scopeToggle = el('div', { className: 'progress-scope-toggle', role: 'tablist', 'aria-label': 'محدوده آمار' },
    ...[
      { id: 'account', label: 'کل حساب' },
      { id: 'direction', label: 'جهت فعال' },
    ].map((opt) =>
      el('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': activeScope === opt.id ? 'true' : 'false',
        className: `progress-scope-btn ${activeScope === opt.id ? 'active' : ''}`,
        onClick: () => {
          state.uiProgressScope = opt.id;
          actions.rerender();
        },
      }, opt.label)
    )
  );

  const summaryPanel = el('div', {
    className: `stack progress-tab-panel ${activeTab === 'summary' ? 'is-active' : ''}`,
    style: { gap: '14px' },
  },
    scopeToggle,
    el('div', {
      className: `stack progress-scope-panel ${activeScope === 'account' ? 'is-active' : ''}`,
      style: { gap: '12px' },
    },
      accountSectionTitle,
      streakStrip,
      accountSummaryCard
    ),
    el('div', {
      className: `stack progress-scope-panel ${activeScope === 'direction' ? 'is-active' : ''}`,
      style: { gap: '12px' },
    },
      directionSectionTitle,
      dirNoticeBanner,
      topSummaryCard
    ),
    forecastCard,
    retentionCard
  );

  const activityPanel = el('div', {
    className: `stack progress-tab-panel ${activeTab === 'activity' ? 'is-active' : ''}`,
    style: { gap: '14px' },
  },
    chartCard,
    accuracyCard,
    habitsCard
  );

  const masteryPanel = el('div', {
    className: `stack progress-tab-panel ${activeTab === 'mastery' ? 'is-active' : ''}`,
    style: { gap: '14px' },
  },
    stagesAndDiffGrid,
    categoryMasteryCard
  );

  const achievementsPanel = el('div', {
    className: `stack progress-tab-panel ${activeTab === 'achievements' ? 'is-active' : ''}`,
    style: { gap: '14px' },
  },
    achSummaryCard,
    achCardsGrid
  );

  return el('div', { className: 'stack', style: { gap: '14px' } },
    screenHeader,
    progressTabBar,
    summaryPanel,
    activityPanel,
    masteryPanel,
    achievementsPanel,
    achDetailModal
  );
}

