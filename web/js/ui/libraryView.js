/**
 * Library view, filter modal, row renderer, and filterConcepts extracted from views.js.
 */

import { el, formatFaNumber, speakSpanish, svgIcon } from '../core/dom.js';
import { extractConceptTexts, resolveActivePromptPool } from '../core/reviewEngine.js';
import { normalizeForSearch } from '../domain/spanishMorphology.js';
import { buildMobileBackButton, DIFF_LABELS, DIFF_META_MAP, STAGE_META } from './viewConstants.js';

// =============================================================================
// 3. Library View (Search, 2x2 Filters, Batch Import, Smart Audit, Personal/Global CRUD)
// =============================================================================

const LIB_ENTRY_TYPES = [
  { id: 'ALL', label: 'همه انواع کلمه' },
  { id: 'WORD', label: 'واژه (WORD)' },
  { id: 'PHRASE', label: 'عبارت (PHRASE)' },
  { id: 'IDIOM', label: 'اصطلاح (IDIOM)' },
  { id: 'SENTENCE', label: 'جمله (SENTENCE)' },
  { id: 'COLLOCATION', label: 'هم‌آیی (COLLOCATION)' },
  { id: 'STRUCTURE', label: 'ساختار (STRUCTURE)' },
];

export function buildLibraryFilterModal(ctx) {
  const { state, actions } = ctx;
  const f = state.libraryFilter;

  return el('div', { className: 'modal-card stack' },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, 'فیلترهای پیشرفته کتابخانه'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
    ),
    el('div', { className: 'field' },
      el('label', {}, 'منبع کلمات'),
      el('select', {
        className: 'select',
        value: f.scope,
        onChange: (e) => { f.scope = e.target.value; f.page = 1; actions.rerender(); },
      },
        el('option', { value: 'ALL', selected: f.scope === 'ALL' }, 'همه منابع (عمومی + شخصی)'),
        el('option', { value: 'GLOBAL', selected: f.scope === 'GLOBAL' }, 'فقط کتابخانهٔ عمومی'),
        el('option', { value: 'PERSONAL', selected: f.scope === 'PERSONAL' }, 'فقط کلمات شخصی من'),
        el('option', { value: 'PRACTICED', selected: f.scope === 'PRACTICED' }, 'فقط کلمات تمرین‌شده'),
        el('option', { value: 'UNPRACTICED', selected: f.scope === 'UNPRACTICED' }, 'فقط کلمات تمرین‌نشده'),
        el('option', { value: 'INACTIVE', selected: f.scope === 'INACTIVE' }, 'سطل زباله / حذف‌شده‌ها')
      )
    ),
    el('div', { className: 'field' },
      el('label', {}, 'دسته‌بندی'),
      el('select', {
        className: 'select',
        value: f.categoryId,
        onChange: (e) => { f.categoryId = e.target.value; f.page = 1; actions.rerender(); },
      },
        el('option', { value: 'ALL', selected: f.categoryId === 'ALL' }, 'همه دسته‌بندی‌ها'),
        ...state.categories.map((c) =>
          el('option', { value: c.id, selected: f.categoryId === c.id }, c.scope === 'personal' ? `${c.name} (شخصی)` : c.name)
        )
      )
    ),
    el('div', { className: 'field' },
      el('label', {}, 'مرحله یادگیری (لایتنر)'),
      el('select', {
        className: 'select',
        value: f.stage || 'ALL',
        onChange: (e) => { f.stage = e.target.value; f.page = 1; actions.rerender(); },
      },
        el('option', { value: 'ALL', selected: (f.stage || 'ALL') === 'ALL' }, 'همه مراحل یادگیری (لایتنر)'),
        el('option', { value: 'DAILY', selected: f.stage === 'DAILY' }, 'جعبه روزانه'),
        el('option', { value: 'WEEKLY', selected: f.stage === 'WEEKLY' }, 'جعبه هفتگی'),
        el('option', { value: 'MONTHLY', selected: f.stage === 'MONTHLY' }, 'جعبه ماهانه'),
        el('option', { value: 'LEARNED', selected: f.stage === 'LEARNED' }, 'تثبیت‌شده (آموخته‌شده)')
      )
    ),
    el('div', { className: 'field' },
      el('label', {}, 'نوع کلمه'),
      el('select', {
        className: 'select',
        value: f.entryType || 'ALL',
        onChange: (e) => { f.entryType = e.target.value; f.page = 1; actions.rerender(); },
      },
        ...LIB_ENTRY_TYPES.map((et) =>
          el('option', { value: et.id, selected: (f.entryType || 'ALL') === et.id }, et.label)
        )
      )
    ),
    el('div', { className: 'field' },
      el('label', {}, 'فیلترهای ویژه'),
      el('div', { className: 'chips' },
        el('button', {
          type: 'button',
          className: `chip ${f.onlyFocused ? 'active' : ''}`,
          onClick: () => { f.onlyFocused = !f.onlyFocused; f.page = 1; actions.rerender(); actions.openLibraryFilterModal(); },
        }, svgIcon(f.onlyFocused ? 'star' : 'starOutline', 15), ` فقط کلمات مهم (${formatFaNumber(state.focusMap?.size || 0)})`)
      )
    ),
    el('div', { className: 'field' },
      el('label', {}, 'سطح دشواری'),
      el('div', { className: 'chips' },
        ...['ALL', 'EASY', 'MEDIUM', 'HARD', 'VERY_HARD'].map((d) =>
          el('button', {
            type: 'button',
            className: `chip ${f.difficulty === d ? 'active' : ''}`,
            onClick: () => { f.difficulty = d; f.page = 1; actions.rerender(); actions.openLibraryFilterModal(); },
          }, d === 'ALL' ? 'همه دشواری‌ها' : DIFF_LABELS[d])
        )
      )
    ),
    el('div', { className: 'row-between', style: { marginTop: '8px' } },
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => {
          f.scope = 'ALL';
          f.categoryId = 'ALL';
          f.stage = 'ALL';
          f.entryType = 'ALL';
          f.onlyFocused = false;
          f.difficulty = 'ALL';
          f.page = 1;
          actions.closeModal();
          actions.rerender();
        },
      }, 'پاک کردن فیلترها'),
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        onClick: () => actions.closeModal(),
      }, 'اعمال و مشاهده نتایج')
    )
  );
}

