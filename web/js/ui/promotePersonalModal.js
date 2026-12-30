/**
 * Admin-only modal for selectively promoting Personal Library words into the
 * server-side Pending Global Release Queue (admin_vocabulary_drafts).
 * Extracted from web/js/ui/globalWordModals.js for modular reuse.
 */

import { clear, el, formatFaNumber } from '../core/dom.js';
import { canonicalKey } from '../domain/vocabularyParser.js';
import { extractConceptTexts } from '../core/reviewEngine.js';

export function buildPromotePersonalToGlobalModal(ctx) {
  const { state, actions } = ctx;
  const personalConcepts = state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false);
  const globalCategories = state.categories.filter((c) => c.scope !== 'personal');

  // Lookup sets for displaying whether each personal word already exists globally or in staged drafts
  const globalKeys = new Set();
  for (const c of state.allConcepts) {
    if (c && c.scope !== 'personal' && c.active !== false) {
      const k = canonicalKey(extractConceptTexts(c).primaryEs);
      if (k) globalKeys.add(k);
    }
  }
  const stagedKeys = new Set();
  for (const d of (state.adminDrafts || [])) {
    if (d?.operation === 'upsert' && d.payload) {
      const k = canonicalKey(extractConceptTexts(d.payload).primaryEs);
      if (k) stagedKeys.add(k);
    }
  }

  if (personalConcepts.length === 0) {
    return el('div', { className: 'modal-card stack' },
      el('div', { className: 'row-between' },
        el('h3', { style: { margin: 0 } }, 'انتقال کتابخانه شخصی به صف انتشار عمومی'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
      ),
      el('div', { className: 'empty-state', style: { padding: '24px 14px' } },
        'در حال حاضر هیچ واژه فعالی در کتابخانه شخصی شما وجود ندارد.'
      ),
      el('button', { type: 'button', className: 'btn btn-primary', onClick: () => actions.closeModal() }, 'متوجه شدم')
    );
  }

  // All personal words pre-selected by default so admin can promote the whole personal library in one click
  const selectedIds = new Set(personalConcepts.map((c) => c.id));
  let searchQuery = '';
  let fallbackCategoryId = '';
  let duplicatePolicy = 'MERGE';
  let deletePersonalAfter = false;
  let isSubmitting = false;

  const listWrap = el('div', {
    className: 'stack',
    style: { gap: '6px', maxHeight: '250px', overflowY: 'auto', paddingLeft: '4px' },
  });
  const counterBadge = el('span', { className: 'badge badge-primary' }, '');
  const toggleAllBtn = el('button', { type: 'button', className: 'btn btn-secondary btn-sm' }, '');
  const progressBox = el('div', {
    className: 'stat-tile',
    style: { display: 'none', color: 'var(--primary)', fontWeight: 700, fontSize: '0.84rem' },
  }, '');
  const submitBtn = el('button', { type: 'button', className: 'btn btn-primary' }, '');

  function getFilteredConcepts() {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return personalConcepts;
    return personalConcepts.filter((c) => {
      const { primaryEs, allFaTexts } = extractConceptTexts(c);
      return primaryEs.toLowerCase().includes(q)
        || allFaTexts.some((t) => t.toLowerCase().includes(q));
    });
  }

  function updateSummaryControls() {
    const filtered = getFilteredConcepts();
    const allFilteredSelected = filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));
    counterBadge.textContent = `${formatFaNumber(selectedIds.size)} از ${formatFaNumber(personalConcepts.length)} واژه انتخاب شده`;
    toggleAllBtn.textContent = allFilteredSelected ? 'لغو انتخاب همه' : 'انتخاب همه';
    toggleAllBtn.disabled = isSubmitting || filtered.length === 0;
    submitBtn.disabled = isSubmitting || selectedIds.size === 0;
    submitBtn.textContent = isSubmitting
      ? 'در حال ارسال به صف انتظار...'
      : `ارسال ${formatFaNumber(selectedIds.size)} واژه به صف انتشار عمومی`;
  }

  function renderList() {
    clear(listWrap);
    const filtered = getFilteredConcepts();
    if (filtered.length === 0) {
      listWrap.appendChild(
        el('div', { className: 'empty-state', style: { padding: '16px' } }, 'واژه‌ای مطابق جستجو یافت نشد.')
      );
      updateSummaryControls();
      return;
    }

    for (const c of filtered) {
      const { primaryEs, allFaTexts } = extractConceptTexts(c);
      const cKey = canonicalKey(primaryEs);
      const inStaged = cKey && stagedKeys.has(cKey);
      const inGlobal = cKey && globalKeys.has(cKey);
      const statusBadge = inStaged
        ? el('span', { className: 'badge badge-primary' }, 'در صف انتظار')
        : inGlobal
          ? el('span', { className: 'badge badge-warning' }, 'موجود در عمومی')
          : el('span', { className: 'badge badge-success' }, 'جدید در عمومی');

      const checkbox = el('input', {
        type: 'checkbox',
        checked: selectedIds.has(c.id),
        disabled: isSubmitting,
        style: { width: '18px', height: '18px', accentColor: 'var(--primary)', flexShrink: 0 },
        onChange: (e) => {
          if (e.target.checked) selectedIds.add(c.id);
          else selectedIds.delete(c.id);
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
              el('div', { className: 'es-text', style: { fontWeight: 700, fontSize: '0.9rem' } }, primaryEs || '—'),
              el('div', { className: 'muted', style: { fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } },
                allFaTexts.join('، ') || 'بدون ترجمه فارسی'
              )
            )
          ),
          statusBadge
        )
      );
    }

    updateSummaryControls();
  }

  toggleAllBtn.addEventListener('click', () => {
    const filtered = getFilteredConcepts();
    const allSelected = filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));
    for (const c of filtered) {
      if (allSelected) selectedIds.delete(c.id);
      else selectedIds.add(c.id);
    }
    renderList();
  });

  submitBtn.addEventListener('click', async () => {
    if (isSubmitting || selectedIds.size === 0) return;
    isSubmitting = true;
    progressBox.style.display = 'block';
    progressBox.textContent = `در حال ارسال کلمات به صف انتشار عمومی (۰ از ${formatFaNumber(selectedIds.size)})...`;
    updateSummaryControls();

    try {
      await actions.promotePersonalToGlobalDrafts({
        conceptIds: Array.from(selectedIds),
        categoryId: fallbackCategoryId || null,
        duplicatePolicy,
        deletePersonalAfter,
        onProgress: (done, total) => {
          progressBox.textContent = `در حال ارسال کلمات به صف انتشار عمومی (${formatFaNumber(done)} از ${formatFaNumber(total)})...`;
        },
      });
    } finally {
      isSubmitting = false;
      if (submitBtn.isConnected) {
        progressBox.style.display = 'none';
        updateSummaryControls();
      }
    }
  });

  renderList();

  return el('div', { className: 'modal-card stack', style: { maxWidth: '700px' } },
    el('div', { className: 'row-between' },
      el('div', {},
        el('h3', { style: { margin: 0 } }, 'انتقال کتابخانه شخصی به صف انتشار عمومی'),
        el('div', { className: 'muted', style: { fontSize: '0.8rem', marginTop: '2px' } },
          'کلمات انتخاب‌شده در صف انتظار انتشار ثبت می‌شوند و تا زمان انتشار دستی برای کاربران ارسال نمی‌شوند.'
        )
      ),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: () => { if (!isSubmitting) actions.closeModal(); },
      }, 'بستن')
    ),
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('input', {
        type: 'search',
        className: 'input',
        style: { flex: 1, minWidth: '180px', padding: '7px 12px', fontSize: '0.86rem' },
        placeholder: 'جستجو در کلمات شخصی...',
        onInput: (e) => {
          searchQuery = e.target.value;
          renderList();
        },
      }),
      el('div', { className: 'row', style: { gap: '8px' } },
        counterBadge,
        toggleAllBtn
      )
    ),
    listWrap,
    el('div', { className: 'grid-2', style: { gap: '10px' } },
      el('div', { className: 'field', style: { marginBottom: 0 } },
        el('label', { for: 'promote-cat' }, 'دسته‌بندی عمومی جایگزین (اختیاری)'),
        el('select', {
          id: 'promote-cat',
          className: 'select',
          onChange: (e) => { fallbackCategoryId = e.target.value; },
        },
          el('option', { value: '' }, 'حفظ دسته عمومی فعلی / بدون دسته'),
          ...globalCategories.map((c) => el('option', { value: c.id }, c.name))
        )
      ),
      el('div', { className: 'field', style: { marginBottom: 0 } },
        el('label', { for: 'promote-policy' }, 'سیاست برخورد با تکراری‌ها'),
        el('select', {
          id: 'promote-policy',
          className: 'select',
          onChange: (e) => { duplicatePolicy = e.target.value; },
        },
          el('option', { value: 'MERGE', selected: true }, 'ادغام ترجمه‌ها در واژه عمومی هم‌نام (پیشنهادی)'),
          el('option', { value: 'SKIP' }, 'رد کردن واژه‌های موجود در کتابخانهٔ عمومی'),
          el('option', { value: 'SEPARATE' }, 'ثبت به‌عنوان واژه جدید جداگانه در صف')
        )
      )
    ),
    el('label', {
      className: 'row',
      style: { gap: '8px', cursor: 'pointer', fontSize: '0.84rem', color: 'var(--text-muted)' },
    },
      el('input', {
        type: 'checkbox',
        checked: false,
        style: { width: '17px', height: '17px', accentColor: 'var(--danger)' },
        onChange: (e) => { deletePersonalAfter = e.target.checked; },
      }),
      'حذف نسخه شخصی از کتابخانه من پس از ثبت موفق در صف انتشار'
    ),
    progressBox,
    el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
      submitBtn,
      el('button', {
        type: 'button',
        className: 'btn btn-ghost',
        onClick: () => { if (!isSubmitting) actions.closeModal(); },
      }, 'انصراف')
    )
  );
}
