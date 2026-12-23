import { adminTabs, profileInputs, profileChanges } from './adminDirectory.js';
import { renderPersianCatalogCard } from './adminPersianCatalogCard.js';
/**
 * Administrator panel view (rendered strictly when user.role === 'admin').
 * Supports server-side staged vocabulary release queue (batch edit/add/archive -> single revision),
 * user provisioning with initial subscription plans, subscription lifecycle & policy controls,
 * status toggling, password resets, and verified seed import.
 */

import { clear, el, formatFaNumber } from '../core/dom.js';
import { uuidV4 } from '../domain/clock.js';
import {
  DEFAULT_POLICY,
  STATUS_META,
  formatFaUtcDate,
  getPlanLabel,
  normalizePolicy,
} from '../domain/subscriptionEntitlement.js';

const SUBSCRIPTION_FILTER_OPTIONS = [
  { id: 'all', label: 'همه وضعیت‌های اشتراک' },
  { id: 'expiring_soon', label: 'نزدیک انقضا' },
  { id: 'active', label: 'فعال' },
  { id: 'expired', label: 'منقضی‌شده' },
  { id: 'paused', label: 'معلق' },
  { id: 'free', label: 'پایه (رایگان)' },
  { id: 'unlimited', label: 'نامحدود' },
  { id: 'invalid', label: 'نیازمند بررسی' },
];

const SUBSCRIPTION_ACTION_LABELS = {
  set_plan: 'تغییر به اشتراک مدت‌دار',
  extend_days: 'تمدید زمانی (+ روز)',
  gift_days: 'هدیه روز به کاربر',
  set_started_at: 'اصلاح شروع اعتبار (پایان ثابت)',
  set_expires_at: 'تعیین تاریخ دقیق انقضا (UTC)',
  pause: 'تعلیق موقت اشتراک',
  resume: 'ادامه از حالت تعلیق',
  make_unlimited: 'تبدیل به اشتراک نامحدود',
  make_free: 'تغییر به اشتراک رایگان',
  expire_now: 'انقضای فوری اشتراک',
};

function formatDurationSummary(sub, policy) {
  if (!sub) return 'نامشخص';
  const status = String(sub.status || 'FREE').toUpperCase();
  const { title, days } = getPlanLabel(sub.plan, policy);
  const titleText = days ? `${title} (${formatFaNumber(days)} روزه)` : title;
  if (status === 'UNLIMITED') return `${titleText} • بدون تاریخ پایان`;
  if (status === 'PAUSED') {
    const remDays = Math.ceil(Number(sub.pausedRemainingSeconds || 0) / 86400);
    return `${titleText} • مانده ذخیره‌شده: ${formatFaNumber(remDays)} روز`;
  }
  if (status === 'FREE') return titleText;
  if (status === 'INVALID') return `${titleText} • تاریخ انقضا نامعتبر`;
  if (status === 'EXPIRED') {
    return `${titleText} • پایان: ${formatFaUtcDate(sub.expiresAt, sub.timeZone)}`;
  }
  return `${titleText} • ${formatFaNumber(sub.daysRemaining || 0)} روز مانده (${formatFaUtcDate(sub.expiresAt, sub.timeZone)})`;
}

