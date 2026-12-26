/**
 * Word detail modal extracted from views.js (single-responsibility UI module).
 */

import { clear, el, formatFaNumber, speakSpanish, svgIcon } from '../core/dom.js';
import {
  BIDIRECTIONAL_RELATION_TYPES,
  extractConceptTexts,
  RELATION_TYPE_LABELS,
} from '../core/reviewEngine.js';
import { DIFF_LABELS, STAGE_LABELS, formatWebDueText } from './viewConstants.js';

export function buildWordDetailModal(ctx, concept) {
  const { state, actions } = ctx;
  const { esRows, faRows, primaryEs } = extractConceptTexts(concept);
  const lsN = state.learningMap.get(`${concept.id}:NORMAL`);
  const lsR = state.learningMap.get(`${concept.id}:REVERSE`);
  const dsN = state.difficultyMap.get(`${concept.id}:NORMAL`);
  const dsR = state.difficultyMap.get(`${concept.id}:REVERSE`);
  const focusEntry = state.focusMap?.get(concept.id) || null;
  const isFocused = Boolean(focusEntry);
  const relations = state.relationsByConcept?.get(concept.id) || [];

  const focusNoteInput = el('input', {
    type: 'text',
    className: 'input',
    value: focusEntry?.note || '',
    placeholder: 'یادداشت تمرکز شخصی (اختیاری)...',
  });

  // Inline relation builder state & DOM nodes
  let selectedTarget = null;
  let relType = 'SYNONYM';
  let relBidirectional = true;
  let showAddRelation = false;

  const pickerResultsBox = el('div', { className: 'relation-picker-results' });
  const selectedTargetLabel = el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } }, 'هنوز واژه مقصدی انتخاب نشده است.');
  const bidirCheckbox = el('input', {
    type: 'checkbox',
    checked: relBidirectional,
    onChange: (e) => { relBidirectional = Boolean(e.target.checked); },
  });
  const relNoteInput = el('input', {
    type: 'text',
    className: 'input',
    placeholder: 'توضیح کوتاه ارتباط (اختیاری)...',
  });

  const refreshTargetPicker = (queryText) => {
    clear(pickerResultsBox);
    const q = String(queryText || '').trim().toLowerCase();
    if (!q) {
      pickerResultsBox.appendChild(
        el('div', { className: 'muted', style: { fontSize: '0.78rem', padding: '6px 8px' } }, 'برای یافتن واژه مقصد، بخشی از متن اسپانیایی یا فارسی را بنویسید.')
      );
      return;
    }
    const matches = [];
    for (const cand of state.allConcepts || []) {
      if (!cand || cand.active === false || cand.id === concept.id) continue;
      const { primaryEs: cEs, combinedFa: cFa } = extractConceptTexts(cand);
      if (
        String(cEs || '').toLowerCase().includes(q)
        || String(cFa || '').toLowerCase().includes(q)
      ) {
        matches.push({ concept: cand, es: cEs, fa: cFa });
        if (matches.length >= 12) break;
      }
    }
    if (matches.length === 0) {
      pickerResultsBox.appendChild(
        el('div', { className: 'muted', style: { fontSize: '0.78rem', padding: '6px 8px' } }, 'واژه‌ای یافت نشد.')
      );
      return;
    }
    for (const m of matches) {
      const isSelected = selectedTarget?.id === m.concept.id;
      pickerResultsBox.appendChild(
        el('button', {
          type: 'button',
          className: `relation-picker-item ${isSelected ? 'active' : ''}`,
          onClick: () => {
            selectedTarget = m.concept;
            selectedTargetLabel.textContent = `مقصد انتخاب‌شده: ${m.es} (${m.fa})`;
            refreshTargetPicker(queryText);
          },
        },
          el('span', { className: 'es-text', style: { fontWeight: 700 } }, m.es),
          el('span', { className: 'muted', style: { fontSize: '0.8rem' } }, m.fa)
        )
      );
    }
  };
  refreshTargetPicker('');

  const addRelFormWrap = el('div', { className: 'focus-pool-banner stack', style: { display: 'none', gap: '8px' } },
    el('div', { className: 'row-between' },
      el('strong', { style: { fontSize: '0.86rem' } }, 'اتصال جدید به واژه دیگر'),
      el('button', {
        type: 'button',
        className: 'btn btn-ghost btn-sm',
        onClick: () => { showAddRelation = false; addRelFormWrap.style.display = 'none'; },
      }, 'بستن')
    ),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', {}, 'نوع ارتباط'),
        el('select', {
          className: 'select',
          value: relType,
          onChange: (e) => {
            relType = e.target.value;
            relBidirectional = BIDIRECTIONAL_RELATION_TYPES.has(relType);
            bidirCheckbox.checked = relBidirectional;
          },
        },
          ...Object.entries(RELATION_TYPE_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: relType === k }, lbl)
          )
        )
      ),
      el('div', { className: 'field', style: { justifyContent: 'flex-end' } },
        el('label', { className: 'toggle-check-card' },
          bidirCheckbox,
          el('span', {}, 'ارتباط دوطرفه (متقابل)')
        )
      )
    ),
    el('input', {
      type: 'search',
      className: 'input',
      placeholder: 'جستجوی واژه مقصد (اسپانیایی یا فارسی)...',
      onInput: (e) => refreshTargetPicker(e.target.value),
    }),
    pickerResultsBox,
    selectedTargetLabel,
    relNoteInput,
    el('button', {
      type: 'button',
      className: 'btn btn-primary btn-sm',
      onClick: async () => {
        if (!selectedTarget) return;
        await actions.addPersonalRelation({
          sourceConceptId: concept.id,
          targetConceptId: selectedTarget.id,
          relationType: relType,
          isBidirectional: relBidirectional,
          note: relNoteInput.value,
        });
      },
    }, svgIcon('link', 15), 'ثبت ارتباط معنایی')
  );

  const isFaPrompt = String(concept.languageCode || '').toLowerCase() === 'fa';
  const faPromptTitle = concept.fullText || faRows[0]?.text || '';
  const detailHeading = isFaPrompt
    ? el('div', { className: 'row-between', style: { gap: '10px' } },
        el('h2', { className: 'fa-text', dir: 'rtl', style: { margin: 0, fontSize: '1.6rem' } }, faPromptTitle),
        el('span', { className: 'badge badge-primary' }, 'fa ← es')
      )
    : el('div', { className: 'row-between', style: { gap: '10px' } },
        el('h2', { className: 'es-text', dir: 'ltr', style: { margin: 0, fontSize: '1.6rem' } }, primaryEs),
        primaryEs ? el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => speakSpanish(primaryEs, state.settings),
        }, svgIcon('volume', 16), 'تلفظ') : null
      );
  const detailTranslations = isFaPrompt
    ? el('div', { className: 'translation-list' },
        ...esRows.map((row) =>
          el('div', { className: 'translation-item stack', style: { gap: '4px' } },
            el('div', { className: 'row-between', style: { gap: '8px' } },
              el('div', { className: 'translation-item-main es-text', dir: 'ltr' }, row.text),
              state.settings.ttsEnabled !== false
                ? el('button', {
                    type: 'button',
                    className: 'btn btn-secondary btn-sm',
                    'aria-label': `تلفظ ${row.text}`,
                    onClick: () => speakSpanish(row.text, state.settings),
                  }, svgIcon('volume', 14))
                : null
            ),
            row.note ? el('div', { className: 'translation-item-note' }, row.note) : null
          )
        )
      )
    : el('div', { className: 'translation-list' },
        ...faRows.map((row) =>
          el('div', { className: 'translation-item' },
            el('div', { className: 'translation-item-main', dir: 'rtl' }, row.text),
            row.note ? el('div', { className: 'translation-item-note' }, row.note) : null
          )
        )
      );

  return el('div', { className: 'modal-card stack' },
    el('div', { className: 'row-between' },
      el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        el('span', { className: 'badge' }, concept.entryType || 'WORD'),
        concept.scope === 'personal'
          ? el('span', { className: 'badge badge-primary' }, 'واژه شخصی')
          : el('span', { className: 'badge badge-success' }, isFaPrompt ? 'نسخه خواندنی دوزبانه' : 'کتابخانهٔ عمومی')
      ),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.closeModal() }, 'بستن')
    ),
    detailHeading,
    detailTranslations,
    (!isFaPrompt && esRows.length > 1)
      ? el('div', { className: 'text-sm text-muted', dir: 'ltr' }, `املاهای دیگر: ${esRows.slice(1).map((r) => r.text).join('، ')}`)
      : null,
    el('div', { className: 'focus-pool-banner stack', style: { gap: '8px' } },
      el('div', { className: 'row-between' },
        el('div', { className: 'row', style: { gap: '6px' } },
          svgIcon(isFocused ? 'star' : 'starOutline', 17),
          el('strong', { style: { fontSize: '0.86rem' } },
            isFocused ? 'این واژه در مخزن کلمات مهم است' : 'افزودن به مخزن کلمات مهم'
          )
        ),
        el('button', {
          type: 'button',
          className: `btn btn-sm ${isFocused ? 'btn-secondary' : 'btn-primary'}`,
          onClick: () => actions.toggleFocusConcept(concept.id),
        }, isFocused ? 'برداشتن تیک مهم' : 'تیک‌زدن مهم ★')
      ),
      el('div', { className: 'row', style: { gap: '8px' } },
        focusNoteInput,
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.saveFocusNote(concept.id, focusNoteInput.value),
        }, 'ذخیره یادداشت')
      )
    ),
    el('div', { className: 'stack', style: { gap: '8px' } },
      el('div', { className: 'row-between' },
        el('div', { className: 'row', style: { gap: '6px' } },
          svgIcon('link', 17),
          el('strong', { style: { fontSize: '0.9rem' } }, `کلمات مرتبط (${formatFaNumber(relations.length)})`)
        ),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => {
            showAddRelation = !showAddRelation;
            addRelFormWrap.style.display = showAddRelation ? 'flex' : 'none';
          },
        }, svgIcon('plus', 15), 'افزودن ارتباط')
      ),
      addRelFormWrap,
      relations.length > 0
        ? el('div', { className: 'relation-list' },
            ...relations.map((rel) => {
              const typeLabel = RELATION_TYPE_LABELS[rel.relationType] || rel.relationType;
              const dirLabel = rel.isBidirectional ? 'متقابل' : (rel.isIncoming ? 'ورودی' : 'خروجی');
              return el('div', { className: 'relation-row' },
                el('div', { className: 'relation-row-main' },
                  el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
                    el('span', { className: 'status-pill tone-purple' }, typeLabel),
                    el('span', { className: 'badge' },
                      rel.isBidirectional ? svgIcon('bidirectional', 12) : null,
                      dirLabel
                    ),
                    rel.source === 'USER' ? el('span', { className: 'status-pill tone-blue' }, 'شخصی') : null
                  ),
                  el('button', {
                    type: 'button',
                    className: 'relation-target-btn',
                    disabled: !rel.relatedConcept,
                    onClick: () => rel.relatedConcept && actions.openWordDetailModal(rel.relatedConcept),
                  },
                    el('span', { className: 'es-text', style: { fontWeight: 700 } }, rel.relatedEs || rel.relatedConceptId),
                    rel.relatedFa ? el('span', { className: 'muted', style: { fontSize: '0.8rem' } }, ` — ${rel.relatedFa}`) : null
                  ),
                  rel.note ? el('div', { className: 'muted', style: { fontSize: '0.76rem' } }, rel.note) : null
                ),
                el('div', { className: 'row', style: { gap: '4px', flexShrink: 0 } },
                  rel.relatedEs
                    ? el('button', {
                        type: 'button',
                        className: 'speak-icon-btn',
                        title: 'تلفظ',
                        'aria-label': 'تلفظ واژه مرتبط',
                        onClick: () => speakSpanish(rel.relatedEs, state.settings),
                      }, svgIcon('volume', 18))
                    : null,
                  rel.source === 'USER'
                    ? el('button', {
                        type: 'button',
                        className: 'btn btn-ghost btn-sm',
                        style: { color: 'var(--danger)' },
                        onClick: () => actions.deletePersonalRelation(rel.id),
                      }, 'حذف')
                    : null
                )
              );
            })
          )
        : el('div', { className: 'muted', style: { fontSize: '0.82rem' } },
            'هنوز ارتباط معنایی برای این واژه ثبت نشده است.'
          )
    ),
    el('div', { className: 'grid-2' },
      el('div', { className: 'stat-tile' },
        el('div', { className: 'stat-label' }, 'اسپانیایی ← فارسی'),
        el('strong', {}, STAGE_LABELS[lsN?.stage || 'DAILY']),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, `مرور بعدی: ${formatWebDueText(lsN)}`),
        el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, `دشواری: ${DIFF_LABELS[dsN?.currentDifficulty || concept.defaultDifficulty || 'EASY']}`)
      ),
      el('div', { className: 'stat-tile' },
        el('div', { className: 'stat-label' }, 'فارسی ← اسپانیایی'),
        el('strong', {}, STAGE_LABELS[lsR?.stage || 'DAILY']),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, `مرور بعدی: ${formatWebDueText(lsR)}`),
        el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, `دشواری: ${DIFF_LABELS[dsR?.currentDifficulty || concept.defaultDifficulty || 'EASY']}`)
      )
    ),
    concept.scope === 'personal'
      ? el('div', { className: 'stack', style: { gap: '8px' } },
          concept.active === false
            ? el('div', { className: 'alert-warning' },
                'این واژه در سطل زباله قرار دارد و در جلسات مرور عادی شرکت داده نمی‌شود.'
              )
            : null,
          el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
            concept.active === false
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-primary',
                  onClick: () => actions.reactivatePersonalWord(concept),
                }, 'بازیابی واژه ♻️')
              : null,
            el('button', {
              type: 'button',
              className: concept.active === false ? 'btn btn-secondary' : 'btn btn-primary',
              onClick: () => actions.openPersonalWordModal(concept),
            }, 'ویرایش واژه'),
            concept.active !== false
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-danger',
                  onClick: () => actions.deletePersonalWord(concept),
                }, 'انتقال به سطل زباله')
              : null
          )
        )
      : (state.user?.role === 'admin' && !isFaPrompt)
        ? (() => {
            const draft = state.adminDraftsMap?.get(concept.id) || null;
            return el('div', { className: 'stack' },
              draft
                ? el('div', { className: 'alert-warning row-between' },
                    el('span', {},
                      draft.operation === 'delete'
                        ? 'این واژه در صف بایگانی نسخه بعدی قرار دارد (هنوز منتشر نشده است).'
                        : 'این واژه در صف ویرایش نسخه بعدی قرار دارد (هنوز برای کاربران منتشر نشده است).'
                    ),
                    el('button', {
                      type: 'button',
                      className: 'btn btn-ghost btn-sm',
                      onClick: () => actions.adminRemoveDraft(concept.id, true),
                    }, 'لغو پیش‌نویس')
                  )
                : null,
              el('div', { className: 'row' },
                el('button', {
                  type: 'button',
                  className: 'btn btn-primary',
                  onClick: () => actions.openGlobalWordModal(concept),
                }, draft?.operation === 'upsert' ? 'ادامه ویرایش پیش‌نویس' : 'ویرایش در کتابخانهٔ عمومی'),
                el('button', {
                  type: 'button',
                  className: 'btn btn-danger',
                  onClick: () => actions.adminStageGlobalDelete(concept),
                }, 'بایگانی از کتابخانهٔ عمومی')
              )
            );
          })()
        : null
  );
}
