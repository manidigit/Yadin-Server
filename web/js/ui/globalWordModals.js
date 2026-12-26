/**
 * Admin-only global catalog modals extracted from views.js:
 * - buildPromotePersonalToGlobalModal
 * - buildGlobalWordModal
 * - buildDifficultyCalibrationModal
 */

import { clear, el, formatFaNumber } from '../core/dom.js';
import { canonicalKey } from '../domain/vocabularyParser.js';
import { analyzeGlobalDifficultyCalibration } from '../domain/vocabularyDifficultyAudit.js';
import { extractConceptTexts } from '../core/reviewEngine.js';
import { DIFF_BADGE, DIFF_LABELS, ENTRY_TYPE_LABELS } from './viewConstants.js';

/**
 * Admin-only modal for selectively promoting Personal Library words into the
 * server-side Pending Global Release Queue (admin_vocabulary_drafts).
 */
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

/**
 * Admin-only modal for staging an edit to an existing global vocabulary concept
 * or staging a new global concept into the server-side Pending Release Queue.
 */
export function buildGlobalWordModal(ctx, sourceConcept) {
  const { state, actions } = ctx;
  const existingDraft = sourceConcept?.id ? state.adminDraftsMap?.get(sourceConcept.id) : null;
  const effectiveSource = existingDraft?.operation === 'upsert' && existingDraft.payload
    ? existingDraft.payload
    : sourceConcept;

  const isEdit = Boolean(effectiveSource?.id);
  const { esRows, faRows } = effectiveSource
    ? extractConceptTexts(effectiveSource)
    : { esRows: [], faRows: [] };

  const primaryEs = esRows[0]?.text || '';
  const altEsLines = esRows.slice(1).map((r) => r.text).join('\n');
  const otherContents = Array.isArray(effectiveSource?.contents)
    ? effectiveSource.contents.filter((ct) => ct.languageCode !== 'es' && ct.languageCode !== 'fa')
    : [];

  const rowsData = faRows.length > 0
    ? faRows.map((r) => ({ id: r.id || null, text: r.text || '', note: r.note || '' }))
    : [{ id: null, text: '', note: '' }];

  const rowsContainer = el('div', { className: 'translation-editor-list' });

  const renderTranslationRows = () => {
    while (rowsContainer.firstChild) rowsContainer.removeChild(rowsContainer.firstChild);
    rowsData.forEach((item, idx) => {
      const rowNode = el('div', { className: 'translation-editor-row' },
        el('input', {
          type: 'text',
          className: 'input',
          required: idx === 0,
          value: item.text,
          placeholder: `ترجمه فارسی ${formatFaNumber(idx + 1)} *`,
          onInput: (e) => { item.text = e.target.value; },
        }),
        el('input', {
          type: 'text',
          className: 'input',
          value: item.note,
          placeholder: 'یادداشت یا مثال این ترجمه (اختیاری)',
          onInput: (e) => { item.note = e.target.value; },
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-danger btn-sm',
          disabled: rowsData.length <= 1,
          onClick: () => {
            if (rowsData.length <= 1) return;
            rowsData.splice(idx, 1);
            renderTranslationRows();
          },
        }, 'حذف')
      );
      rowsContainer.appendChild(rowNode);
    });
  };
  renderTranslationRows();

  const globalCategories = state.categories.filter((c) => c.scope !== 'personal');

  return el('form', {
    className: 'modal-card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const mainEs = String(fd.get('es') || '').trim();
      const extraEs = String(fd.get('altEs') || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const entryType = String(fd.get('entryType') || 'WORD');
      const grammarRole = effectiveSource?.grammarRole || null;
      const isNegative = Boolean(effectiveSource?.isNegative);
      const diff = String(fd.get('difficulty') || 'MEDIUM');
      const catId = String(fd.get('categoryId') || '') || null;

      const cleanedFa = rowsData
        .map((r) => ({ id: r.id, text: String(r.text || '').trim(), note: String(r.note || '').trim() || null }))
        .filter((r) => r.text !== '');

      if (!mainEs || cleanedFa.length === 0) return;

      const contents = [
        {
          ...(esRows[0]?.id ? { id: esRows[0].id } : {}),
          languageCode: 'es',
          contentType: 'term',
          text: mainEs,
          translationIndex: 0,
        },
        ...extraEs.map((txt, idx) => ({
          languageCode: 'es',
          contentType: 'term',
          text: txt,
          translationIndex: idx + 1,
        })),
        ...cleanedFa.map((item, idx) => ({
          ...(item.id ? { id: item.id } : {}),
          languageCode: 'fa',
          contentType: 'translation',
          text: item.text,
          note: item.note,
          translationIndex: idx,
        })),
        ...otherContents.map((ct, idx) => ({
          ...(ct.id ? { id: ct.id } : {}),
          languageCode: ct.languageCode,
          contentType: ct.contentType || 'note',
          text: ct.text,
          note: ct.note || null,
          translationIndex: ct.translationIndex ?? idx,
        })),
      ];

      const conceptPayload = {
        ...(isEdit ? { id: effectiveSource.id } : {}),
        entryType,
        grammarRole,
        isNegative,
        defaultDifficulty: diff,
        categoryId: catId,
        categoryIds: catId ? [catId] : [],
        contents,
      };

      await actions.adminStageGlobalUpsert(conceptPayload);
    },
  },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, isEdit ? 'ویرایش واژه در کتابخانهٔ عمومی (پیش‌نویس)' : 'افزودن واژه جدید به صف کتابخانهٔ عمومی'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'انصراف')
    ),
    el('div', { className: 'alert-warning' },
      'این تغییر در «صف پیش‌نویس سرور» ذخیره می‌شود و تا زمانی که در پنل مدیریت دکمه «انتشار نسخه جدید» را نزنید، نسخه کتابخانهٔ عمومی کاربران تغییر نمی‌کند.'
    ),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', { for: 'gw-es' }, 'عبارت اصلی اسپانیایی *'),
        el('input', { id: 'gw-es', name: 'es', className: 'input es-text', required: true, value: primaryEs, placeholder: 'مثلاً aprovechar' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'gw-cat' }, 'دسته‌بندی عمومی'),
        el('select', { id: 'gw-cat', name: 'categoryId', className: 'select' },
          el('option', { value: '' }, 'بدون دسته‌بندی'),
          ...globalCategories.map((c) =>
            el('option', { value: c.id, selected: effectiveSource?.categoryId === c.id }, c.name)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'gw-type' }, 'نوع کلمه'),
        el('select', { id: 'gw-type', name: 'entryType', className: 'select' },
          ...Object.entries(ENTRY_TYPE_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: (effectiveSource?.entryType || 'WORD') === k }, lbl)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'gw-diff' }, 'دشواری پیش‌فرض'),
        el('select', { id: 'gw-diff', name: 'difficulty', className: 'select' },
          ...Object.entries(DIFF_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: (effectiveSource?.defaultDifficulty || 'MEDIUM') === k }, lbl)
          )
        )
      )
    ),
    el('div', { className: 'field' },
      el('div', { className: 'row-between' },
        el('label', {}, 'ترجمه‌های فارسی و یادداشت هر ترجمه *'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => {
            rowsData.push({ id: null, text: '', note: '' });
            renderTranslationRows();
          },
        }, '+ افزودن ترجمه دیگر')
      ),
      rowsContainer
    ),
    el('div', { className: 'field' },
      el('label', { for: 'gw-alt-es' }, 'صورت‌های دیگر اسپانیایی (اختیاری — هر مورد در یک خط)'),
      el('textarea', {
        id: 'gw-alt-es',
        name: 'altEs',
        className: 'textarea es-text',
        style: { minHeight: '60px' },
        value: altEsLines,
        placeholder: 'صورت جایگزین اسپانیایی در صورت وجود',
      })
    ),
    el('div', { className: 'row' },
      el('button', { type: 'submit', className: 'btn btn-primary' }, 'ذخیره در صف انتشار نسخه جدید'),
      el('button', { type: 'button', className: 'btn btn-ghost', onClick: () => actions.closeModal() }, 'انصراف')
    )
  );
}

/**
 * Interactive Admin Modal for auditing & staging D62-D69 / D95 difficulty calibration
 * across uncalibrated global vocabulary entries (without ever downgrading existing progress).
 */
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
