/**
 * Settings & devices view extracted from views.js.
 */

import { ANDROID_APK_URL, el, formatFaNumber, getAndroidInstalledStatus, setAndroidInstalledStatus, speakSpanish, svgIcon } from '../core/dom.js';
import { DEFAULT_BACKUP_OPTIONS, isFullBackupOptions, normalizeBackupOptions } from '../domain/backupMerge.js';
import { DEFAULT_POLICY, STATUS_META, formatFaUtcDate, getRemainingDailyQuota } from '../domain/subscriptionEntitlement.js';
import { buildAdminPanelButton, buildMobileBackButton, geminiSectionHead } from './viewConstants.js';
import { renderSettingsAboutAndHelpCard } from './settingsGuideData.js';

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
      buildMobileBackButton(actions),
      el('div', {},
        el('h2', { className: 'screen-head-title' }, 'تنظیمات')
      )
    ),
    buildAdminPanelButton(ctx)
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
      el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } }, `هدف مرور روزانه (${formatFaNumber(s.dailyGoal ?? 20)} کارت)`),
      el('div', { className: 'seg-row-5' },
        ...[10, 20, 30, 50, 100].map((g) =>
          el('button', {
            type: 'button',
            className: `seg-btn ${Number(s.dailyGoal ?? 20) === g ? 'active' : ''}`,
            onClick: () => actions.updateSettingPatch({ dailyGoal: g }, { silent: true }),
          }, formatFaNumber(g))
        )
      )
    ),
    el('div', { className: 'stack', style: { gap: '6px' } },
      el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } }, `سقف پیش‌فرض تعداد کارت هر جلسه (${formatFaNumber(s.defaultSessionLimit ?? 20)} کارت)`),
      el('div', { className: 'seg-row-5' },
        ...[10, 20, 30, 50, 100].map((n) =>
          el('button', {
            type: 'button',
            className: `seg-btn ${Number(s.defaultSessionLimit ?? 20) === n ? 'active' : ''}`,
            onClick: () => actions.updateSettingPatch({ defaultSessionLimit: n }, { silent: true }),
          }, formatFaNumber(n))
        )
      )
    )
  );

  // Card 8: Backup & Restore (پشتیبان‌گیری و بازیابی اطلاعات)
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

  const backupCard = el('div', { className: 'gemini-card stack', style: { gap: '12px' } },
    geminiSectionHead(
      'پشتیبان‌گیری و بازیابی اطلاعات',
      'cloud',
      'tone-blue',
      el('span', { className: 'status-pill tone-green' }, 'سازگار با اندروید')
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.82rem' } },
      'می‌توانید نسخه پشتیبان کامل بگیرید یا دقیقاً بخش‌های دلخواه (کلمات شخصی، کلمات مهم، پیشرفت مرور، تاریخچه، دستاوردها و تنظیمات) را انتخاب کنید. فایل JSON با نسخه اندروید کاملاً سازگار است.'
    ),
    el('button', {
      type: 'button',
      className: `toggle-pill-btn ${isFullBackup ? 'active' : ''}`,
      onClick: () => {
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
    },
      el('span', { style: { fontWeight: 700 } }, 'پشتیبان‌گیری کامل از همه بخش‌ها'),
      el('span', { className: 'toggle-switch', 'aria-hidden': 'true' })
    ),
    el('div', { className: 'grid-2' },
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
    ),
    fileInput,
    el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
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
  const aboutAndHelpCard = renderSettingsAboutAndHelpCard(currentVerName);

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

