/**
 * Batch Import Modal (Android BatchImportScreen + FileReaders + FieldValidationEngine parity):
 * - Supports pasting text OR importing files (.txt, .csv, .tsv, .json, .xlsx)
 * - Inline Personal Category creation
 * - 4 duplicate policies: MERGE, REPLACE, SKIP, SEPARATE (with 4-tier smart duplicate lookup)
 * - Interactive Manual Review step for flagged entries (confidence < 0.90 or possibleCorrection or empty trans)
 *   with "انتقال متن دوم به یادداشت" (extractSecondTextToNote)
 * - Progress bar + Structured Post-Import Summary Card.
 */

import { clear, el, formatFaNumber, svgIcon } from '../core/dom.js';
import { parseVocabularyText } from '../domain/vocabularyParser.js';
import { readVocabularyFile } from '../domain/fileReaders.js';
import { extractConceptTexts } from '../core/reviewEngine.js';
import {
  DIFF_LABELS,
  DUPLICATE_POLICY_LABELS_GLOBAL,
  DUPLICATE_POLICY_LABELS_PERSONAL,
  ENTRY_TYPE_LABELS,
} from './viewConstants.js';
import {
  buildHeadwordLookupIndex,
  formatEntriesAsPreviewText,
  needsManualReview,
} from './batchImportHelpers.js';
import {
  renderBatchImportResultView,
  renderBatchImportReviewView,
} from './batchImportSubViews.js';

