/**
 * Staged global vocabulary release queue card for the admin panel.
 * Extracted from web/js/ui/adminView.js for modular reuse.
 */

import { el, formatFaNumber } from '../core/dom.js';

export function renderAdminStagingCard(ctx, { drafts, currentRev, nextRev, newCount, editCount, deleteCount }) {
  const { state, actions } = ctx;

  const releaseForm = drafts.length > 0
    ? el('form', {
        className: 'stack',
        style: { borderTop: '1px solid var(--outline)', paddingTop: '14px' },
        onSubmit: async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const changelogFa = String(fd.get('changelogFa') || '').trim();
          await actions.adminPublishAllDrafts(changelogFa);
        },
      },
        el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'rel-changelog' }, 'توضیح این نسخه (Changelog فارسی — اختیاری)'),
          el('input', {
            id: 'rel-changelog',
            name: 'changelogFa',
            className: 'input',
            placeholder: `مثلاً: اصلاح ترجمه و افزودن ${formatFaNumber(drafts.length)} واژه عمومی`,
          })
        ),
        el('div', { className: 'row', style: { flexWrap: 'wrap' } },
          el('button', {
            type: 'submit',
            className: 'btn btn-primary',
            disabled: state.adminPublishBusy,
          }, state.adminPublishBusy
            ? 'در حال انتشار نسخه جدید...'
            : `انتشار نسخه جدید برای همه کاربران (نسخه ${formatFaNumber(nextRev)} — ${formatFaNumber(drafts.length)} تغییر)`)
        )
      )
    : null;

  return el('div', { className: 'card stack', id: 'admin-staging-card' },
    el('div', { className: 'row-between' },
      el('div', {},
        el('h3', { className: 'card-title', style: { margin: 0 } },
          `صف انتشار نسخه جدید فهرست عمومی (${formatFaNumber(drafts.length)} تغییر آماده)`
        ),
        el('div', { className: 'muted', style: { fontSize: '0.84rem', marginTop: '4px' } },
          `نسخه فعلی منتشرشده: نسخه ${formatFaNumber(currentRev)} • واژه جدید: ${formatFaNumber(newCount)} • ویرایش: ${formatFaNumber(editCount)} • بایگانی: ${formatFaNumber(deleteCount)}`
        )
      ),
      el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          onClick: () => actions.openGlobalWordModal(null),
        }, '+ افزودن واژه جدید به صف'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.openBatchImportModal({ defaultTarget: 'GLOBAL_QUEUE' }),
        }, 'ورود گروهی به صف 📋'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.openDifficultyCalibrationModal(),
        }, 'کالیبراسیون سطح سختی 🎯'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.openPromotePersonalToGlobalModal(),
        }, 'انتقال کتابخانه شخصی به صف'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          disabled: state.adminDraftsBusy,
          onClick: () => actions.loadAdminDrafts(true),
        }, state.adminDraftsBusy ? 'در حال دریافت...' : 'بروزرسانی صف')
      )
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.88rem' } },
      'تغییراتی که از کتابخانه (ویرایش یا بایگانی کلمات عمومی و ورود گروهی) یا از اینجا (افزودن تکی یا گروهی واژه) ثبت می‌کنید روی سرور ذخیره می‌شوند و بین همه دستگاه‌های مدیر مشترک هستند. تا زمانی که دکمه «انتشار نسخه جدید» را نزنید، شماره نسخه عمومی بالا نمی‌رود و برای کاربران آپدیت ارسال نمی‌شود.'
    ),
    releaseForm,
    drafts.length === 0
      ? el('div', { className: 'empty-state', style: { padding: '20px 12px' } },
          'صف انتشار خالی است. برای ویرایش یک واژه، از بخش «کتابخانه» روی واژه موردنظر کلیک کنید و گزینه «ویرایش در فهرست عمومی» را بزنید، یا از دکمه‌های بالا به‌صورت تکی یا گروهی واژه جدید به صف اضافه کنید.'
        )
      : el('div', { className: 'table-wrap', role: 'region', 'aria-label': 'فهرست تغییرات آماده انتشار', tabindex: '0', style: { maxHeight: 'min(420px, 50vh)', overflow: 'auto', overscrollBehavior: 'contain' } },
          el('table', { className: 'data-table' },
            el('thead', {},
              el('tr', {},
                el('th', {}, 'نوع تغییر'),
                el('th', {}, 'اسپانیایی'),
                el('th', {}, 'ترجمه‌های فارسی'),
                el('th', {}, 'ثبت‌کننده'),
                el('th', {}, 'عملیات')
              )
            ),
            el('tbody', {},
              ...drafts.slice(0, 120).map((d) => {
                const isDel = d.operation === 'delete';
                const badgeClass = isDel
                  ? 'badge-danger'
                  : d.isExistingGlobal ? 'badge-warning' : 'badge-primary';
                const badgeText = isDel
                  ? 'بایگانی'
                  : d.isExistingGlobal ? 'ویرایش' : 'واژه جدید';

                return el('tr', {},
                  el('td', {}, el('span', { className: `badge ${badgeClass}` }, badgeText)),
                  el('td', { className: 'es-text', style: { fontWeight: 700 } }, d.summaryEs || '—'),
                  el('td', {}, d.summaryFa || '—'),
                  el('td', { className: 'muted', style: { fontSize: '0.82rem' } }, d.updatedByDisplayName || 'مدیر'),
                  el('td', {},
                    el('div', { className: 'row' },
                      !isDel && d.payload
                        ? el('button', {
                            type: 'button',
                            className: 'btn btn-secondary btn-sm',
                            onClick: () => actions.openGlobalWordModal(d.payload),
                          }, 'ویرایش')
                        : null,
                      el('button', {
                        type: 'button',
                        className: 'btn btn-danger btn-sm',
                        onClick: () => actions.adminRemoveDraft(d.conceptId, false),
                      }, 'حذف از صف')
                    )
                  )
                );
              }),
              drafts.length > 120
                ? el('tr', {},
                    el('td', { colspan: '5', className: 'muted', style: { textAlign: 'center', fontSize: '0.84rem', padding: '12px' } },
                      `نمایش ۱۲۰ مورد اول از ${formatFaNumber(drafts.length)} تغییر آماده انتشار (همه موارد هنگام انتشار نسخه جدید اعمال می‌شوند).`
                    )
                  )
                : null
            )
          )
        ),
    drafts.length > 0 ? el('div', { className: 'row' },
      el('button', {
        type: 'button',
        className: 'btn btn-danger btn-sm',
        disabled: state.adminPublishBusy,
        onClick: () => actions.adminClearDrafts(),
      }, 'پاک‌سازی کل صف پیش‌نویس')
    ) : null
  );
}