export function getLibraryToolbarActionSpecs(ctx, { personalActiveCount = 0 } = {}) {
  const { state, actions } = ctx;
  const isAdmin = state?.user?.role === 'admin';
  const specs = [
    {
      id: 'batch_import',
      label: 'ورود گروهی',
      icon: 'importList',
      desktopClass: 'btn btn-secondary btn-sm desktop-only',
      showOnMobileChip: true,
      onClick: () => {
        const entitlement = actions?.getCurrentEntitlement?.() || state?.subscriptionEntitlement || null;
        if (!isAdmin && entitlement && entitlement.entitlements?.canBatchImport === false) {
          actions.showToast?.('ورود گروهی کلمات نیازمند اشتراک فعال است.', 'error');
          return;
        }
        actions.openBatchImportModal();
      },
    },
    {
      id: 'category_manager',
      label: 'مدیریت دسته‌ها',
      icon: 'category',
      desktopClass: 'btn btn-secondary btn-sm desktop-only',
      showOnMobileChip: true,
      onClick: () => actions.openCategoryManagerModal(),
    },
  ];
  if (isAdmin) {
    specs.push(
      {
        id: 'promote_personal',
        label: personalActiveCount > 0 ? `انتقال شخصی به عمومی (${formatFaNumber(personalActiveCount)})` : 'انتقال شخصی به عمومی',
        icon: 'upload',
        desktopClass: 'btn btn-secondary btn-sm desktop-only',
        showOnMobileChip: true,
        onClick: () => actions.openPromotePersonalToGlobalModal(),
      },
      {
        id: 'add_global_word',
        label: 'کلمه عمومی',
        icon: 'plus',
        desktopClass: 'btn btn-secondary btn-sm desktop-only',
        showOnMobileChip: true,
        onClick: () => actions.openGlobalWordModal(null),
      }
    );
  }
  specs.push({
    id: 'add_personal_word',
    label: 'کلمه شخصی',
    icon: 'plus',
    desktopClass: 'btn btn-primary btn-sm desktop-only',
    showOnMobileChip: false, // Mobile uses the floating '+' FAB so the chip bar stays uncluttered
    onClick: () => actions.openPersonalWordModal(null),
  });
  return specs;
}

