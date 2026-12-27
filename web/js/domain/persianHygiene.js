/**
 * Unified Persian (`fa`) hygiene, orthographic normalization, and AI-supervised semantic ZWNJ engine.
 * Contract source of truth: `tests/fixtures/unified_library_audit_contract.json`
 * (mirrored identically in `android-reference/.../PersianHygieneEngine.kt`).
 *
 * Rules/constants/normalizers live in `./persianHygieneRules.js` and execution-plan /
 * ES draft payload generation lives in `./persianAuditPlanner.js`; this module re-exports
 * the full public API so existing imports remain unchanged.
 *
 * Pure ES module with zero DOM dependencies so it runs identically in browsers and Node tests.
 */

import {
  ZWNJ,
  PersianStatus,
  PersianRejectionReason,
  ZwnjVerdict,
  COMPOUND_DELIMITERS,
  SQL_NOISE_PATTERNS,
  EDITORIAL_NOISE_SUBSTRINGS,
  STRICT_META_MARKERS,
  CURATED_ZWNJ_RULES,
  SAFE_LATIN_ACRONYMS,
  TRAILING_PAREN_REGEX,
  PAREN_BLOCK_REGEX,
  LATIN_TOKEN_REGEX,
  PERSIAN_CHAR_REGEX,
  STAGE_RANK,
  toPersianDigits,
  stableHashCode,
  normalizePersianDisplay,
  buildNormalizedKey,
  buildZwnjCollapsedKey,
  buildAffixCanonicalForm,
  looksLikeSafeUsageNote,
  hasDisallowedLatinProse,
  orthographyQualityScore,
  formatDuplicateGroupLabel,
} from './persianHygieneRules.js';

export {
  PersianStatus,
  PersianRejectionReason,
  ZwnjVerdict,
  EDITORIAL_NOISE_SUBSTRINGS,
  CURATED_ZWNJ_RULES,
  SAFE_LATIN_ACRONYMS,
  normalizePersianDisplay,
  buildNormalizedKey,
  buildZwnjCollapsedKey,
  orthographyQualityScore,
  formatDuplicateGroupLabel,
};

export {
  buildPersianAuditExecutionPlan,
  buildGlobalEsDraftPayloadsFromPersianPlan,
} from './persianAuditPlanner.js';