export function renderAdminView(ctx) {
  const { state, actions } = ctx;
  const users = state.adminUsers || [];
  const drafts = state.adminDrafts || [];
  const currentRev = Number(state.adminDraftMeta?.currentRevision ?? state.globalRevision ?? 0);
  const nextRev = Number(state.adminDraftMeta?.nextRevision ?? (currentRev + 1));
  const newCount = drafts.filter((d) => d.operation !== 'delete' && !d.isExistingGlobal).length;
  const editCount = drafts.filter((d) => d.operation !== 'delete' && d.isExistingGlobal).length;
  const deleteCount = drafts.filter((d) => d.operation === 'delete').length;

  const policy = normalizePolicy(
    state.adminSubscriptionPolicy || state.user?.subscription?.policy || DEFAULT_POLICY,
    state.adminSubscriptionPolicy?.enforcementEnabled ?? state.user?.subscription?.enforcementEnabled ?? true
  );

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
      'تغییراتی که از کتابخانه (ویرایش یا بایگانی واژگان عمومی و ورود گروهی) یا از اینجا (افزودن تکی یا گروهی واژه) ثبت می‌کنید روی سرور ذخیره می‌شوند و بین همه دستگاه‌های مدیر مشترک هستند. تا زمانی که دکمه «انتشار نسخه جدید» را نزنید، شماره نسخه عمومی بالا نمی‌رود و برای کاربران آپدیت ارسال نمی‌شود.'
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

  // ---------------------------------------------------------------------------
  // 2. Central Subscription Policy Card
  // ---------------------------------------------------------------------------
  const pendingCapNote = policy.previousDailyFreeCap != null && policy.dailyCapEffectiveFromDay
    ? `تغییر سقف از روز ${policy.dailyCapEffectiveFromDay} (UTC) به ${formatFaNumber(policy.dailyFreeCap)} پاسخ در روز اعمال می‌شود (سقف جاری: ${formatFaNumber(policy.effectiveDailyFreeCap ?? policy.previousDailyFreeCap)}).`
    : null;

  const migration = state.adminMigrationPending
      ? el('div', { className: 'alert-warning stack', style: { gap: '8px' } },
          el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '10px' } },
            el('span', {}, 'به‌روزرسانی ساختار پایگاه داده در انتظار اجراست.'),
            el('button', {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              disabled: Boolean(state.adminMigrationBusy),
              onClick: () => actions.adminApplyMigrations(),
            }, state.adminMigrationBusy ? 'در حال اجرا...' : 'اجرای مهاجرت دیتابیس')
          ),
          state.adminMigrationError
            ? el('div', { className: 'muted', style: { color: 'var(--danger-color)', fontSize: '0.84rem' } }, state.adminMigrationError)
            : null
        )
      : (state.adminMigrationError
          ? el('div', { className: 'alert-warning row-between', style: { flexWrap: 'wrap', gap: '10px' } },
              el('span', {}, `خطا در بررسی وضعیت مهاجرت: ${state.adminMigrationError}`),
              el('button', {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                onClick: () => actions.loadAdminSubscriptionPolicy(),
              }, 'بررسی مجدد وضعیت')
            )
          : (!state.adminMigrationStatusKnown
              ? el('div', { className: 'row-between muted', style: { flexWrap: 'wrap', gap: '10px', fontSize: '0.88rem' } },
                  el('span', {}, 'وضعیت مهاجرت پایگاه داده هنوز بررسی نشده است.'),
                  el('button', {
                    type: 'button',
                    className: 'btn btn-secondary btn-sm',
                    onClick: () => actions.loadAdminSubscriptionPolicy(),
                  }, 'بررسی وضعیت مهاجرت')
                )
              : null));
  const policyCard = el('form', {
    className: 'card stack',
    id: 'admin-subscription-policy-card',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await actions.adminUpdateSubscriptionPolicy({
        enforcementEnabled: fd.get('enforcementEnabled') === 'on',
        dailyFreeCap: Number(fd.get('dailyFreeCap') || policy.dailyFreeCap),
        maxFreeStage: Number(fd.get('maxFreeStage') || policy.maxFreeStage),
        trialDays: Number(fd.get('trialDays') || policy.trialDays),
        expiringSoonHours: Number(fd.get('expiringSoonHours') || policy.expiringSoonHours),
        offlineLeaseDays: Number(fd.get('offlineLeaseDays') || policy.offlineLeaseDays),
      });
    },
  },
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('div', {},
        el('h3', { className: 'card-title', style: { margin: 0 } }, 'تنظیمات مرکزی اشتراک و محدودیت پایه'),
        el('div', { className: 'muted', style: { fontSize: '0.82rem', marginTop: '4px' } },
          `نسخه سیاست فعلی: ${formatFaNumber(policy.policyVersion)}`
        )
      ),
      el('span', { className: `badge ${policy.enforcementEnabled ? 'badge-success' : 'badge-warning'}` },
        policy.enforcementEnabled ? 'محدودیت‌ها فعال' : 'حالت آزاد (محدودیت خاموش)'
      )
    ),
    state.adminDirectory ? null : migration,
    pendingCapNote ? el('div', { className: 'alert-warning', style: { fontSize: '0.84rem' } }, pendingCapNote) : null,
    el('label', { className: 'checkbox-row' },
      el('input', {
        type: 'checkbox',
        name: 'enforcementEnabled',
        checked: Boolean(policy.enforcementEnabled),
      }),
      'فعال‌سازی اعمال محدودیت‌های اشتراک (در صورت غیرفعال‌کردن، همه کاربران دسترسی کامل دارند)'
    ),
    el('div', { className: 'grid-3' },
      el('div', { className: 'field' },
        el('label', { for: 'pol-cap' }, 'سقف پاسخ روزانه حالت پایه'),
        el('input', {
          id: 'pol-cap',
          name: 'dailyFreeCap',
          type: 'number',
          min: 1,
          max: 1000,
          required: true,
          className: 'input es-text',
          value: String(policy.dailyFreeCap),
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pol-stage' }, 'حداکثر مرحله واژه جدید (۱ تا ۲۰)'),
        el('input', {
          id: 'pol-stage',
          name: 'maxFreeStage',
          type: 'number',
          min: 1,
          max: 20,
          required: true,
          className: 'input es-text',
          value: String(policy.maxFreeStage),
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pol-trial' }, 'مدت دوره آزمایشی (روز)'),
        el('input', {
          id: 'pol-trial',
          name: 'trialDays',
          type: 'number',
          min: 1,
          max: 365,
          required: true,
          className: 'input es-text',
          value: String(policy.trialDays),
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pol-exp' }, 'هشدار نزدیک انقضا (ساعت)'),
        el('input', {
          id: 'pol-exp',
          name: 'expiringSoonHours',
          type: 'number',
          min: 1,
          max: 720,
          required: true,
          className: 'input es-text',
          value: String(policy.expiringSoonHours),
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pol-lease' }, 'مهلت دسترسی آفلاین (روز)'),
        el('input', {
          id: 'pol-lease',
          name: 'offlineLeaseDays',
          type: 'number',
          min: 1,
          max: 90,
          required: true,
          className: 'input es-text',
          value: String(policy.offlineLeaseDays),
        })
      )
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.82rem' } },
      'تغییر سقف پاسخ روزانه از روز بعد اعمال می‌شود و تغییر مدت دوره آزمایشی فقط برای حساب‌های تازه‌ساخته‌شده اثر دارد.'
    ),
    el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
      el('button', {
        type: 'submit',
        className: 'btn btn-primary',
        disabled: Boolean(state.adminSubscriptionPolicyBusy),
      }, state.adminSubscriptionPolicyBusy ? 'در حال ذخیره...' : 'ذخیره تنظیمات اشتراک'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.adminSubscriptionPolicyBusy),
        onClick: () => actions.loadAdminSubscriptionPolicy(),
      }, 'دریافت مجدد تنظیمات')
    )
  );

  // ---------------------------------------------------------------------------
  // 3. Users Management & Subscription Overview
  // ---------------------------------------------------------------------------
  const createUserForm = el('form', {
    className: 'card stack',
    autocomplete: 'off',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const rawDays = String(fd.get('subscriptionDays') || '').trim();
      const rawNote = String(fd.get('subscriptionNote') || '').trim();
      const payload = {
        username: String(fd.get('username') || '').trim(),
        email: String(fd.get('email') || '').trim() || null,
        displayName: String(fd.get('displayName') || '').trim(),
        password: String(fd.get('password') || ''),
        role: String(fd.get('role') || 'member'),
        subscriptionPlan: String(fd.get('subscriptionPlan') || 'trial'),
      };
      if (rawDays !== '') payload.subscriptionDays = Number(rawDays);
      if (rawNote !== '') payload.subscriptionNote = rawNote;
      if (state.adminDirectory) payload.profile = profileChanges(fd);
      if (await actions.adminCreateUser(payload)) e.target.reset();
    },
  },
    el('h3', { className: 'card-title' }, 'افزودن کاربر جدید'),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', { for: 'au-user' }, 'نام کاربری *'),
        el('input', { id: 'au-user', name: 'username', autocomplete: 'off', className: 'input es-text', required: true, minlength: 3, placeholder: 'مثلاً ali.rezai' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-email' }, 'ایمیل (اختیاری)'),
        el('input', { id: 'au-email', name: 'email', type: 'email', autocomplete: 'off', className: 'input es-text', placeholder: 'ali@example.com' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-name' }, 'نام نمایشی *'),
        el('input', { id: 'au-name', name: 'displayName', autocomplete: 'off', className: 'input', required: true, placeholder: 'علی رضایی' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-pass' }, 'رمز عبور (حداقل ۱۰ کاراکتر) *'),
        el('input', { id: 'au-pass', name: 'password', type: 'password', autocomplete: 'new-password', className: 'input es-text', required: true, minlength: 10 })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-role' }, 'نقش'),
        el('select', { id: 'au-role', name: 'role', className: 'select' },
          el('option', { value: 'member' }, 'کاربر عادی (member)'),
          el('option', { value: 'admin' }, 'مدیر برنامه (admin)')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-plan' }, 'اشتراک اولیه'),
        el('select', { id: 'au-plan', name: 'subscriptionPlan', className: 'select' },
          el('option', { value: 'trial', selected: true }, `آزمایشی (${formatFaNumber(policy.trialDays)} روز)`),
          el('option', { value: '1m' }, 'یک‌ماهه (۳۰ روز)'),
          el('option', { value: '3m' }, 'سه‌ماهه (۹۰ روز)'),
          el('option', { value: '6m' }, 'شش‌ماهه (۱۸۰ روز)'),
          el('option', { value: '12m' }, 'یک‌ساله (۳۶۵ روز)'),
          el('option', { value: 'free' }, 'پایه رایگان (بدون مهلت کامل)'),
          el('option', { value: 'unlimited' }, 'نامحدود (ویژه)')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-days' }, 'مدت سفارشی به روز (اختیاری)'),
        el('input', { id: 'au-days', name: 'subscriptionDays', type: 'number', min: 1, max: 36500, className: 'input es-text', placeholder: 'مثلاً 45' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-subnote' }, 'یادداشت اشتراک (اختیاری)'),
        el('input', { id: 'au-subnote', name: 'subscriptionNote', className: 'input', maxlength: 500, placeholder: 'مثلاً شماره پیگیری یا توضیح هدیه' })
      )
    ),
    state.adminDirectory ? profileInputs() : null,
        el('button', { type: 'submit', className: 'btn btn-primary' }, 'ایجاد حساب کاربری')
  );

  const curFilter = state.adminUsersSubscriptionFilter || 'all';
  const usersCard = state.adminDirectory ? null : el('div', { className: 'card stack' },
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('h3', { className: 'card-title', style: { margin: 0 } }, `کاربران برنامه (${formatFaNumber(users.length)})`),
      el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        el('select', {
          className: 'select',
          'aria-label': 'فیلتر وضعیت اشتراک کاربران',
          style: { minWidth: '180px' },
          value: curFilter,
          onChange: (e) => actions.loadAdminUsers(e.target.value),
        },
          ...SUBSCRIPTION_FILTER_OPTIONS.map((opt) =>
            el('option', { value: opt.id, selected: curFilter === opt.id }, opt.label)
          )
        ),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.loadAdminUsers(curFilter),
        }, 'بروزرسانی لیست')
      )
    ),
    users.length === 0
      ? el('p', { className: 'muted' }, 'کاربری با این فیلتر یافت نشد یا لیست بارگذاری نشده است.')
      : el('div', { className: 'table-wrap' },
          el('table', { className: 'data-table' },
            el('thead', {},
              el('tr', {},
                el('th', {}, 'نام نمایشی'),
                el('th', {}, 'نام کاربری / ایمیل'),
                el('th', {}, 'نقش و وضعیت'),
                el('th', {}, 'اشتراک و مهلت'),
                el('th', {}, 'عملیات')
              )
            ),
            el('tbody', {},
              ...users.map((u) => {
                const sub = u.subscription || null;
                const subStatus = String(sub?.status || 'FREE').toUpperCase();
                const subMeta = STATUS_META[subStatus] || STATUS_META.FREE;
                return el('tr', {},
                  el('td', {}, el('strong', {}, u.displayName)),
                  el('td', { className: 'es-text' }, u.email ? `${u.username} (${u.email})` : u.username),
                  el('td', {},
                    el('div', { className: 'row', style: { gap: '4px', flexWrap: 'wrap' } },
                      el('span', { className: `badge ${u.role === 'admin' ? 'badge-primary' : ''}` }, u.role),
                      el('span', { className: `badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}` }, u.status === 'active' ? 'فعال' : 'غیرفعال')
                    )
                  ),
                  el('td', {},
                    sub
                      ? el('div', { className: 'stack', style: { gap: '4px' } },
                          el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
                            el('span', { className: `badge ${subMeta.badge}`.trim() }, subMeta.label),
                            el('span', { style: { fontSize: '0.82rem', fontWeight: 700 } }, formatDurationSummary(sub, policy))
                          ),
                          u.subscriptionNote
                            ? el('div', { className: 'muted', style: { fontSize: '0.76rem' } }, `یادداشت: ${u.subscriptionNote}`)
                            : null
                        )
                      : el('span', { className: 'muted', style: { fontSize: '0.8rem' } }, 'بدون داده اشتراک')
                  ),
                  el('td', {},
                    el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '6px' } },
                      el('button', {
                        type: 'button',
                        className: 'btn btn-primary btn-sm',
                        onClick: () => actions.openAdminSubscriptionModal(u),
                      }, 'مدیریت اشتراک'),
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
                );
              })
            )
          )
        )
  );

  // ---------------------------------------------------------------------------
  // 4. Canonical Seed Import
  // ---------------------------------------------------------------------------
  const seedCard = el('div', { className: 'card stack' },
    el('h3', { className: 'card-title' }, 'افزودن کلمات به کتابخانه'),
    el('p', { className: 'muted', style: { margin: 0 } },
      'این گزینه برای افزودن فهرست اولیهٔ کلمات به سرور است. کلمات شخصی و پیشرفت کاربران تغییر نمی‌کنند.'
    ),
    el('div', {},
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: state.adminSeedBusy,
        onClick: () => actions.adminImportSeed(),
      }, state.adminSeedBusy ? 'در حال ورود بسته واژگان...' : 'ورود کامل فهرست رسمی'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: state.adminSeedBusy,
        onClick: () => actions.adminImportSeed(true),
      }, 'افزودن فقط روابط رسمی')
    )
  );

  // ---------------------------------------------------------------------------
  // 5. Android App OTA Release Manifest
  // ---------------------------------------------------------------------------
  const appMeta = state.androidAppVersion || {};
  const otaDrafts = new Map();
  const versionKey = (code, name) => Number(code) + ':' + String(name || '').trim();
  let activeKey = versionKey(appMeta.versionCode, appMeta.versionName);
  function switchRelease(e) {
    const fields = e.target.form.elements;
    const next = versionKey(fields.versionCode.value, fields.versionName.value);
    if (next === activeKey) return;
    otaDrafts.set(activeKey, fields.releaseNotesFa.value);
    activeKey = next;
    fields.releaseNotesFa.value = otaDrafts.get(next) ?? '';
  }
  const otaCard = el('form', {
    className: 'card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const key = versionKey(fd.get('versionCode'),fd.get('versionName'));
      const note = String(fd.get('releaseNotesFa') || '').trim();
      const includeNote = key === activeKey && (note || key === versionKey(appMeta.versionCode, appMeta.versionName));
      await actions.adminSaveAppVersion({
        versionCode: Number(fd.get('versionCode') || 0),
        versionName: String(fd.get('versionName') || '').trim(),
        minSupportedVersionCode: Number(fd.get('minSupportedVersionCode') || 1),
        apkUrl: String(fd.get('apkUrl') || '').trim(),
        ...(includeNote ? {releaseNotesFa: note} : {}),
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
          name: 'versionCode', onInput: switchRelease,
          type: 'number',
          min: 1,
          className: 'input es-text',
          required: true,
          value: String(appMeta.versionCode || 180),
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'ota-vname' }, 'نام نسخه (versionName)'),
        el('input', {
          id: 'ota-vname',
          name: 'versionName', onInput: switchRelease,
          className: 'input es-text',
          required: true,
          value: String(appMeta.versionName || ''),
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
      el('textarea', {
        id: 'ota-notes', rows: 4, maxlength: 2000, dir: 'rtl',
        name: 'releaseNotesFa',
        className: 'input',
        value: String(appMeta.releaseNotesFa || ''),
        placeholder: 'برای این نسخه توضیحی ثبت نشده است.',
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

  // ---------------------------------------------------------------------------
  // 6. Read-Only Database Storage Diagnostics
  // ---------------------------------------------------------------------------
  const storageReport = state.adminStorageReport || null;
  const storageSummary = storageReport?.summary || null;
  const storageAccounts = storageReport?.accountCounts || null;
  const storageBloat = storageReport?.stateBloat || null;
  const storageOps = storageReport?.operationalTables || null;
  const storageTables = Array.isArray(storageReport?.tables) ? storageReport.tables : [];
  const syncOpRows = Array.isArray(storageReport?.syncOperationsBreakdown) ? storageReport.syncOperationsBreakdown : [];
  const syncLogRows = Array.isArray(storageReport?.syncChangeLogBreakdown) ? storageReport.syncChangeLogBreakdown : [];
  const storageJsonText = storageReport ? JSON.stringify(storageReport, null, 2) : '';

  const metricBox = (label, value) => el('div', {
    className: 'card stack',
    style: { padding: '10px 12px', gap: '4px', margin: 0 },
  },
    el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, label),
    el('strong', { style: { fontSize: '1.05rem' } }, value)
  );

  const serverCutover = state.serverCutover || null;
  const effectiveCutoverMode = actions.getEffectiveV5CutoverMode?.() || state.settings?.v5BilingualReviewMode || 'legacy';
  const shadowStats = state.shadowStats || { questionsChecked: 0, v5AvailableCount: 0, v5FallbackCount: 0, multiEquivalentCount: 0 };

  const storageCard = el('div', { className: 'card stack' },
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'گزارش حجم پایگاه داده (فقط‌خواندنی)'),
      storageReport
        ? el('span', { className: 'badge badge-primary' },
            `${String(storageReport.databaseEngine || 'mariadb').toUpperCase()} • ${formatFaNumber(storageSummary?.tableCount || 0)} جدول`
          )
        : el('span', { className: 'badge' }, 'بدون تغییر در دیتابیس')
    ),
    el('div', { className: 'card stack', style: { padding: '10px 12px', gap: '6px', margin: 0 } },
      el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
        el('strong', { style: { fontSize: '0.88rem' } }, 'وضعیت مرور دوزبانه نسخه ۵ (Cutover)'),
        el('span', { className: `badge ${effectiveCutoverMode === 'shadow' ? 'badge-warning' : (effectiveCutoverMode === 'bilingual' ? 'badge-success' : '')}` },
          `${effectiveCutoverMode} (سرور: ${serverCutover?.reviewMode || 'نامشخص'})`
        )
      ),
      el('div', { className: 'muted', style: { fontSize: '0.8rem' } },
        `نوشتن دوگانه: ${serverCutover?.legacyDualWrite === false ? 'غیرفعال' : 'فعال'} • خواندن تنبل: ${serverCutover?.lazyCardStateReads ? 'روشن' : 'خاموش'}` +
        (shadowStats.questionsChecked > 0
          ? ` • مقایسه سایه‌ای این نشست: ${formatFaNumber(shadowStats.questionsChecked)} سؤال (${formatFaNumber(shadowStats.v5AvailableCount)} دارای معادل، ${formatFaNumber(shadowStats.multiEquivalentCount)} چندمعادله، ${formatFaNumber(shadowStats.v5FallbackCount)} بازگشت فلش‌کارت)`
          : (effectiveCutoverMode === 'shadow' ? ' • مقایسه سایه‌ای آماده است؛ با آغاز مرورهای چهارگزینه‌ای در این نشست آمار جمع‌آوری می‌شود.' : ''))
      )
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.86rem' } },
      'این گزارش فقط اندازهٔ جدول‌ها، شمار ردیف‌ها و آمار فنی رشد داده را می‌خواند؛ هیچ متن کلمه، نام، ایمیل یا دادهٔ شخصی در آن نیست و هیچ پاک‌سازی یا تغییری انجام نمی‌دهد.'
    ),
    el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.adminStorageBusy || state.adminOptimizationBusy),
        onClick: () => actions.loadAdminStorageDiagnostics(),
      }, state.adminStorageBusy ? 'در حال دریافت گزارش...' : (storageReport ? 'بروزرسانی گزارش حجم' : 'دریافت گزارش حجم دیتابیس')),
      storageReport
        ? el('button', {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: () => actions.copyAdminStorageDiagnostics(),
          }, 'کپی گزارش JSON')
        : null,
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        disabled: Boolean(state.adminOptimizationBusy || state.adminStorageBusy),
        onClick: async () => {
          if (!window.confirm('پاک‌سازی یا ادامهٔ عملیات قبلی در این تب؟ توکن‌های منقضی یا لغوشده، عملیات قدیمی، نتایج ارسال، آیتم‌های جلسات بسته، لاگ‌های میانی و قدیمی، متن گزینه‌ها و رونوشت‌های انتشار پاک می‌شوند. جلسات فعال قدیمی‌تر از ۷ روز بسته می‌شوند.')) return;
          await actions.adminOptimizeStorage();
        },
      }, state.adminOptimizationBusy ? state.maintenanceProgress : state.maintenanceRun ? 'ادامه عملیات متوقف‌شده' : 'اجرای بهینه‌سازی و آزادسازی حجم دیتابیس')
    ),
    state.adminOptimizationError
      ? el('div', {
          className: 'card',
          style: { borderColor: 'var(--danger-color)', padding: '10px 12px', fontSize: '0.86rem' },
        }, state.adminOptimizationError)
      : null,
    state.adminOptimizationResult
      ? el('div', {className:'card stack'},
          el('strong', {}, state.adminOptimizationResult.rebuild ? 'بازسازی جدول‌ها تمام شد' :
            'پاک‌سازی تمام شد • تعداد تغییرات تأییدشده ' + formatFaNumber(state.adminOptimizationResult.affected)),
          el('div', {}, 'حجم تخصیص‌یافته پیش از اجرا ' + (state.adminOptimizationResult.before ?? 'نامشخص') +
            ' MiB • پس از اجرا ' + (state.adminOptimizationResult.after ?? 'نامشخص') + ' MiB'),
          Object.keys(state.adminOptimizationResult.tables).length
            ? el('button', {type:'button', className:'btn btn-secondary', disabled:state.adminStorageBusy,
                onClick: () => { if (window.confirm('بازسازی جدول‌های تغییرکرده ممکن است موقتاً دسترسی را کند کند. ادامه می‌دهید؟')) actions.adminOptimizeStorage(true); }
              }, 'بازسازی جداگانه جدول‌های تغییرکرده برای آزادسازی فضا')
            : null
        )
      : null,
    state.adminStorageError
      ? el('div', {
          className: 'card',
          style: { borderColor: 'var(--danger-color)', padding: '10px 12px', fontSize: '0.86rem' },
        }, state.adminStorageError)
      : null,
    storageReport && storageSummary
      ? el('div', { className: 'stack', style: { gap: '12px' } },
          el('div', { className: 'grid-3' },
            metricBox('حجم کل تخصیص‌یافته', `${formatFaNumber(storageSummary.totalAllocatedMb)} MB`),
            metricBox('حجم داده (Data)', `${formatFaNumber(storageSummary.totalDataMb)} MB`),
            metricBox('حجم ایندکس (Index)', `${formatFaNumber(storageSummary.totalIndexMb)} MB`),
            metricBox('فضای آزاد (DATA_FREE)', `${formatFaNumber(storageSummary.totalFreeMb)} MB`),
            metricBox('سهم همگام‌سازی', `${formatFaNumber(storageSummary.syncTablesMb)} MB (${formatFaNumber(storageSummary.syncSharePercent)}٪)`),
            metricBox('واژگان پایه', `${formatFaNumber(storageSummary.coreVocabularyMb)} MB`)
          ),
          storageAccounts
            ? el('div', { className: 'muted', style: { fontSize: '0.82rem' } },
                `ردیف‌های کل: ~${formatFaNumber(storageSummary.totalRowsApprox)} • کاربران: ${formatFaNumber(storageAccounts.totalUsers)} (${formatFaNumber(storageAccounts.activeUsers)} فعال) • دستگاه‌ها: ${formatFaNumber(storageAccounts.totalDevices)} (${formatFaNumber(storageAccounts.activeDevices)} فعال)`
              )
            : null,
          storageTables.length > 0
            ? el('div', { className: 'table-wrap' },
                el('table', { className: 'data-table' },
                  el('thead', {},
                    el('tr', {},
                      el('th', {}, 'جدول'),
                      el('th', {}, 'ردیف'),
                      el('th', {}, 'داده (MB)'),
                      el('th', {}, 'ایندکس (MB)'),
                      el('th', {}, 'آزاد (MB)'),
                      el('th', {}, 'جمع (MB)')
                    )
                  ),
                  el('tbody', {},
                    ...storageTables.map((t) => el('tr', {},
                      el('td', { className: 'es-text' }, t.tableName),
                      el('td', {}, formatFaNumber(t.rows)),
                      el('td', {}, formatFaNumber(t.dataMb)),
                      el('td', {}, formatFaNumber(t.indexMb)),
                      el('td', {}, formatFaNumber(t.freeMb)),
                      el('td', {}, el('strong', {}, formatFaNumber(t.totalMb)))
                    ))
                  )
                )
              )
            : null,
          storageBloat
            ? el('div', { className: 'card stack', style: { padding: '12px', gap: '6px', margin: 0 } },
                el('strong', { style: { fontSize: '0.9rem' } }, 'شاخص‌های رشد و ردیف‌های اضافی'),
                el('div', { style: { fontSize: '0.82rem' } },
                  `وضعیت یادگیری (user_learning_states): ${formatFaNumber(storageBloat.learningStates?.totalRows || 0)} ردیف (دست‌نخورده: ${formatFaNumber(storageBloat.learningStates?.untouchedRows || 0)})`
                ),
                el('div', { style: { fontSize: '0.82rem' } },
                  `وضعیت دشواری (user_difficulty_states): ${formatFaNumber(storageBloat.difficultyStates?.totalRows || 0)} ردیف (شمارنده صفر: ${formatFaNumber(storageBloat.difficultyStates?.zeroStreakRows || 0)})`
                ),
                el('div', { style: { fontSize: '0.82rem' } },
                  `تاریخچه مرور (user_review_history): ${formatFaNumber(storageBloat.reviewHistory?.totalRows || 0)} ردیف • دارای options_json: ${formatFaNumber(storageBloat.reviewHistory?.rowsWithOptions || 0)} (${formatFaNumber(storageBloat.reviewHistory?.optionsJsonMb || 0)} MB)`
                ),
                el('div', { style: { fontSize: '0.82rem' } },
                  `تغییرات واژگان (vocabulary_changes): ${formatFaNumber(storageBloat.vocabularyChanges?.totalRows || 0)} ردیف • دارای payload_json: ${formatFaNumber(storageBloat.vocabularyChanges?.rowsWithPayload || 0)} (${formatFaNumber(storageBloat.vocabularyChanges?.payloadJsonMb || 0)} MB)`
                ),
                Array.isArray(storageBloat.reviewSessionsByStatus) && storageBloat.reviewSessionsByStatus.length > 0
                  ? el('div', { style: { fontSize: '0.82rem' } },
                      'جلسات مرور: ' + storageBloat.reviewSessionsByStatus.map((s) => `${s.status}: ${formatFaNumber(s.sessionCount)} جلسه (${formatFaNumber(s.itemCount)} آیتم)`).join(' • ')
                    )
                  : null,
                storageOps
                  ? el('div', { style: { fontSize: '0.82rem' } },
                      `توکن‌ها و لاگ‌ها: access_tokens ${formatFaNumber(storageOps.accessTokens?.total || 0)} (منقضی/لغو: ${formatFaNumber(storageOps.accessTokens?.expiredOrRevoked || 0)}) • refresh_tokens ${formatFaNumber(storageOps.refreshTokens?.total || 0)} (منقضی/لغو: ${formatFaNumber(storageOps.refreshTokens?.expiredOrRevoked || 0)}) • audit_logs ${formatFaNumber(storageOps.auditLogs?.total || 0)}`
                    )
                  : null,
                syncLogRows.length > 0
                  ? el('div', { className: 'muted', style: { fontSize: '0.8rem' } },
                      'تفکیک sync_change_log: ' + syncLogRows.map((r) => `${r.entityType}/${r.operation}: ${formatFaNumber(r.totalRows)} ردیف (${formatFaNumber(r.distinctEntities)} موجودیت یکتا، ${formatFaNumber(r.payloadJsonMb)} MB)`).join(' | ')
                    )
                  : null,
                syncOpRows.length > 0
                  ? el('div', { className: 'muted', style: { fontSize: '0.8rem' } },
                      'تفکیک sync_operations: ' + syncOpRows.map((r) => `${r.entityType}/${r.status}: ${formatFaNumber(r.rowCount)} ردیف (${formatFaNumber(r.resultJsonMb)} MB)`).join(' | ')
                    )
                  : null
              )
            : null,
          Array.isArray(storageReport.warnings) && storageReport.warnings.length > 0
            ? el('div', { className: 'muted', style: { fontSize: '0.8rem' } },
                `هشدارهای خواندن: ${storageReport.warnings.join(' | ')}`
              )
            : null,
          el('div', { className: 'field', style: { marginBottom: 0 } },
            el('label', { for: 'admin-storage-json' }, 'خروجی کامل JSON (برای کپی و ارسال)'),
            el('textarea', {
              id: 'admin-storage-json',
              className: 'input es-text',
              dir: 'ltr',
              rows: 8,
              readOnly: true,
              value: storageJsonText,
              onClick: (e) => e.currentTarget.select(),
            })
          )
        )
      : null
  );

  const snapDiag = state.adminSnapshotDiagReport || null;
  const snapProbe = state.adminSnapshotProbeResult || null;
  const snapRelProbe = state.adminSnapshotRelationsProbeResult || null;
  const snapRelAudit = state.adminSnapshotRelationsAuditResult || null;
  const snapDualIdAudit = state.adminSnapshotDualIdAuditResult || null;
  const snapEntries = Array.isArray(snapDiag?.entries) ? snapDiag.entries : [];
  const snapRuntime = snapProbe?.runtime || snapRelProbe?.runtime || snapRelAudit?.runtime || snapDualIdAudit?.runtime || snapDiag?.runtime || null;
  const snapJsonObj = (snapDiag || snapProbe || snapRelProbe || snapRelAudit || snapDualIdAudit)
    ? { report: snapDiag, lastProbe: snapProbe, relationsProbe: snapRelProbe, relationsAudit: snapRelAudit, dualIdAudit: snapDualIdAudit }
    : null;
  const snapJsonText = snapJsonObj ? JSON.stringify(snapJsonObj, null, 2) : '';
  const probeCursorVal = state.adminSnapshotProbeCursor ?? 0;
  const probeLimitVal = state.adminSnapshotProbeLimit ?? 1;

  const snapshotDiagCard = el('div', { className: 'card stack' },
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('h3', { className: 'card-title', style: { margin: 0 } }, 'تشخیص خطای دریافت کاتالوگ (Snapshot)'),
      snapDiag
        ? el('span', { className: `badge ${snapDiag.enabled ? 'badge-primary' : ''}` },
            `${snapDiag.enabled ? 'ثبت خطا فعال' : 'ثبت خطا خاموش'} • ${formatFaNumber(snapDiag.entryCount || 0)}/${formatFaNumber(snapDiag.maxEntries || 100)}`
          )
        : el('span', { className: 'badge' }, 'بدون نیاز به SSH')
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem' } },
      'برای ریشه‌یابی خطای ۵۰۰ در هاست اشتراکی cPanel بدون دسترسی مستقیم به لاگ PHP. فقط مرحله پردازش، نوع خطا، شناسه عددی/عمومی مدخل و وضعیت افزونه‌ها ثبت می‌شود و هیچ داده شخصی، توکن یا متن کلمه‌ای ذخیره نمی‌شود. هیچ مدخلی حذف یا نادیده گرفته نمی‌شود.'
    ),
    el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.adminSnapshotDiagBusy),
        onClick: () => actions.loadAdminSnapshotDiagnostics(),
      }, state.adminSnapshotDiagBusy ? 'در حال بررسی...' : (snapDiag ? 'بروزرسانی لاگ Snapshot' : 'دریافت لاگ خطای Snapshot')),
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        disabled: Boolean(state.adminSnapshotDiagBusy),
        onClick: () => actions.probeAdminSnapshot(0, 1),
      }, 'آزمایش زنده cursor=0'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.adminSnapshotDiagBusy),
        onClick: () => actions.probeAdminSnapshot(1, 1),
      }, 'آزمایش cursor=1'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.adminSnapshotDiagBusy),
        onClick: () => actions.probeAdminSnapshot(5000, 1),
      }, 'آزمایش cursor=5000'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.adminSnapshotDiagBusy),
        onClick: () => actions.probeAdminSnapshotRelations(probeCursorVal, probeLimitVal),
      }, 'تست دو شاخه روابط'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.adminSnapshotDiagBusy),
        onClick: () => actions.runAdminSnapshotRelationsAudit('es'),
      }, 'ممیزی علت مغایرت روابط'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.adminSnapshotDiagBusy),
        onClick: () => actions.runAdminSnapshotDualIdAudit(),
      }, 'ممیزی شناسه‌های داخلی و عمومی'),
      snapJsonObj
        ? el('button', {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: () => actions.copyAdminSnapshotDiagnostics(),
          }, 'کپی گزارش JSON')
        : null,
      snapDiag && snapEntries.length > 0
        ? el('button', {
            type: 'button',
            className: 'btn btn-secondary',
            disabled: Boolean(state.adminSnapshotDiagBusy),
            onClick: () => {
              if (window.confirm('لاگ تشخیصی محدود Snapshot پاک شود؟')) {
                actions.clearAdminSnapshotDiagnostics();
              }
            },
          }, 'پاک کردن لاگ')
        : null
    ),
    el('form', {
      className: 'row',
      style: { flexWrap: 'wrap', gap: '8px', alignItems: 'flex-end' },
      onSubmit: (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        actions.probeAdminSnapshot(Number(fd.get('cursor') || 0), Number(fd.get('limit') || 1));
      },
    },
      el('div', { className: 'field', style: { marginBottom: 0, width: '130px' } },
        el('label', { for: 'snap-probe-cursor' }, 'Cursor'),
        el('input', {
          id: 'snap-probe-cursor',
          name: 'cursor',
          type: 'number',
          min: 0,
          className: 'input es-text',
          value: String(probeCursorVal),
        })
      ),
      el('div', { className: 'field', style: { marginBottom: 0, width: '100px' } },
        el('label', { for: 'snap-probe-limit' }, 'Limit'),
        el('input', {
          id: 'snap-probe-limit',
          name: 'limit',
          type: 'number',
          min: 1,
          max: 100,
          className: 'input es-text',
          value: String(probeLimitVal),
        })
      ),
      el('button', {
        type: 'submit',
        className: 'btn btn-secondary',
        disabled: Boolean(state.adminSnapshotDiagBusy),
      }, 'اجرای تست دلخواه')
    ),
    state.adminSnapshotDiagError
      ? el('div', {
          className: 'card',
          style: { borderColor: 'var(--danger-color)', padding: '10px 12px', fontSize: '0.84rem' },
        }, state.adminSnapshotDiagError)
      : null,
    snapRuntime
      ? el('div', { className: 'muted', style: { fontSize: '0.8rem', direction: 'ltr', textAlign: 'left' } },
          `PHP ${snapRuntime.phpVersion} • driver=${snapRuntime.dbDriver} • emulatePrepares=${String(snapRuntime.emulatePrepares)} • mbstring=${String(snapRuntime.extensions?.mbstring)} • intl=${String(snapRuntime.extensions?.intl)} • normalizer=${String(snapRuntime.extensions?.normalizerClass)} • writable=${String(snapRuntime.storageWritable)}`
        )
      : null,
    snapProbe
      ? el('div', {
          className: 'card stack',
          style: {
            borderColor: snapProbe.ok ? 'var(--success-color, #16a34a)' : 'var(--danger-color)',
            padding: '10px 12px',
            gap: '4px',
            margin: 0,
            fontSize: '0.82rem',
          },
        },
          el('strong', {}, snapProbe.ok
            ? `آزمایش موفق: cursor=${snapProbe.cursor}, limit=${snapProbe.limit}, items=${snapProbe.itemCount}, json=${snapProbe.jsonBytes}B (${snapProbe.elapsedMs}ms)`
            : `آزمایش ناموفق: cursor=${snapProbe.cursor}, stage=${snapProbe.failure?.stage || 'unknown'}, class=${snapProbe.failure?.exceptionClass || 'Error'}`
          ),
          snapProbe.ok
            ? el('div', { className: 'muted', style: { direction: 'ltr', textAlign: 'left' } },
                `rev=${snapProbe.revisionNumber} • nextCursor=${String(snapProbe.nextCursor)} • firstId=${String(snapProbe.firstConceptPublicId)} • contents=${snapProbe.firstConceptContentsCount} • relations=${snapProbe.firstConceptRelationsCount}`
              )
            : el('div', { style: { direction: 'ltr', textAlign: 'left', overflowWrap: 'anywhere' } },
                `conceptId=${String(snapProbe.failure?.conceptId)} • publicId=${String(snapProbe.failure?.conceptPublicId)} • relatedId=${String(snapProbe.failure?.relatedPublicId)} • ${snapProbe.failure?.errorFile}:${snapProbe.failure?.errorLine} • SQLSTATE=${String(snapProbe.failure?.sqlState)} (${String(snapProbe.failure?.driverCode)}) • ${snapProbe.failure?.message || ''}`
              )
        )
      : null,
    snapRelProbe
      ? el('div', {
          className: 'card stack',
          style: {
            borderColor: snapRelProbe.ok ? 'var(--success-color, #16a34a)' : 'var(--danger-color)',
            padding: '10px 12px',
            gap: '4px',
            margin: 0,
            fontSize: '0.82rem',
          },
        },
          el('strong', {}, snapRelProbe.ok
            ? `بررسی دو شاخه روابط موفق: cursor=${snapRelProbe.cursor}, limit=${snapRelProbe.limit}, concepts=${snapRelProbe.conceptCount ?? 0}, uniqueRelations=${snapRelProbe.uniqueRelationCount ?? 0} (${snapRelProbe.elapsedMs}ms)`
            : `بررسی دو شاخه روابط ناموفق: cursor=${snapRelProbe.cursor}, limit=${snapRelProbe.limit}`
          ),
          snapRelProbe.branches
            ? el('div', { className: 'muted', style: { direction: 'ltr', textAlign: 'left', overflowWrap: 'anywhere' } },
                `source: ok=${String(snapRelProbe.branches.source?.ok)} rows=${snapRelProbe.branches.source?.rowCount ?? 0} (${snapRelProbe.branches.source?.elapsedMs ?? 0}ms)` +
                (snapRelProbe.branches.source?.message ? ` err=${snapRelProbe.branches.source.message}` : '') +
                ` | target: ok=${String(snapRelProbe.branches.target?.ok)} rows=${snapRelProbe.branches.target?.rowCount ?? 0} (${snapRelProbe.branches.target?.elapsedMs ?? 0}ms)` +
                (snapRelProbe.branches.target?.message ? ` err=${snapRelProbe.branches.target.message}` : '') +
                (snapRelProbe.dbVariables?.version ? ` | DB=${snapRelProbe.dbVariables.version}` : '')
              )
            : el('div', { style: { direction: 'ltr', textAlign: 'left', overflowWrap: 'anywhere' } },
                `${snapRelProbe.failure?.stage || 'probeRelations'}: ${snapRelProbe.failure?.exceptionClass || ''} ${snapRelProbe.failure?.message || ''}`
              )
        )
      : null,
    snapRelAudit
      ? el('div', {
          className: 'card stack',
          style: {
            borderColor: snapRelAudit.ok ? 'var(--primary-color, #2563eb)' : 'var(--danger-color)',
            padding: '10px 12px',
            gap: '4px',
            margin: 0,
            fontSize: '0.82rem',
          },
        },
          el('strong', {}, snapRelAudit.ok
            ? `گزارش فقط‌خواندنی ممیزی روابط (${snapRelAudit.languageCode || 'es'}): معتبر=${snapRelAudit.counts?.canonicalValidCount ?? 0}، اختلاف قدیمی=${snapRelAudit.counts?.legacySnapshotMinusManifest ?? 0}، شناسه‌های نامعتبر یکتا=${snapRelAudit.distinctInvalidEndpointIdsCount ?? 0} (${snapRelAudit.elapsedMs ?? 0}ms)`
            : 'اجرای ممیزی روابط ناموفق بود'
          ),
          snapRelAudit.counts
            ? el('div', { className: 'muted', style: { direction: 'ltr', textAlign: 'left', overflowWrap: 'anywhere' } },
                `canonical=${snapRelAudit.counts.canonicalValidCount ?? 0} | manifestLegacy=${snapRelAudit.counts.manifestLegacyActiveOnlyCount ?? 0} | snapshotLegacy=${snapRelAudit.counts.snapshotLegacyUnfilteredCount ?? 0} | legacyDiff=${snapRelAudit.counts.legacySnapshotMinusManifest ?? 0} | invalidRels=${snapRelAudit.counts.relationsWithAnyInvalidEndpoint ?? 0} | distinctInvalidEndpoints=${snapRelAudit.distinctInvalidEndpointIdsCount ?? 0} | symWithoutBi=${snapRelAudit.counts.symmetricWithoutBidirectionalCount ?? 0}`
              )
            : null,
          snapRelAudit.reasons
            ? (() => {
                const activeReasons = Object.entries(snapRelAudit.reasons).filter(([, v]) => Number(v) > 0);
                return el('div', { className: 'muted', style: { direction: 'ltr', textAlign: 'left', overflowWrap: 'anywhere' } },
                  activeReasons.length > 0
                    ? `reasons(overlapping): ${activeReasons.map(([k, v]) => `${k}=${v}`).join(' • ')}`
                    : 'reasons: none (all relations match canonical contract)'
                );
              })()
            : null,
          snapRelAudit.dualIdIntegrity?.counts
            ? el('div', {
                className: 'muted',
                style: {
                  direction: 'ltr',
                  textAlign: 'left',
                  overflowWrap: 'anywhere',
                  color: Number(snapRelAudit.dualIdIntegrity.counts.anyMismatch || 0) > 0 ? 'var(--danger-color)' : undefined,
                },
              },
                `dualId: anyMismatch=${snapRelAudit.dualIdIntegrity.counts.anyMismatch ?? 0} • srcMismatch=${snapRelAudit.dualIdIntegrity.counts.sourcePublicIdMismatch ?? 0} • tgtMismatch=${snapRelAudit.dualIdIntegrity.counts.targetPublicIdMismatch ?? 0} • missingRow=${snapRelAudit.dualIdIntegrity.counts.missingEndpointRow ?? 0}`
              )
            : null
        )
      : null,
    snapDualIdAudit
      ? el('div', {
          className: 'card stack',
          style: {
            borderColor: snapDualIdAudit.ok
              ? (snapDualIdAudit.hasAnyDualIdMismatch ? 'var(--danger-color)' : 'var(--success-color, #16a34a)')
              : 'var(--danger-color)',
            padding: '10px 12px',
            gap: '6px',
            margin: 0,
            fontSize: '0.82rem',
          },
        },
          el('strong', {}, snapDualIdAudit.ok
            ? `ممیزی فقط‌خواندنی شناسه‌های داخلی و عمومی: کل مغایرت‌ها=${snapDualIdAudit.totalPublicIdMismatches ?? 0} • concept_relations=${snapDualIdAudit.conceptRelations?.counts?.anyMismatch ?? 0} • translations=${snapDualIdAudit.translations?.counts?.anyIssue ?? 0} (${snapDualIdAudit.elapsedMs ?? 0}ms)`
            : 'اجرای ممیزی شناسه‌های داخلی و عمومی ناموفق بود'
          ),
          snapDualIdAudit.conceptRelations?.counts
            ? el('div', { className: 'muted', style: { direction: 'ltr', textAlign: 'left', overflowWrap: 'anywhere' } },
                `concept_relations: total=${snapDualIdAudit.conceptRelations.counts.totalRows ?? 0} | srcMismatch=${snapDualIdAudit.conceptRelations.counts.sourcePublicIdMismatch ?? 0} | tgtMismatch=${snapDualIdAudit.conceptRelations.counts.targetPublicIdMismatch ?? 0} | anyMismatch=${snapDualIdAudit.conceptRelations.counts.anyMismatch ?? 0} | caseOnly=${snapDualIdAudit.conceptRelations.counts.caseOnlyMismatch ?? 0} | missingRow=${snapDualIdAudit.conceptRelations.counts.missingEndpointRow ?? 0}`
              )
            : null,
          snapDualIdAudit.translations?.present
            ? el('div', { className: 'muted', style: { direction: 'ltr', textAlign: 'left', overflowWrap: 'anywhere' } },
                `translations: total=${snapDualIdAudit.translations.counts?.totalRows ?? 0} | esMismatch=${snapDualIdAudit.translations.counts?.esPublicIdMismatch ?? 0} | faMismatch=${snapDualIdAudit.translations.counts?.faPublicIdMismatch ?? 0} | wrongLang=${snapDualIdAudit.translations.counts?.wrongLanguage ?? 0} | scopeMismatch=${snapDualIdAudit.translations.counts?.ownerScopeMismatch ?? 0}`
              )
            : null,
          Array.isArray(snapDualIdAudit.otherDualIdTables)
            ? el('div', { className: 'muted', style: { direction: 'ltr', textAlign: 'left', overflowWrap: 'anywhere' } },
                'otherTables: ' + snapDualIdAudit.otherDualIdTables
                  .map((t) => t.present ? `${t.check}(mismatch=${t.publicIdMismatch ?? 0},missing=${t.missingFkRow ?? 0})` : `${t.check}(absent)`)
                  .join(' • ')
              )
            : null,
          Array.isArray(snapDualIdAudit.conceptRelations?.affectedSevenRelations) && snapDualIdAudit.conceptRelations.affectedSevenRelations.length > 0
            ? el('div', { className: 'table-wrap' },
                el('table', { className: 'data-table' },
                  el('thead', {},
                    el('tr', {},
                      el('th', {}, 'رابطه / نوع'),
                      el('th', {}, 'مبدأ واقعی (عددی / متن / تطابق)'),
                      el('th', {}, 'مقصد واقعی (عددی / متن / تطابق)'),
                      el('th', {}, 'وضعیت جهت')
                    )
                  ),
                  el('tbody', {},
                    ...snapDualIdAudit.conceptRelations.affectedSevenRelations.map((r) => el('tr', {},
                      el('td', { className: 'es-text', style: { fontSize: '0.73rem', direction: 'ltr' } },
                        `${String(r.relationPublicId || '').slice(0, 8)}… (${r.presentInDatabase ? `${r.relationType}/bi=${r.isBidirectional ? 1 : 0}` : 'ABSENT'})`
                      ),
                      el('td', { className: 'es-text', style: { fontSize: '0.73rem', direction: 'ltr' } },
                        r.presentInDatabase && r.source
                          ? `#${r.source.numericId} "${r.source.realText ?? '-'}" real=${String(r.source.realPublicId ?? '-').slice(0, 8)}… stored=${String(r.source.storedPublicId ?? '-').slice(0, 8)}… match=${String(r.source.storedMatchesReal)} exp="${r.source.expectedWord}"`
                          : `exp="${r.expectedSourceWord ?? '-'}"`
                      ),
                      el('td', { className: 'es-text', style: { fontSize: '0.73rem', direction: 'ltr' } },
                        r.presentInDatabase && r.target
                          ? `#${r.target.numericId} "${r.target.realText ?? '-'}" real=${String(r.target.realPublicId ?? '-').slice(0, 8)}… stored=${String(r.target.storedPublicId ?? '-').slice(0, 8)}… match=${String(r.target.storedMatchesReal)} exp="${r.target.expectedWord}"`
                          : `exp="${r.expectedTargetWord ?? '-'}"`
                      ),
                      el('td', { className: 'es-text', style: { fontSize: '0.73rem', direction: 'ltr' } },
                        String(r.directionCheck?.status || 'UNKNOWN')
                      )
                    ))
                  )
                )
              )
            : null
        )
      : null,
    snapEntries.length > 0
      ? el('div', { className: 'table-wrap' },
          el('table', { className: 'data-table' },
            el('thead', {},
              el('tr', {},
                el('th', {}, 'زمان (UTC)'),
                el('th', {}, 'مسیر / Cursor'),
                el('th', {}, 'مرحله'),
                el('th', {}, 'مدخل'),
                el('th', {}, 'خطا')
              )
            ),
            el('tbody', {},
              ...snapEntries.slice(0, 15).map((entry) => el('tr', {},
                el('td', { className: 'es-text', style: { fontSize: '0.75rem' } }, String(entry.timestamp || '').slice(0, 19)),
                el('td', { className: 'es-text', style: { fontSize: '0.75rem' } }, `c=${entry.cursor ?? '-'}/l=${entry.limit ?? '-'}`),
                el('td', { className: 'es-text', style: { fontSize: '0.75rem' } }, String(entry.stage || '')),
                el('td', { className: 'es-text', style: { fontSize: '0.75rem' } }, String(entry.conceptId ?? '-')),
                el('td', { className: 'es-text', style: { fontSize: '0.75rem', overflowWrap: 'anywhere' } }, `${entry.exceptionClass || ''}: ${entry.message || ''}`)
              ))
            )
          )
        )
      : null,
    snapJsonObj
      ? el('div', { className: 'field', style: { marginBottom: 0 } },
          el('label', { for: 'admin-snapshot-diag-json' }, 'خروجی کامل تشخیصی JSON (برای کپی و بررسی)'),
          el('textarea', {
            id: 'admin-snapshot-diag-json',
            className: 'input es-text',
            dir: 'ltr',
            rows: 7,
            readOnly: true,
            value: snapJsonText,
            onClick: (e) => e.currentTarget.select(),
          })
        )
      : null
  );

  const persianCatalogCard = renderPersianCatalogCard(ctx);

  if (state.adminDirectory) {
    return adminTabs(ctx, { stagingCard, persianCatalogCard, policyCard, createUserForm, seedCard, otaCard, storageCard, snapshotDiagCard, migration, policy },
      SUBSCRIPTION_FILTER_OPTIONS, formatDurationSummary);
  }
  return el('div', { className: 'stack' },
    stagingCard,
    persianCatalogCard,
    policyCard,
    usersCard,
    createUserForm,
    seedCard,
    otaCard,
    snapshotDiagCard,
    storageCard
  );
}

