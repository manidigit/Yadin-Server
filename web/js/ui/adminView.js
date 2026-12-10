/**
 * Administrator panel view (rendered strictly when user.role === 'admin').
 * Supports server-side staged vocabulary release queue (batch edit/add/archive -> single revision),
 * user provisioning, status toggling, password resets, and verified seed import.
 */

import { el, formatFaNumber } from '../core/dom.js';

export function renderAdminView(ctx) {
  const { state, actions } = ctx;
  const users = state.adminUsers || [];
  const drafts = state.adminDrafts || [];
  const currentRev = Number(state.adminDraftMeta?.currentRevision ?? state.globalRevision ?? 0);
  const nextRev = Number(state.adminDraftMeta?.nextRevision ?? (currentRev + 1));
  const newCount = drafts.filter((d) => d.operation !== 'delete' && !d.isExistingGlobal).length;
  const editCount = drafts.filter((d) => d.operation !== 'delete' && d.isExistingGlobal).length;
  const deleteCount = drafts.filter((d) => d.operation === 'delete').length;

  // ---------------------------------------------------------------------------
  // 1. Staged Global Vocabulary Release Queue (Server-Side Drafts)
  // ---------------------------------------------------------------------------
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

  const stagingCard = el('div', { className: 'card stack', id: 'admin-staging-card' },
    el('div', { className: 'row-between' },
      el('div', {},
        el('h3', { className: 'card-title', style: { margin: 0 } },
          `صف انتشار نسخه جدید بانک عمومی (${formatFaNumber(drafts.length)} تغییر آماده)`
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
      'تغییراتی که از کتابخانه (ویرایش یا بایگانی واژگان عمومی و ورود گروهی) یا از اینجا (افزودن تکی یا گروهی واژه) ثبت می‌کنید روی سرور ذخیره می‌شوند و بین همه دستگاه‌های مدیر مشترک هستند. تا زمانی که دکمه «انتشار نسخه جدید» را نزنید، شماره نسخه عمومی بالا نمی‌رود و برای کاربران آپدیت ارسال نمی‌شود.'
    ),
    releaseForm,
    drafts.length === 0
      ? el('div', { className: 'empty-state', style: { padding: '20px 12px' } },
          'صف انتشار خالی است. برای ویرایش یک واژه، از بخش «کتابخانه» روی واژه موردنظر کلیک کنید و گزینه «ویرایش در بانک عمومی» را بزنید، یا از دکمه‌های بالا به‌صورت تکی یا گروهی واژه جدید به صف اضافه کنید.'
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

  // ---------------------------------------------------------------------------
  // 2. Users Management
  // ---------------------------------------------------------------------------
  const createUserForm = el('form', {
    className: 'card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await actions.adminCreateUser({
        username: String(fd.get('username') || '').trim(),
        email: String(fd.get('email') || '').trim() || null,
        displayName: String(fd.get('displayName') || '').trim(),
        password: String(fd.get('password') || ''),
        role: String(fd.get('role') || 'member'),
      });
      e.target.reset();
    },
  },
    el('h3', { className: 'card-title' }, 'افزودن کاربر جدید'),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', { for: 'au-user' }, 'نام کاربری *'),
        el('input', { id: 'au-user', name: 'username', className: 'input es-text', required: true, minlength: 3, placeholder: 'مثلاً ali.rezai' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-email' }, 'ایمیل (اختیاری)'),
        el('input', { id: 'au-email', name: 'email', type: 'email', className: 'input es-text', placeholder: 'ali@example.com' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-name' }, 'نام نمایشی *'),
        el('input', { id: 'au-name', name: 'displayName', className: 'input', required: true, placeholder: 'علی رضایی' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-pass' }, 'رمز عبور (حداقل ۱۰ کاراکتر) *'),
        el('input', { id: 'au-pass', name: 'password', type: 'password', className: 'input es-text', required: true, minlength: 10 })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-role' }, 'نقش'),
        el('select', { id: 'au-role', name: 'role', className: 'select' },
          el('option', { value: 'member' }, 'کاربر عادی (member)'),
          el('option', { value: 'admin' }, 'مدیر سیستم (admin)')
        )
      )
    ),
    el('button', { type: 'submit', className: 'btn btn-primary' }, 'ایجاد حساب کاربری')
  );

  const usersCard = el('div', { className: 'card stack' },
    el('div', { className: 'row-between' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, `کاربران سامانه (${formatFaNumber(users.length)})`),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.loadAdminUsers() }, 'بروزرسانی لیست')
    ),
    users.length === 0
      ? el('p', { className: 'muted' }, 'فهرست کاربران بارگذاری نشده یا خالی است.')
      : el('div', { className: 'table-wrap' },
          el('table', { className: 'data-table' },
            el('thead', {},
              el('tr', {},
                el('th', {}, 'نام نمایشی'),
                el('th', {}, 'نام کاربری / ایمیل'),
                el('th', {}, 'نقش'),
                el('th', {}, 'وضعیت'),
                el('th', {}, 'عملیات')
              )
            ),
            el('tbody', {},
              ...users.map((u) =>
                el('tr', {},
                  el('td', {}, el('strong', {}, u.displayName)),
                  el('td', { className: 'es-text' }, u.email ? `${u.username} (${u.email})` : u.username),
                  el('td', {}, el('span', { className: `badge ${u.role === 'admin' ? 'badge-primary' : ''}` }, u.role)),
                  el('td', {}, el('span', { className: `badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}` }, u.status === 'active' ? 'فعال' : 'غیرفعال')),
                  el('td', {},
                    el('div', { className: 'row' },
                      el('button', {
                        type: 'button',
                        className: 'btn btn-secondary btn-sm',
                        onClick: () => actions.adminToggleUserStatus(u),
                      }, u.status === 'active' ? 'غیرفعال‌سازی' : 'فعال‌سازی'),
                      el('button', {
                        type: 'button',
                        className: 'btn btn-danger btn-sm',
                        onClick: () => actions.openAdminResetPasswordModal(u),
                      }, 'تغییر رمز')
                    )
                  )
                )
              )
            )
          )
        )
  );

  // ---------------------------------------------------------------------------
  // 3. Canonical Seed Import
  // ---------------------------------------------------------------------------
  const seedCard = el('div', { className: 'card stack' },
    el('h3', { className: 'card-title' }, 'ورود بسته رسمی ۱۳٬۳۰۷ واژگانی (Canonical Seed)'),
    el('p', { className: 'muted', style: { margin: 0 } },
      'این عملیات بسته تأییدشده با SHA-256 را از مسیر امن سرور به‌صورت Idempotent وارد می‌کند و هیچ واژه شخصی یا پیشرفت کاربری را تغییر نمی‌دهد.'
    ),
    el('div', {},
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: state.adminSeedBusy,
        onClick: () => actions.adminImportSeed(),
      }, state.adminSeedBusy ? 'در حال ورود بسته واژگان...' : 'ورود کامل بانک رسمی'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: state.adminSeedBusy,
        onClick: () => actions.adminImportSeed(true),
      }, 'افزودن فقط روابط رسمی')
    )
  );

  // ---------------------------------------------------------------------------
  // 4. Android App OTA Release Manifest
  // ---------------------------------------------------------------------------
  const appMeta = state.androidAppVersion || {};
  const otaCard = el('form', {
    className: 'card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await actions.adminSaveAppVersion({
        versionCode: Number(fd.get('versionCode') || 0),
        versionName: String(fd.get('versionName') || '').trim(),
        minSupportedVersionCode: Number(fd.get('minSupportedVersionCode') || 1),
        apkUrl: String(fd.get('apkUrl') || '').trim(),
        releaseNotesFa: String(fd.get('releaseNotesFa') || '').trim(),
        mandatory: fd.get('mandatory') === 'on',
      });
    },
  },
    el('div', { className: 'row-between' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'مدیریت انتشار نسخه اندروید (OTA)'),
      el('span', { className: 'badge badge-primary' },
        appMeta.versionName ? `نسخه فعلی: ${appMeta.versionName} (${formatFaNumber(appMeta.versionCode)})` : 'آماده تنظیم'
      )
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.86rem' } },
      'فایل Yadin.apk جدید را روی هاست قرار دهید تا شماره نسخه (versionCode / versionName)، حجم و امضای SHA-256 به‌صورت خودکار از داخل APK خوانده شوند. در صورت نیاز به افزودن یادداشت انتشار یا اجباری‌کردن آپدیت، می‌توانید این فرم را نیز ثبت کنید.'
    ),
    el('div', { className: 'grid-3' },
      el('div', { className: 'field' },
        el('label', { for: 'ota-vcode' }, 'کد نسخه (versionCode)'),
        el('input', {
          id: 'ota-vcode',
          name: 'versionCode',
          type: 'number',
          min: 1,
          className: 'input es-text',
          required: true,
          value: String(appMeta.versionCode || 127),
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'ota-vname' }, 'نام نسخه (versionName)'),
        el('input', {
          id: 'ota-vname',
          name: 'versionName',
          className: 'input es-text',
          required: true,
          value: String(appMeta.versionName || '2.5.5'),
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'ota-mincode' }, 'حداقل کد نسخه مجاز'),
        el('input', {
          id: 'ota-mincode',
          name: 'minSupportedVersionCode',
          type: 'number',
          min: 1,
          className: 'input es-text',
          value: String(appMeta.minSupportedVersionCode || 1),
        })
      )
    ),
    el('div', { className: 'field' },
      el('label', { for: 'ota-url' }, 'آدرس مستقیم فایل APK (HTTPS)'),
      el('input', {
        id: 'ota-url',
        name: 'apkUrl',
        type: 'url',
        className: 'input es-text',
        required: true,
        value: String(appMeta.apkUrl || 'https://yadin.manico.es/Yadin.apk'),
      })
    ),
    el('div', { className: 'field' },
      el('label', { for: 'ota-notes' }, 'توضیح تغییرات نسخه (فارسی)'),
      el('input', {
        id: 'ota-notes',
        name: 'releaseNotesFa',
        className: 'input',
        value: String(appMeta.releaseNotesFa || ''),
        placeholder: 'مثلاً: بهبود سرعت، واژگان جدید و رفع اشکالات...',
      })
    ),
    el('label', { className: 'checkbox-row' },
      el('input', {
        type: 'checkbox',
        name: 'mandatory',
        checked: Boolean(appMeta.mandatory),
      }),
      'به‌روزرسانی اجباری باشد (کاربر تا زمان آپدیت نتواند پیام را ببندد)'
    ),
    el('div', { className: 'row-between' },
      el('button', {
        type: 'submit',
        className: 'btn btn-primary',
        disabled: Boolean(state.androidAppVersionBusy),
      }, state.androidAppVersionBusy ? 'در حال ثبت نسخه...' : 'ثبت و انتشار نسخه اندروید'),
      appMeta.sizeBytes > 0
        ? el('span', { className: 'muted', style: { fontSize: '0.8rem' } },
            `حجم فایل شناسایی‌شده: ${(Number(appMeta.sizeBytes) / (1024 * 1024)).toFixed(2)} MB`
          )
        : null
    )
  );

  return el('div', { className: 'stack' }, stagingCard, usersCard, createUserForm, seedCard, otaCard);
}
