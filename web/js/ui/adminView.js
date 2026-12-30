/**
 * Administrator panel view (rendered strictly when user.role === 'admin').
 * Supports server-side staged vocabulary release queue (batch edit/add/archive -> single revision),
 * user provisioning with initial subscription plans, subscription lifecycle & policy controls,
 * status toggling, password resets, and verified seed import.
 */

import { previewCard } from './g23Preview.js';
import { adminTabs } from './adminDirectory.js';
import { renderPersianCatalogCard } from './adminPersianCatalogCard.js';
import {
  buildAdminSubscriptionModal,
  formatDurationSummary,
  subscriptionConfirmation,
} from './adminSubscriptionModal.js';
import {
  renderAdminOtaCard,
  renderAdminSeedCard,
  renderAdminStorageCard,
} from './adminStorageAndOtaCards.js';
import { renderAdminStagingCard } from './adminStagingCard.js';
import {
  SUBSCRIPTION_FILTER_OPTIONS,
  renderAdminCreateUserForm,
  renderAdminMigrationBanner,
  renderAdminPolicyCard,
  renderAdminUsersCard,
} from './adminUsersAndPolicyCards.js';
import { renderSnapshotDiagResultCards } from './adminSnapshotDiagDetails.js';
import { el, formatFaNumber } from '../core/dom.js';
import { DEFAULT_POLICY, normalizePolicy } from '../domain/subscriptionEntitlement.js';

export { subscriptionConfirmation, buildAdminSubscriptionModal };

export function renderAdminView(ctx) {
  const { state, actions } = ctx;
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

  // 1. Staged Global Vocabulary Release Queue
  const stagingCard = renderAdminStagingCard(ctx, { drafts, currentRev, nextRev, newCount, editCount, deleteCount });

  // 2. Central Subscription Policy & Migration Banner
  const migration = renderAdminMigrationBanner(ctx);
  const policyCard = renderAdminPolicyCard(ctx, policy, migration);

  // 3. Users Management & Subscription Overview
  const createUserForm = renderAdminCreateUserForm(ctx, policy);
  const usersCard = renderAdminUsersCard(ctx, policy);

  // 4-6. Seed Import, Android OTA Release Manifest & Storage Diagnostics Cards
  const seedCard = renderAdminSeedCard(ctx);
  const otaCard = renderAdminOtaCard(ctx);
  const storageCard = el('div', { className: 'stack' }, previewCard(ctx.api, state.user.id), renderAdminStorageCard(ctx));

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
    ...renderSnapshotDiagResultCards({ snapRuntime, snapProbe, snapRelProbe, snapRelAudit, snapDualIdAudit }),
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
