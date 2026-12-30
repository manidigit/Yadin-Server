/**
 * Smart Library Audit & Merge Modal extracted from views.js.
 * Pure helpers live in libraryAuditHelpers.js and review card builders live in libraryAuditReviewCard.js.
 */

import { clear, el, formatFaNumber, svgIcon } from '../core/dom.js';
import {
  buildUnifiedAuditExecutionPlan,
  resolveAuditLanguageCode,
  scanLibraryUnified,
} from '../domain/unifiedLibraryAudit.js';
import {
  autoResolveAuditReviewItems,
  buildAuditTargetConcepts,
  computeAuditActionCount,
  computeAuditApplyLabel,
  dismissAllAuditReviewItems,
  getAuditDismissedSet,
} from './libraryAuditHelpers.js';
import {
  createAuditReviewCardHandle,
  renderAuditPreviewItemsInto,
} from './libraryAuditReviewCard.js';

/**
 * Smart Library Audit & Merge Modal (Android VocabularyAuditService + LibraryAuditDialog parity):
 * Two-stage safe Pre-Scan -> Interactive Manual Review -> Scope-aware Apply.
 * - Admin: can scan GLOBAL_QUEUE (overlaying active admin_vocabulary_drafts and staging cleanups/merges/archives)
 *          or PERSONAL (applying directly to IndexedDB + two-way sync).
 * - Regular users: scan & clean/merge PERSONAL library directly while preserving highest Leitner progress.
 */
