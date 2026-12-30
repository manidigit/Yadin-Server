/**
 * Confusability-ranked distractor selection for bilingual quiz generation.
 * Extracted from web/js/domain/bilingualReview.js for modular reuse.
 */

import { QuizDistractorScorer } from './algorithms.js';

const BILINGUAL_QUIZ_MAX_SAMPLE = 200;
const BILINGUAL_QUIZ_SMALL_POOL_THRESHOLD = 350;

export function selectBilingualQuizDistractors({
  question,
  promptNode,
  targetArray,
  byCat,
  currentUserId,
  quizLevel,
  usedDistractorCounts,
  cleanCatalogText,
  isAccessibleScope,
}) {
  const validSemantics = question.validAnswerTexts.map((txt) => QuizDistractorScorer.precomputeSemantic(txt));
  const combinedAnswerText = question.combinedAnswerDisplay || question.primaryAnswer;
  const repeatPenalty = (c) => (usedDistractorCounts ? (usedDistractorCounts.get(c.key) || 0) * 0.18 : 0.0);

  const pickDistractorsFromList = (candList) => {
    const seenCompact = new Set();
    const candidates = [];
    for (const cand of candList) {
      if (!cand || cand.active === false) continue;
      if (!isAccessibleScope(cand.scope, cand.ownerUserId, currentUserId)) continue;
      if (question.validAnswerIds.has(cand.id)) continue;
      const text = cand.fullText;
      if (!text) continue;
      const norm = cand._normLower || (cand._normLower = cleanCatalogText(text).toLowerCase());
      if (question.validAnswerNormalized.has(norm)) continue;

      const candSem = QuizDistractorScorer.precomputeSemantic(text);
      if (!candSem.compact || seenCompact.has(candSem.compact)) continue;
      seenCompact.add(candSem.compact);

      let collidesWithValid = false;
      for (const vs of validSemantics) {
        if (QuizDistractorScorer.arePrecomputedColliding(vs, candSem)) {
          collidesWithValid = true;
          break;
        }
      }
      if (collidesWithValid) continue;

      const score = QuizDistractorScorer.calculateConfusability({
        correctAnswer: combinedAnswerText,
        candidateText: text,
        correctCategory: promptNode?.categoryId || null,
        candidateCategory: cand.categoryId || null,
        correctEntryType: promptNode?.entryType || 'WORD',
        candidateEntryType: cand.entryType || 'WORD',
        sameCategoryOverride: Boolean(promptNode?.categoryId && cand.categoryId && promptNode.categoryId === cand.categoryId),
      });

      candidates.push({
        id: cand.id,
        key: candSem.compact,
        text,
        sem: candSem,
        score,
      });
    }

    const ranked = QuizDistractorScorer.rankCandidatesByLevel(quizLevel, candidates, (x) => x.score, repeatPenalty);
    const chosenList = [];
    for (const cand of ranked) {
      if (chosenList.length >= 3) break;
      let collidesWithPicked = false;
      for (const chosen of chosenList) {
        if (QuizDistractorScorer.arePrecomputedColliding(chosen.sem, cand.sem)) {
          collidesWithPicked = true;
          break;
        }
      }
      if (!collidesWithPicked) chosenList.push(cand);
    }
    return chosenList;
  };

  const total = targetArray.length;
  if (total <= BILINGUAL_QUIZ_SMALL_POOL_THRESHOLD) {
    return pickDistractorsFromList(targetArray);
  }

  const sampled = [];
  const seenIds = new Set();
  if (promptNode?.categoryId && byCat?.has(promptNode.categoryId)) {
    const catBucket = byCat.get(promptNode.categoryId);
    const catLimit = Math.min(70, catBucket.length);
    if (catBucket.length <= catLimit) {
      for (const c of catBucket) {
        if (c && !seenIds.has(c.id)) {
          seenIds.add(c.id);
          sampled.push(c);
        }
      }
    } else {
      let catAttempts = 0;
      while (sampled.length < catLimit && catAttempts < catLimit * 3) {
        catAttempts++;
        const c = catBucket[Math.floor(Math.random() * catBucket.length)];
        if (c && !seenIds.has(c.id)) {
          seenIds.add(c.id);
          sampled.push(c);
        }
      }
    }
  }
  let attempts = 0;
  while (sampled.length < BILINGUAL_QUIZ_MAX_SAMPLE && attempts < BILINGUAL_QUIZ_MAX_SAMPLE * 3) {
    attempts++;
    const c = targetArray[Math.floor(Math.random() * total)];
    if (c && c.active !== false && !question.validAnswerIds.has(c.id) && !seenIds.has(c.id)) {
      seenIds.add(c.id);
      sampled.push(c);
    }
  }
  let picked = pickDistractorsFromList(sampled);
  if (picked.length < 3) {
    picked = pickDistractorsFromList(targetArray);
  }
  return picked;
}
