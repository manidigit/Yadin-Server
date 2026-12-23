/**
 * Independent Persian (fa) global catalog management card for the Web Admin panel.
 * Strictly uses safe DOM creation (`el`) without raw HTML injection.
 */

import { el, formatFaNumber } from '../core/dom.js';

const DIFFICULTY_OPTIONS = [
  { value: 'EASY', label: 'آسان (EASY)' },
  { value: 'MEDIUM', label: 'متوسط (MEDIUM)' },
  { value: 'HARD', label: 'سخت (HARD)' },
  { value: 'VERY_HARD', label: 'خیلی سخت (VERY_HARD)' },
];

const GRAMMAR_ROLE_OPTIONS = [
  { value: '', label: 'نامشخص' },
  { value: 'VERB', label: 'فعل (VERB)' },
  { value: 'NOUN', label: 'اسم (NOUN)' },
  { value: 'ADJECTIVE', label: 'صفت (ADJECTIVE)' },
  { value: 'ADVERB', label: 'قید (ADVERB)' },
  { value: 'EXPRESSION', label: 'عبارت (EXPRESSION)' },
  { value: 'OTHER', label: 'سایر (OTHER)' },
];

const DIFF_FIELD_LABELS = {
  priorityStage: 'مرحله',
  defaultDifficulty: 'سختی',
  grammarRole: 'نقش دستوری',
  isNegative: 'نفی',
  primaryCategoryId: 'دسته اصلی',
};

function formatDiffVal(field, value, categoryMap) {
  if (value === null || value === undefined || value === '') {
    return field === 'priorityStage' ? 'UNCLASSIFIED' : 'خالی';
  }
  if (field === 'isNegative') return value ? 'بله' : 'خیر';
  if (field === 'priorityStage') return formatFaNumber(value);
  if (field === 'primaryCategoryId') return categoryMap.get(String(value)) || String(value).slice(0, 8);
  return String(value);
}

function makeSelect(options, currentValue, onChange, disabled, ariaLabel) {
  const select = el(
    'select',
    {
      className: 'input',
      style: { minWidth: '120px', fontSize: '0.82rem', padding: '6px 8px' },
      disabled,
      'aria-label': ariaLabel,
      onChange: (e) => onChange(e.target.value),
    },
    ...options.map((opt) =>
      el(
        'option',
        {
          value: String(opt.value),
          selected: String(opt.value) === String(currentValue ?? ''),
        },
        opt.label
      )
    )
  );
  return select;
}

