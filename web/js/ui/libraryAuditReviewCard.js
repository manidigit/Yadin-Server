/**
 * DOM builders for deterministic preview items and manual review cards
 * inside the Smart Library Audit & Merge Modal.
 */

import { clear, el, formatFaNumber } from '../core/dom.js';
import { extractSecondTextToNote } from '../domain/fieldValidation.js';
import { normalizePersianDisplay } from '../domain/unifiedLibraryAudit.js';

export function renderAuditPreviewItemsInto(listNode, { report, previewTab, isReverse }) {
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

export function createAuditReviewCardHandle(item, {
  isReverse,
  getIsApplying,
  getShowPendingOnly,
  syncLiveCounters,
}) {
  const isDup = item.kind === 'SUSPICIOUS_DUPLICATE';

  const decisionBadge = el('span', { className: 'badge badge-warning' }, '');

  const wordInput = el('input', {
    type: 'text',
    className: isReverse ? 'input' : 'input es-text',
    dir: isReverse ? 'rtl' : 'ltr',
    style: { padding: '7px 10px', fontSize: '0.86rem' },
    value: item.suggestedWord || '',
    disabled: getIsApplying(),
    placeholder: isReverse ? 'کلمه فارسی نهایی' : 'کلمه اسپانیایی نهایی',
    onInput: (e) => { item.suggestedWord = e.target.value; },
  });

  const transInput = el('input', {
    type: 'text',
    className: isReverse ? 'input es-text' : 'input',
    dir: isReverse ? 'ltr' : 'rtl',
    style: { padding: '7px 10px', fontSize: '0.86rem' },
    value: item.suggestedTranslation || '',
    disabled: getIsApplying(),
    placeholder: isReverse ? 'معادل‌های اسپانیایی' : 'ترجمه‌های فارسی (با ویرگول جدا کنید)',
    onInput: (e) => { item.suggestedTranslation = e.target.value; },
  });

  const noteInput = el('input', {
    type: 'text',
    className: 'input',
    dir: 'rtl',
    style: { padding: '7px 10px', fontSize: '0.82rem' },
    value: item.suggestedNote || '',
    disabled: getIsApplying(),
    placeholder: 'یادداشت (اختیاری)',
    onInput: (e) => { item.suggestedNote = e.target.value; },
  });

  const inlineHint = el('div', {
    style: { display: 'none', fontSize: '0.76rem', color: 'var(--danger)', fontWeight: 600 },
  }, '');

  const primaryActionBtn = el('button', {
    type: 'button',
    className: 'btn btn-sm btn-secondary',
    disabled: getIsApplying(),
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
        disabled: getIsApplying(),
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
    disabled: getIsApplying(),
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
    disabled: getIsApplying(),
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
    disabled: getIsApplying(),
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
    const busy = getIsApplying();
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
      removeFaBtn.disabled = busy;
    }
    dismissBtn.className = `btn btn-sm ${dec === 'KEEP_ORIGINAL_DISMISS' ? 'btn-danger' : 'btn-ghost'}`;
    resetBtn.style.display = dec !== 'PENDING' ? 'inline-flex' : 'none';

    wordInput.disabled = busy;
    transInput.disabled = busy;
    noteInput.disabled = busy;
    primaryActionBtn.disabled = busy;
    moveToNoteBtn.disabled = busy;
    dismissBtn.disabled = busy;
    resetBtn.disabled = busy;
  }

  function syncVisibility() {
    cardNode.style.display = (getShowPendingOnly() && item.userDecision !== 'PENDING') ? 'none' : 'flex';
  }

  updateCardState();
  syncVisibility();

  return { cardNode, updateCardState, syncVisibility };
}
