/**
 * Admin subscription management modal, action labels, duration formatter, and downgrade confirmation dialog.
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

export const SUBSCRIPTION_ACTION_LABELS = {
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
  set_timezone: 'تنظیم منطقه زمانی کاربر',
};

const ADMIN_FORBIDDEN_SUBSCRIPTION_ACTIONS = new Set([
  'set_plan',
  'extend_days',
  'gift_days',
  'set_expires_at',
  'set_started_at',
  'pause',
  'resume',
  'expire_now',
  'make_free',
]);

export function formatDurationSummary(sub, policy) {
  if (!sub) return 'نامشخص';
  const status = String(sub.status || 'FREE').toUpperCase();
  const effectivePlan = status === 'UNLIMITED' ? 'unlimited' : sub.plan;
  const { title, days } = getPlanLabel(effectivePlan, policy);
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
      return 'پایان اشتراک این کاربر ' + from + 'به ' + formatFaUtcDate(payload.expiresAt, sub.timeZone)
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
  const initialIsActiveAdmin = user.role === 'admin' && user.status === 'active';
  let selectedAction = initialIsActiveAdmin ? 'set_timezone' : 'extend_days';
  let selectedPlan = ['trial','1m','3m','6m','12m'].includes(user.subscription?.plan) ? user.subscription.plan : '1m';
  let daysValue = String(getPlanLabel(selectedPlan, state.adminSubscriptionPolicy || DEFAULT_POLICY).days || 30);
  let expiresAtLocalValue = '';
  let timeZoneValue = user.subscription?.timeZone || 'UTC';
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
      const formattedPreview = formatFaUtcDate(parsed.toISOString(), user.subscription?.timeZone);
      if (start && !window.confirm(formattedPreview + ' • UTC ' + parsed.toISOString() + effect)) return;
      payload[start ? 'startedAt' : 'expiresAt'] = parsed.toISOString();
    } else if (actionToRun === 'set_timezone') {
      const tz = String(overridePayload?.timeZone ?? timeZoneValue ?? '').trim();
      if (!tz) {
        actions.showToast?.('یک شناسه معتبر منطقه زمانی (مثل Asia/Tehran یا UTC) وارد کنید.', 'error');
        return;
      }
      payload.timeZone = tz;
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
        timeZoneValue = updatedUser.subscription?.timeZone || timeZoneValue;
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
          'حساب‌های مدیر فعال همیشه دسترسی نامحدود دارند. عملیات کاهش یا مدت‌دارسازی مسدود است، اما «تبدیل به اشتراک نامحدود»، «تنظیم منطقه زمانی» و «یادداشت خصوصی مدیر» قابل ثبت هستند.'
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
          .filter(([k]) => !isActiveAdmin || !ADMIN_FORBIDDEN_SUBSCRIPTION_ACTIONS.has(k))
          .filter(([k]) => k !== 'set_started_at' || (state.adminDirectory && sub.expiresAt && !isUnlimited && sub.status !== 'PAUSED'))
          .map(([k, lbl]) =>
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

    const timeZoneField = selectedAction === 'set_timezone'
      ? el('div', { className: 'field' },
          el('label', { for: 'sub-tz' }, 'منطقه زمانی IANA *'),
          el('input', {
            id: 'sub-tz',
            type: 'text',
            className: 'input es-text',
            dir: 'ltr',
            value: timeZoneValue,
            placeholder: 'Asia/Tehran',
            onInput: (e) => {
              timeZoneValue = e.target.value;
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
        expiresField,
        timeZoneField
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
        disabled: busy,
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
