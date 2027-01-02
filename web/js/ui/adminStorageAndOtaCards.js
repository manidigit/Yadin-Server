/**
 * Admin panel cards for canonical seed import, Android OTA manifest management,
 * and read-only database storage diagnostics.
 */

import { el, formatFaNumber } from '../core/dom.js';

export function renderAdminSeedCard(ctx) {
  const { state, actions } = ctx;
  return el('div', { className: 'card stack' },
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
      }, state.adminSeedBusy ? 'در حال ورود بسته کلمات...' : 'ورود کامل فهرست رسمی'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: state.adminSeedBusy,
        onClick: () => actions.adminImportSeed(true),
      }, 'افزودن فقط روابط رسمی')
    )
  );
}

function compareReleaseNames(a, b) {
  const parse = (raw) => {
    const clean = String(raw || '').trim().replace(/^v/i, '');
    if (!clean) return null;
    const parts = clean.split('.').map((p) => Number(p.trim()));
    return parts.length > 0 && parts.every((n) => Number.isInteger(n) && n >= 0) ? parts : null;
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return 0;
  const maxLen = Math.max(pa.length, pb.length);
  for (let i = 0; i < maxLen; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function renderAdminOtaCard(ctx) {
  const { state, actions } = ctx;
  const appMeta = state.androidAppVersion || {};
  const otaDrafts = new Map();
  const versionKey = (code, name) => Number(code) + ':' + String(name || '').trim();
  const initialCode = Number(appMeta.versionCode || 180);
  const initialName = String(appMeta.versionName || '').trim();
  let activeKey = versionKey(appMeta.versionCode, appMeta.versionName);

  const warningBox = el('div', {
    className: 'card',
    style: {
      display: 'none',
      borderColor: 'var(--warning-color, #d97706)',
      background: 'rgba(217, 119, 6, 0.08)',
      padding: '10px 12px',
      fontSize: '0.84rem',
      margin: 0,
    },
  });

  function updateMismatchWarning(codeRaw, nameRaw) {
    const nextCode = Number(codeRaw || 0);
    const nextName = String(nameRaw || '').trim();
    const raisedNameWithoutCode = initialName && compareReleaseNames(nextName, initialName) > 0 && nextCode <= initialCode;
    const lowBaselineForModernName = compareReleaseNames(nextName, '3.0') >= 0 && nextCode > 0 && nextCode <= 180;
    if (raisedNameWithoutCode) {
      warningBox.textContent = `هشدار: نام نسخه به ${nextName} تغییر کرده اما کد نسخه (${formatFaNumber(nextCode)}) افزایش نیافته است. اپ اندروید فقط کد نسخه (versionCode) را مقایسه می‌کند و بدون افزایش آن آپدیت خودکار نمایش داده نمی‌شود.`;
      warningBox.style.display = 'block';
    } else if (lowBaselineForModernName) {
      warningBox.textContent = `هشدار: کد نسخه فعلی (${formatFaNumber(nextCode)}) روی مقدار پایه است. بیلدهای خودکار گیت‌هاب کد نسخه بالاتر از ۱۸۰ تولید می‌کنند؛ اگر گوشی کد نسخه بالاتری نصب دارد، آپدیت خودکار نمایش داده نمی‌شود.`;
      warningBox.style.display = 'block';
    } else {
      warningBox.textContent = '';
      warningBox.style.display = 'none';
    }
  }

  function switchRelease(e) {
    const fields = e.target.form.elements;
    const next = versionKey(fields.versionCode.value, fields.versionName.value);
    updateMismatchWarning(fields.versionCode.value, fields.versionName.value);
    if (next === activeKey) return;
    otaDrafts.set(activeKey, fields.releaseNotesFa.value);
    activeKey = next;
    fields.releaseNotesFa.value = otaDrafts.get(next) ?? '';
  }

  updateMismatchWarning(initialCode, initialName);

  return el('form', {
    className: 'card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const key = versionKey(fd.get('versionCode'), fd.get('versionName'));
      const note = String(fd.get('releaseNotesFa') || '').trim();
      const includeNote = key === activeKey && (note || key === versionKey(appMeta.versionCode, appMeta.versionName));
      await actions.adminSaveAppVersion({
        versionCode: Number(fd.get('versionCode') || 0),
        versionName: String(fd.get('versionName') || '').trim(),
        minSupportedVersionCode: Number(fd.get('minSupportedVersionCode') || 1),
        apkUrl: String(fd.get('apkUrl') || '').trim(),
        ...(includeNote ? { releaseNotesFa: note } : {}),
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
    warningBox,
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
}

export function renderAdminStorageCard(ctx) {
  const { state, actions } = ctx;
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
  const effectiveCutoverMode = actions.getEffectiveV5CutoverMode?.() || state.settings?.v5BilingualReviewMode || 'bilingual';
  const shadowStats = state.shadowStats || { questionsChecked: 0, v5AvailableCount: 0, v5FallbackCount: 0, multiEquivalentCount: 0 };

  return el('div', { className: 'card stack' },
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
            metricBox('کلمات پایه', `${formatFaNumber(storageSummary.coreVocabularyMb)} MB`)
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
                  `تغییرات کلمات (vocabulary_changes): ${formatFaNumber(storageBloat.vocabularyChanges?.totalRows || 0)} ردیف • دارای payload_json: ${formatFaNumber(storageBloat.vocabularyChanges?.rowsWithPayload || 0)} (${formatFaNumber(storageBloat.vocabularyChanges?.payloadJsonMb || 0)} MB)`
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
      : null,
    renderAdminOptimizationDiagnosticsSection(state, actions, metricBox)
  );
}

function renderAdminOptimizationDiagnosticsSection(state, actions, metricBox) {
  const report = state.adminOptimizationDiagReport || null;
  const summary = report?.summary || null;
  const migration = report?.learningMigrationStatus || null;
  const dualWrite = report?.dualWriteStatus || null;
  const redundancy = report?.provableRedundancy || null;
  const authPreview = report?.authCleanupPreview || null;
  const jsonText = report ? JSON.stringify(report, null, 2) : '';

  return el('div', {
    className: 'card stack',
    style: { borderTop: '2px solid var(--outline)', margin: 0, padding: '12px', gap: '10px' },
  },
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('strong', { style: { fontSize: '0.94rem' } }, 'گزارش تخصصی بهینه‌سازی و دوگانه‌نویسی (فقط‌خواندنی)'),
      report
        ? el('span', { className: `badge ${summary?.allStateParityGatesPass ? 'badge-success' : 'badge-warning'}` },
            `${summary?.allStateParityGatesPass ? 'تطابق کامل وضعیت‌ها' : 'دارای مغایرت نیازمند بررسی'} • پاک‌سازی قدیمی: غیرمجاز`
          )
        : el('span', { className: 'badge' }, 'اجرای فقط‌خواندنی / Dry Run')
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.82rem' } },
      'حجم داده و ایندکس، فضای قابل بازیابی، نرخ رشد، مغایرت جداول قدیمی و جدید، وضعیت Dual Write، پیشرفت انتقال سوابق یادگیری، افزونگی قابل اثبات و پیش‌نمایش پاک‌سازی توکن‌های منقضی را بدون هیچ تغییری گزارش می‌دهد.'
    ),
    el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.adminOptimizationDiagBusy),
        onClick: () => actions.loadAdminOptimizationDiagnostics?.(),
      }, state.adminOptimizationDiagBusy ? 'در حال تحلیل فقط‌خواندنی...' : (report ? 'بروزرسانی گزارش تخصصی' : 'دریافت گزارش تخصصی بهینه‌سازی')),
      report
        ? el('button', {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: () => actions.copyAdminOptimizationDiagnostics?.(),
          }, 'کپی JSON تخصصی')
        : null
    ),
    state.adminOptimizationDiagError
      ? el('div', {
          className: 'card',
          style: { borderColor: 'var(--danger-color)', padding: '8px 10px', fontSize: '0.84rem' },
        }, state.adminOptimizationDiagError)
      : null,
    report && summary
      ? el('div', { className: 'stack', style: { gap: '8px' } },
          el('div', { className: 'grid-3' },
            metricBox('حجم کل (داده + ایندکس)', `${formatFaNumber(summary.totalAllocatedMb || 0)} MB`),
            metricBox('فضای قابل بازیابی', `${formatFaNumber(summary.totalFreeMb || 0)} MB (${formatFaNumber(summary.reclaimableRatioPercent || 0)}٪)`),
            metricBox('پوشش انتقال یادگیری', `${formatFaNumber(migration?.practicedLearningCoveragePercent || 0)}٪`)
          ),
          el('div', { className: 'muted', style: { fontSize: '0.82rem' } },
            `Dual Write: ${dualWrite?.legacyDualWrite ? 'فعال' : 'غیرفعال'} • خواندن تنبل: ${dualWrite?.lazyCardStateReads ? 'روشن' : 'خاموش'} • مترجم ورودی قدیمی: ${dualWrite?.legacyIngressTranslatorActivated ? 'فعال' : 'غیرفعال (آماده)'}`
          ),
          redundancy
            ? el('div', { className: 'muted', style: { fontSize: '0.82rem' } },
                `افزونگی قابل اثبات: ردیف‌های دست‌نخورده learning_states=${formatFaNumber(redundancy.untouchedLegacyLearningRows || 0)} • ردیف‌های جفتی مطابق contents=${formatFaNumber(redundancy.contentsMatchedPairRows || 0)} (غیرجفتی/یکتا=${formatFaNumber(redundancy.contentsUniqueNonPairRows || 0)}) • آیتم‌های جلسات بسته=${formatFaNumber(redundancy.closedSessionItemsCount || 0)}`
              )
            : null,
          authPreview && authPreview.tables
            ? el('div', { className: 'muted', style: { fontSize: '0.82rem' } },
                `پیش‌نمایش Dry Run پاک‌سازی (بدون اجرا): access_tokens=${formatFaNumber(authPreview.tables.access_tokens?.eligibleForDeletion || 0)} • refresh_tokens=${formatFaNumber(authPreview.tables.refresh_tokens?.eligibleForDeletion || 0)} • rate_limits=${formatFaNumber(authPreview.tables.rate_limits?.eligibleForDeletion || 0)}`
              )
            : null,
          el('div', { className: 'field', style: { marginBottom: 0 } },
            el('label', { for: 'admin-opt-diag-json' }, 'خروجی JSON تخصصی (فقط‌خواندنی)'),
            el('textarea', {
              id: 'admin-opt-diag-json',
              className: 'input es-text',
              dir: 'ltr',
              rows: 6,
              readOnly: true,
              value: jsonText,
              onClick: (e) => e.currentTarget.select(),
            })
          )
        )
      : null
  );
}