export function preprocessPersian(rawText, entryType = 'WORD') {
  const raw = rawText == null ? '' : String(rawText);
  const cleaned = normalizePersianDisplay(raw);
  let normKey = buildNormalizedKey(cleaned);
  let zwnjKey = buildZwnjCollapsedKey(cleaned);
  const normalizedType = String(entryType || 'WORD').toUpperCase();

  if (!cleaned || !PERSIAN_CHAR_REGEX.test(cleaned)) {
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: PersianRejectionReason.EMPTY_OR_PUNCT_ONLY,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  const openGuillemets = (cleaned.match(/«/g) || []).length;
  const closeGuillemets = (cleaned.match(/»/g) || []).length;
  const outsideParens = cleaned.replace(PAREN_BLOCK_REGEX, ' ');
  const isWholeStringParenthetical = !outsideParens.trim();

  if (isWholeStringParenthetical) {
    const innerLatinNonAcronyms = (cleaned.match(LATIN_TOKEN_REGEX) || [])
      .filter((tok) => !SAFE_LATIN_ACRONYMS.has(tok.toLowerCase()));
    const reason = innerLatinNonAcronyms.length > 0
      ? PersianRejectionReason.SPANISH_PROSE_OR_LATIN
      : PersianRejectionReason.GRAMMAR_META_EXPLANATION;
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: reason,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  if (SQL_NOISE_PATTERNS.some((re) => re.test(outsideParens)) || openGuillemets !== closeGuillemets) {
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: PersianRejectionReason.SQL_FRAGMENT,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  if (EDITORIAL_NOISE_SUBSTRINGS.some((sub) => cleaned.includes(sub))) {
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: PersianRejectionReason.GRAMMAR_META_EXPLANATION,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  if (hasDisallowedLatinProse(outsideParens)) {
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: PersianRejectionReason.SPANISH_PROSE_OR_LATIN,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  if (STRICT_META_MARKERS.some((m) => cleaned.startsWith(m) || cleaned.includes(` ${m}`))) {
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: PersianRejectionReason.GRAMMAR_META_EXPLANATION,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  let headword = cleaned;
  let extractedNote = null;
  const parenMatch = TRAILING_PAREN_REGEX.exec(cleaned);
  if (parenMatch) {
    const candHead = parenMatch[1].trim();
    const candNote = parenMatch[2].trim();
    if (candHead && looksLikeSafeUsageNote(candNote)) {
      headword = candHead;
      extractedNote = candNote;
      normKey = buildNormalizedKey(headword);
      zwnjKey = buildZwnjCollapsedKey(headword);
    }
  }

  const headwordOutsideParens = headword.replace(PAREN_BLOCK_REGEX, ' ');
  const hasDelimOutside = COMPOUND_DELIMITERS.some((ch) => headwordOutsideParens.includes(ch));

  const isOverloadedWordBlob = normalizedType === 'WORD' && hasDelimOutside && (() => {
    const parts = headwordOutsideParens.split(/[،,؛;]/).map((p) => p.trim()).filter(Boolean);
    return parts.length >= 4 || headwordOutsideParens.length >= 95;
  })();

  const status = isOverloadedWordBlob ? PersianStatus.AMBIGUOUS_COMPOUND_HOLD : PersianStatus.CLEAN;
  const isModified = headword !== raw || extractedNote !== null;

  return {
    rawText: raw,
    cleanedText: cleaned,
    headword,
    extractedNote,
    normalizedKey: normKey,
    zwnjCollapsedKey: zwnjKey,
    status,
    rejectionReason: null,
    hasCompoundDelimiter: hasDelimOutside,
    isModified,
  };
}

/**
 * AI-supervised 3-tier resolution for two Persian entries sharing the same `zwnjCollapsedKey`
 * but differing in spacing / ZWNJ:
 * 1. Curated semantic rule (`AUTO_MERGE` or `KEEP_SEPARATE`).
 * 2. Unambiguous Persian affix spacing (`می‌`/`نمی‌`, `ها`/`های`/`تر`/`ترین`).
 * 3. Identical linked Spanish equivalent (`esLinks` intersection).
 * 4. Otherwise `MANUAL_REVIEW`.
 */
export function resolveZwnjPairVerdict(textA, esLinksA, textB, esLinksB) {
  const collapsedA = buildZwnjCollapsedKey(textA);
  const collapsedB = buildZwnjCollapsedKey(textB);
  if (!collapsedA || collapsedA !== collapsedB) {
    return { verdict: ZwnjVerdict.KEEP_SEPARATE, canonicalForm: null, reason: 'کلید یکسان نیست' };
  }

  const curated = CURATED_ZWNJ_RULES[collapsedA];
  if (curated) {
    return {
      verdict: curated.verdict,
      canonicalForm: curated.canonicalForm,
      reason: curated.rationale,
    };
  }

  const affixA = buildAffixCanonicalForm(textA);
  const affixB = buildAffixCanonicalForm(textB);
  if (affixA === affixB) {
    const preferred = orthographyQualityScore(textA) >= orthographyQualityScore(textB)
      ? normalizePersianDisplay(textA)
      : normalizePersianDisplay(textB);
    const canonical = affixA.includes(ZWNJ) ? affixA : preferred;
    return {
      verdict: ZwnjVerdict.AUTO_MERGE,
      canonicalForm: canonical,
      reason: 'تفاوت فقط در نیم‌فاصله استاندارد پیشوند/پسوند فارسی (می‌/نمی‌/ها/تر)',
    };
  }

  const normEsA = new Set((esLinksA || []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
  const normEsB = (esLinksB || []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
  if (normEsA.size > 0 && normEsB.some((x) => normEsA.has(x))) {
    const preferred = orthographyQualityScore(textA) >= orthographyQualityScore(textB)
      ? normalizePersianDisplay(textA)
      : normalizePersianDisplay(textB);
    return {
      verdict: ZwnjVerdict.AUTO_MERGE,
      canonicalForm: preferred,
      reason: 'هر دو شکل به معادل اسپانیایی یکسان متصل هستند',
    };
  }

  return {
    verdict: ZwnjVerdict.MANUAL_REVIEW,
    canonicalForm: null,
    reason: 'تفاوت نگارشی/نیم‌فاصله با معانی اسپانیایی متمایز — نیازمند بررسی دستی',
  };
}

function buildPersianReason(prep) {
  switch (prep.rejectionReason) {
    case PersianRejectionReason.EMPTY_OR_PUNCT_ONLY:
      return 'کلمه فارسی خالی یا فقط علامت نگارشی است';
    case PersianRejectionReason.SQL_FRAGMENT:
      return 'متن فارسی شامل علامت یا عبارت ناقص از مهاجرت داده است';
    case PersianRejectionReason.SPANISH_PROSE_OR_LATIN:
      return 'در فیلد فارسی حروف لاتین یا توضیح غیرفارسی دیده می‌شود';
    case PersianRejectionReason.GRAMMAR_META_EXPLANATION:
      return 'متن شبیه توضیح دستوری یا یادداشت آموزشی/تولیدی است؛ بهتر است متن کوتاه کلمه اصلاح شود';
    default:
      return prep.hasCompoundDelimiter
        ? 'چند معنی یا جداکننده در یک مدخل فارسی وجود دارد — در صورت نیاز ویرایش یا با یادداشت تفکیک کنید'
        : 'پرانتز توضیحی فارسی نیازمند بازبینی دستی است';
  }
}

function isFaDismissed(conceptId, rawText, dismissedIds) {
  if (!dismissedIds || dismissedIds.size === 0) return false;
  const hashStr = String(stableHashCode(normalizePersianDisplay(rawText)));
  const sig = `${conceptId}:${hashStr}`;
  return dismissedIds.has(conceptId) || dismissedIds.has(sig) || dismissedIds.has(hashStr);
}

function selectPrimaryFa(items, learningMap) {
  return [...items].sort((a, b) => {
    const lsA = learningMap ? (learningMap.get(`${a.id}:REVERSE`) || learningMap.get(a.id) || null) : null;
    const lsB = learningMap ? (learningMap.get(`${b.id}:REVERSE`) || learningMap.get(b.id) || null) : null;
    const stageDiff = (STAGE_RANK[lsB?.stage] || 0) - (STAGE_RANK[lsA?.stage] || 0);
    if (stageDiff !== 0) return stageDiff;
    const repDiff = ((lsB?.sm2Repetitions || 0) + (lsB?.fsrsReps || 0)) - ((lsA?.sm2Repetitions || 0) + (lsA?.fsrsReps || 0));
    if (repDiff !== 0) return repDiff;
    const scoreDiff = orthographyQualityScore(b.rawText) - orthographyQualityScore(a.rawText);
    if (scoreDiff !== 0) return scoreDiff;
    const linkDiff = b.esTexts.length - a.esTexts.length;
    if (linkDiff !== 0) return linkDiff;
    return (a.createdAt || 0) - (b.createdAt || 0);
  })[0];
}

function getLinkedEsInfo(faNode, bilingualCatalog) {
  if (!bilingualCatalog) {
    const esTexts = Array.isArray(faNode.esTexts) ? faNode.esTexts : [];
    const esIds = Array.isArray(faNode.esIds) ? faNode.esIds : [];
    return { esIds, esTexts };
  }
  const links = bilingualCatalog.translationsByFaId?.get(faNode.id) || [];
  const esIds = [];
  const esTexts = [];
  for (const link of links) {
    if (link.deletedAt) continue;
    const es = bilingualCatalog.esById?.get(link.esId);
    if (!es || es.active === false) continue;
    esIds.push(es.id);
    if (es.fullText) esTexts.push(es.fullText);
  }
  return { esIds: Array.from(new Set(esIds)), esTexts: Array.from(new Set(esTexts)) };
}

/**
 * Unified Persian (`fa`) library audit scan returning the exact same report shape
 * as `scanVocabularyForAudit` so Web UI consumes a single consistent contract.
 */
export function scanPersianCatalogForAudit(faConcepts, {
  bilingualCatalog = null,
  learningMap = null,
  dismissedIds = null,
  scope = 'GLOBAL_QUEUE',
  globalFaForOverlap = [],
} = {}) {
  const activeFa = (faConcepts || []).filter((fa) => fa && fa.id && fa.active !== false);
  const working = [];
  const reviewItems = [];
  const queuedIds = new Set();
  const pendingCleanSingles = [];

  for (const fa of activeFa) {
    const rawText = fa.fullText || fa.text || '';
    const prep = preprocessPersian(rawText, fa.entryType || 'WORD');
    const { esIds, esTexts } = getLinkedEsInfo(fa, bilingualCatalog);
    const esPreview = esTexts.slice(0, 3).join('، ');
    const item = {
      id: fa.id,
      concept: fa,
      scope: fa.scope === 'personal' ? 'personal' : 'global',
      createdAt: Number(fa.clientCreatedAt || fa.createdAt || 0),
      rawText,
      prep,
      esIds,
      esTexts,
      esPreview,
    };
    working.push(item);

    if (prep.status === PersianStatus.REJECTED_NOISE || prep.status === PersianStatus.AMBIGUOUS_COMPOUND_HOLD) {
      if (!isFaDismissed(fa.id, rawText, dismissedIds)) {
        queuedIds.add(fa.id);
        reviewItems.push({
          conceptId: fa.id,
          languageCode: 'fa',
          kind: 'HYGIENE_HOLD',
          originalWord: rawText,
          originalTranslation: esPreview,
          suggestedWord: prep.headword || prep.cleanedText || rawText,
          suggestedTranslation: esPreview,
          suggestedNote: prep.extractedNote || '',
          reason: buildPersianReason(prep),
          confidence: prep.status === PersianStatus.REJECTED_NOISE ? 0.45 : 0.72,
          mergeTargetConceptId: null,
          mergeTargetWord: null,
          mergeTargetTranslation: null,
          userDecision: 'PENDING',
          esIds,
        });
      }
    } else if (prep.isModified) {
      pendingCleanSingles.push(item);
    }
  }

  const mergedGroups = [];
  const actionsPreview = [];
  const alreadyInDefiniteIds = new Set();
  let mergedCount = 0;

  // Tier 1: exact normalized duplicates within SAME scope
  const exactMap = new Map();
  for (const item of working) {
    if (!item.prep.normalizedKey || item.prep.status === PersianStatus.REJECTED_NOISE) continue;
    const key = `${item.scope}::${item.prep.normalizedKey}`;
    if (!exactMap.has(key)) exactMap.set(key, []);
    exactMap.get(key).push(item);
  }
  for (const group of exactMap.values()) {
    if (group.length < 2) continue;
    for (const m of group) alreadyInDefiniteIds.add(m.id);
    const primary = selectPrimaryFa(group, learningMap);
    const duplicates = group.filter((m) => m.id !== primary.id);
    const targetWord = primary.prep.headword || primary.rawText;
    const originalForms = formatDuplicateGroupLabel(group.map((m) => m.rawText));
    mergedCount += duplicates.length;
    mergedGroups.push({
      languageCode: 'fa',
      primary,
      duplicates,
      preferredSourceText: targetWord,
      reason: `ادغام ${toPersianDigits(group.length)} کلمه فارسی همسان`,
      esIds: Array.from(new Set(group.flatMap((m) => m.esIds))),
    });
    actionsPreview.push({
      type: 'MERGE',
      title: targetWord,
      subtitle: `${originalForms} ← ${targetWord}`,
      detail: `ادغام ${toPersianDigits(group.length)} کلمه فارسی همسان با حفظ پیشرفت مرور و لینک‌های اسپانیایی`,
    });
  }

  // Tier 2: AI-supervised ZWNJ / spacing orthographic variants within SAME scope
  const zwnjMap = new Map();
  for (const item of working) {
    if (alreadyInDefiniteIds.has(item.id)) continue;
    if (!item.prep.zwnjCollapsedKey || item.prep.status === PersianStatus.REJECTED_NOISE) continue;
    const key = `${item.scope}::${item.prep.zwnjCollapsedKey}`;
    if (!zwnjMap.has(key)) zwnjMap.set(key, []);
    zwnjMap.get(key).push(item);
  }

  const autoMergedZwnjIds = new Set();
  for (const cluster of zwnjMap.values()) {
    if (cluster.length < 2) continue;
    const distinctNorms = new Set(cluster.map((m) => m.prep.normalizedKey));
    if (distinctNorms.size < 2) continue;

    const primary = selectPrimaryFa(cluster, learningMap);
    const autoMembers = [];
    let canonicalTarget = null;
    let mergeReason = '';

    for (const sec of cluster) {
      if (sec.id === primary.id) continue;
      const decision = resolveZwnjPairVerdict(
        primary.prep.headword || primary.rawText,
        primary.esTexts,
        sec.prep.headword || sec.rawText,
        sec.esTexts
      );
      if (decision.verdict === ZwnjVerdict.AUTO_MERGE) {
        autoMembers.push(sec);
        if (!canonicalTarget && decision.canonicalForm) canonicalTarget = decision.canonicalForm;
        if (!mergeReason) mergeReason = decision.reason;
      } else if (decision.verdict === ZwnjVerdict.KEEP_SEPARATE) {
        // AI-verified distinct meaning (e.g. پاسخگو vs پاسخ‌گو) -> keep separate silently
      } else if (!queuedIds.has(sec.id) && !isFaDismissed(sec.id, sec.rawText, dismissedIds)) {
        queuedIds.add(sec.id);
        const primaryWord = primary.prep.headword || primary.rawText;
        reviewItems.push({
          conceptId: sec.id,
          languageCode: 'fa',
          kind: 'SUSPICIOUS_DUPLICATE',
          originalWord: sec.rawText,
          originalTranslation: sec.esPreview,
          suggestedWord: sec.prep.headword || sec.rawText,
          suggestedTranslation: sec.esPreview,
          suggestedNote: sec.prep.extractedNote || '',
          reason: `${decision.reason} — مشابه «${primaryWord}» (${primary.esPreview})`,
          confidence: 0.75,
          mergeTargetConceptId: primary.id,
          mergeTargetWord: primaryWord,
          mergeTargetTranslation: primary.esPreview,
          partnerWord: primaryWord,
          partnerTranslation: primary.esPreview,
          userDecision: 'PENDING',
          esIds: sec.esIds,
        });
      }
    }

    if (autoMembers.length > 0) {
      const mergedGroup = [primary, ...autoMembers];
      for (const m of mergedGroup) autoMergedZwnjIds.add(m.id);
      const targetWord = canonicalTarget || primary.prep.headword || primary.rawText;
      const originalForms = formatDuplicateGroupLabel(mergedGroup.map((m) => m.rawText));
      mergedCount += autoMembers.length;
      mergedGroups.push({
        languageCode: 'fa',
        primary,
        duplicates: autoMembers,
        preferredSourceText: targetWord,
        reason: mergeReason || 'ادغام هوشمند نیم‌فاصله',
        esIds: Array.from(new Set(mergedGroup.flatMap((m) => m.esIds))),
      });
      actionsPreview.push({
        type: 'MERGE',
        title: targetWord,
        subtitle: `${originalForms} ← ${targetWord}`,
        detail: `ادغام هوشمند نیم‌فاصله: ${mergeReason}`,
      });
    }
  }

  // Cleaned single non-duplicate entries
  const cleanedSingles = [];
  for (const item of pendingCleanSingles) {
    if (alreadyInDefiniteIds.has(item.id) || autoMergedZwnjIds.has(item.id)) continue;
    cleanedSingles.push({
      languageCode: 'fa',
      conceptId: item.id,
      originalText: item.rawText,
      cleanedText: item.prep.headword,
      extractedNote: item.prep.extractedNote,
      esIds: item.esIds,
    });
    actionsPreview.push({
      type: 'CLEAN',
      title: item.prep.headword,
      subtitle: `${item.rawText} ← ${item.prep.headword}`,
      detail: item.prep.extractedNote
        ? `اصلاح نگارش فارسی و انتقال برچسب «${item.prep.extractedNote}» به یادداشت`
        : 'اصلاح نگارش و نیم‌فاصله کلمه فارسی',
    });
  }

  // Informational-only overlap between personal FA & global FA (never auto-merged)
  const globalOverlaps = [];
  if (scope === 'PERSONAL' && Array.isArray(globalFaForOverlap) && globalFaForOverlap.length > 0) {
    const globalKeys = new Set(
      globalFaForOverlap
        .filter((g) => g && g.active !== false)
        .map((g) => buildNormalizedKey(g.fullText || g.text || ''))
        .filter(Boolean)
    );
    for (const item of working) {
      if (item.prep.normalizedKey && globalKeys.has(item.prep.normalizedKey)) {
        globalOverlaps.push({ conceptId: item.id, sourceText: item.rawText });
      }
    }
  }

  return {
    languageCode: 'fa',
    scope,
    totalScanned: activeFa.length,
    mergedCount,
    cleanedCount: cleanedSingles.length,
    totalRemaining: activeFa.length - mergedCount,
    mergedGroups,
    cleanedSingles,
    actionsPreview,
    reviewItems,
    globalOverlaps,
  };
}
