/**
 * Diagnostic result detail cards for the admin snapshot diagnostics panel.
 * Extracted from web/js/ui/adminView.js for modular reuse.
 */

import { el } from '../core/dom.js';

export function renderSnapshotDiagResultCards({
  snapRuntime,
  snapProbe,
  snapRelProbe,
  snapRelAudit,
  snapDualIdAudit,
}) {
  return [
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
  ];
}
