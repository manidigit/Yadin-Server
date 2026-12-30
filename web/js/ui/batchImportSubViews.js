/**
 * Manual review and post-import summary sub-views for the batch import modal.
 * Extracted from web/js/ui/batchImportModal.js for modular reuse.
 */

import { el, formatFaNumber } from '../core/dom.js';
import { extractSecondTextToNote } from '../domain/fieldValidation.js';
import { DIFF_LABELS } from './viewConstants.js';

export function renderBatchImportReviewView({
  rootCard,
  actions,
  reviewItems,
  autoReadyEntries,
  isSubmitting,
  renderModal,
  onBackToInput,
  executeFinalImport,
}) {
  const progressWrap = el('div', { className: 'batch-progress-box', style: { display: 'none' } });
  const progressTextEl = el('div', { style: { fontSize: '0.84rem', fontWeight: 700, color: 'var(--primary)' } }, '');
  const progressFillEl = el('div', { className: 'progress-fill', style: { width: '0%' } });
  progressWrap.appendChild(progressTextEl);
  progressWrap.appendChild(el('div', { className: 'progress-track' }, progressFillEl));

  const confirmBtn = el('button', { type: 'button', className: 'btn btn-primary' }, '');

  function syncConfirmLabel() {
    const approvedFlagged = reviewItems.filter((it) => it.approved && String(it.translationText || '').trim()).length;
    const totalFinal = autoReadyEntries.length + approvedFlagged;
    confirmBtn.disabled = isSubmitting || totalFinal === 0;
    confirmBtn.textContent = isSubmitting
      ? 'در حال ثبت نهایی...'
      : `تأیید و ثبت نهایی (${formatFaNumber(totalFinal)} واژه)`;
  }

  const cardsWrap = el('div', { className: 'stack', style: { maxHeight: '360px', overflowY: 'auto', gap: '10px' } },
    ...reviewItems.map((it) => {
      const confPct = Math.round(Number(it.confidence || 0.7) * 100);
      const card = el('div', { className: `batch-review-card ${it.approved ? 'is-approved' : 'is-skipped'}` });

      const wordInput = el('input', {
        type: 'text',
        className: 'input es-text',
        dir: 'ltr',
        value: it.sourceText,
        onInput: (e) => { it.sourceText = e.target.value; },
      });
      const transInput = el('input', {
        type: 'text',
        className: 'input',
        dir: 'rtl',
        value: it.translationText,
        placeholder: 'ترجمه‌های فارسی (با ویرگول جدا کنید)...',
        onInput: (e) => {
          it.translationText = e.target.value;
          if (String(it.translationText || '').trim()) it.approved = true;
          syncConfirmLabel();
        },
      });
      const noteInput = el('input', {
        type: 'text',
        className: 'input',
        dir: 'rtl',
        value: it.noteText,
        placeholder: 'یادداشت (اختیاری)...',
        onInput: (e) => { it.noteText = e.target.value; },
      });

      const approveBtn = el('button', {
        type: 'button',
        className: `btn btn-sm ${it.approved ? 'btn-primary' : 'btn-secondary'}`,
        onClick: () => {
          if (!String(transInput.value || '').trim()) {
            transInput.focus();
            actions.showToast?.('برای تأیید، حداقل یک ترجمه فارسی وارد کنید.', 'error');
            return;
          }
          it.approved = true;
          renderModal();
        },
      }, 'تأیید برای ثبت ✓');

      const skipBtn = el('button', {
        type: 'button',
        className: `btn btn-sm ${!it.approved ? 'btn-danger' : 'btn-ghost'}`,
        onClick: () => {
          it.approved = false;
          renderModal();
        },
      }, 'رد کردن');

      const moveToNoteBtn = el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: () => {
          const res = extractSecondTextToNote({
            word: wordInput.value,
            translation: transInput.value,
            note: noteInput.value,
            originalWord: it.entry?.sourceText || '',
          });
          it.sourceText = res.newWord;
          it.translationText = res.newTranslation;
          it.noteText = res.newNote;
          wordInput.value = res.newWord;
          transInput.value = res.newTranslation;
          noteInput.value = res.newNote;
          syncConfirmLabel();
        },
      }, 'انتقال متن دوم به یادداشت');

      card.appendChild(
        el('div', { className: 'row-between', style: { gap: '6px', flexWrap: 'wrap' } },
          el('div', { className: 'row', style: { gap: '6px' } },
            el('span', { className: 'badge badge-warning' }, `اطمینان ${formatFaNumber(confPct)}٪`),
            el('span', { className: `badge ${it.approved ? 'badge-success' : 'badge-muted'}` }, it.approved ? 'تأیید‌شده' : 'ردشده')
          ),
          el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, it.reason)
        )
      );
      card.appendChild(
        el('div', { className: 'grid-2', style: { gap: '8px' } },
          el('div', {}, el('span', { className: 'audit-field-label' }, 'واژه اسپانیایی'), wordInput),
          el('div', {}, el('span', { className: 'audit-field-label' }, 'ترجمه‌های فارسی'), transInput)
        )
      );
      card.appendChild(
        el('div', {}, el('span', { className: 'audit-field-label' }, 'یادداشت'), noteInput)
      );
      card.appendChild(
        el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
          approveBtn,
          moveToNoteBtn,
          skipBtn
        )
      );
      return card;
    })
  );

  syncConfirmLabel();
  confirmBtn.addEventListener('click', async () => {
    if (isSubmitting) return;
    const reviewedEntries = reviewItems
      .filter((it) => it.approved && String(it.sourceText || '').trim() && String(it.translationText || '').trim())
      .map((it) => {
        const transList = String(it.translationText || '')
          .split(/[،,;؛\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          ...it.entry,
          sourceText: String(it.sourceText || '').trim(),
          translations: transList,
          note: String(it.noteText || '').trim() || null,
        };
      });
    const finalEntries = [...autoReadyEntries, ...reviewedEntries].filter(
      (e) => e.sourceText && Array.isArray(e.translations) && e.translations.length > 0
    );
    if (finalEntries.length === 0) return;

    progressWrap.style.display = 'flex';
    await executeFinalImport(finalEntries, {
      onStatus: (done, total) => {
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        progressTextEl.textContent = `در حال ثبت نهایی (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
        progressFillEl.style.width = `${pct}%`;
      },
    });
  });

  rootCard.appendChild(
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, 'بازبینی دستی موارد نیازمند بررسی 🔍'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: onBackToInput }, 'بازگشت به متن')
    )
  );
  rootCard.appendChild(
    el('div', { className: 'alert-warning' },
      `${formatFaNumber(autoReadyEntries.length)} واژه سالم آماده ثبت خودکار هستند و ${formatFaNumber(reviewItems.length)} مورد زیر پیش از ثبت نیاز به بررسی یا تکمیل شما دارند.`
    )
  );
  rootCard.appendChild(cardsWrap);
  rootCard.appendChild(progressWrap);
  rootCard.appendChild(
    el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
      confirmBtn,
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: onBackToInput }, 'ویرایش متن'),
      el('button', { type: 'button', className: 'btn btn-ghost', onClick: () => actions.closeModal() }, 'انصراف')
    )
  );
}

export function renderBatchImportResultView({ rootCard, actions, importResultSummary, onResetForNewBatch }) {
  const res = importResultSummary || {};
  rootCard.appendChild(
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, 'نتیجه ورود گروهی کلمات ✅'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
    )
  );
  rootCard.appendChild(
    el('div', { className: 'batch-summary-grid' },
      el('div', { className: 'stat-tile' },
        el('div', { className: 'stat-value', style: { color: 'var(--success)' } }, formatFaNumber(res.added || 0)),
        el('div', { className: 'stat-label' }, 'واژه جدید افزوده‌شده')
      ),
      el('div', { className: 'stat-tile' },
        el('div', { className: 'stat-value', style: { color: 'var(--primary)' } }, formatFaNumber(res.updated || 0)),
        el('div', { className: 'stat-label' }, 'ادغام یا جایگزینی')
      ),
      el('div', { className: 'stat-tile' },
        el('div', { className: 'stat-value', style: { color: 'var(--text-muted)' } }, formatFaNumber(res.skipped || 0)),
        el('div', { className: 'stat-label' }, 'مورد ردشده')
      )
    )
  );
  rootCard.appendChild(
    el('div', { className: 'surface-card stack', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)', gap: '4px', fontSize: '0.84rem' } },
      el('div', {}, `دسته‌بندی مقصد: ${res.categoryName || 'بدون دسته‌بندی'}`),
      el('div', {}, `دشواری پیش‌فرض: ${DIFF_LABELS[res.difficulty] || res.difficulty || 'متوسط'}`),
      (res.createdCategories?.length > 0)
        ? el('div', { style: { color: 'var(--primary)', fontWeight: 600 } },
            `دسته‌های شخصی خودکار ساخته‌شده: ${res.createdCategories.join('، ')}`
          )
        : null
    )
  );
  rootCard.appendChild(
    el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        onClick: () => { actions.closeModal(); actions.rerender(); },
      }, 'تأیید و مشاهده در کتابخانه'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: onResetForNewBatch,
      }, 'ورود بسته جدید')
    )
  );
}
