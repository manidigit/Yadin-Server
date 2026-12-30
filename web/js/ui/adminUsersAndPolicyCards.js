/**
 * Admin subscription policy, migration banner, create-user form, and legacy users table cards.
 * Extracted from web/js/ui/adminView.js for modular reuse.
 */

import { el, formatFaNumber } from '../core/dom.js';
import { profileInputs, profileChanges } from './adminDirectory.js';
import { formatDurationSummary } from './adminSubscriptionModal.js';
import { STATUS_META } from '../domain/subscriptionEntitlement.js';

export const SUBSCRIPTION_FILTER_OPTIONS = [
  { id: 'all', label: 'همه وضعیت‌های اشتراک' },
  { id: 'expiring_soon', label: 'نزدیک انقضا' },
  { id: 'active', label: 'فعال' },
  { id: 'expired', label: 'منقضی‌شده' },
  { id: 'paused', label: 'معلق' },
  { id: 'free', label: 'پایه (رایگان)' },
  { id: 'unlimited', label: 'نامحدود' },
  { id: 'invalid', label: 'نیازمند بررسی' },
];

export function renderAdminMigrationBanner(ctx) {
  const { state, actions } = ctx;
  return state.adminMigrationPending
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
}

export function renderAdminPolicyCard(ctx, policy, migration) {
  const { state, actions } = ctx;
  const pendingCapNote = policy.previousDailyFreeCap != null && policy.dailyCapEffectiveFromDay
    ? `تغییر سقف از روز ${policy.dailyCapEffectiveFromDay} (UTC) به ${formatFaNumber(policy.dailyFreeCap)} پاسخ در روز اعمال می‌شود (سقف جاری: ${formatFaNumber(policy.effectiveDailyFreeCap ?? policy.previousDailyFreeCap)}).`
    : null;

  return el('form', {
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
}

export function renderAdminCreateUserForm(ctx, policy) {
  const { state, actions } = ctx;
  return el('form', {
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
}

export function renderAdminUsersCard(ctx, policy) {
  const { state, actions } = ctx;
  const users = state.adminUsers || [];
  const curFilter = state.adminUsersSubscriptionFilter || 'all';
  if (state.adminDirectory) return null;

  return el('div', { className: 'card stack' },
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
}
