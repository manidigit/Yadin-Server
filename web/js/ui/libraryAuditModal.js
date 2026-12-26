/**
 * Smart Library Audit & Merge Modal extracted from views.js.
 */

import { clear, el, formatFaNumber, svgIcon } from '../core/dom.js';
import { extractSecondTextToNote } from '../domain/fieldValidation.js';
import {
  buildGlobalEsDraftPayloadsFromPersianPlan,
  buildUnifiedAuditExecutionPlan,
  EDITORIAL_NOISE_SUBSTRINGS,
  normalizePersianDisplay,
  resolveAuditLanguageCode,
  scanLibraryUnified,
} from '../domain/unifiedLibraryAudit.js';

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

  function buildTargetConcepts(scope) {
    if (isReverse) {
      const allFa = Array.from(state.bilingualCatalog?.faById?.values() || []);
      return scope === 'PERSONAL'
        ? allFa.filter((fa) => fa && fa.scope === 'personal' && fa.active !== false)
        : allFa.filter((fa) => fa && fa.scope !== 'personal' && fa.active !== false);
    }
    if (scope === 'PERSONAL') {
      return state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa');
    }
    const globalMap = new Map();
    for (const c of state.allConcepts) {
      if (c && c.scope !== 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa') {
        globalMap.set(c.id, c);
      }
    }
    for (const d of (state.adminDrafts || [])) {
      if (!d?.conceptId) continue;
      if (d.operation === 'delete') {
        globalMap.delete(d.conceptId);
      } else if (d.operation === 'upsert' && d.payload) {
        const base = globalMap.get(d.conceptId) || {};
        globalMap.set(d.conceptId, {
          ...base,
          ...d.payload,
          id: d.conceptId,
          scope: 'global',
          active: true,
        });
      }
    }
    return Array.from(globalMap.values());
  }

  function getDismissedSet() {
    const rawIds = String(state.settings?.audit_dismissed_concept_ids || '');
    const rawSigs = String(state.settings?.audit_dismissed_signatures || '');
    return new Set([
      ...rawIds.split(',').map((s) => s.trim()).filter(Boolean),
      ...rawSigs.split(',').map((s) => s.trim()).filter(Boolean),
    ]);
  }

  function computeActionCount(plan) {
    if (isReverse && selectedScope === 'GLOBAL_QUEUE' && isAdmin) {
      if (!Array.isArray(plan?.updates) || plan.updates.length === 0) return 0;
      const preview = buildGlobalEsDraftPayloadsFromPersianPlan(plan, [], {
        conceptById: globalEsById,
        existingDraftsMap: state.adminDraftsMap,
        globalCategoryIds: globalCatSet,
      });
      return preview.payloads.length;
    }
    if (isReverse) {
      return plan.updates.length;
    }
    return plan.updates.length + plan.deletes.length;
  }

  function computeApplyLabel(plan) {
    const actionCount = computeActionCount(plan);
    const dismissedCount = plan.dismissedIds.length;
    const pendingCount = reviewItems.filter((r) => r.userDecision === 'PENDING').length;
    if (isApplying) return 'در حال اعمال تغییرات...';
    if (actionCount > 0) {
      return selectedScope === 'GLOBAL_QUEUE'
        ? (isReverse
            ? `ارسال ${formatFaNumber(actionCount)} کلمه به صف انتظار انتشار`
            : `ارسال ${formatFaNumber(actionCount)} تغییر به صف انتظار انتشار`)
        : `اعمال ${formatFaNumber(actionCount)} اصلاح و ادغام روی کتابخانه شخصی`;
    }
    if (dismissedCount > 0) {
      return `ثبت ${formatFaNumber(dismissedCount)} مورد نادیده‌گرفته‌شده`;
    }
    if (pendingCount > 0) {
      return `تأیید خودکار و ثبت ${formatFaNumber(pendingCount)} مورد بازبینی`;
    }
    if (isReverse && selectedScope === 'GLOBAL_QUEUE' && Array.isArray(plan?.updates) && plan.updates.length > 0) {
      return 'تغییر واقعی برای ارسال به صف نیست';
    }
    return 'تغییری برای اعمال نیست';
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
      liveRefs.applyBtn.textContent = computeApplyLabel(plan);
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

  function renderPreviewItemsInto(listNode) {
    clear(listNode);
    if (!report) return;
    const filteredPreview = previewTab === 'ALL'
      ? report.actionsPreview
      : report.actionsPreview.filter((a) => a.type === previewTab);
    const visiblePreview = filteredPreview.slice(0, 60);

    for (const act of visiblePreview) {
      listNode.appendChild(
        el('div', { className: 'audit-action-card' },
          el('div', { className: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
            el('span', { className: isReverse ? '' : 'es-text', dir: isReverse ? 'rtl' : 'ltr', style: { fontWeight: 700, fontSize: '0.9rem' } }, act.title),
            el('span', { className: `badge ${act.type === 'MERGE' ? 'badge-warning' : 'badge-primary'}` },
              act.type === 'MERGE' ? 'ادغام' : 'پالایش'
            )
          ),
          el('div', { className: 'muted', dir: isReverse ? 'rtl' : 'auto', style: { fontSize: '0.78rem' } }, act.subtitle),
          act.detail
            ? el('div', { style: { fontSize: '0.75rem', color: 'var(--primary)', fontWeight: 600 } }, act.detail)
            : null
        )
      );
    }

    if (filteredPreview.length > visiblePreview.length) {
      listNode.appendChild(
        el('div', { className: 'muted', style: { fontSize: '0.78rem', textAlign: 'center', padding: '6px' } },
          `و ${formatFaNumber(filteredPreview.length - visiblePreview.length)} تغییر دیگر...`
        )
      );
    }
  }

  function createReviewCardHandle(item) {
    const isDup = item.kind === 'SUSPICIOUS_DUPLICATE';

    const decisionBadge = el('span', { className: 'badge badge-warning' }, '');

    const wordInput = el('input', {
      type: 'text',
      className: isReverse ? 'input' : 'input es-text',
      dir: isReverse ? 'rtl' : 'ltr',
      style: { padding: '7px 10px', fontSize: '0.86rem' },
      value: item.suggestedWord || '',
      disabled: isApplying,
      placeholder: isReverse ? 'کلمه فارسی نهایی' : 'کلمه اسپانیایی نهایی',
      onInput: (e) => { item.suggestedWord = e.target.value; },
    });

    const transInput = el('input', {
      type: 'text',
      className: isReverse ? 'input es-text' : 'input',
      dir: isReverse ? 'ltr' : 'rtl',
      style: { padding: '7px 10px', fontSize: '0.86rem' },
      value: item.suggestedTranslation || '',
      disabled: isApplying,
      placeholder: isReverse ? 'معادل‌های اسپانیایی' : 'ترجمه‌های فارسی (با ویرگول جدا کنید)',
      onInput: (e) => { item.suggestedTranslation = e.target.value; },
    });

    const noteInput = el('input', {
      type: 'text',
      className: 'input',
      dir: 'rtl',
      style: { padding: '7px 10px', fontSize: '0.82rem' },
      value: item.suggestedNote || '',
      disabled: isApplying,
      placeholder: 'یادداشت (اختیاری)',
      onInput: (e) => { item.suggestedNote = e.target.value; },
    });

    const inlineHint = el('div', {
      style: { display: 'none', fontSize: '0.76rem', color: 'var(--danger)', fontWeight: 600 },
    }, '');

    const primaryActionBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-secondary',
      disabled: isApplying,
      onClick: () => {
        inlineHint.style.display = 'none';
        if (isDup) {
          item.userDecision = 'APPROVE_MERGE';
        } else {
          if (isReverse) {
            const origNorm = normalizePersianDisplay(item.originalWord || '');
            const nextNorm = normalizePersianDisplay(wordInput.value || '');
            const nextNote = String(noteInput.value || '').trim();
            if (!nextNorm) {
              inlineHint.textContent = 'متن فارسی خالی است؛ برای پاک کردن این مورد از دکمه «حذف این ترجمه فارسی» استفاده کنید.';
              inlineHint.style.display = 'block';
              wordInput.focus();
              return;
            }
            if (nextNorm === origNorm && !nextNote) {
              inlineHint.textContent = 'ابتدا متن فارسی یا یادداشت را اصلاح کنید؛ در غیر این صورت می‌توانید آن را حذف یا نادیده بگیرید.';
              inlineHint.style.display = 'block';
              wordInput.focus();
              return;
            }
            item.suggestedWord = wordInput.value;
            item.suggestedNote = noteInput.value;
          } else if (!String(item.suggestedTranslation || '').trim()) {
            transInput.focus();
            return;
          }
          item.userDecision = 'EDITED';
        }
        updateCardState();
        syncLiveCounters();
      },
    }, isDup ? 'تأیید ادغام' : 'ذخیره اصلاح دستی');

    const removeFaBtn = (isReverse && !isDup)
      ? el('button', {
          type: 'button',
          className: 'btn btn-sm btn-ghost',
          disabled: isApplying,
          onClick: () => {
            inlineHint.style.display = 'none';
            item.userDecision = 'REMOVE_FA_TRANSLATION';
            updateCardState();
            syncLiveCounters();
          },
        }, 'حذف این ترجمه فارسی')
      : null;

    const dismissBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-ghost',
      disabled: isApplying,
      onClick: () => {
        inlineHint.style.display = 'none';
        item.userDecision = 'KEEP_ORIGINAL_DISMISS';
        updateCardState();
        syncLiveCounters();
      },
    }, 'نادیده‌گرفتن / حفظ بدون تغییر');

    const resetBtn = el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-sm',
      disabled: isApplying,
      onClick: () => {
        inlineHint.style.display = 'none';
        item.userDecision = 'PENDING';
        updateCardState();
        syncLiveCounters();
      },
    }, 'بازگردانی');

    const moveToNoteBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-secondary',
      disabled: isApplying,
      onClick: () => {
        inlineHint.style.display = 'none';
        const res = extractSecondTextToNote({
          word: wordInput.value,
          translation: transInput.value,
          note: noteInput.value,
          originalWord: item.originalWord || '',
          mergeTargetWord: item.partnerWord || '',
          mergeTargetTranslation: item.partnerTranslation || '',
        });
        item.suggestedWord = res.newWord;
        item.suggestedTranslation = res.newTranslation;
        item.suggestedNote = res.newNote;
        wordInput.value = res.newWord;
        transInput.value = res.newTranslation;
        noteInput.value = res.newNote;
        if (!isDup && (
          isReverse
            ? (normalizePersianDisplay(res.newWord) !== normalizePersianDisplay(item.originalWord || '') || Boolean(String(res.newNote || '').trim()))
            : String(res.newTranslation || '').trim()
        )) {
          item.userDecision = 'MOVE_TO_NOTE';
          updateCardState();
          syncLiveCounters();
        }
      },
    }, 'انتقال متن دوم به یادداشت');

    const confPct = Math.round(Number(item.confidence ?? 0.7) * 100);
    const kindLabel = isDup
      ? 'ادغام مشکوک'
      : (item.kind === 'FIELD_VALIDATION' ? 'پیشنهاد اعتبارسنجی' : 'نیازمند اصلاح');

    const cardNode = el('div', { className: 'audit-review-card' },
      el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '6px' } },
        el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
          el('span', { className: `badge ${isDup ? 'badge-warning' : 'badge-danger'}` }, kindLabel),
          el('span', { className: 'badge badge-muted' }, `اطمینان ${formatFaNumber(confPct)}٪`),
          decisionBadge
        ),
        el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, item.reason)
      ),
      el('div', { className: 'audit-compare-box' },
        el('div', { className: 'audit-compare-row' },
          el('span', { className: 'badge badge-muted', style: { fontSize: '0.7rem' } }, isDup ? 'کلمه اول' : 'کلمه فعلی'),
          el('strong', { className: isReverse ? '' : 'es-text', dir: isReverse ? 'rtl' : 'ltr' }, item.originalWord || '—'),
          item.originalTranslation
            ? el('span', { className: 'muted', dir: isReverse ? 'ltr' : 'rtl' }, `← ${item.originalTranslation}`)
            : el('span', { className: 'muted' }, isReverse ? '(بدون معادل اسپانیایی)' : '(بدون ترجمه فارسی)')
        ),
        isDup && (item.partnerWord || item.mergeTargetWord)
          ? el('div', { className: 'audit-compare-row' },
              el('span', { className: 'badge badge-muted', style: { fontSize: '0.7rem' } }, 'همتای مشکوک'),
              el('strong', { className: isReverse ? '' : 'es-text', dir: isReverse ? 'rtl' : 'ltr' }, item.partnerWord || item.mergeTargetWord),
              (item.partnerTranslation || item.mergeTargetTranslation)
                ? el('span', { className: 'muted', dir: isReverse ? 'ltr' : 'rtl' }, `← ${item.partnerTranslation || item.mergeTargetTranslation}`)
                : null
            )
          : null
      ),
      el('div', { className: 'grid-2', style: { gap: '8px' } },
        el('div', {},
          el('span', { className: 'audit-field-label' }, isReverse ? 'کلمه فارسی نهایی' : 'کلمه اسپانیایی نهایی'),
          wordInput
        ),
        el('div', {},
          el('span', { className: 'audit-field-label' }, isReverse ? 'معادل‌های اسپانیایی' : 'ترجمه‌های فارسی (با ویرگول جدا کنید)'),
          transInput
        )
      ),
      el('div', {},
        el('span', { className: 'audit-field-label' }, 'یادداشت (اختیاری)'),
        noteInput
      ),
      inlineHint,
      el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        primaryActionBtn,
        moveToNoteBtn,
        removeFaBtn,
        dismissBtn,
        resetBtn
      )
    );

    function updateCardState() {
      const dec = item.userDecision;
      cardNode.classList.remove('is-resolved', 'is-dismissed');

      if (dec === 'APPROVE_MERGE') {
        decisionBadge.textContent = 'تأیید ادغام';
        decisionBadge.className = 'badge badge-success';
        cardNode.classList.add('is-resolved');
      } else if (dec === 'REMOVE_FA_TRANSLATION') {
        decisionBadge.textContent = 'حذف ترجمه فارسی ثبت شد';
        decisionBadge.className = 'badge badge-danger';
        cardNode.classList.add('is-resolved');
      } else if (dec === 'EDITED' || dec === 'MOVE_TO_NOTE') {
        decisionBadge.textContent = dec === 'MOVE_TO_NOTE' ? 'انتقال به یادداشت ثبت شد' : 'اصلاح دستی ثبت شد';
        decisionBadge.className = 'badge badge-success';
        cardNode.classList.add('is-resolved');
      } else if (dec === 'KEEP_ORIGINAL_DISMISS') {
        decisionBadge.textContent = 'نادیده گرفته شد';
        decisionBadge.className = 'badge badge-muted';
        cardNode.classList.add('is-dismissed');
      } else {
        decisionBadge.textContent = 'در انتظار تصمیم';
        decisionBadge.className = 'badge badge-warning';
      }

      const primaryActive = (isDup && dec === 'APPROVE_MERGE') || (!isDup && (dec === 'EDITED' || dec === 'MOVE_TO_NOTE'));
      primaryActionBtn.className = `btn btn-sm ${primaryActive ? 'btn-primary' : 'btn-secondary'}`;
      if (removeFaBtn) {
        removeFaBtn.className = `btn btn-sm ${dec === 'REMOVE_FA_TRANSLATION' ? 'btn-danger' : 'btn-ghost'}`;
        removeFaBtn.disabled = isApplying;
      }
      dismissBtn.className = `btn btn-sm ${dec === 'KEEP_ORIGINAL_DISMISS' ? 'btn-danger' : 'btn-ghost'}`;
      resetBtn.style.display = dec !== 'PENDING' ? 'inline-flex' : 'none';

      wordInput.disabled = isApplying;
      transInput.disabled = isApplying;
      noteInput.disabled = isApplying;
      primaryActionBtn.disabled = isApplying;
      moveToNoteBtn.disabled = isApplying;
      dismissBtn.disabled = isApplying;
      resetBtn.disabled = isApplying;
    }

    function syncVisibility() {
      if (showPendingOnly && item.userDecision !== 'PENDING') {
        cardNode.style.display = 'none';
      } else {
        cardNode.style.display = 'flex';
      }
    }

    updateCardState();
    syncVisibility();

    return { cardNode, updateCardState, syncVisibility };
  }

  function runScan() {
    if (isScanning || isApplying) return;
    isScanning = true;
    progressText = '';
    renderAll();

    setTimeout(() => {
      try {
        const targets = buildTargetConcepts(selectedScope);
        const globalForOverlap = selectedScope === 'PERSONAL' && !isReverse
          ? (state.allConcepts || []).filter((c) => c.scope !== 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa')
          : [];
        const scanResult = scanLibraryUnified({
          direction: activeDirection,
          scope: selectedScope,
          esConcepts: isReverse ? [] : targets,
          bilingualCatalog: state.bilingualCatalog || null,
          learningMap: state.learningMap,
          dismissedIds: getDismissedSet(),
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
    for (const item of reviewItems) {
      if (item.kind === 'SUSPICIOUS_DUPLICATE') {
        item.userDecision = 'APPROVE_MERGE';
      } else if (item.kind === 'HYGIENE_HOLD') {
        const orig = String(item.originalWord || '');
        const isNoise = Array.isArray(EDITORIAL_NOISE_SUBSTRINGS) && EDITORIAL_NOISE_SUBSTRINGS.some((s) => orig.includes(s));
        const headTrim = (item.suggestedWord || '').trim();
        if (isNoise || !headTrim) {
          item.userDecision = 'REMOVE_FA_TRANSLATION';
        } else {
          item.userDecision = 'KEEP_ORIGINAL_DISMISS';
        }
      } else {
        item.userDecision = 'KEEP_ORIGINAL_DISMISS';
      }
    }
    for (const h of reviewHandles) h.updateCardState();
    syncLiveCounters();
  }

  function dismissAllReviewItems() {
    for (const item of reviewItems) {
      item.userDecision = 'KEEP_ORIGINAL_DISMISS';
    }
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
      const targetList = buildTargetConcepts(selectedScope);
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
        renderPreviewItemsInto(previewListNode);
      };

      chipAll.addEventListener('click', () => setPreviewTab('ALL'));
      chipMerge.addEventListener('click', () => setPreviewTab('MERGE'));
      chipClean.addEventListener('click', () => setPreviewTab('CLEAN'));

      renderPreviewItemsInto(previewListNode);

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
        const handle = createReviewCardHandle(item);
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
