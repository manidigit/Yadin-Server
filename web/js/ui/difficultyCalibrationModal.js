/**
 * Interactive Admin Modal for auditing & staging D62-D69 / D95 difficulty calibration.
 * Extracted from web/js/ui/globalWordModals.js for modular reuse.
 */

import { clear, el, formatFaNumber } from '../core/dom.js';
import { analyzeGlobalDifficultyCalibration } from '../domain/vocabularyDifficultyAudit.js';
import { extractConceptTexts } from '../core/reviewEngine.js';
import { DIFF_BADGE, DIFF_LABELS } from './viewConstants.js';

export function buildDifficultyCalibrationModal(ctx) {
  const { state, actions } = ctx;
  const audit = analyzeGlobalDifficultyCalibration(
    state.allConcepts,
    state.adminDrafts,
    extractConceptTexts
  );

  if (audit.totalCount === 0) {
    return el('div', { className: 'modal-card stack' },
      el('div', { className: 'row-between' },
        el('h3', { style: { margin: 0 } }, 'کالیبراسیون هوشمند سطح سختی کلمات'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
      ),
      el('div', { className: 'stat-tile', style: { padding: '18px', textAlign: 'center', color: 'var(--success)', fontWeight: 700 } },
        'همه کلمات عمومی موجود (و تغییرات در صف انتشار) مطابق معیارهای D62–D69 و D95 کاملاً کالیبره هستند.'
      ),
      el('button', { type: 'button', className: 'btn btn-primary', onClick: () => actions.closeModal() }, 'تأیید و بستن')
    );
  }

  const transitionLabels = {
    ALL: 'همه تغییرات',
    'EASY->MEDIUM': 'آسان ← متوسط',
    'EASY->HARD': 'آسان ← سخت',
    'EASY->VERY_HARD': 'آسان ← خیلی سخت',
    'MEDIUM->HARD': 'متوسط ← سخت',
    'MEDIUM->VERY_HARD': 'متوسط ← خیلی سخت',
  };

  const selectedIds = new Set(audit.items.map((it) => it.conceptId));
  let activeFilter = 'ALL';
  let searchQuery = '';
  let isSubmitting = false;

  const listWrap = el('div', {
    className: 'stack',
    style: { gap: '6px', maxHeight: '300px', overflowY: 'auto', paddingLeft: '4px' },
  });
  const filterRow = el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '6px' } });
  const counterBadge = el('span', { className: 'badge badge-primary' }, '');
  const toggleAllBtn = el('button', { type: 'button', className: 'btn btn-secondary btn-sm' }, '');
  const progressBox = el('div', {
    className: 'stat-tile',
    style: { display: 'none', color: 'var(--primary)', fontWeight: 700, fontSize: '0.84rem' },
  }, '');
  const submitBtn = el('button', { type: 'button', className: 'btn btn-primary' }, '');

  function getFilteredItems() {
    const q = searchQuery.trim().toLowerCase();
    return audit.items.filter((it) => {
      if (activeFilter !== 'ALL' && it.transitionKey !== activeFilter) return false;
      if (!q) return true;
      return it.primaryEs.toLowerCase().includes(q)
        || it.summaryFa.toLowerCase().includes(q)
        || it.reasonFa.toLowerCase().includes(q);
    });
  }

  function updateSummaryControls() {
    const filtered = getFilteredItems();
    const allFilteredSelected = filtered.length > 0 && filtered.every((it) => selectedIds.has(it.conceptId));
    counterBadge.textContent = `${formatFaNumber(selectedIds.size)} از ${formatFaNumber(audit.totalCount)} واژه انتخاب شده`;
    toggleAllBtn.textContent = allFilteredSelected ? 'لغو انتخاب موارد فیلترشده' : 'انتخاب همه موارد فیلترشده';
    toggleAllBtn.disabled = isSubmitting || filtered.length === 0;
    submitBtn.disabled = isSubmitting || selectedIds.size === 0;
    submitBtn.textContent = isSubmitting
      ? 'در حال ارسال به صف انتشار...'
      : `ارسال ${formatFaNumber(selectedIds.size)} واژه به صف انتشار سرور`;
  }

  function renderFilterChips() {
    clear(filterRow);
    const keys = ['ALL', 'EASY->MEDIUM', 'EASY->HARD', 'EASY->VERY_HARD', 'MEDIUM->HARD', 'MEDIUM->VERY_HARD'];
    for (const key of keys) {
      const count = key === 'ALL' ? audit.totalCount : (audit.countsByTransition[key] || 0);
      if (key !== 'ALL' && count === 0) continue;
      const active = activeFilter === key;
      filterRow.appendChild(
        el('button', {
          type: 'button',
          className: `btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`,
          disabled: isSubmitting,
          onClick: () => {
            activeFilter = key;
            renderFilterChips();
            renderList(false);
          },
        }, `${transitionLabels[key]} (${formatFaNumber(count)})`)
      );
    }
  }

  function renderList(preserveScroll = true) {
    const prevTop = preserveScroll ? listWrap.scrollTop : 0;
    clear(listWrap);
    const filtered = getFilteredItems();
    if (filtered.length === 0) {
      listWrap.appendChild(
        el('div', { className: 'empty-state', style: { padding: '16px' } }, 'واژه‌ای مطابق فیلتر فعلی یافت نشد.')
      );
      updateSummaryControls();
      return;
    }

    const preview = filtered.slice(0, 150);
    for (const it of preview) {
      const checkbox = el('input', {
        type: 'checkbox',
        checked: selectedIds.has(it.conceptId),
        disabled: isSubmitting,
        style: { width: '18px', height: '18px', accentColor: 'var(--primary)', flexShrink: 0 },
        onChange: (e) => {
          if (e.target.checked) selectedIds.add(it.conceptId);
          else selectedIds.delete(it.conceptId);
          updateSummaryControls();
        },
      });

      listWrap.appendChild(
        el('label', {
          className: 'stat-tile row-between',
          style: { padding: '8px 10px', gap: '10px', cursor: 'pointer', textAlign: 'right' },
        },
          el('div', { className: 'row', style: { gap: '10px', minWidth: 0, flex: 1 } },
            checkbox,
            el('div', { style: { minWidth: 0, flex: 1 } },
              el('div', { className: 'es-text', style: { fontWeight: 700, fontSize: '0.9rem' } }, it.primaryEs || '—'),
              el('div', { className: 'muted', style: { fontSize: '0.78rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } },
                it.summaryFa || '—'
              ),
              el('div', { className: 'muted', style: { fontSize: '0.74rem', marginTop: '2px' } }, it.reasonFa)
            )
          ),
          el('div', { className: 'row', style: { gap: '4px', flexShrink: 0 } },
            el('span', { className: `badge ${DIFF_BADGE[it.fromDifficulty] || ''}` }, DIFF_LABELS[it.fromDifficulty] || it.fromDifficulty),
            el('span', { style: { fontSize: '0.78rem' } }, '←'),
            el('span', { className: `badge ${DIFF_BADGE[it.toDifficulty] || ''}` }, DIFF_LABELS[it.toDifficulty] || it.toDifficulty)
          )
        )
      );
    }

    if (filtered.length > preview.length) {
      listWrap.appendChild(
        el('div', { className: 'muted', style: { fontSize: '0.78rem', textAlign: 'center', padding: '6px' } },
          `نمایش ${formatFaNumber(preview.length)} مورد اول از ${formatFaNumber(filtered.length)} مورد فیلترشده (همه موارد انتخاب‌شده ارسال می‌شوند).`
        )
      );
    }

    listWrap.scrollTop = prevTop;
    updateSummaryControls();
  }

  toggleAllBtn.addEventListener('click', () => {
    const filtered = getFilteredItems();
    const allSelected = filtered.length > 0 && filtered.every((it) => selectedIds.has(it.conceptId));
    for (const it of filtered) {
      if (allSelected) selectedIds.delete(it.conceptId);
      else selectedIds.add(it.conceptId);
    }
    renderList(true);
  });

  submitBtn.addEventListener('click', async () => {
    if (isSubmitting || selectedIds.size === 0) return;
    isSubmitting = true;
    progressBox.style.display = 'block';
    progressBox.textContent = 'در حال آماده‌سازی بسته کالیبراسیون...';
    renderFilterChips();
    renderList(true);

    const chosen = audit.items.filter((it) => selectedIds.has(it.conceptId));
    try {
      await actions.stageDifficultyCalibrationBatch({
        items: chosen,
        onProgress: (done, total) => {
          progressBox.textContent = `در حال ثبت دسته‌ای در صف سرور (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
        },
      });
    } finally {
      isSubmitting = false;
      renderFilterChips();
      updateSummaryControls();
    }
  });

  renderFilterChips();
  renderList(false);

  return el('div', { className: 'modal-card stack', style: { maxWidth: '720px' } },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, 'کالیبراسیون هوشمند سطح سختی کلمات'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        disabled: isSubmitting,
        onClick: () => actions.closeModal(),
      }, 'بستن')
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.85rem' } },
      'کلمات جدید و کالیبره‌نشده بر اساس قوانین رسمی یادین (D62–D69 و D95: جملات بلند بالای ۵ واژه، اصطلاحات فنی آیین‌نامه DGT، شبه‌دوست‌ها، جفت‌های کمینه، صرف فعل و اصطلاحات C1/C2) سطح‌بندی شده‌اند. هیچ واژه «سخت» یا «خیلی سخت»ی تنزل سطح داده نمی‌شود و سابقه کارت‌های تمرین‌شده کاربران حفظ خواهد شد.'
    ),
    filterRow,
    el('div', { className: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
      el('input', {
        type: 'search',
        className: 'input',
        style: { flex: '1 1 200px' },
        placeholder: 'جستجو بر اساس واژه اسپانیایی، فارسی یا علت...',
        onInput: (e) => {
          searchQuery = e.target.value || '';
          renderList(false);
        },
      }),
      el('div', { className: 'row', style: { gap: '8px' } },
        counterBadge,
        toggleAllBtn
      )
    ),
    listWrap,
    progressBox,
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      submitBtn,
      el('button', {
        type: 'button',
        className: 'btn btn-ghost',
        disabled: isSubmitting,
        onClick: () => actions.closeModal(),
      }, 'انصراف')
    )
  );
}
