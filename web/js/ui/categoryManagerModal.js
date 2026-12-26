/**
 * Personal Category Manager Modal extracted from views.js (single-responsibility UI module).
 */

import { clear, el, formatFaNumber, svgIcon } from '../core/dom.js';
import { extractSecondTextToNote } from '../domain/fieldValidation.js';

/**
 * Personal Category Manager Modal (Android parity: create, rename, delete personal categories).
 */
export function buildCategoryManagerModal(ctx) {
  const { state, actions } = ctx;
  let editingId = null;
  let editingName = '';
  let busy = false;

  const host = el('div', { className: 'modal-card stack' });

  function countWordsInCategory(catId) {
    let cnt = 0;
    for (const c of state.allConcepts || []) {
      if (c.active === false) continue;
      const ids = Array.isArray(c.categoryIds) ? c.categoryIds : [];
      if (c.categoryId === catId || ids.includes(catId)) cnt++;
    }
    return cnt;
  }

  function renderBody() {
    clear(host);
    const personalCats = (state.categories || []).filter((c) => c.scope === 'personal');
    const newInput = el('input', {
      type: 'text',
      id: 'new-cat-mgr-input',
      className: 'input',
      placeholder: 'نام دسته‌بندی شخصی جدید (مثلاً اصطلاحات سفر)...',
      disabled: busy,
    });

    const createForm = el('form', {
      className: 'row',
      style: { gap: '8px', alignItems: 'stretch' },
      onSubmit: async (e) => {
        e.preventDefault();
        if (busy) return;
        const val = String(newInput.value || '').trim();
        if (!val) return;
        busy = true;
        renderBody();
        try {
          await actions.createPersonalCategoryInline(val);
        } finally {
          busy = false;
          if (host.isConnected) renderBody();
        }
      },
    },
      el('div', { style: { flex: '1 1 200px' } }, newInput),
      el('button', {
        type: 'submit',
        className: 'btn btn-primary btn-sm',
        disabled: busy,
        style: { minHeight: '44px' },
      }, svgIcon('plus', 16), 'افزودن')
    );

    const listEl = personalCats.length === 0
      ? el('div', { className: 'empty-state', style: { padding: '20px 12px' } },
          'هنوز دسته‌بندی شخصی نساخته‌اید. از کادر بالا یک دسته‌بندی جدید اضافه کنید.'
        )
      : el('div', { className: 'stack', style: { gap: '8px', maxHeight: '320px', overflowY: 'auto' } },
          ...personalCats.map((cat) => {
            const wordCount = countWordsInCategory(cat.id);
            const isEditing = editingId === cat.id;

            if (isEditing) {
              const editInput = el('input', {
                type: 'text',
                className: 'input',
                value: editingName,
                disabled: busy,
                onInput: (e) => { editingName = e.target.value; },
              });
              return el('div', { className: 'cat-manager-row' },
                el('div', { style: { flex: '1 1 180px' } }, editInput),
                el('div', { className: 'row', style: { gap: '6px' } },
                  el('button', {
                    type: 'button',
                    className: 'btn btn-primary btn-sm',
                    disabled: busy,
                    onClick: async () => {
                      const clean = String(editingName || '').trim();
                      if (!clean) return;
                      busy = true;
                      renderBody();
                      try {
                        await actions.renamePersonalCategory(cat.id, clean);
                        editingId = null;
                      } finally {
                        busy = false;
                        if (host.isConnected) renderBody();
                      }
                    },
                  }, 'ذخیره'),
                  el('button', {
                    type: 'button',
                    className: 'btn btn-ghost btn-sm',
                    disabled: busy,
                    onClick: () => { editingId = null; renderBody(); },
                  }, 'لغو')
                )
              );
            }

            return el('div', { className: 'cat-manager-row' },
              el('div', { style: { minWidth: 0, flex: 1 } },
                el('strong', { style: { display: 'block', fontSize: '0.92rem' } }, cat.name),
                el('span', { className: 'muted', style: { fontSize: '0.76rem' } },
                  `${formatFaNumber(wordCount)} واژه`
                )
              ),
              el('div', { className: 'row', style: { gap: '6px', flexShrink: 0 } },
                el('button', {
                  type: 'button',
                  className: 'btn btn-secondary btn-sm',
                  disabled: busy,
                  onClick: () => {
                    editingId = cat.id;
                    editingName = cat.name;
                    renderBody();
                  },
                }, 'ویرایش نام'),
                el('button', {
                  type: 'button',
                  className: 'btn btn-danger btn-sm',
                  disabled: busy,
                  onClick: async () => {
                    if (!window.confirm(`دسته‌بندی «${cat.name}» حذف شود؟ (کلمات داخل آن حفظ می‌شوند و فقط از این دسته جدا خواهند شد)`)) {
                      return;
                    }
                    busy = true;
                    renderBody();
                    try {
                      await actions.deletePersonalCategory(cat.id);
                    } finally {
                      busy = false;
                      if (host.isConnected) renderBody();
                    }
                  },
                }, 'حذف')
              )
            );
          })
        );

    host.appendChild(
      el('div', { className: 'row-between' },
        el('h3', { style: { margin: 0 } }, 'مدیریت دسته‌بندی‌های شخصی'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
      )
    );
    host.appendChild(
      el('p', { className: 'muted', style: { margin: 0, fontSize: '0.82rem' } },
        'دسته‌بندی‌های شخصی شما با نسخه اندروید نیز همگام‌سازی می‌شوند. هنگام حذف یک دسته، کلمات شما حذف نخواهند شد.'
      )
    );
    host.appendChild(createForm);
    host.appendChild(listEl);
  }

  renderBody();
  return host;
}