/**
 * Modal for atomic, idempotent subscription management + audit history viewer.
 */
// The server still enforces the acknowledgement. It is never inferred on retry.
export function subscriptionConfirmation(sub, payload, policy) {
  const unlimited = sub.plan === 'unlimited' || sub.status === 'UNLIMITED';
  const from = unlimited ? 'از نامحدود ' : '';
  switch (payload.action) {
    case 'set_plan': {
      const days = payload.days ?? getPlanLabel(payload.plan, policy).days;
      return 'اشتراک این کاربر ' + from + 'به ' + formatFaNumber(days)
        + ' روز از امروز تغییر می‌کند. اعتبار قبلی جایگزین می‌شود. ادامه می‌دهید؟';
    }
    case 'set_expires_at':
      return 'پایان اشتراک این کاربر ' + from + 'به ' + new Date(payload.expiresAt).toLocaleString('fa-IR')
        + ' تغییر می‌کند. ممکن است اعتبار فعلی کمتر شود. ادامه می‌دهید؟';
    case 'expire_now': return 'اشتراک این کاربر همین حالا پایان یابد؟';
    case 'make_free': return 'اشتراک این کاربر رایگان شود؟ اعتبار قبلی از بین می‌رود.';
    default: return '';
  }
}

function confirmSubscription(message) {
  if (typeof HTMLDialogElement === 'undefined' || !HTMLDialogElement.prototype.showModal) return Promise.resolve(window.confirm(message));
  return new Promise(resolve => {
    const dialog = el('dialog', {dir:'rtl',className:'card',style:{
      width:'min(92vw,420px)',margin:'auto',color:'inherit',padding:'22px',border:'none',
    },'aria-label':'تأیید تغییر اشتراک'},
      el('p', {style:{lineHeight:'2'}}, message),
      el('form',{method:'dialog',className:'row-between'},
        el('button',{className:'btn btn-secondary',value:'cancel',autofocus:true},'انصراف'),
        el('button',{className:'btn btn-primary',value:'accept'},'تأیید تغییر')));
    dialog.addEventListener('close',()=>{
      dialog.remove();
      resolve(dialog.returnValue==='accept');
    },{once:true});
    document.body.append(dialog);
    dialog.showModal();
  });
}