export function renderPersianCatalogCard(ctx) {
  const { state, actions } = ctx;
  const catalog = state.adminPersianCatalog;
  const query = state.adminPersianCatalogQuery || {
    q: '',
    classification: 'unclassified',
    stage: '',
    difficulty: '',
    ambiguity: 'all',
    cursor: 0,
    limit: 25,
  };
  const busy = Boolean(state.adminPersianCatalogBusy);
  const error = state.adminPersianCatalogError;
  const preview = state.adminPersianCatalogPreview;
  const edits = state.adminPersianCatalogEdits || {};
  const pendingIds = Object.keys(edits).filter((id) => edits[id] && Object.keys(edits[id]).length > 0);

  const categories = Array.isArray(catalog?.categories) ? catalog.categories : [];
  const categoryMap = new Map(categories.map((c) => [String(c.id), String(c.name)]));
  const categoryOptions = [
    { value: '', label: 'بدون دسته' },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];

  const stageFilterOptions = [
    { value: '', label: 'همه مراحل' },
    ...Array.from({ length: 20 }, (_, i) => ({ value: String(i + 1), label: `مرحله ${formatFaNumber(i + 1)}` })),
  ];
  const stageRowOptions = [
    { value: '', label: 'UNCLASSIFIED' },
    ...Array.from({ length: 20 }, (_, i) => ({ value: String(i + 1), label: `مرحله ${formatFaNumber(i + 1)}` })),
  ];

  const summary = catalog?.summary || null;
  const items = Array.isArray(catalog?.items) ? catalog.items : [];
  const filteredTotal = Number(catalog?.filteredTotal || 0);
  const cursor = Number(catalog?.cursor ?? query.cursor ?? 0);
  const limit = Number(catalog?.limit ?? query.limit ?? 25);
  const canPrev = cursor > 0 && !busy;
  const canNext = Boolean(catalog?.hasMore) && !busy;

  const summaryNode = summary
    ? el(
        'div',
        {
          style: {
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
            gap: '8px',
          },
        },
        ...[
          { label: 'کل فارسی', val: summary.totalFa },
          { label: 'طبقه‌بندی‌شده', val: summary.classifiedFa },
          { label: 'UNCLASSIFIED', val: summary.unclassifiedFa },
          { label: 'چندمعادل (ES>1)', val: summary.multiEquivalentFa },
        ].map((tile) =>
          el(
            'div',
            {
              className: 'card',
              style: { padding: '10px 12px', gap: '4px', display: 'flex', flexDirection: 'column' },
            },
            el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, tile.label),
            el('strong', { style: { fontSize: '1.25rem' } }, formatFaNumber(tile.val || 0))
          )
        )
      )
    : null;

  const filterForm = el(
    'form',
    {
      className: 'stack',
      'data-admin-filter': 'true',
      onSubmit: (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        actions.loadAdminPersianCatalog({
          q: String(fd.get('q') || '').trim(),
          classification: String(fd.get('classification') || 'unclassified'),
          stage: String(fd.get('stage') || ''),
          difficulty: String(fd.get('difficulty') || ''),
          ambiguity: String(fd.get('ambiguity') || 'all'),
          cursor: 0,
        });
      },
    },
    el(
      'div',
      {
        style: {
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '8px',
        },
      },
      el('input', {
        type: 'search',
        name: 'q',
        className: 'input',
        placeholder: 'جست‌وجو فارسی یا اسپانیایی…',
        value: query.q || '',
        maxlength: 120,
      }),
      el(
        'select',
        { name: 'classification', className: 'input', 'aria-label': 'وضعیت طبقه‌بندی' },
        ...[
          ['unclassified', 'فقط UNCLASSIFIED'],
          ['classified', 'فقط طبقه‌بندی‌شده'],
          ['all', 'همه مدخل‌ها'],
        ].map(([v, label]) => el('option', { value: v, selected: (query.classification || 'unclassified') === v }, label))
      ),
      el(
        'select',
        { name: 'stage', className: 'input', 'aria-label': 'فیلتر مرحله' },
        ...stageFilterOptions.map((o) => el('option', { value: o.value, selected: String(query.stage || '') === o.value }, o.label))
      ),
      el(
        'select',
        { name: 'difficulty', className: 'input', 'aria-label': 'فیلتر سختی' },
        el('option', { value: '', selected: !query.difficulty }, 'همه سختی‌ها'),
        ...DIFFICULTY_OPTIONS.map((o) => el('option', { value: o.value, selected: String(query.difficulty || '') === o.value }, o.label))
      ),
      el(
        'select',
        { name: 'ambiguity', className: 'input', 'aria-label': 'فیلتر ابهام' },
        ...[
          ['all', 'همه ساختارها'],
          ['multi_equivalent', 'چندمعادل (ES>1)'],
          ['compound', 'مدخل مرکب (/ یا ،)'],
        ].map(([v, label]) => el('option', { value: v, selected: (query.ambiguity || 'all') === v }, label))
      )
    ),
    el(
      'div',
      { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' } },
      el(
        'button',
        { type: 'submit', className: 'btn btn-primary', disabled: busy },
        busy ? 'در حال بارگذاری…' : catalog ? 'اعمال فیلتر و بازخوانی' : 'بارگذاری فهرست مستقل فارسی'
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn',
          disabled: busy,
          onClick: () =>
            actions.loadAdminPersianCatalog({
              q: '',
              classification: 'unclassified',
              stage: '',
              difficulty: '',
              ambiguity: 'all',
              cursor: 0,
            }),
        },
        'پاک کردن فیلترها'
      )
    )
  );

  const batchBar = pendingIds.length > 0
    ? el(
        'div',
        {
          className: 'card stack',
          style: { borderColor: 'var(--primary-color, #2563eb)', padding: '12px' },
        },
        el(
          'div',
          { style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '8px', alignItems: 'center' } },
          el('strong', {}, `${formatFaNumber(pendingIds.length)} مدخل فارسی دارای تغییر ذخیره‌نشده`),
          el(
            'button',
            {
              type: 'button',
              className: 'btn',
              disabled: busy,
              onClick: () => actions.clearAdminPersianCatalogEdits(),
            },
            'لغو تغییرات'
          )
        ),
        el('input', {
          type: 'text',
          className: 'input',
          placeholder: 'یادداشت نسخه (اختیاری، مثلاً دسته‌بندی مرحله ۱ فارسی)',
          value: state.adminPersianCatalogNote || '',
          maxlength: 300,
          onInput: (e) => actions.setAdminPersianCatalogNote(e.target.value),
        }),
        el(
          'div',
          { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } },
          el(
            'button',
            {
              type: 'button',
              className: 'btn',
              disabled: busy,
              onClick: () => actions.previewAdminPersianCatalogEdits(),
            },
            'پیش‌نمایش تغییرات (Dry-run)'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary',
              disabled: busy,
              onClick: () => actions.saveAdminPersianCatalogEdits(null),
            },
            busy ? 'در حال ثبت…' : 'اعمال نهایی در یک نسخه جدید'
          )
        )
      )
    : null;

  const previewNode = preview?.changes
    ? el(
        'div',
        { className: 'card stack', style: { padding: '12px' } },
        el(
          'strong',
          {},
          `پیش‌نمایش قبل از ثبت: ${formatFaNumber(preview.wouldUpdateCount || 0)} مدخل تغییر خواهد کرد`
        ),
        ...preview.changes.map((chg) =>
          el(
            'div',
            { style: { fontSize: '0.84rem', borderTop: '1px solid var(--border-color, #e2e8f0)', paddingTop: '6px' } },
            el('strong', { dir: 'rtl' }, chg.text || chg.id),
            el(
              'div',
              { className: 'muted', style: { marginTop: '2px' } },
              Object.entries(chg.diff || {})
                .map(([field, pair]) => {
                  const lbl = DIFF_FIELD_LABELS[field] || field;
                  return `${lbl}: ${formatDiffVal(field, pair?.from, categoryMap)} ← ${formatDiffVal(field, pair?.to, categoryMap)}`;
                })
                .join(' • ')
            )
          )
        )
      )
    : null;

  const paginationNode = catalog?.schemaReady
    ? el(
        'div',
        { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', justifyContent: 'space-between' } },
        el(
          'span',
          { className: 'muted', style: { fontSize: '0.85rem' } },
          `نتایج فیلترشده: ${formatFaNumber(filteredTotal)} • نمایش ${items.length > 0 ? formatFaNumber(cursor + 1) : formatFaNumber(0)} تا ${formatFaNumber(cursor + items.length)} • آخرین نسخه: ${formatFaNumber(catalog.latestRevision || 0)}`
        ),
        el(
          'div',
          { style: { display: 'flex', gap: '8px' } },
          el(
            'button',
            {
              type: 'button',
              className: 'btn',
              disabled: !canPrev,
              onClick: () => actions.loadAdminPersianCatalog({ cursor: Math.max(0, cursor - limit) }),
            },
            'قبلی'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn',
              disabled: !canNext,
              onClick: () => actions.loadAdminPersianCatalog({ cursor: catalog.nextCursor ?? cursor + limit }),
            },
            'بعدی'
          )
        )
      )
    : null;

  const rowsNode = !catalog
    ? el('p', { className: 'muted', style: { margin: 0 } }, 'برای مشاهده و ویرایش مستقل واژگان فارسی، روی «بارگذاری فهرست مستقل فارسی» بزنید.')
    : !catalog.schemaReady
      ? el('p', { className: 'muted', style: { margin: 0, color: 'var(--danger-color, #b91c1c)' } }, 'اسکیمای دوزبانه (مهاجرت 021 به بعد) هنوز روی سرور اعمال نشده است.')
      : items.length === 0
        ? el('p', { className: 'muted', style: { margin: 0 } }, 'مدخل فارسی با این فیلترها پیدا نشد.')
        : el(
            'div',
            { className: 'stack', style: { gap: '10px' } },
            ...items.map((item) => {
              const rowEdit = edits[item.id] || {};
              const hasRowEdit = Object.keys(rowEdit).length > 0;
              const effStage = Object.prototype.hasOwnProperty.call(rowEdit, 'priorityStage')
                ? rowEdit.priorityStage
                : item.priorityStage;
              const effDiff = Object.prototype.hasOwnProperty.call(rowEdit, 'defaultDifficulty')
                ? rowEdit.defaultDifficulty
                : item.defaultDifficulty;
              const effRole = Object.prototype.hasOwnProperty.call(rowEdit, 'grammarRole')
                ? rowEdit.grammarRole
                : item.grammarRole;
              const effNeg = Object.prototype.hasOwnProperty.call(rowEdit, 'isNegative')
                ? rowEdit.isNegative
                : item.isNegative;
              const effCat = Object.prototype.hasOwnProperty.call(rowEdit, 'primaryCategoryId')
                ? rowEdit.primaryCategoryId
                : item.primaryCategoryId;
              const equivalents = Array.isArray(item.equivalents) ? item.equivalents : [];

              return el(
                'div',
                {
                  className: 'card stack',
                  style: {
                    padding: '12px',
                    gap: '8px',
                    borderColor: hasRowEdit ? 'var(--primary-color, #2563eb)' : undefined,
                  },
                },
                el(
                  'div',
                  { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', justifyContent: 'space-between' } },
                  el(
                    'div',
                    { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' } },
                    el('strong', { dir: 'rtl', style: { fontSize: '1.02rem' } }, item.text),
                    el(
                      'span',
                      {
                        className: 'chip',
                        style: {
                          fontSize: '0.72rem',
                          padding: '2px 8px',
                        },
                      },
                      effStage === null || effStage === undefined
                        ? 'UNCLASSIFIED'
                        : `مرحله ${formatFaNumber(effStage)}`
                    ),
                    hasRowEdit
                      ? el('span', { style: { fontSize: '0.75rem', color: 'var(--primary-color, #2563eb)' } }, 'ویرایش‌شده')
                      : null
                  ),
                  el(
                    'button',
                    {
                      type: 'button',
                      className: 'btn btn-primary',
                      disabled: busy || !hasRowEdit,
                      style: { fontSize: '0.8rem', padding: '5px 12px' },
                      onClick: () => actions.saveAdminPersianCatalogEdits(item.id),
                    },
                    'ذخیره این مدخل'
                  )
                ),
                equivalents.length > 0
                  ? el(
                      'div',
                      { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' } },
                      el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, `معادل‌های اسپانیایی (${formatFaNumber(equivalents.length)}):`),
                      ...equivalents.map((eq) =>
                        el(
                          'bdi',
                          {
                            dir: 'ltr',
                            className: 'chip es-text',
                            style: { fontSize: '0.78rem', padding: '2px 8px' },
                            title: eq.note || '',
                          },
                          eq.text
                        )
                      )
                    )
                  : el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, 'بدون معادل فعال اسپانیایی'),
                el(
                  'div',
                  {
                    style: {
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                      gap: '8px',
                      alignItems: 'center',
                    },
                  },
                  el(
                    'label',
                    { className: 'stack', style: { gap: '3px', fontSize: '0.74rem' } },
                    'مرحله مستقل فارسی',
                    makeSelect(
                      stageRowOptions,
                      effStage === null || effStage === undefined ? '' : String(effStage),
                      (val) => actions.setAdminPersianCatalogEdit(item, 'priorityStage', val),
                      busy,
                      `مرحله فارسی ${item.text}`
                    )
                  ),
                  el(
                    'label',
                    { className: 'stack', style: { gap: '3px', fontSize: '0.74rem' } },
                    'سختی پایه',
                    makeSelect(
                      DIFFICULTY_OPTIONS,
                      effDiff || 'EASY',
                      (val) => actions.setAdminPersianCatalogEdit(item, 'defaultDifficulty', val),
                      busy,
                      `سختی فارسی ${item.text}`
                    )
                  ),
                  el(
                    'label',
                    { className: 'stack', style: { gap: '3px', fontSize: '0.74rem' } },
                    'نقش دستوری',
                    makeSelect(
                      GRAMMAR_ROLE_OPTIONS,
                      effRole || '',
                      (val) => actions.setAdminPersianCatalogEdit(item, 'grammarRole', val),
                      busy,
                      `نقش دستوری فارسی ${item.text}`
                    )
                  ),
                  el(
                    'label',
                    { className: 'stack', style: { gap: '3px', fontSize: '0.74rem' } },
                    'دسته اصلی',
                    makeSelect(
                      categoryOptions,
                      effCat || '',
                      (val) => actions.setAdminPersianCatalogEdit(item, 'primaryCategoryId', val),
                      busy,
                      `دسته فارسی ${item.text}`
                    )
                  ),
                  el(
                    'label',
                    {
                      style: {
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '0.82rem',
                        paddingTop: '14px',
                        cursor: 'pointer',
                      },
                    },
                    el('input', {
                      type: 'checkbox',
                      checked: Boolean(effNeg),
                      disabled: busy,
                      onChange: (e) => actions.setAdminPersianCatalogEdit(item, 'isNegative', Boolean(e.target.checked)),
                    }),
                    'حالت نفی'
                  )
                )
              );
            })
          );

  return el(
    'div',
    { className: 'card stack' },
    el('h3', { style: { margin: 0 } }, 'مدیریت مستقل کاتالوگ فارسی (FA)'),
    el(
      'p',
      { className: 'muted', style: { margin: 0, fontSize: '0.86rem' } },
      'فراداده آموزشی کلمات فارسی (مرحله ۱ تا ۲۰، سختی پایه، نقش دستوری، دسته اصلی و حالت نفی) کاملاً مستقل از اسپانیایی ویرایش می‌شود. هیچ مقداری از اسپانیایی کپی نمی‌شود و موارد بررسی‌نشده به‌صورت UNCLASSIFIED می‌مانند.'
    ),
    summaryNode,
    filterForm,
    error
      ? el(
          'div',
          {
            className: 'card',
            style: { borderColor: 'var(--danger-color, #b91c1c)', color: 'var(--danger-color, #b91c1c)', padding: '10px' },
          },
          String(error)
        )
      : null,
    batchBar,
    previewNode,
    paginationNode,
    rowsNode
  );
}
