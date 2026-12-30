/**
 * Smart headword lookup index and preview/review helper predicates for batch import.
 * Extracted from web/js/ui/batchImportModal.js for modular reuse.
 */

import { canonicalKey } from '../domain/vocabularyParser.js';
import {
  analyzeSpanishHeadword,
  isSpanishMasculineFemininePair,
  isSpanishPhrasePluralOf,
  spanishGenderPartnerCandidateKeys,
  spanishSingularCandidateKeys,
} from '../domain/spanishMorphology.js';

export function buildHeadwordLookupIndex(concepts) {
  const byCanon = new Map();
  const byAccent = new Map();

  for (const item of concepts || []) {
    const es = item.es;
    if (!es) continue;
    const ck = canonicalKey(es);
    const an = analyzeSpanishHeadword(es);
    if (ck && !byCanon.has(ck)) byCanon.set(ck, item);
    if (an.accentInsensitiveKey) {
      if (!byAccent.has(an.accentInsensitiveKey)) byAccent.set(an.accentInsensitiveKey, []);
      byAccent.get(an.accentInsensitiveKey).push({ ...item, analysis: an });
    }
  }

  return {
    findMatch(sourceText) {
      const ck = canonicalKey(sourceText);
      if (ck && byCanon.has(ck)) return { item: byCanon.get(ck), tier: 'exact' };

      const an = analyzeSpanishHeadword(sourceText);
      if (!an.accentInsensitiveKey) return null;

      const accentMatches = byAccent.get(an.accentInsensitiveKey);
      if (accentMatches && accentMatches.length > 0) {
        return { item: accentMatches[0], tier: 'accent' };
      }

      // 3. Plural -> Singular
      for (const sKey of spanishSingularCandidateKeys(an)) {
        const cands = byAccent.get(sKey) || [];
        const match = cands.find((cand) => isSpanishPhrasePluralOf(an, cand.analysis));
        if (match) return { item: match, tier: 'plural' };
      }

      // 4. Masc <-> Fem partner
      for (const gKey of spanishGenderPartnerCandidateKeys(an)) {
        const cands = byAccent.get(gKey) || [];
        const match = cands.find((cand) => isSpanishMasculineFemininePair(an, cand.analysis));
        if (match) return { item: match, tier: 'gender' };
      }

      return null;
    },
  };
}

export function formatEntriesAsPreviewText(entries) {
  return (entries || []).map((e) => {
    const tr = (e.translations || []).join('، ');
    const line = tr ? `${e.sourceText} - ${tr}` : e.sourceText;
    const catTag = e.categoryNames?.length ? ` [${e.categoryNames.join('، ')}]` : '';
    return `${line}${catTag}`;
  }).join('\n');
}

export function needsManualReview(entry) {
  if (!entry) return false;
  if (!Array.isArray(entry.translations) || entry.translations.length === 0) return true;
  if (entry.possibleCorrection != null) return true;
  if (Number(entry.confidence ?? 1.0) < 0.90) return true;
  return false;
}