export function buildAdminSubscriptionModal(ctx, initialUser) {
  const { state, actions } = ctx;
  let user = initialUser;
  let selectedAction = 'extend_days';
  let selectedPlan = ['trial','1m','3m','6m','12m'].includes(user.subscription?.plan) ? user.subscription.plan : '1m';
  let daysValue = String(getPlanLabel(selectedPlan, state.adminSubscriptionPolicy || DEFAULT_POLICY).days || 30);
  let expiresAtLocalValue = '';
  let reasonValue = '';
  let noteValue = user?.subscriptionNote || '';
  let busy = false;
  let idempotencyKey = uuidV4();
  let historyItems = null;
  let historyLoading = true;
  let historyError = null;

  const root = el('div', { className: 'modal-card stack', style: { maxWidth: '680px' } });

  function resetIdempotencyKey() {
    idempotencyKey = uuidV4();
  }

  async function refreshHistory() {
    historyLoading = true;
    historyError = null;
    if (root.isConnected) renderModal();
    try {
      historyItems = await actions.loadAdminUserSubscriptionHistory(user.id);
    } catch (err) {
      historyError = err?.message || 'خطا در دریافت تاریخچه اشتراک';
    } finally {
      historyLoading = false;
      if (root.isConnected) renderModal();
    }
  }

  async function submitMutation(overridePayload = null) {
    if (busy) return;
    const reason = String(overridePayload?.reason ?? reasonValue ?? '').trim();
    if (!reason) {
      actions.showToast?.('دلیل تغییر اشتراک را بنویسید.', 'error');
      return;
    }

    const actionToRun = overridePayload?.action || selectedAction;
    const payload = {
      action: actionToRun,
      expectedVersion: Number(user.subscriptionVersion || 1),
      idempotencyKey,
      reason,
      note: String(noteValue || '').trim() || null,
      confirmDowngrade: false,
    };

    if (actionToRun === 'set_plan') {
      const p = overridePayload?.plan || selectedPlan;
      if (!['trial', '1m', '3m', '6m', '12m'].includes(p)) {
        actions.showToast?.('یک اشتراک مدت‌دار انتخاب کنید.', 'error');
        return;
      }
      payload.plan = p;
      const d = Number(overridePayload?.days ?? daysValue);
      if (String(overridePayload?.days ?? daysValue).trim() !== '' && Number.isFinite(d) && d > 0) {
        payload.days = Math.trunc(d);
      }
    } else if (actionToRun === 'extend_days' || actionToRun === 'gift_days') {
      const d = Number(overridePayload?.days ?? daysValue);
      if (!Number.isFinite(d) || d <= 0) {
        actions.showToast?.('تعداد روز باید عدد صحیح مثبت باشد.', 'error');
        return;
      }
      payload.days = Math.trunc(d);
    } else if (['set_expires_at','set_started_at'].includes(actionToRun)) {
      if (!expiresAtLocalValue) {
        actions.showToast?.('تاریخ و ساعت را مشخص کنید.', 'error');
        return;
      }
      const parsed = new Date(expiresAtLocalValue);
      if (Number.isNaN(parsed.getTime())) {
        actions.showToast?.('فرمت تاریخ انتخاب‌شده معتبر نیست.', 'error');
        return;
      }
      const start = actionToRun === 'set_started_at';
      const endMs = Date.parse(user.subscription?.expiresAt);
      if (start && (parsed.getTime() > Date.now() || !Number.isFinite(endMs) || parsed.getTime() >= endMs)) {
        actions.showToast('شروع باید حداکثر اکنون و پیش از پایان اعتبار باشد.', 'error');
        return;
      }
      const effect = start ? ' • مدت کل به روز ' + ((endMs - parsed.getTime()) / 86400000).toFixed(1) : '';
      if (start && !window.confirm(parsed.toLocaleString('fa-IR') + ' • UTC ' + parsed.toISOString() + effect)) return;
      payload[start ? 'startedAt' : 'expiresAt'] = parsed.toISOString();
    }

    busy = true;
    try {
      const message = subscriptionConfirmation(user.subscription || {}, payload, state.adminSubscriptionPolicy || DEFAULT_POLICY);
      if (message) {
        if (!await confirmSubscription(message) || !root.isConnected) return;
        payload.confirmDowngrade = true;
      }
      renderModal();
      const updatedUser = await actions.adminMutateSubscription(user.id, payload);
      if (updatedUser) {
        user = updatedUser;
        noteValue = updatedUser.subscriptionNote || '';
        resetIdempotencyKey();
        await refreshHistory();
      }
    } finally {
      busy = false;
      if (root.isConnected) renderModal();
    }
  }

  function renderModal() {
    clear(root);
    const policy = normalizePolicy(
      state.adminSubscriptionPolicy || state.user?.subscription?.policy || DEFAULT_POLICY,
      true
    );
    const sub = user.subscription || {};
    const status = String(sub.status || 'FREE').toUpperCase();
    const statusMeta = STATUS_META[status] || STATUS_META.FREE;
    const isActiveAdmin = user.role === 'admin' && user.status === 'active';
    const isPaused = status === 'PAUSED';
    const isUnlimited = sub.plan === 'unlimited' || status === 'UNLIMITED';
    const canPause = !isActiveAdmin && !isPaused && !isUnlimited && ['trial', '1m', '3m', '6m', '12m'].includes(String(sub.plan || '').toLowerCase()) && sub.isActive;

    const header = el('div', { className: 'row-between', style: { gap: '8px' } },
      el('div', {},
        el('h3', { style: { margin: 0 } }, `مدیریت اشتراک: ${user.displayName}`),
        el('div', { className: 'muted es-text', style: { fontSize: '0.82rem', marginTop: '4px' } },
          `${user.username} • نسخه اشتراک: ${formatFaNumber(user.subscriptionVersion || 1)}`
        )
      ),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: actions.closeModal }, 'بستن')
    );

    const statusSummary = el('div', { className: 'stat-tile stack', style: { gap: '6px', textAlign: 'right' } },
      el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
        el('strong', {}, formatDurationSummary(sub, policy)),
        el('span', { className: `status-pill ${statusMeta.tone}` }, statusMeta.label)
      ),
      el('div', { className: 'muted', style: { fontSize: '0.8rem' } },
        `شروع: ${formatFaUtcDate(sub.startedAt, sub.timeZone)} • منطقه زمانی: ${sub.timeZone || 'UTC (پیش‌فرض)'}`
      )
    );

    const protectedBanner = isActiveAdmin
      ? el('div', { className: 'alert-warning' },
          'حساب‌های مدیر فعال همیشه دسترسی نامحدود دارند و کاهش اشتراک روی آن‌ها مسدود است.'
        )
      : null;

    const quickExtendBar = !isActiveAdmin
      ? el('div', { className: 'stack', style: { gap: '6px' } },
          el('div', { className: 'muted', style: { fontSize: '0.8rem', fontWeight: 700 } }, 'تمدید سریع (پس از نوشتن دلیل تغییر):'),
          el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '6px' } },
            ...[
              { days: 7, label: '+۷ روز هدیه' },
              { days: 30, label: '+۳۰ روز (۱ ماه)' },
              { days: 90, label: '+۹۰ روز (۳ ماه)' },
              { days: 180, label: '+۱۸۰ روز (۶ ماه)' },
              { days: 365, label: '+۳۶۵ روز (۱ سال)' },
            ].map((q) =>
              el('button', {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                disabled: busy || isUnlimited,
                onClick: () => submitMutation({
                  action: q.days === 7 ? 'gift_days' : 'extend_days',
                  days: q.days,
                }),
              }, q.label)
            ),
            canPause
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-secondary btn-sm',
                  disabled: busy,
                  onClick: () => submitMutation({ action: 'pause' }),
                }, 'تعلیق اشتراک')
              : null,
            isPaused
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-primary btn-sm',
                  disabled: busy,
                  onClick: () => submitMutation({ action: 'resume' }),
                }, 'ادامه از تعلیق')
              : null
          )
        )
      : null;

    const actionField = el('div', { className: 'field' },
      el('label', { for: 'sub-action' }, 'نوع عملیات'),
      el('select', {
        id: 'sub-action',
        className: 'select',
        value: selectedAction,
        onChange: (e) => {
          selectedAction = e.target.value;
          if (selectedAction === 'set_plan') daysValue = String(getPlanLabel(selectedPlan, policy).days || 30);
          expiresAtLocalValue = '';
          resetIdempotencyKey();
          renderModal();
        },
      },
        ...Object.entries(SUBSCRIPTION_ACTION_LABELS)
          .filter(([k])=>k!=='set_started_at' || (state.adminDirectory && sub.expiresAt && !isUnlimited && sub.status!=='PAUSED')).map(([k, lbl]) =>
          el('option', { value: k, selected: selectedAction === k }, lbl)
        )
      )
    );

    const planField = selectedAction === 'set_plan'
      ? el('div', { className: 'field' },
          el('label', { for: 'sub-plan' }, 'نوع اشتراک'),
          el('select', {
            id: 'sub-plan',
            className: 'select',
            value: selectedPlan,
            onChange: (e) => {
              selectedPlan = e.target.value;
              const defDays = getPlanLabel(selectedPlan, policy).days;
              daysValue = defDays ? String(defDays) : '';
              resetIdempotencyKey();
              renderModal();
            },
          },
            el('option', { value: 'trial', selected: selectedPlan === 'trial' }, `آزمایشی (${formatFaNumber(policy.trialDays)} روز)`),
            el('option', { value: '1m', selected: selectedPlan === '1m' }, 'یک‌ماهه (۳۰ روز)'),
            el('option', { value: '3m', selected: selectedPlan === '3m' }, 'سه‌ماهه (۹۰ روز)'),
            el('option', { value: '6m', selected: selectedPlan === '6m' }, 'شش‌ماهه (۱۸۰ روز)'),
            el('option', { value: '12m', selected: selectedPlan === '12m' }, 'یک‌ساله (۳۶۵ روز)')
          )
        )
      : null;

    const daysField = (selectedAction === 'extend_days' || selectedAction === 'gift_days' || selectedAction === 'set_plan')
      ? el('div', { className: 'field' },
          el('label', { for: 'sub-days' },
            selectedAction === 'set_plan' ? 'مدت به روز (اختیاری)' : 'تعداد روز *'
          ),
          el('input', {
            id: 'sub-days',
            type: 'number',
            min: 1,
            max: 36500,
            className: 'input es-text',
            value: daysValue,
            onInput: (e) => {
              daysValue = e.target.value;
              resetIdempotencyKey();
            },
          })
        )
      : null;

    const expiresField = ['set_expires_at','set_started_at'].includes(selectedAction)
      ? el('div', { className: 'field' },
          el('label', { for: 'sub-exp' }, selectedAction==='set_started_at'?'شروع به وقت دستگاه *':'پایان به وقت دستگاه *'),
          el('input', {
            id: 'sub-exp',
            type: 'datetime-local',
            className: 'input es-text',
            value: expiresAtLocalValue,
            onInput: (e) => {
              expiresAtLocalValue = e.target.value;
              resetIdempotencyKey();
            },
          })
        )
      : null;

    const form = el('form', {
      className: 'stack',
      onSubmit: async (e) => {
        e.preventDefault();
        await submitMutation();
      },
    },
      el('div', { className: 'grid-2' },
        actionField,
        planField,
        daysField,
        expiresField
      ),
      el('div', { className: 'field' },
        el('label', { for: 'sub-reason' }, 'دلیل تغییر اشتراک *'),
        el('input', {
          id: 'sub-reason',
          className: 'input',
          required: true,
          value: reasonValue,
          placeholder: 'مثلاً: پرداخت اشتراک سه‌ماهه یا هدیه پشتیبانی',
          onInput: (e) => {
            reasonValue = e.target.value;
            resetIdempotencyKey();
          },
        })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'sub-note' }, 'یادداشت خصوصی مدیر (برای کاربر نمایش داده نمی‌شود)'),
        el('input', {
          id: 'sub-note',
          className: 'input',
          value: noteValue,
          placeholder: 'توضیح داخلی مدیر...',
          onInput: (e) => {
            noteValue = e.target.value;
            resetIdempotencyKey();
          },
        })
      ),
      el('button', {
        type: 'submit',
        className: 'btn btn-primary',
        disabled: busy || isActiveAdmin,
      }, busy ? 'در حال ثبت تغییر...' : 'ثبت تغییر اشتراک')
    );

    const historySection = el('div', { className: 'stack', style: { borderTop: '1px solid var(--outline)', paddingTop: '12px', gap: '8px' } },
      el('div', { className: 'row-between' },
        el('strong', {}, 'تاریخچه تغییرات اشتراک'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          disabled: historyLoading,
          onClick: () => refreshHistory(),
        }, historyLoading ? 'در حال دریافت...' : 'بروزرسانی تاریخچه')
      ),
      historyError
        ? el('div', { className: 'alert-error' }, historyError)
        : historyLoading && historyItems === null
          ? el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem' } }, 'در حال بارگذاری تاریخچه...')
          : !historyItems || historyItems.length === 0
            ? el('p', { className: 'muted', style: { margin: 0, fontSize: '0.84rem' } }, 'هنوز تغییری برای اشتراک این کاربر ثبت نشده است.')
            : el('div', { className: 'stack', style: { maxHeight: '220px', overflowY: 'auto', gap: '6px' } },
                ...historyItems.map((h) => {
                  const d = h.details || {};
                  const beforeSt = d.before?.status || '—';
                  const afterSt = d.after?.status || '—';
                  return el('div', { className: 'stat-tile stack', style: { gap: '3px', textAlign: 'right', padding: '10px 12px' } },
                    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '6px' } },
                      el('strong', { style: { fontSize: '0.84rem' } }, SUBSCRIPTION_ACTION_LABELS[d.action] || h.eventType),
                      el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, formatFaUtcDate(h.createdAt))
                    ),
                    el('div', { style: { fontSize: '0.8rem' } },
                      `${beforeSt} ← ${afterSt} • توسط ${h.actorDisplayName || h.actorUsername || 'مدیر'}`
                    ),
                    d.reason
                      ? el('div', { className: 'muted', style: { fontSize: '0.78rem' } }, `دلیل: ${d.reason}`)
                      : null
                  );
                })
              )
    );

    root.appendChild(header);
    root.appendChild(statusSummary);
    if (protectedBanner) root.appendChild(protectedBanner);
    if (quickExtendBar) root.appendChild(quickExtendBar);
    root.appendChild(form);
    root.appendChild(historySection);
  }

  renderModal();
  refreshHistory();
  return root;
}