export function renderLibraryToolbarAction(spec, variant = 'desktop') {
  if (variant === 'mobile-chip') {
    return el('button', {
      type: 'button',
      className: 'chip',
      style: { minHeight: '34px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' },
      'data-lib-action': spec.id,
      onClick: spec.onClick,
    }, svgIcon(spec.icon, 15), spec.label);
  }
  return el('button', {
    type: 'button',
    className: spec.desktopClass,
    'data-lib-action': spec.id,
    onClick: spec.onClick,
  }, svgIcon(spec.icon, 16), spec.label);
}

export function renderLibraryView(ctx) {
  const { state, actions } = ctx;
  const f = state.libraryFilter;

  const filtered = filterConcepts(state);
  const pageSize = 40;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (f.page > totalPages) f.page = 1;
  const start = (f.page - 1) * pageSize;
  const slice = filtered.slice(start, start + pageSize);

  const dir = state.settings?.defaultDirection || 'NORMAL';
  const { pool: activePool, catalogPreparing = false } = resolveActivePromptPool({
    concepts: state.allConcepts,
    direction: dir,
    settings: state.settings,
    serverCutover: state.serverCutover || null,
    bilingualCatalog: state.bilingualCatalog || null,
    currentUserId: state.user?.id ?? null,
  });
  const totalActiveCount = activePool.filter((c) => c.active !== false).length;
  const personalActiveCount = state.allConcepts.filter((c) => c.scope === 'personal' && c.active !== false).length;
  const trashCount = state.allConcepts.filter((c) => c.scope === 'personal' && c.active === false).length;
  const toolbarSpecs = getLibraryToolbarActionSpecs(ctx, { personalActiveCount });

  // Header matching Android LibraryScreen
  const header = el('div', { className: 'screen-head' },
    el('div', { className: 'screen-head-right' },
      buildMobileBackButton(actions),
      el('div', {},
        el('h2', { className: 'screen-head-title' }, f.scope === 'INACTIVE' ? 'سطل زباله کلمات شخصی' : 'کتابخانه کلمات'),
        el('div', { className: 'screen-head-sub' },
          f.scope === 'INACTIVE'
            ? `${formatFaNumber(filtered.length)} واژه حذف‌شده از ${formatFaNumber(trashCount)}`
            : (catalogPreparing
                ? 'در حال آماده‌سازی کتابخانه فارسی…'
                : `${formatFaNumber(filtered.length)} واژه از ${formatFaNumber(totalActiveCount)}`)
        )
      )
    ),
    el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
      el('button', {
        type: 'button',
        className: 'audit-pill-btn',
        onClick: () => actions.openLibraryAuditModal(),
      }, svgIcon('wand', 16), 'پالایش و ادغام'),
      el('button', {
        type: 'button',
        className: 'circle-icon-btn mobile-only',
        title: 'ابزارهای بیشتر کتابخانه',
        'aria-label': 'ابزارهای بیشتر کتابخانه',
        onClick: () => actions.openLibraryFilterModal(),
      }, svgIcon('filter', 20)),
      ...toolbarSpecs.map((spec) => renderLibraryToolbarAction(spec, 'desktop'))
    )
  );

  // Full-width Rounded Pill Search Input
  const searchBar = el('div', { className: 'search-pill-wrap' },
    el('span', { className: 'search-pill-icon' }, svgIcon('search', 20)),
    el('input', {
      type: 'search',
      className: 'search-pill-input',
      value: f.query,
      placeholder: 'جستجو در واژه‌ها، ترجمه و یادداشت (بدون نیاز به اعراب اسپانیایی یا نیم‌فاصله)...',
      onInput: (e) => {
        f.query = e.target.value;
        f.page = 1;
        actions.rerenderLibraryListOnly();
      },
    })
  );

  // 2x2 White Rounded Filter Cards (Android LibraryScreen exact parity on Mobile & Desktop)
  const filterCards = el('div', { className: 'filter-grid-2' },
    el('div', { className: 'filter-select-card' },
      el('span', { className: 'filter-select-icon' }, svgIcon('checkCircle', 20)),
      el('div', { className: 'filter-select-body' },
        el('label', { className: 'filter-select-label', for: 'lib-f-scope' }, 'وضعیت'),
        el('select', {
          id: 'lib-f-scope',
          className: 'filter-select-native',
          value: f.scope,
          onChange: (e) => { f.scope = e.target.value; f.page = 1; actions.rerender(); },
        },
          el('option', { value: 'ALL', selected: f.scope === 'ALL' }, 'کلمات فعال'),
          el('option', { value: 'GLOBAL', selected: f.scope === 'GLOBAL' }, 'کتابخانهٔ عمومی'),
          el('option', { value: 'PERSONAL', selected: f.scope === 'PERSONAL' }, 'کلمات شخصی من'),
          el('option', { value: 'PRACTICED', selected: f.scope === 'PRACTICED' }, 'تمرین‌شده‌ها'),
          el('option', { value: 'UNPRACTICED', selected: f.scope === 'UNPRACTICED' }, 'تمرین‌نشده‌ها'),
          el('option', { value: 'INACTIVE', selected: f.scope === 'INACTIVE' }, `سطل زباله${trashCount > 0 ? ` (${formatFaNumber(trashCount)})` : ''}`)
        )
      )
    ),
    el('div', { className: 'filter-select-card' },
      el('span', { className: 'filter-select-icon' }, svgIcon('verified', 20)),
      el('div', { className: 'filter-select-body' },
        el('label', { className: 'filter-select-label', for: 'lib-f-stage' }, 'مرحله مرور'),
        el('select', {
          id: 'lib-f-stage',
          className: 'filter-select-native',
          value: f.stage || 'ALL',
          onChange: (e) => { f.stage = e.target.value; f.page = 1; actions.rerender(); },
        },
          el('option', { value: 'ALL', selected: (f.stage || 'ALL') === 'ALL' }, 'همه مراحل'),
          el('option', { value: 'DAILY', selected: f.stage === 'DAILY' }, 'روزانه'),
          el('option', { value: 'WEEKLY', selected: f.stage === 'WEEKLY' }, 'هفتگی'),
          el('option', { value: 'MONTHLY', selected: f.stage === 'MONTHLY' }, 'ماهانه'),
          el('option', { value: 'LEARNED', selected: f.stage === 'LEARNED' }, 'یادگرفته')
        )
      )
    ),
    el('div', { className: 'filter-select-card' },
      el('span', { className: 'filter-select-icon' }, svgIcon('sliders', 20)),
      el('div', { className: 'filter-select-body' },
        el('label', { className: 'filter-select-label', for: 'lib-f-diff' }, 'سطح سختی'),
        el('select', {
          id: 'lib-f-diff',
          className: 'filter-select-native',
          value: f.difficulty || 'ALL',
          onChange: (e) => { f.difficulty = e.target.value; f.page = 1; actions.rerender(); },
        },
          el('option', { value: 'ALL', selected: (f.difficulty || 'ALL') === 'ALL' }, 'همه سطوح'),
          el('option', { value: 'EASY', selected: f.difficulty === 'EASY' }, 'آسان'),
          el('option', { value: 'MEDIUM', selected: f.difficulty === 'MEDIUM' }, 'متوسط'),
          el('option', { value: 'HARD', selected: f.difficulty === 'HARD' }, 'سخت'),
          el('option', { value: 'VERY_HARD', selected: f.difficulty === 'VERY_HARD' }, 'خیلی سخت')
        )
      )
    ),
    el('div', { className: 'filter-select-card' },
      el('span', { className: 'filter-select-icon' }, svgIcon('category', 20)),
      el('div', { className: 'filter-select-body' },
        el('label', { className: 'filter-select-label', for: 'lib-f-cat' }, 'دسته‌بندی موضوعی'),
        el('select', {
          id: 'lib-f-cat',
          className: 'filter-select-native',
          value: f.categoryId,
          onChange: (e) => { f.categoryId = e.target.value; f.page = 1; actions.rerender(); },
        },
          el('option', { value: 'ALL', selected: f.categoryId === 'ALL' }, 'همه دسته‌ها (عمومی + شخصی)'),
          ...state.categories.map((c) =>
            el('option', { value: c.id, selected: f.categoryId === c.id }, c.scope === 'personal' ? `${c.name} (شخصی)` : c.name)
          )
        )
      )
    )
  );

  const quickSemanticsBar = el('div', { className: 'lib-quick-filters' },
    el('button', {
      type: 'button',
      className: `chip ${f.onlyFocused ? 'active' : ''}`,
      onClick: () => { f.onlyFocused = !f.onlyFocused; f.page = 1; actions.rerender(); },
    }, svgIcon(f.onlyFocused ? 'star' : 'starOutline', 15), ` کلمات مهم (${formatFaNumber(state.focusMap?.size || 0)})`),
    el('select', {
      id: 'lib-f-entrytype-desktop',
      className: 'chip desktop-entry-type-select',
      'aria-label': 'فیلتر نوع کلمه',
      value: f.entryType || 'ALL',
      onChange: (e) => { f.entryType = e.target.value; f.page = 1; actions.rerender(); },
    },
      ...LIB_ENTRY_TYPES.map((et) =>
        el('option', { value: et.id, selected: (f.entryType || 'ALL') === et.id }, et.label)
      )
    ),
    (trashCount > 0 || f.scope === 'INACTIVE')
      ? el('button', {
          type: 'button',
          className: `chip ${f.scope === 'INACTIVE' ? 'active' : ''}`,
          onClick: () => {
            f.scope = f.scope === 'INACTIVE' ? 'ALL' : 'INACTIVE';
            f.page = 1;
            actions.rerender();
          },
        }, `🗑 سطل زباله (${formatFaNumber(trashCount)})`)
      : null
  );

  // Mobile-only quick tools row rendered from the same toolbarSpecs source
  const mobileQuickTools = el('div', {
    className: 'row mobile-only',
    'data-lib-toolbar': 'mobile-chips',
    style: { gap: '8px', flexWrap: 'wrap' },
  },
    ...toolbarSpecs
      .filter((spec) => spec.showOnMobileChip)
      .map((spec) => renderLibraryToolbarAction(spec, 'mobile-chip'))
  );

  const listWrap = el('div', { id: 'library-results-card' },
    renderLibraryRows(ctx, slice, filtered.length, f.page, totalPages)
  );

  // Floating Action Button (+) on Mobile
  const fab = el('button', {
    type: 'button',
    className: 'fab-add',
    title: 'افزودن کلمه شخصی جدید',
    'aria-label': 'افزودن کلمه شخصی جدید',
    onClick: () => actions.openPersonalWordModal(null),
  }, svgIcon('plus', 28));

  return el('div', { className: 'stack', style: { gap: '12px' } },
    header,
    searchBar,
    filterCards,
    quickSemanticsBar,
    mobileQuickTools,
    listWrap,
    fab
  );
}

