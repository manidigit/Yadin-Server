/**
 * Union-Find duplicate grouping and suspicious near-spelling partitioning
 * for Spanish vocabulary audits. Pure ES module with zero DOM dependencies.
 */

import {
  analyzeSpanishHeadword,
  isFalseSpanishGenderPair,
  isFalseSpanishPluralPair,
  isSpanishMasculineFemininePair,
  isSpanishPhrasePluralOf,
  isSpanishWordMasculineOfFeminine,
  spanishGenderPartnerCandidateKeys,
  spanishSingularCandidateKeys,
} from './spanishMorphology.js';
import {
  SPANISH_DIACRITICAL_TILDE_KEYS,
  areSpanishNearSpellingVariants,
  hasGroupTranslationOverlap,
  hasPersianTranslationOverlap,
  hasToneConflict,
  isSubjectPronounVerbDrill,
  persianDedupeKey,
} from './vocabularyAuditCleaners.js';

export function partitionDuplicateGroups(workingList) {
  const n = workingList.length;
  if (n === 0) {
    return { definiteMergeGroups: [], suspiciousGroups: [], singleItems: [] };
  }

  const idToIndex = new Map();
  for (let i = 0; i < n; i++) idToIndex.set(workingList[i].concept.id, i);

  const parent = Array.from({ length: n }, (_, i) => i);
  const componentIndices = Array.from({ length: n }, (_, i) => [i]);
  const componentReasons = new Array(n).fill(null);

  const find = (x) => {
    let r = x;
    while (parent[r] !== r) {
      parent[r] = parent[parent[r]];
      r = parent[r];
    }
    return r;
  };

  const unionPair = (idxA, idxB, reason, checkTone = true) => {
    const ra = find(idxA);
    const rb = find(idxB);
    if (ra === rb) return true;
    if (checkTone) {
      const combined = [
        ...componentIndices[ra].map((i) => workingList[i]),
        ...componentIndices[rb].map((i) => workingList[i]),
      ];
      if (hasToneConflict(combined)) return false;
    }
    if (componentIndices[ra].length >= componentIndices[rb].length) {
      parent[rb] = ra;
      componentIndices[ra].push(...componentIndices[rb]);
      componentIndices[rb] = [];
      if (!componentReasons[ra]) componentReasons[ra] = reason;
    } else {
      parent[ra] = rb;
      componentIndices[rb].push(...componentIndices[ra]);
      componentIndices[ra] = [];
      if (!componentReasons[rb]) componentReasons[rb] = reason;
    }
    return true;
  };

  const unionGroup = (items, reason, checkTone = true) => {
    if (items.length <= 1) return;
    const firstIdx = idToIndex.get(items[0].concept.id);
    if (firstIdx === undefined) return;
    for (let i = 1; i < items.length; i++) {
      const idx = idToIndex.get(items[i].concept.id);
      if (idx !== undefined) unionPair(firstIdx, idx, reason, checkTone);
    }
  };

  const candidateSuspiciousGroups = [];

  // 1. Group by dedupeKey (article-stripped, accent-sensitive)
  const byDedupeKey = new Map();
  for (const w of workingList) {
    const dk = w.spanishAnalysis.dedupeKey;
    if (!dk) continue;
    if (!byDedupeKey.has(dk)) byDedupeKey.set(dk, []);
    byDedupeKey.get(dk).push(w);
  }

  // 2. Accent-only differences (accentInsensitiveKey equal, dedupeKey differs)
  const byAccentInsensitive = new Map();
  for (const [dk, list] of byDedupeKey.entries()) {
    if (dk.length < 3) continue;
    const ak = list[0].spanishAnalysis.accentInsensitiveKey;
    if (!ak) continue;
    if (!byAccentInsensitive.has(ak)) byAccentInsensitive.set(ak, []);
    byAccentInsensitive.get(ak).push({ key: dk, items: list });
  }

  const processedDedupeKeys = new Set();
  for (const [accentKey, buckets] of byAccentInsensitive.entries()) {
    if (!accentKey || buckets.length <= 1 || SPANISH_DIACRITICAL_TILDE_KEYS.has(accentKey)) continue;
    const combined = buckets.flatMap((b) => b.items);
    const hasMasc = combined.some((it) => it.spanishAnalysis.gender === 'MASCULINE');
    const hasFem = combined.some((it) => it.spanishAnalysis.gender === 'FEMININE');
    const hasGenderConflict = hasMasc && hasFem && combined.every((it) => it.spanishAnalysis.gender !== 'BOTH');
    const toneConflict = hasToneConflict(combined);
    const hasOverlap = hasGroupTranslationOverlap(combined);
    const isMultiWord = accentKey.split(/\s+/).filter(Boolean).length >= 3;

    if (!hasGenderConflict && !toneConflict && (hasOverlap || isMultiWord)) {
      unionGroup(combined, 'یکسان با تفاوت آکسان/تیلده', false);
      buckets.forEach((b) => processedDedupeKeys.add(b.key));
    } else if (!toneConflict && hasOverlap) {
      candidateSuspiciousGroups.push({ items: combined, reason: 'شباهت املایی (آکسان/جنسیت) با ترجمه مشترک' });
    }
  }

  // 3. Exact dedupeKey groups (e.g. El trampolín & Trampolín)
  for (const [dk, items] of byDedupeKey.entries()) {
    if (processedDedupeKeys.has(dk) || items.length <= 1) continue;
    const hasMasc = items.some((it) => it.spanishAnalysis.gender === 'MASCULINE');
    const hasFem = items.some((it) => it.spanishAnalysis.gender === 'FEMININE');
    const hasBoth = items.some((it) => it.spanishAnalysis.gender === 'BOTH');
    const hasGenderConflict = hasMasc && hasFem && !hasBoth;
    const toneConflict = hasToneConflict(items);
    const hasOverlap = hasGroupTranslationOverlap(items);

    const hasArt = items.some((it) => it.spanishAnalysis.articlePrefix);
    const hasBare = items.some((it) => !it.spanishAnalysis.articlePrefix);
    const hasArticleVsBare = hasArt && hasBare;

    const onlyIndefVsBare = items.every((it) => !it.spanishAnalysis.isDefiniteArticle)
      && items.some((it) => it.spanishAnalysis.articlePrefix && !it.spanishAnalysis.isDefiniteArticle)
      && items.some((it) => !it.spanishAnalysis.articlePrefix);

    const isDefinite = !toneConflict
      && (hasGenderConflict ? hasOverlap : (hasArticleVsBare ? hasOverlap : (onlyIndefVsBare ? hasOverlap : true)));

    if (isDefinite) {
      unionGroup(items, 'واژه تکراری (هم‌کلید / حرف تعریف El-La)', false);
    } else if (!toneConflict && hasOverlap) {
      candidateSuspiciousGroups.push({ items, reason: 'تضاد جنسیت حرف تعریف با ترجمه مشابه' });
    }
  }

  // 4. Slash dual forms vs single variants
  for (const slashItem of workingList) {
    if (!slashItem.spanishAnalysis.isSlashDualForm || slashItem.spanishAnalysis.slashVariantKeys.length < 2) continue;
    const slashIdx = idToIndex.get(slashItem.concept.id);
    if (slashIdx === undefined) continue;
    const vKeys = slashItem.spanishAnalysis.slashVariantKeys;
    if (vKeys.length === 2 && isFalseSpanishGenderPair(vKeys[0], vKeys[1])) continue;

    const matched = [];
    const seen = new Set();
    for (const vk of vKeys) {
      for (const cand of (byDedupeKey.get(vk) || [])) {
        const candIdx = idToIndex.get(cand.concept.id);
        const hasBareSlashVsDefiniteArticle =
          slashItem.spanishAnalysis.articlePrefix === null && cand.spanishAnalysis.isDefiniteArticle;
        if (candIdx === undefined || find(candIdx) === find(slashIdx) || seen.has(cand.concept.id)) continue;
        if (hasBareSlashVsDefiniteArticle || hasToneConflict([slashItem, cand])) continue;
        seen.add(cand.concept.id);
        matched.push(cand);
      }
    }
    if (matched.length > 0) {
      const combined = [slashItem, ...matched];
      if (!hasToneConflict(combined) && hasGroupTranslationOverlap(combined)) {
        unionGroup(combined, 'فرم اسلش‌دار و حالت تکی هم‌معنی', true);
      }
    }
  }

  // Build accentInsensitiveKey bucket for O(1) plural & gender partner matching
  const byAccentAll = new Map();
  const addAccentBucket = (k, item) => {
    if (!k) return;
    if (!byAccentAll.has(k)) byAccentAll.set(k, []);
    const arr = byAccentAll.get(k);
    if (!arr.some((x) => x.concept.id === item.concept.id)) arr.push(item);
  };
  for (const w of workingList) {
    addAccentBucket(w.spanishAnalysis.accentInsensitiveKey, w);
    for (const sv of w.spanishAnalysis.slashVariantKeys) {
      addAccentBucket(analyzeSpanishHeadword(sv).accentInsensitiveKey, w);
    }
  }

  // 4.5 Singular / plural pairs (transitive via Union-Find)
  for (const pluralItem of workingList) {
    const pluralIdx = idToIndex.get(pluralItem.concept.id);
    if (pluralIdx === undefined) continue;
    const singKeys = spanishSingularCandidateKeys(pluralItem.spanishAnalysis);
    if (singKeys.length === 0) continue;

    let bestSingular = null;
    for (const sk of singKeys) {
      for (const cand of (byAccentAll.get(sk) || [])) {
        const candIdx = idToIndex.get(cand.concept.id);
        if (candIdx === undefined || cand.concept.id === pluralItem.concept.id || find(candIdx) === find(pluralIdx)) continue;
        if (
          isSpanishPhrasePluralOf(pluralItem.spanishAnalysis, cand.spanishAnalysis, pluralItem.allPersian)
          && !hasToneConflict([cand, pluralItem])
          && hasPersianTranslationOverlap(pluralItem.allPersian, cand.allPersian)
        ) {
          bestSingular = cand;
          break;
        }
      }
      if (bestSingular) break;
    }

    if (bestSingular) {
      const singIdx = idToIndex.get(bestSingular.concept.id);
      if (singIdx !== undefined) {
        unionPair(singIdx, pluralIdx, 'ادغام فرم مفرد و جمع اسپانیایی', true);
      }
    }
  }

  // 4.6 Masculine / feminine pairs (transitive via Union-Find, e.g. Pesado + pesado + pesados + pesada)
  for (const item of workingList) {
    const itemIdx = idToIndex.get(item.concept.id);
    if (itemIdx === undefined) continue;
    const partnerKeys = spanishGenderPartnerCandidateKeys(item.spanishAnalysis);
    if (partnerKeys.length === 0) continue;

    const matchedPartners = [];
    const seen = new Set();
    for (const pk of partnerKeys) {
      for (const cand of (byAccentAll.get(pk) || [])) {
        const candIdx = idToIndex.get(cand.concept.id);
        if (candIdx === undefined || cand.concept.id === item.concept.id || find(candIdx) === find(itemIdx) || seen.has(cand.concept.id)) continue;
        if (
          isSpanishMasculineFemininePair(item.spanishAnalysis, cand.spanishAnalysis, item.allPersian, cand.allPersian)
          && !hasToneConflict([item, cand])
        ) {
          seen.add(cand.concept.id);
          matchedPartners.push(cand);
        }
      }
    }
    for (const partner of matchedPartners) {
      const partnerIdx = idToIndex.get(partner.concept.id);
      if (partnerIdx !== undefined) {
        unionPair(itemIdx, partnerIdx, 'ادغام جفت مذکر و مؤنث اسپانیایی', true);
      }
    }
  }

  const definiteMergeGroups = [];
  const mergedIds = new Set();
  for (let i = 0; i < n; i++) {
    const comp = componentIndices[i];
    if (comp.length >= 2) {
      const items = comp.map((idx) => workingList[idx]);
      items.forEach((it) => mergedIds.add(it.concept.id));
      definiteMergeGroups.push({
        items,
        reason: componentReasons[i] || 'واژه تکراری (هم‌کلید / حرف تعریف El-La)',
      });
    }
  }

  const suspiciousGroups = [];
  const suspiciousIds = new Set();
  for (const grp of candidateSuspiciousGroups) {
    const remaining = grp.items.filter((it) => !mergedIds.has(it.concept.id));
    if (remaining.length >= 2) {
      suspiciousGroups.push({ items: remaining, reason: grp.reason });
      remaining.forEach((it) => suspiciousIds.add(it.concept.id));
    }
  }

  // 5. Suspicious near-spelling variants with identical Persian translation -> Manual Review Queue
  const byPersianKey = new Map();
  for (const item of workingList) {
    if (mergedIds.has(item.concept.id)) continue;
    if (isSubjectPronounVerbDrill(item) || item.spanishAnalysis.isSlashDualForm) continue;
    const faKeys = Array.from(new Set(
      item.allPersian.map((t) => persianDedupeKey(t)).filter((k) => k.length >= 2)
    ));
    for (const fk of faKeys) {
      if (!byPersianKey.has(fk)) byPersianKey.set(fk, []);
      byPersianKey.get(fk).push(item);
    }
  }

  const pairedNear = new Set();
  for (const bucket of byPersianKey.values()) {
    if (bucket.length < 2 || bucket.length > 10) continue;
    for (let i = 0; i < bucket.length; i++) {
      for (let j = i + 1; j < bucket.length; j++) {
        const a = bucket[i];
        const b = bucket[j];
        if (a.concept.id === b.concept.id) continue;
        const pairId = a.concept.id < b.concept.id ? `${a.concept.id}|${b.concept.id}` : `${b.concept.id}|${a.concept.id}`;
        if (pairedNear.has(pairId)) continue;
        const keyA = a.spanishAnalysis.accentInsensitiveKey;
        const keyB = b.spanishAnalysis.accentInsensitiveKey;
        if (
          hasToneConflict([a, b])
          || isFalseSpanishGenderPair(keyA, keyB)
          || isFalseSpanishPluralPair(keyA, keyB)
        ) {
          continue;
        }
        const aInf = /(?:ar|er|ir)$/.test(keyA);
        const bInf = /(?:ar|er|ir)$/.test(keyB);
        const aPart = /(?:ando|iendo)$/.test(keyA);
        const bPart = /(?:ando|iendo)$/.test(keyB);
        if (aInf !== bInf || aPart || bPart) continue;
        const isRegularGenderCounterpart =
          (isSpanishWordMasculineOfFeminine(keyA, keyB)
            && a.spanishAnalysis.gender !== 'FEMININE'
            && b.spanishAnalysis.gender !== 'MASCULINE')
          || (isSpanishWordMasculineOfFeminine(keyB, keyA)
            && b.spanishAnalysis.gender !== 'FEMININE'
            && a.spanishAnalysis.gender !== 'MASCULINE');
        if (isRegularGenderCounterpart) continue;
        if (isSpanishMasculineFemininePair(a.spanishAnalysis, b.spanishAnalysis, a.allPersian, b.allPersian)) continue;
        if (
          isSpanishPhrasePluralOf(a.spanishAnalysis, b.spanishAnalysis, a.allPersian)
          || isSpanishPhrasePluralOf(b.spanishAnalysis, a.spanishAnalysis, b.allPersian)
        ) {
          continue;
        }

        if (areSpanishNearSpellingVariants(keyA, keyB)) {
          pairedNear.add(pairId);
          if (!suspiciousIds.has(a.concept.id) || !suspiciousIds.has(b.concept.id)) {
            suspiciousGroups.push({ items: [a, b], reason: 'ترجمه فارسی یکسان با املای نزدیک اسپانیایی' });
            suspiciousIds.add(a.concept.id);
            suspiciousIds.add(b.concept.id);
          }
        }
      }
    }
  }

  const singleItems = workingList.filter((w) => !mergedIds.has(w.concept.id));
  return { definiteMergeGroups, suspiciousGroups, singleItems };
}