export function buildBatchImportModal(ctx, options = {}) {
  const { state, actions } = ctx;
  const isAdmin = state.user?.role === 'admin';
  const initialTarget = isAdmin
    ? (options?.defaultTarget === 'PERSONAL' ? 'PERSONAL' : 'GLOBAL_QUEUE')
    : 'PERSONAL';

  // Build 4-tier lookup indexes for existing concepts
  const personalLookupItems = [];
  const globalLookupItems = [];
  const stagedLookupItems = [];
  for (const c of state.allConcepts) {
    if (c?.active === false) continue;
    const { primaryEs } = extractConceptTexts(c);
    if (!primaryEs) continue;
    if (c.scope === 'personal') personalLookupItems.push({ es: primaryEs, concept: c });
    else globalLookupItems.push({ es: primaryEs, concept: c });
  }
  if (isAdmin && Array.isArray(state.adminDrafts)) {
    for (const d of state.adminDrafts) {
      if (d?.operation !== 'upsert' || !d.payload) continue;
      const { primaryEs } = extractConceptTexts(d.payload);
      if (primaryEs) stagedLookupItems.push({ es: primaryEs, concept: d.payload });
    }
  }
  const personalIndex = buildHeadwordLookupIndex(personalLookupItems);
  const globalIndex = buildHeadwordLookupIndex(globalLookupItems);
  const stagedIndex = buildHeadwordLookupIndex(stagedLookupItems);

  let viewMode = 'INPUT'; // 'INPUT' | 'REVIEW' | 'RESULT'
  let targetValue = initialTarget;
  let rawTextValue = '';
  let selectedEntryType = 'AUTO';
  let selectedDifficulty = 'MEDIUM';
  let selectedCategoryId = '';
  let selectedPolicy = 'MERGE';
  let uploadedFileMeta = null; // { name, parsedResult, serializedText }
  let reviewItems = []; // { id, entry, sourceText, translationText, noteText, approved, reason, confidence }
  let autoReadyEntries = [];
  let importResultSummary = null;
  let isSubmitting = false;

  const rootCard = el('div', { className: 'modal-card stack', style: { maxWidth: '720px' } });

  function getActiveParsedResult() {
    if (uploadedFileMeta && rawTextValue === uploadedFileMeta.serializedText) {
      return uploadedFileMeta.parsedResult;
    }
    return parseVocabularyText(rawTextValue);
  }

  async function executeFinalImport(finalEntries, progressHooks = {}) {
    isSubmitting = true;
    if (progressHooks.onStatus) progressHooks.onStatus(0, finalEntries.length);

    try {
      const result = await actions.batchImportWords({
        rawText: rawTextValue,
        entries: finalEntries,
        entryType: selectedEntryType,
        difficulty: selectedDifficulty,
        categoryId: selectedCategoryId || null,
        duplicatePolicy: selectedPolicy,
        target: targetValue,
        stayOpenForSummary: true,
        onProgress: (done, total) => {
          if (progressHooks.onStatus) progressHooks.onStatus(done, total);
        },
      });
      if (result && result.ok) {
        importResultSummary = result;
        viewMode = 'RESULT';
      }
    } finally {
      isSubmitting = false;
      if (rootCard.isConnected) renderModal();
    }
  }

  function renderInputView() {
    const isGlobal = targetValue === 'GLOBAL_QUEUE';
    let inlineCatOpen = false;
    let inlineCatBusy = false;

    const titleEl = el('h3', { style: { margin: 0 } },
      isGlobal ? 'ورود گروهی به صف انتظار انتشار عمومی 📋' : 'ورود گروهی کلمات شخصی 📋'
    );

    const fileInput = el('input', {
      type: 'file',
      accept: '.txt,.csv,.tsv,.json,.xlsx,text/plain,text/csv,text/tab-separated-values,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      style: { display: 'none' },
      onChange: async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
          const isXlsx = file.name.toLowerCase().endsWith('.xlsx');
          const data = isXlsx ? await file.arrayBuffer() : await file.text();
          const parsedRes = await readVocabularyFile(file.name, data);
          if ((!parsedRes.entries || parsedRes.entries.length === 0) && Array.isArray(parsedRes.warnings) && parsedRes.warnings.length > 0) {
            actions.showToast?.(parsedRes.warnings[0].message || 'کلمه‌ای در فایل یافت نشد.', 'error');
            return;
          }
          const serialized = formatEntriesAsPreviewText(parsedRes.entries);
          uploadedFileMeta = {
            name: file.name,
            parsedResult: parsedRes,
            serializedText: serialized,
          };
          rawTextValue = serialized;
          textarea.value = serialized;
          updatePreview();
          actions.showToast?.(`فایل «${file.name}» خوانده شد (${formatFaNumber(parsedRes.entries.length)} کلمه).`, 'success');
        } catch (err) {
          actions.showToast?.(err?.message || 'خطا در خواندن فایل انتخاب‌شده', 'error');
        }
      },
    });

    const textarea = el('textarea', {
      id: 'bi-lines',
      name: 'rawLines',
      className: 'textarea',
      style: { minHeight: '150px' },
      value: rawTextValue,
      placeholder:
        'el desempleo\nبیکاری\nعدم اشتغال یا نداشتن کار\n\naprovechar - بهره بردن، غنیمت شمردن\nlograr: دست یافتن، موفق شدن',
    });

    const catSelect = el('select', {
      id: 'bi-cat',
      name: 'categoryId',
      className: 'select',
      onChange: (e) => { selectedCategoryId = e.target.value; },
    },
      el('option', { value: '', selected: !selectedCategoryId }, 'بدون دسته‌بندی (یا از فایل)'),
      ...(isGlobal ? state.categories.filter((c) => c.scope !== 'personal') : state.categories).map((c) =>
        el('option', { value: c.id, selected: selectedCategoryId === c.id }, c.scope === 'personal' ? `${c.name} (شخصی)` : c.name)
      )
    );

    const inlineCatBox = el('div', { className: 'batch-inline-cat', style: { display: 'none' } });
    const inlineCatInput = el('input', {
      type: 'text',
      className: 'input',
      placeholder: 'نام دسته‌بندی شخصی جدید...',
    });
    const inlineCatSaveBtn = el('button', {
      type: 'button',
      className: 'btn btn-primary btn-sm',
      onClick: async () => {
        const name = String(inlineCatInput.value || '').trim();
        if (!name || inlineCatBusy) return;
        inlineCatBusy = true;
        inlineCatSaveBtn.disabled = true;
        try {
          const created = await actions.createPersonalCategoryInline(name);
          if (created?.id) {
            selectedCategoryId = created.id;
            inlineCatOpen = false;
            renderModal();
          }
        } finally {
          inlineCatBusy = false;
          inlineCatSaveBtn.disabled = false;
        }
      },
    }, 'ایجاد و انتخاب');

    inlineCatBox.appendChild(inlineCatInput);
    inlineCatBox.appendChild(inlineCatSaveBtn);

    const policyLabels = isGlobal ? DUPLICATE_POLICY_LABELS_GLOBAL : DUPLICATE_POLICY_LABELS_PERSONAL;
    const policySelect = el('select', {
      id: 'bi-policy',
      name: 'duplicatePolicy',
      className: 'select',
      onChange: (e) => { selectedPolicy = e.target.value; updatePreview(); },
    },
      ...Object.entries(policyLabels).map(([k, lbl]) =>
        el('option', { value: k, selected: selectedPolicy === k }, lbl)
      )
    );

    const typeSelect = el('select', {
      id: 'bi-type',
      name: 'entryType',
      className: 'select',
      onChange: (e) => { selectedEntryType = e.target.value; updatePreview(); },
    },
      el('option', { value: 'AUTO', selected: selectedEntryType === 'AUTO' }, 'تشخیص خودکار (مطابق اندروید)'),
      ...Object.entries(ENTRY_TYPE_LABELS).map(([k, lbl]) =>
        el('option', { value: k, selected: selectedEntryType === k }, lbl)
      )
    );

    const diffSelect = el('select', {
      id: 'bi-diff',
      name: 'difficulty',
      className: 'select',
      onChange: (e) => { selectedDifficulty = e.target.value; },
    },
      ...Object.entries(DIFF_LABELS).map(([k, lbl]) =>
        el('option', { value: k, selected: selectedDifficulty === k }, lbl)
      )
    );

    const previewContainer = el('div', { className: 'stack' });
    const progressWrap = el('div', { className: 'batch-progress-box', style: { display: 'none' } });
    const progressTextEl = el('div', { style: { fontSize: '0.84rem', fontWeight: 700, color: 'var(--primary)' } }, '');
    const progressFillEl = el('div', { className: 'progress-fill', style: { width: '0%' } });
    progressWrap.appendChild(progressTextEl);
    progressWrap.appendChild(el('div', { className: 'progress-track' }, progressFillEl));

    const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary' }, '');

    const updatePreview = () => {
      clear(previewContainer);
      const raw = String(rawTextValue || '').trim();
      if (!raw) {
        submitBtn.disabled = false;
        submitBtn.textContent = isGlobal ? 'ارسال به صف انتظار انتشار 📥' : 'بررسی و ثبت در کلمات شخصی 📥';
        return;
      }

      const parsed = getActiveParsedResult();
      const validEntries = parsed.entries.filter(
        (entry) => entry.sourceText && Array.isArray(entry.translations) && entry.translations.length > 0
      );
      const missingCount = parsed.entries.length - validEntries.length;
      const flaggedCount = parsed.entries.filter(needsManualReview).length;

      let stagedDupCount = 0;
      let personalDupCount = 0;
      let globalDupCount = 0;

      for (const entry of validEntries) {
        const sMatch = isGlobal ? stagedIndex.findMatch(entry.sourceText) : null;
        const pMatch = personalIndex.findMatch(entry.sourceText);
        const gMatch = globalIndex.findMatch(entry.sourceText);
        if (sMatch) stagedDupCount++;
        else if (!isGlobal && pMatch) personalDupCount++;
        if (gMatch && (!sMatch || !isGlobal)) globalDupCount++;
      }

      if (!isSubmitting) {
        if (flaggedCount > 0) {
          submitBtn.textContent = `بررسی ${formatFaNumber(flaggedCount)} مورد مشکوک و ادامه (${formatFaNumber(parsed.entries.length)} کلمه)`;
        } else {
          submitBtn.textContent = isGlobal
            ? `ارسال به صف انتظار انتشار (${formatFaNumber(validEntries.length)} واژه) 📥`
            : `ثبت در کلمات شخصی (${formatFaNumber(validEntries.length)} واژه) 📥`;
        }
      }

      const summaryBadges = [
        el('span', { className: validEntries.length > 0 ? 'badge badge-success' : 'badge badge-danger' },
          `${formatFaNumber(validEntries.length)} واژه آماده ثبت`
        ),
      ];
      if (flaggedCount > 0) {
        summaryBadges.push(
          el('span', { className: 'badge badge-warning' }, `${formatFaNumber(flaggedCount)} نیازمند بازبینی دستی`)
        );
      }
      if (missingCount > 0) {
        summaryBadges.push(
          el('span', { className: 'badge badge-danger' }, `${formatFaNumber(missingCount)} بدون ترجمه`)
        );
      }
      if (stagedDupCount > 0) {
        summaryBadges.push(
          el('span', { className: 'badge badge-warning' }, `${formatFaNumber(stagedDupCount)} در صف انتظار`)
        );
      }
      if (globalDupCount > 0) {
        summaryBadges.push(
          el('span', { className: isGlobal ? 'badge badge-warning' : 'badge badge-primary' }, `${formatFaNumber(globalDupCount)} موجود در کتابخانهٔ عمومی`)
        );
      }
      if (personalDupCount > 0 && !isGlobal) {
        summaryBadges.push(
          el('span', { className: 'badge badge-warning' }, `${formatFaNumber(personalDupCount)} موجود در شخصی`)
        );
      }
      if (parsed.warnings.length > 0) {
        summaryBadges.push(
          el('span', { className: 'badge badge-warning' }, `${formatFaNumber(parsed.warnings.length)} هشدار`)
        );
      }

      previewContainer.appendChild(
        el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '6px' } }, ...summaryBadges)
      );

      if (parsed.warnings.length > 0) {
        const shownWarnings = parsed.warnings.slice(0, 8);
        previewContainer.appendChild(
          el('div', { className: 'alert-warning stack', style: { gap: '4px', fontSize: '0.8rem' } },
            el('strong', {}, 'هشدارهای تحلیل متن/فایل:'),
            ...shownWarnings.map((w) =>
              el('div', {}, `سطر ${formatFaNumber(w.lineNumber || 0)}: ${w.message}`)
            ),
            parsed.warnings.length > shownWarnings.length
              ? el('div', { className: 'muted' }, `و ${formatFaNumber(parsed.warnings.length - shownWarnings.length)} هشدار دیگر...`)
              : null
          )
        );
      }

      if (parsed.entries.length > 0) {
        const shownEntries = parsed.entries.slice(0, 40);
        previewContainer.appendChild(
          el('div', {
            className: 'stack',
            style: { maxHeight: '210px', overflowY: 'auto', gap: '8px', padding: '2px' },
          },
            ...shownEntries.map((entry) => {
              const sMatch = isGlobal ? stagedIndex.findMatch(entry.sourceText) : null;
              const pMatch = !isGlobal ? personalIndex.findMatch(entry.sourceText) : null;
              const gMatch = globalIndex.findMatch(entry.sourceText);
              const resolvedType = selectedEntryType === 'AUTO' ? (entry.entryType || 'WORD') : selectedEntryType;
              const hasTranslations = Array.isArray(entry.translations) && entry.translations.length > 0;
              const flagged = needsManualReview(entry);

              return el('div', { className: 'stat-tile stack', style: { gap: '4px', textAlign: 'right' } },
                el('div', { className: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
                  el('span', { className: 'es-text', style: { fontWeight: 700 } }, entry.sourceText),
                  el('div', { className: 'row', style: { gap: '4px', flexWrap: 'wrap' } },
                    el('span', { className: 'badge badge-primary' }, resolvedType),
                    flagged ? el('span', { className: 'badge badge-warning' }, 'نیازمند بازبینی') : null,
                    !hasTranslations ? el('span', { className: 'badge badge-danger' }, 'بدون ترجمه') : null,
                    sMatch ? el('span', { className: 'badge badge-warning' }, 'در صف انتظار') : null,
                    gMatch ? el('span', { className: isGlobal ? 'badge badge-warning' : 'badge badge-primary' }, 'موجود در عمومی') : null,
                    pMatch ? el('span', { className: 'badge badge-warning' }, 'موجود در شخصی') : null,
                    ...(entry.categoryNames || []).map((cn) => el('span', { className: 'badge' }, cn))
                  )
                ),
                hasTranslations
                  ? el('div', { style: { fontSize: '0.84rem', lineHeight: 1.6 } }, entry.translations.join('  •  '))
                  : el('div', { className: 'muted', style: { fontSize: '0.8rem' } }, 'ترجمه فارسی ندارد و در گام بعد می‌توانید اضافه کنید.'),
                entry.note
                  ? el('div', { className: 'muted', style: { fontSize: '0.78rem' } }, `یادداشت: ${entry.note}`)
                  : null
              );
            }),
            parsed.entries.length > shownEntries.length
              ? el('div', { className: 'muted', style: { fontSize: '0.8rem', textAlign: 'center' } },
                  `نمایش ${formatFaNumber(shownEntries.length)} مورد اول از ${formatFaNumber(parsed.entries.length)} کلمه شناسایی‌شده`
                )
              : null
          )
        );
      }
    };

    let previewTimer = null;
    textarea.addEventListener('input', () => {
      rawTextValue = textarea.value;
      if (previewTimer) clearTimeout(previewTimer);
      previewTimer = setTimeout(() => {
        previewTimer = null;
        updatePreview();
      }, 180);
    });

    updatePreview();

    const form = el('form', {
      className: 'stack',
      onSubmit: async (e) => {
        e.preventDefault();
        if (isSubmitting) return;
        rawTextValue = textarea.value;
        if (!String(rawTextValue || '').trim()) return;

        const parsed = getActiveParsedResult();
        if (parsed.entries.length === 0) {
          actions.showToast?.('هیچ کلمه‌ای برای ثبت یافت نشد.', 'error');
          return;
        }

        const flagged = [];
        const cleanAuto = [];
        parsed.entries.forEach((entry, idx) => {
          if (needsManualReview(entry)) {
            flagged.push({
              id: `rev_${idx}`,
              entry,
              sourceText: entry.possibleCorrection || entry.sourceText || '',
              translationText: (entry.translations || []).join('، '),
              noteText: entry.note || '',
              approved: Array.isArray(entry.translations) && entry.translations.length > 0,
              reason: !entry.translations?.length
                ? 'بدون ترجمه فارسی — لطفاً ترجمه را وارد کنید یا رد نمایید.'
                : 'ساختار یا املای کلمه نیازمند اطمینان شماست.',
              confidence: Number(entry.confidence ?? 0.7),
            });
          } else {
            cleanAuto.push(entry);
          }
        });

        if (flagged.length > 0) {
          reviewItems = flagged;
          autoReadyEntries = cleanAuto;
          viewMode = 'REVIEW';
          renderModal();
          return;
        }

        const validEntries = cleanAuto.filter(
          (entry) => entry.sourceText && Array.isArray(entry.translations) && entry.translations.length > 0
        );
        if (validEntries.length === 0) {
          actions.showToast?.('هیچ واژه معتبری همراه با ترجمه فارسی شناسایی نشد.', 'error');
          return;
        }

        progressWrap.style.display = 'flex';
        submitBtn.disabled = true;
        await executeFinalImport(validEntries, {
          onStatus: (done, total) => {
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            progressTextEl.textContent = targetValue === 'GLOBAL_QUEUE'
              ? `در حال ارسال به صف انتظار انتشار (${formatFaNumber(done)} از ${formatFaNumber(total)})...`
              : `در حال ثبت در کتابخانه شخصی (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
            progressFillEl.style.width = `${pct}%`;
          },
        });
      },
    },
      el('div', { className: 'row-between' },
        titleEl,
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
      ),
      el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem', lineHeight: 1.65 } },
        isGlobal
          ? 'کلمات واردشده با قواعد پارسر اندروید و موتور اعتبارسنجی تحلیل شده و در «صف انتظار انتشار نسخه جدید کتابخانهٔ عمومی» ثبت می‌شوند.'
          : 'پشتیبانی کامل از ورود متنی (چندخطی یا تک‌خطی) و فایل‌های TXT / CSV / TSV / JSON / XLSX (مشابه نسخه اندروید).'
      ),
      isAdmin
        ? el('div', { className: 'field', style: { marginBottom: 0 } },
            el('label', { for: 'bi-target' }, 'محل افزودن کلمات'),
            el('select', {
              id: 'bi-target',
              name: 'target',
              className: 'select',
              onChange: (e) => {
                targetValue = e.target.value;
                renderModal();
              },
            },
              el('option', { value: 'GLOBAL_QUEUE', selected: targetValue === 'GLOBAL_QUEUE' }, 'صف انتظار انتشار کتابخانهٔ عمومی (پیش‌فرض مدیر)'),
              el('option', { value: 'PERSONAL', selected: targetValue === 'PERSONAL' }, 'کلمات شخصی من')
            )
          )
        : null,
      el('div', { className: 'batch-file-bar' },
        fileInput,
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => fileInput.click(),
        }, svgIcon('upload', 16), 'انتخاب فایل (TXT / CSV / TSV / JSON / XLSX)'),
        uploadedFileMeta
          ? el('div', { className: 'row', style: { gap: '6px' } },
              el('span', { className: 'badge badge-primary' }, uploadedFileMeta.name),
              el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                onClick: () => {
                  uploadedFileMeta = null;
                  rawTextValue = '';
                  textarea.value = '';
                  renderModal();
                },
              }, 'پاک کردن')
            )
          : el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'یا متن فهرست را در کادر زیر بچسبانید:')
      ),
      el('div', { className: 'field', style: { marginBottom: 0 } },
        el('label', { for: 'bi-lines' }, 'فهرست کلمات *'),
        textarea
      ),
      el('div', { className: 'grid-2' },
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'bi-type' }, 'نوع کلمه'),
          typeSelect
        ),
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'bi-diff' }, 'دشواری پیش‌فرض'),
          diffSelect
        )
      ),
      el('div', { className: 'grid-2' },
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('div', { className: 'row-between' },
            el('label', { for: 'bi-cat' }, 'دسته‌بندی'),
            !isGlobal
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-ghost btn-sm',
                  style: { minHeight: '26px', padding: '2px 8px', fontSize: '0.76rem' },
                  onClick: () => {
                    inlineCatOpen = !inlineCatOpen;
                    inlineCatBox.style.display = inlineCatOpen ? 'flex' : 'none';
                    if (inlineCatOpen) inlineCatInput.focus();
                  },
                }, '+ دسته جدید')
              : null
          ),
          catSelect,
          inlineCatBox
        ),
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'bi-policy' }, 'رفتار با کلمات تکراری'),
          policySelect
        )
      ),
      previewContainer,
      progressWrap,
      el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
        submitBtn,
        el('button', { type: 'button', className: 'btn btn-secondary', onClick: updatePreview }, 'پیش‌نمایش استخراج 👁'),
        el('button', { type: 'button', className: 'btn btn-ghost', onClick: () => actions.closeModal() }, 'انصراف')
      )
    );

    rootCard.appendChild(form);
  }

  function renderModal() {
    clear(rootCard);
    if (viewMode === 'REVIEW') {
      renderBatchImportReviewView({
        rootCard,
        actions,
        reviewItems,
        autoReadyEntries,
        isSubmitting,
        renderModal,
        onBackToInput: () => { viewMode = 'INPUT'; renderModal(); },
        executeFinalImport,
      });
    } else if (viewMode === 'RESULT') {
      renderBatchImportResultView({
        rootCard,
        actions,
        importResultSummary,
        onResetForNewBatch: () => {
          uploadedFileMeta = null;
          rawTextValue = '';
          reviewItems = [];
          autoReadyEntries = [];
          importResultSummary = null;
          viewMode = 'INPUT';
          renderModal();
        },
      });
    } else {
      renderInputView();
    }
  }

  renderModal();
  return rootCard;
}