export function renderLibraryRows(ctx, slice, totalCount, page, totalPages) {
  const { state, actions } = ctx;
  const f = state.libraryFilter;
  const dir = state.settings?.defaultDirection || 'NORMAL';
  const activeCount = state.allConcepts.filter((c) => c.active !== false).length;
  const { catalogPreparing = false } = f.scope === 'INACTIVE'
    ? { catalogPreparing: false }
    : resolveActivePromptPool({
        concepts: state.allConcepts || [],
        direction: dir,
        settings: state.settings,
        serverCutover: state.serverCutover || null,
        bilingualCatalog: state.bilingualCatalog || null,
        currentUserId: state.user?.id ?? null,
      });

  if (slice.length === 0) {
    return el('div', { className: 'gemini-card empty-state' },
      f.scope === 'INACTIVE'
        ? 'سطل زباله خالی است؛ واژه‌های شخصی حذف‌شده اینجا نگهداری می‌شوند و قابل بازیابی هستند.'
        : (catalogPreparing
            ? 'در حال آماده‌سازی کتابخانه فارسی… پس از تکمیل فهرست دوزبانه، کلمات نمایش داده می‌شوند.'
            : (activeCount === 0
                ? 'هنوز واژه‌ای در حافظه محلی نیست. دکمه همگام‌سازی را بزنید یا یک واژه شخصی اضافه کنید.'
                : 'هیچ واژه‌ای با این فیلتر یافت نشد.'))
    );
  }

  return el('div', { className: 'word-cards-list' },
    ...slice.map((concept) => {
      const { primaryEs, primaryFa, combinedFa, allEsTexts, faRows, esRows } = extractConceptTexts(concept);
      const isFaPrompt = String(concept.languageCode || '').toLowerCase() === 'fa';
      const combinedEs = allEsTexts.join('، ');
      const displayFaText = isFaPrompt ? (concept.fullText || primaryFa || combinedFa) : combinedFa;
      const displayEsText = isFaPrompt ? (combinedEs || primaryEs) : primaryEs;
      const firstNote = [...faRows, ...esRows].map((r) => String(r.note || '').trim()).find(Boolean) || '';
      const ls = state.learningMap.get(`${concept.id}:${dir}`);
      const ds = state.difficultyMap.get(`${concept.id}:${dir}`);
      const diffKey = ds?.currentDifficulty || concept.defaultDifficulty || 'EASY';
      const stageKey = ls?.stage || 'DAILY';
      const stageMeta = STAGE_META[stageKey] || STAGE_META.DAILY;
      const diffMeta = DIFF_META_MAP[diffKey] || DIFF_META_MAP.EASY;

      const draft = state.user?.role === 'admin' && !isFaPrompt && concept.scope !== 'personal'
        ? state.adminDraftsMap?.get(concept.id) || null
        : null;
      const isFocused = Boolean(state.focusMap?.has(concept.id));
      const relCount = state.relationsByConcept?.get(concept.id)?.length || 0;
      const isInactivePersonal = concept.scope === 'personal' && concept.active === false;
      const isReverse = dir === 'REVERSE' || isFaPrompt;

      const speakBtn = primaryEs && state.settings.ttsEnabled !== false
        ? el('button', {
            type: 'button',
            className: 'speak-icon-btn',
            title: 'تلفظ اسپانیایی',
            'aria-label': 'تلفظ اسپانیایی',
            onClick: (e) => {
              e.stopPropagation();
              speakSpanish(primaryEs, state.settings);
            },
          }, svgIcon('volume', 22))
        : null;

      return el('div', {
        className: `gemini-card word-card ${isFocused ? 'is-focused-card' : ''}`.trim(),
        onClick: () => actions.openWordDetailModal(concept),
      },
        el('div', { className: 'word-card-top' },
          isReverse
            ? el('div', { className: 'word-card-fa-wrap', style: { flex: 1, minWidth: 0 } },
                el('span', { 'aria-hidden': 'true', style: { fontSize: '1.05rem', flexShrink: 0, marginTop: '2px' } }, '🇮🇷'),
                el('div', { className: 'word-fa-blue', dir: 'rtl' }, displayFaText || '—')
              )
            : el('div', { className: 'word-card-es-wrap' },
                el('span', { 'aria-hidden': 'true', style: { fontSize: '1.05rem', flexShrink: 0 } }, '🇪🇸'),
                el('span', { className: 'word-card-es', dir: 'ltr' }, displayEsText || '—')
              ),
          el('div', { className: 'word-card-pills' },
            el('span', { className: `status-pill ${stageMeta.tone}` },
              svgIcon(stageMeta.icon, 13),
              stageMeta.label
            ),
            el('span', { className: `status-pill ${diffMeta.tone}` },
              svgIcon(diffMeta.icon, 13),
              diffMeta.label
            ),
            el('button', {
              type: 'button',
              className: `star-icon-btn ${isFocused ? 'active' : ''}`,
              title: isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
              'aria-label': isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
              'aria-pressed': isFocused ? 'true' : 'false',
              onClick: (e) => {
                e.stopPropagation();
                actions.toggleFocusConcept(concept.id);
              },
            }, svgIcon(isFocused ? 'star' : 'starOutline', 18))
          )
        ),
        el('div', { className: 'word-card-bottom' },
          isReverse
            ? el('div', { className: 'word-card-es-wrap' },
                el('span', { 'aria-hidden': 'true', style: { fontSize: '1.05rem', flexShrink: 0 } }, '🇪🇸'),
                el('span', { className: 'word-card-es', dir: 'ltr', style: { color: 'var(--primary)' } }, displayEsText || '—')
              )
            : el('div', { className: 'word-card-fa-wrap' },
                el('span', { 'aria-hidden': 'true', style: { fontSize: '1.05rem', flexShrink: 0, marginTop: '2px' } }, '🇮🇷'),
                el('div', { className: 'word-fa-blue', dir: 'rtl' }, displayFaText || '—')
              ),
          speakBtn
        ),
        firstNote
          ? el('div', { className: 'word-card-note muted' }, firstNote.replace(/\n+/g, ' • '))
          : null,
        (isInactivePersonal || concept.scope === 'personal' || (concept.entryType && concept.entryType !== 'WORD') || relCount > 0 || draft)
          ? el('div', { className: 'row-between', style: { gap: '6px', flexWrap: 'wrap' } },
              el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
                isInactivePersonal ? el('span', { className: 'status-pill tone-red' }, 'حذف‌شده (سطل زباله)') : null,
                concept.scope === 'personal' ? el('span', { className: 'status-pill tone-blue' }, 'شخصی') : null,
                concept.entryType && concept.entryType !== 'WORD' ? el('span', { className: 'badge' }, concept.entryType) : null,
                relCount > 0 ? el('span', { className: 'badge badge-primary' }, svgIcon('link', 12), `${formatFaNumber(relCount)} ارتباط`) : null,
                draft?.operation === 'upsert' ? el('span', { className: 'status-pill tone-amber' }, 'در صف ویرایش') : null,
                draft?.operation === 'delete' ? el('span', { className: 'status-pill tone-red' }, 'در صف بایگانی') : null
              ),
              isInactivePersonal
                ? el('button', {
                    type: 'button',
                    className: 'btn btn-secondary btn-sm',
                    style: { minHeight: '32px', padding: '4px 12px', fontSize: '0.78rem' },
                    onClick: (e) => {
                      e.stopPropagation();
                      actions.reactivatePersonalWord(concept);
                    },
                  }, 'بازیابی واژه ♻️')
                : null
            )
          : null
      );
    }),
    totalPages > 1
      ? el('div', { className: 'gemini-card row-between', style: { padding: '12px 16px' } },
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: page <= 1,
            onClick: () => { f.page = Math.max(1, page - 1); actions.rerender(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
          }, 'صفحه قبل'),
          el('span', { className: 'muted', style: { fontSize: '0.84rem', fontWeight: 700 } },
            `صفحه ${formatFaNumber(page)} از ${formatFaNumber(totalPages)} (${formatFaNumber(totalCount)} مورد)`
          ),
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: page >= totalPages,
            onClick: () => { f.page = Math.min(totalPages, page + 1); actions.rerender(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
          }, 'صفحه بعد')
        )
      : null
  );
}