export function buildLibraryAuditModal(ctx) {
  const { state, actions } = ctx;
  const isAdmin = state.user?.role === 'admin';
  const activeDirection = state.settings?.defaultDirection === 'REVERSE' ? 'REVERSE' : 'NORMAL';
  const auditLang = resolveAuditLanguageCode(activeDirection);
  const isReverse = auditLang === 'fa';
  const personalCount = isReverse
    ? Array.from(state.bilingualCatalog?.faById?.values() || []).filter((c) => c && c.scope === 'personal' && c.active !== false).length
    : state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa').length;
  const globalEsById = new Map();
  if (isReverse && isAdmin) {
    for (const c of state.allConcepts || []) {
      if (c?.id && c.scope !== 'personal' && String(c.languageCode || 'es').toLowerCase() !== 'fa') {
        globalEsById.set(c.id, c);
      }
    }
  }
  const globalCatSet = isReverse && isAdmin
    ? new Set((state.categories || []).filter((c) => c.scope !== 'personal').map((c) => c.id))
    : null;

  let selectedScope = isAdmin ? 'GLOBAL_QUEUE' : 'PERSONAL';
  let report = null;
  let reviewItems = [];
  let reviewHandles = [];
  let isScanning = false;
  let isApplying = false;
  let progressText = '';
  let activeTab = 'SUMMARY'; // 'SUMMARY' | 'REVIEW'
  let previewTab = 'ALL'; // 'ALL' | 'MERGE' | 'CLEAN'
  let showPendingOnly = false;

  const bodyHost = el('div', { className: 'audit-modal-body' });
  const footHost = el('div', { className: 'audit-modal-foot' });
  const closeTopBtn = el('button', {
    type: 'button',
    className: 'btn btn-secondary btn-sm',
    onClick: () => { if (!isApplying) actions.closeModal(); },
  }, 'بستن');

  // Dynamic live references for zero-scroll-jump updates
  let liveRefs = null;

  function computeActionCount(plan) {
    return computeAuditActionCount({
      plan,
      isReverse,
      selectedScope,
      isAdmin,
      globalEsById,
      adminDraftsMap: state.adminDraftsMap,
      globalCatSet,
    });
  }

  /**
   * Updates counters, review tab badge, filter visibility, and sticky footer Apply CTA in-place
   * WITHOUT clearing or rebuilding the scrollable DOM (preserves exact scrollTop).
   */
  function syncLiveCounters() {
    if (!report || !liveRefs) return;
    const plan = buildUnifiedAuditExecutionPlan(report, reviewItems);
    const actionCount = computeActionCount(plan);
    const dismissedCount = plan.dismissedIds.length;
    const pendingCount = reviewItems.filter((r) => r.userDecision === 'PENDING').length;

    if (liveRefs.reviewTabBadge) {
      liveRefs.reviewTabBadge.textContent = formatFaNumber(pendingCount);
      liveRefs.reviewTabBadge.className = `badge ${pendingCount > 0 ? 'badge-warning' : 'badge-success'}`;
    }
    if (liveRefs.pendingStatusText) {
      liveRefs.pendingStatusText.textContent = pendingCount > 0
        ? `${formatFaNumber(pendingCount)} مورد در انتظار تصمیم (از ${formatFaNumber(reviewItems.length)})`
        : `همه ${formatFaNumber(reviewItems.length)} مورد بازبینی تعیین تکلیف شدند`;
    }
    if (liveRefs.summaryReviewBannerText) {
      liveRefs.summaryReviewBannerText.textContent = pendingCount > 0
        ? `${formatFaNumber(pendingCount)} مورد نیاز به بررسی و تصمیم دستی شما دارد.`
        : `همه ${formatFaNumber(reviewItems.length)} مورد بازبینی دستی تعیین تکلیف شدند.`;
    }
    if (liveRefs.applyBtn) {
      liveRefs.applyBtn.disabled = isApplying || (actionCount === 0 && dismissedCount === 0);
      liveRefs.applyBtn.textContent = computeAuditApplyLabel({
        plan,
        actionCount,
        reviewItems,
        isApplying,
        isReverse,
        selectedScope,
      });
    }

    for (const h of reviewHandles) {
      h.syncVisibility();
    }
  }

  function switchTab(nextTab) {
    activeTab = nextTab;
    if (!liveRefs) return;
    if (liveRefs.summaryTabBtn) {
      liveRefs.summaryTabBtn.classList.toggle('active', nextTab === 'SUMMARY');
    }
    if (liveRefs.reviewTabBtn) {
      liveRefs.reviewTabBtn.classList.toggle('active', nextTab === 'REVIEW');
    }
    if (liveRefs.summaryPanel) {
      liveRefs.summaryPanel.style.display = nextTab === 'SUMMARY' ? 'flex' : 'none';
    }
    if (liveRefs.reviewPanel) {
      liveRefs.reviewPanel.style.display = nextTab === 'REVIEW' ? 'flex' : 'none';
    }
    bodyHost.scrollTop = 0;
  }

  function runScan() {
    if (isScanning || isApplying) return;
    isScanning = true;
    progressText = '';
    renderAll();

    setTimeout(() => {
      try {
        const targets = buildAuditTargetConcepts({ state, selectedScope, isReverse });
        const globalForOverlap = selectedScope === 'PERSONAL' && !isReverse
          ? (state.allConcepts || []).filter((c) => c.scope !== 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa')
          : [];
        const scanResult = scanLibraryUnified({
          direction: activeDirection,
          scope: selectedScope,
          esConcepts: isReverse ? [] : targets,
          bilingualCatalog: state.bilingualCatalog || null,
          learningMap: state.learningMap,
          dismissedIds: getAuditDismissedSet(state),
          globalConceptsForOverlap: globalForOverlap,
        });
        report = scanResult;
        reviewItems = (scanResult.reviewItems || []).map((item) => ({ ...item }));
        previewTab = 'ALL';
        activeTab = 'SUMMARY';
        showPendingOnly = false;
      } finally {
        isScanning = false;
        renderAll();
      }
    }, 20);
  }

  function autoResolveAllReviewItems() {
    autoResolveAuditReviewItems(reviewItems);
    for (const h of reviewHandles) h.updateCardState();
    syncLiveCounters();
  }

  function dismissAllReviewItems() {
    dismissAllAuditReviewItems(reviewItems);
    for (const h of reviewHandles) h.updateCardState();
    syncLiveCounters();
  }

  async function applyPlan() {
    if (!report || isApplying) return;
    let plan = buildUnifiedAuditExecutionPlan(report, reviewItems);
    let actionCount = computeActionCount(plan);
    if (actionCount === 0 && plan.dismissedIds.length === 0) {
      if (reviewItems.some((r) => r.userDecision === 'PENDING')) {
        autoResolveAllReviewItems();
        plan = buildUnifiedAuditExecutionPlan(report, reviewItems);
        actionCount = computeActionCount(plan);
      }
    }
    if (actionCount === 0 && plan.dismissedIds.length === 0) return;

    isApplying = true;
    progressText = actionCount > 0
      ? (selectedScope === 'GLOBAL_QUEUE'
          ? `در حال ارسال تغییرات به صف انتظار انتشار (۰ از ${formatFaNumber(actionCount)})...`
          : `در حال اعمال اصلاحات و ادغام روی کتابخانه شخصی (۰ از ${formatFaNumber(actionCount)})...`)
      : 'در حال ذخیره تصمیم‌های بازبینی دستی...';

    closeTopBtn.disabled = true;
    for (const h of reviewHandles) h.updateCardState();
    if (liveRefs?.progressBanner) {
      liveRefs.progressBanner.style.display = 'block';
      liveRefs.progressBanner.textContent = progressText;
    }
    if (liveRefs?.rescanBtn) liveRefs.rescanBtn.disabled = true;
    if (liveRefs?.closeFootBtn) liveRefs.closeFootBtn.disabled = true;
    syncLiveCounters();

    try {
      await actions.applyLibraryAuditPlan({
        scope: selectedScope,
        plan,
        onProgress: (done, total) => {
          progressText = selectedScope === 'GLOBAL_QUEUE'
            ? `در حال ارسال تغییرات به صف انتظار انتشار (${formatFaNumber(done)} از ${formatFaNumber(total)})...`
            : `در حال اعمال اصلاحات و ادغام (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
          if (liveRefs?.progressBanner) {
            liveRefs.progressBanner.textContent = progressText;
          }
        },
      });
    } finally {
      isApplying = false;
      closeTopBtn.disabled = false;
      if (bodyHost.isConnected) {
        renderAll();
      }
    }
  }

  function renderAll() {
    clear(bodyHost);
    clear(footHost);
    reviewHandles = [];
    liveRefs = {};
    closeTopBtn.disabled = isApplying;

    // Scope selector bar (Admin sees GLOBAL_QUEUE + PERSONAL)
    if (isAdmin) {
      const scopeSelect = el('select', {
        id: 'audit-scope-select',
        className: 'select',
        disabled: isScanning || isApplying,
        onChange: (e) => {
          selectedScope = e.target.value;
          report = null;
          reviewItems = [];
          progressText = '';
          renderAll();
        },
      },
        el('option', { value: 'GLOBAL_QUEUE', selected: selectedScope === 'GLOBAL_QUEUE' }, isReverse ? 'کاتالوگ عمومی فارسی — ارسال تغییرات به صف انتظار انتشار' : 'کتابخانهٔ عمومی — ارسال تغییرات به صف انتظار انتشار (پیش‌فرض مدیر)'),
        el('option', { value: 'PERSONAL', selected: selectedScope === 'PERSONAL' }, `کتابخانه شخصی من (${formatFaNumber(personalCount)} کلمه) — اعمال مستقیم`)
      );

      bodyHost.appendChild(
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'audit-scope-select' }, 'محدوده پالایش و ادغام'),
          scopeSelect
        )
      );

      if (personalCount > 0 && !report && !isScanning && !isReverse) {
        bodyHost.appendChild(
          el('div', {
            className: 'stat-tile row-between',
            style: { padding: '8px 12px', gap: '8px', flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center' },
          },
            el('span', { className: 'muted', style: { fontSize: '0.82rem' } },
              `شما ${formatFaNumber(personalCount)} کلمه شخصی دارید که می‌توانید به‌صورت انتخابی به صف انتشار عمومی منتقل کنید.`
            ),
            el('button', {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              disabled: isApplying,
              onClick: () => actions.openPromotePersonalToGlobalModal(),
            }, svgIcon('upload', 15), 'انتقال کتابخانه شخصی به صف عمومی')
          )
        );
      }
    }

    // State 1: Scanning
    if (isScanning) {
      bodyHost.appendChild(
        el('div', { className: 'empty-state', style: { padding: '32px 16px' } },
          isReverse
            ? 'در حال اسکن و تحلیل هوشمند کلمات فارسی (بررسی نگارش، نیم‌فاصله هوشمند، تکراری‌ها و حذف موارد جعلی)... لطفاً چند لحظه صبر کنید.'
            : 'در حال اسکن و تحلیل هوشمند کلمات اسپانیایی (بررسی نگارش، حروف تعریف El/La، مفرد/جمع و مذکر/مؤنث)... لطفاً چند لحظه صبر کنید.'
        )
      );
      footHost.appendChild(
        el('div', { className: 'row', style: { gap: '8px' } },
          el('button', { type: 'button', className: 'btn btn-ghost', disabled: true }, 'در حال اسکن...')
        )
      );
      return;
    }

    // State 2: Pre-scan Landing
    if (!report) {
      const targetList = buildAuditTargetConcepts({ state, selectedScope, isReverse });
      bodyHost.appendChild(
        el('div', { className: 'audit-action-card', style: { padding: '14px', gap: '8px' } },
          el('div', { className: 'row-between' },
            el('strong', {}, isReverse
              ? (selectedScope === 'GLOBAL_QUEUE' ? 'آماده اسکن کاتالوگ عمومی فارسی (جهت معکوس)' : 'آماده اسکن کلمات فارسی کتابخانه شخصی')
              : (selectedScope === 'GLOBAL_QUEUE' ? 'آماده اسکن کتابخانهٔ عمومی (با لحاظ صف انتظار فعلی)' : 'آماده اسکن کتابخانه شخصی')),
            el('span', { className: 'badge badge-primary' }, `${formatFaNumber(targetList.length)} کلمه فعال`)
          ),
          el('div', { className: 'muted', style: { fontSize: '0.84rem', lineHeight: 1.7 } },
            isReverse
              ? 'این اسکن دقیقاً با الگوریتم یکپارچه سه لایه اندروید اجرا می‌شود: (۱) پالایش قطعی کاراکترهای عربی و ادغام کلمات همسان در همان محدوده، (۲) تشخیص هوشمند نیم‌فاصله بر اساس قوانین تأییدشده (مانند ادغام باقی‌مانده و روبه‌رو، تفکیک پاسخگو از پاسخ‌گو)، و (۳) صف بازبینی دستی فقط برای موارد واقعاً نامشخص یا متن‌های خراب.'
              : 'ابتدا یک اسکن امن و بدون تغییر انجام می‌شود تا گزارش کامل پالایش و ادغام را ببینید: حذف شماره‌گذاری و کاراکترهای مخفی، اصلاح علائم ¿/¡ اسپانیایی، یکسان‌سازی نگارش، ادغام هوشمند تکراری‌ها (هم‌کلید، El/La، مفرد/جمع، مذکر/مؤنث) و جداسازی موارد مشکوک برای بازبینی دستی.'
          ),
          selectedScope === 'GLOBAL_QUEUE'
            ? el('div', { style: { fontSize: '0.8rem', color: 'var(--primary)', fontWeight: 600 } },
                isReverse
                  ? 'در حالت کاتالوگ عمومی فارسی، اصلاحات و ادغام‌ها مستقیماً منتشر نمی‌شوند؛ همه تغییرات روی کلمات مرتبط در صف انتظار انتشار ثبت می‌شوند تا پس از بازبینی نهایی در تب انتشار اعمال گردند.'
                  : 'در حالت کتابخانهٔ عمومی، هیچ تغییری مستقیماً منتشر نمی‌شود؛ همه اصلاحات و بایگانی تکراری‌ها در صف انتظار انتشار ثبت می‌شوند تا پس از بازبینی نهایی منتشر کنید.'
              )
            : null
        )
      );

      footHost.appendChild(
        el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          el('button', {
            type: 'button',
            className: 'btn btn-primary',
            disabled: targetList.length === 0,
            onClick: runScan,
          }, svgIcon('wand', 16), 'شروع اسکن و تحلیل هوشمند'),
          el('button', {
            type: 'button',
            className: 'btn btn-ghost',
            onClick: () => actions.closeModal(),
          }, 'بستن')
        )
      );
      return;
    }

    // State 3: Report, Tabbed Preview + Zero-Jump Review Cards, Sticky Apply Footer
    const kpiCard = (val, label, color) => el('div', { className: 'audit-kpi-card' },
      el('div', { className: 'audit-kpi-val', style: { color } }, val),
      el('div', { className: 'audit-kpi-lbl' }, label)
    );

    bodyHost.appendChild(
      el('div', { className: 'audit-kpi-grid' },
        kpiCard(formatFaNumber(report.totalScanned), 'تعداد بررسی‌شده', 'var(--text)'),
        kpiCard(formatFaNumber(report.mergedCount), 'قابل ادغام', report.mergedCount > 0 ? 'var(--warning)' : 'var(--success)'),
        kpiCard(formatFaNumber(report.cleanedCount), 'پالایش نگارشی', report.cleanedCount > 0 ? 'var(--primary)' : 'var(--success)'),
        kpiCard(formatFaNumber(reviewItems.length), 'بازبینی دستی', reviewItems.length > 0 ? 'var(--danger)' : 'var(--success)')
      )
    );

    // Segmented Tab Bar (only shown if there are manual review items so users have clean separation)
    const reviewTabBadge = el('span', { className: 'badge badge-warning' }, formatFaNumber(reviewItems.length));
    const summaryTabBtn = el('button', {
      type: 'button',
      className: `audit-tab-btn ${activeTab === 'SUMMARY' ? 'active' : ''}`,
      onClick: () => switchTab('SUMMARY'),
    }, `خلاصه و تغییرات قطعی (${formatFaNumber(report.actionsPreview.length)})`);

    const reviewTabBtn = reviewItems.length > 0
      ? el('button', {
          type: 'button',
          className: `audit-tab-btn ${activeTab === 'REVIEW' ? 'active' : ''}`,
          onClick: () => switchTab('REVIEW'),
        }, 'صف بازبینی دستی', reviewTabBadge)
      : null;

    if (reviewTabBtn) {
      bodyHost.appendChild(
        el('div', { className: 'audit-tabs' },
          summaryTabBtn,
          reviewTabBtn
        )
      );
    }

    // --- Tab 1: Summary & Deterministic Actions Preview ---
    const summaryPanel = el('div', {
      className: 'stack',
      style: { gap: '10px', display: activeTab === 'SUMMARY' ? 'flex' : 'none' },
    });

    if (selectedScope === 'PERSONAL' && Array.isArray(report.globalOverlaps) && report.globalOverlaps.length > 0) {
      summaryPanel.appendChild(
        el('div', {
          className: 'audit-action-card',
          style: { padding: '10px 12px', gap: '4px', borderColor: 'var(--primary)' },
        },
          el('strong', { style: { fontSize: '0.84rem', color: 'var(--primary)' } },
            `هم‌پوشانی اطلاعاتی با کتابخانهٔ عمومی (${formatFaNumber(report.globalOverlaps.length)} کلمه)`
          ),
          el('div', { className: 'muted', style: { fontSize: '0.78rem' } },
            `نمونه: ${report.globalOverlaps.slice(0, 6).map((o) => o.sourceText).join('، ')}${report.globalOverlaps.length > 6 ? ' ...' : ''} — کلمات شخصی شما به‌صورت خودکار حذف نمی‌شوند.`
          )
        )
      );
    }

    const summaryReviewBannerText = el('span', { style: { fontSize: '0.84rem', fontWeight: 600 } }, '');
    if (reviewItems.length > 0) {
      summaryPanel.appendChild(
        el('div', {
          className: 'audit-action-card',
          style: {
            borderColor: 'var(--warning)',
            background: 'var(--tile-amber-bg, var(--surface))',
            padding: '12px',
            gap: '8px',
          },
        },
          el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
            summaryReviewBannerText,
            el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
              el('button', {
                type: 'button',
                className: 'btn btn-primary btn-sm',
                disabled: isApplying,
                onClick: async () => {
                  autoResolveAllReviewItems();
                  await applyPlan();
                },
              }, 'تأیید و ارسال خودکار همه'),
              el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                disabled: isApplying,
                onClick: async () => {
                  dismissAllReviewItems();
                  await applyPlan();
                },
              }, 'نادیده‌گرفتن دائمی همه'),
              el('button', {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                disabled: isApplying,
                onClick: () => switchTab('REVIEW'),
              }, `مشاهده تک‌تک (${formatFaNumber(reviewItems.length)})`)
            )
          )
        )
      );
    }

    if (report.actionsPreview.length === 0 && reviewItems.length === 0) {
      summaryPanel.appendChild(
        el('div', { className: 'alert-success' }, 'عالی! هیچ کلمه تکراری، خطای نگارشی یا مورد ناقصی در این محدوده یافت نشد.')
      );
    } else if (report.actionsPreview.length === 0) {
      summaryPanel.appendChild(
        el('div', { className: 'empty-state', style: { padding: '20px 12px' } },
          'تغییر قطعی خودکاری یافت نشد؛ برای بررسی موارد مشکوک به تب «صف بازبینی دستی» بروید.'
        )
      );
    } else {
      const previewListNode = el('div', { className: 'stack', style: { gap: '8px' } });
      const chipAll = el('button', { type: 'button', className: 'chip active', style: { minHeight: '30px', fontSize: '0.75rem' } }, `همه (${formatFaNumber(report.actionsPreview.length)})`);
      const chipMerge = el('button', { type: 'button', className: 'chip', style: { minHeight: '30px', fontSize: '0.75rem' } }, `ادغام‌ها (${formatFaNumber(report.mergedGroups.length)})`);
      const chipClean = el('button', { type: 'button', className: 'chip', style: { minHeight: '30px', fontSize: '0.75rem' } }, `پالایش‌ها (${formatFaNumber(report.cleanedSingles.length)})`);

      const setPreviewTab = (next) => {
        previewTab = next;
        chipAll.classList.toggle('active', next === 'ALL');
        chipMerge.classList.toggle('active', next === 'MERGE');
        chipClean.classList.toggle('active', next === 'CLEAN');
        renderAuditPreviewItemsInto(previewListNode, { report, previewTab, isReverse });
      };

      chipAll.addEventListener('click', () => setPreviewTab('ALL'));
      chipMerge.addEventListener('click', () => setPreviewTab('MERGE'));
      chipClean.addEventListener('click', () => setPreviewTab('CLEAN'));

      renderAuditPreviewItemsInto(previewListNode, { report, previewTab, isReverse });

      summaryPanel.appendChild(
        el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
          el('strong', {}, 'پیش‌نمایش تغییرات قطعی'),
          el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } }, chipAll, chipMerge, chipClean)
        )
      );
      summaryPanel.appendChild(previewListNode);
    }

    bodyHost.appendChild(summaryPanel);

    // --- Tab 2: Manual Review Queue (Zero Scroll-Jump In-Place Updates) ---
    let reviewPanel = null;
    const pendingStatusText = el('span', { className: 'muted', style: { fontSize: '0.82rem', fontWeight: 600 } }, '');
    if (reviewItems.length > 0) {
      reviewPanel = el('div', {
        className: 'stack',
        style: { gap: '10px', display: activeTab === 'REVIEW' ? 'flex' : 'none' },
      });

      const pendingToggleCheckbox = el('input', {
        type: 'checkbox',
        checked: showPendingOnly,
        style: { width: '16px', height: '16px', accentColor: 'var(--primary)' },
        onChange: (e) => {
          showPendingOnly = e.target.checked;
          syncLiveCounters();
        },
      });

      reviewPanel.appendChild(
        el('div', {
          className: 'audit-action-card',
          style: { padding: '10px 12px', gap: '8px' },
        },
          el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
            pendingStatusText,
            el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
              el('button', {
                type: 'button',
                className: 'btn btn-primary btn-sm',
                disabled: isApplying,
                onClick: autoResolveAllReviewItems,
              }, 'تأیید خودکار همه'),
              el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                disabled: isApplying,
                onClick: dismissAllReviewItems,
              }, 'نادیده‌گرفتن دائمی همه'),
              el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                disabled: isApplying,
                onClick: () => {
                  for (const item of reviewItems) {
                    item.userDecision = 'PENDING';
                  }
                  for (const h of reviewHandles) h.updateCardState();
                  syncLiveCounters();
                },
              }, 'بازگردانی همه')
            )
          ),
          el('label', {
            className: 'row',
            style: { gap: '6px', cursor: 'pointer', fontSize: '0.78rem', color: 'var(--text-muted)' },
          },
            pendingToggleCheckbox,
            'فقط نمایش موارد در انتظار تصمیم'
          )
        )
      );

      for (const item of reviewItems) {
        const handle = createAuditReviewCardHandle(item, {
          isReverse,
          getIsApplying: () => isApplying,
          getShowPendingOnly: () => showPendingOnly,
          syncLiveCounters,
        });
        reviewHandles.push(handle);
        reviewPanel.appendChild(handle.cardNode);
      }

      bodyHost.appendChild(reviewPanel);
    }

    // Sticky Footer
    const progressBanner = el('div', {
      id: 'audit-progress-text',
      className: 'stat-tile',
      style: {
        display: isApplying && progressText ? 'block' : 'none',
        padding: '8px 12px',
        color: 'var(--primary)',
        fontWeight: 700,
        fontSize: '0.84rem',
      },
    }, progressText || '');

    const applyBtn = el('button', {
      type: 'button',
      className: 'btn btn-primary',
      onClick: applyPlan,
    }, '');

    const rescanBtn = el('button', {
      type: 'button',
      className: 'btn btn-secondary',
      disabled: isApplying,
      onClick: runScan,
    }, 'اسکن مجدد');

    const closeFootBtn = el('button', {
      type: 'button',
      className: 'btn btn-ghost',
      disabled: isApplying,
      onClick: () => actions.closeModal(),
    }, 'بستن');

    const exportJsonBtn = (isReverse && selectedScope === 'GLOBAL_QUEUE' && typeof actions.exportPersianAuditPlanJson === 'function')
      ? el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          disabled: isApplying,
          onClick: () => actions.exportPersianAuditPlanJson(buildUnifiedAuditExecutionPlan(report, reviewItems)),
        }, 'دانلود پشتیبان JSON')
      : null;

    footHost.appendChild(progressBanner);
    footHost.appendChild(
      el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        applyBtn,
        rescanBtn,
        exportJsonBtn,
        closeFootBtn
      )
    );

    liveRefs = {
      reviewTabBadge,
      summaryTabBtn,
      reviewTabBtn,
      summaryPanel,
      reviewPanel,
      pendingStatusText,
      summaryReviewBannerText,
      progressBanner,
      applyBtn,
      rescanBtn,
      closeFootBtn,
    };
    syncLiveCounters();
  }

  renderAll();

  return el('div', { className: 'modal-card audit-modal-card' },
    el('div', { className: 'audit-modal-head' },
      el('div', {},
        el('h3', { style: { margin: 0 } }, isReverse ? 'پالایش و ادغام هوشمند کلمات فارسی (معکوس)' : 'پالایش و ادغام هوشمند کتابخانه اسپانیایی'),
        el('div', { className: 'muted', style: { fontSize: '0.8rem', marginTop: '2px' } },
          isReverse
            ? 'الگوریتم یکپارچه سه لایه فارسی: پاکسازی قطعی، نیم‌فاصله هوشمند و بازبینی محدود'
            : 'اسکن امن، پالایش نگارشی و ادغام هوشمند کلمات تکراری'
        )
      ),
      closeTopBtn
    ),
    bodyHost,
    footHost
  );
}
