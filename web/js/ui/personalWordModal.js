/**
 * Personal word create/edit modal extracted from views.js (single-responsibility UI module).
 */

import { el } from '../core/dom.js';
import { extractConceptTexts } from '../core/reviewEngine.js';
import {
  mergePersonalWordCategoryIds,
  mergePersonalWordContents,
} from '../domain/backupMerge.js';
import { DIFF_LABELS, ENTRY_TYPE_LABELS } from './viewConstants.js';

export function buildPersonalWordModal(ctx, editingConcept) {
  const { state, actions } = ctx;
  const isEdit = Boolean(editingConcept);
  const { primaryEs, faRows } = isEdit ? extractConceptTexts(editingConcept) : { primaryEs: '', faRows: [] };

  const form = el('form', {
    className: 'modal-card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const esText = String(fd.get('es') || '').trim();
      const faLines = String(fd.get('fa') || '').split('\n').map((s) => s.trim()).filter(Boolean);
      const note = String(fd.get('note') || '').trim() || null;
      const entryType = String(fd.get('entryType') || 'WORD');
      const grammarRole = editingConcept?.grammarRole || null;
      const isNegative = Boolean(editingConcept?.isNegative);
      const diff = String(fd.get('difficulty') || 'MEDIUM');
      const catId = String(fd.get('categoryId') || '') || null;
      if (!esText || faLines.length === 0) return;

      const contents = mergePersonalWordContents(editingConcept?.contents, [
        { languageCode: 'es', contentType: 'term', text: esText, translationIndex: 0 },
        ...faLines.map((line, i) => ({
          languageCode: 'fa',
          contentType: 'translation',
          text: line,
          note: i === 0 ? note : null,
          translationIndex: i,
        })),
      ]);
      const preservedCategoryIds = mergePersonalWordCategoryIds(editingConcept, catId);

      await actions.savePersonalWord(editingConcept?.id || null, {
        entryType,
        grammarRole,
        isNegative,
        defaultDifficulty: diff,
        categoryId: catId || preservedCategoryIds[0] || null,
        categoryIds: preservedCategoryIds,
        contents,
      });
    },
  },
    el('div', { className: 'row-between' },
      el('h3', { style: { margin: 0 } }, isEdit ? 'ویرایش کلمه شخصی' : 'افزودن کلمه شخصی جدید'),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'انصراف')
    ),
    el('div', { className: 'field' },
      el('label', { for: 'pw-es' }, 'عبارت اسپانیایی *'),
      el('input', { id: 'pw-es', name: 'es', className: 'input es-text', required: true, value: primaryEs, placeholder: 'مثلاً aprovechar' })
    ),
    el('div', { className: 'field' },
      el('label', { for: 'pw-fa' }, 'ترجمه‌های فارسی (هر ترجمه در یک خط) *'),
      el('textarea', {
        id: 'pw-fa',
        name: 'fa',
        className: 'textarea',
        required: true,
        value: faRows.map((r) => r.text).join('\n'),
        placeholder: 'بهره بردن\nغنمیت شمردن',
      })
    ),
    el('div', { className: 'field' },
      el('label', { for: 'pw-note' }, 'یادداشت یا مثال (اختیاری)'),
      el('input', { id: 'pw-note', name: 'note', className: 'input', value: faRows[0]?.note || '', placeholder: 'نکته گرامری یا مثال کاربردی' })
    ),
    el('div', { className: 'grid-3' },
      el('div', { className: 'field' },
        el('label', { for: 'pw-type' }, 'نوع کلمه'),
        el('select', { id: 'pw-type', name: 'entryType', className: 'select' },
          ...Object.entries(ENTRY_TYPE_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: (editingConcept?.entryType || 'WORD') === k }, lbl)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pw-diff' }, 'دشواری'),
        el('select', { id: 'pw-diff', name: 'difficulty', className: 'select' },
          ...Object.entries(DIFF_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: (editingConcept?.defaultDifficulty || 'MEDIUM') === k }, lbl)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pw-cat' }, 'دسته‌بندی'),
        el('select', { id: 'pw-cat', name: 'categoryId', className: 'select' },
          el('option', { value: '' }, 'بدون دسته‌بندی'),
          ...state.categories.map((c) =>
            el('option', { value: c.id, selected: editingConcept?.categoryId === c.id }, c.scope === 'personal' ? `${c.name} (شخصی)` : c.name)
          )
        )
      )
    ),
    el('button', { type: 'submit', className: 'btn btn-primary' }, isEdit ? 'ذخیره تغییرات' : 'ثبت کلمه شخصی')
  );

  return form;
}