function getConceptUpdatedTimestamp(c) {
  if (!c) return 0;
  const cu = Number(c.clientUpdatedAt || 0);
  if (cu > 0) return cu;
  if (c.updatedAt) {
    const parsed = Date.parse(c.updatedAt);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const cc = Number(c.clientCreatedAt || 0);
  if (cc > 0) return cc;
  if (c.createdAt) {
    const parsed = Date.parse(c.createdAt);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export function filterConcepts(state) {
  const f = state.libraryFilter;
  const qNorm = normalizeForSearch(f.query || '');
  const dir = state.settings?.defaultDirection || 'NORMAL';
  const showTrash = f.scope === 'INACTIVE';
  const { pool: sourceConcepts } = showTrash
    ? { pool: state.allConcepts || [] }
    : resolveActivePromptPool({
        concepts: state.allConcepts || [],
        direction: dir,
        settings: state.settings,
        serverCutover: state.serverCutover || null,
        bilingualCatalog: state.bilingualCatalog || null,
        currentUserId: state.user?.id ?? null,
      });

  const matchedList = sourceConcepts.filter((c) => {
    if (showTrash) {
      if (c.scope !== 'personal' || c.active !== false) return false;
    } else {
      if (c.active === false) return false;
    }
    if (f.onlyFocused && (!state.focusMap || !state.focusMap.has(c.id))) return false;
    if (f.scope === 'GLOBAL' && c.scope !== 'global') return false;
    if (f.scope === 'PERSONAL' && c.scope !== 'personal') return false;
    if (f.scope === 'PRACTICED' || f.scope === 'UNPRACTICED') {
      const ls = state.learningMap.get(`${c.id}:${dir}`);
      const isPrac = Boolean(ls && (ls.lastReviewedDay || (ls.stage && ls.stage !== 'DAILY') || (ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0));
      if (f.scope === 'PRACTICED' && !isPrac) return false;
      if (f.scope === 'UNPRACTICED' && isPrac) return false;
    }
    if (f.categoryId !== 'ALL') {
      const ids = Array.isArray(c.categoryIds) ? c.categoryIds : [];
      if (c.categoryId !== f.categoryId && !ids.includes(f.categoryId)) return false;
    }
    if (f.stage && f.stage !== 'ALL') {
      const ls = state.learningMap.get(`${c.id}:${dir}`);
      const st = ls?.stage || 'DAILY';
      if (st !== f.stage) return false;
    }
    if (f.entryType && f.entryType !== 'ALL') {
      if ((c.entryType || 'WORD') !== f.entryType) return false;
    }
    if (f.difficulty !== 'ALL') {
      const ds = state.difficultyMap.get(`${c.id}:${dir}`);
      const eff = ds?.currentDifficulty || c.defaultDifficulty || 'EASY';
      if (eff !== f.difficulty) return false;
    }
    if (qNorm) {
      const contents = Array.isArray(c.contents) ? c.contents : [];
      const matched = contents.some((ct) =>
        normalizeForSearch(ct.text || '').includes(qNorm)
        || normalizeForSearch(ct.canonicalKey || '').includes(qNorm)
        || normalizeForSearch(ct.note || '').includes(qNorm)
      );
      if (!matched) return false;
    }
    return true;
  });

  // Android parity: order recently updated/created personal entries first while preserving stable order otherwise
  return matchedList
    .map((item, idx) => ({ item, idx, ts: getConceptUpdatedTimestamp(item) }))
    .sort((a, b) => (b.ts - a.ts) || (a.idx - b.idx))
    .map((w) => w.item);
}

