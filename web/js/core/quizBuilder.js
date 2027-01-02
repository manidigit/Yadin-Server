/**
 * Multiple-choice quiz question builder extracted from reviewEngine.js.
 */

import { QuizDistractorScorer } from '../domain/algorithms.js';
import { buildBilingualQuizQuestion } from '../domain/bilingualReview.js';
import {
  extractConceptTexts,
  getPromptAndAnswer,
  resolveReviewCutoverMode,
} from './reviewSettings.js';

const LEGACY_CANDIDATE_CACHE = new WeakMap();

function getConceptCategorySet(concept) {
  const s = new Set();
  if (concept?.categoryId) s.add(concept.categoryId);
  if (Array.isArray(concept?.categoryIds)) {
    for (const cid of concept.categoryIds) {
      if (cid) s.add(cid);
    }
  }
  return s;
}

function getCachedCandidateMeta(cand, direction) {
  if (!cand || typeof cand !== 'object') return null;
  let dirMap = LEGACY_CANDIDATE_CACHE.get(cand);
  const prev = dirMap?.[direction];
  if (
    prev
    && prev.contentsRef === cand.contents
    && prev.catId === cand.categoryId
    && prev.catIdsRef === cand.categoryIds
  ) {
    return prev;
  }
  const candInfo = getPromptAndAnswer(cand, direction);
  const candTexts = Array.from(new Set(
    (Array.isArray(candInfo.answerList) ? candInfo.answerList.map((r) => (typeof r === 'string' ? r : r?.text)).filter(Boolean) : [])
      .concat(candInfo.answer ? [candInfo.answer] : [])
  ));
  const candAnswer = candTexts.join('، ') || candInfo.answer;
  const candCatSet = getConceptCategorySet(cand);
  const meta = {
    contentsRef: cand.contents,
    catId: cand.categoryId,
    catIdsRef: cand.categoryIds,
    candAnswer,
    candCatSet,
  };
  if (!dirMap) {
    dirMap = {};
    LEGACY_CANDIDATE_CACHE.set(cand, dirMap);
  }
  dirMap[direction] = meta;
  return meta;
}

/**
 * Generates 4 multiple-choice options using Android's exact QuizDistractorScorer (returns null if < 3 valid distractors per D44).
 */
export function buildQuizQuestion(targetConcept, allConcepts, direction, quizLevel = 'BEGINNER', usedDistractorCounts = null, buildOptions = null) {
  const cutoverMode = resolveReviewCutoverMode({ v5BilingualReviewMode: buildOptions?.v5CutoverMode || 'bilingual' });
  const bilingualCatalog = buildOptions?.bilingualCatalog || null;
  const resolvePromptId = () => {
    const rawId = buildOptions?.promptId || targetConcept?.id || null;
    if (!rawId || !bilingualCatalog) return rawId;
    if (direction === 'REVERSE' && !bilingualCatalog.faById?.has(rawId)) {
      const links = bilingualCatalog.translationsByEsId?.get(rawId) || [];
      const firstActive = links.find((tr) => tr && !tr.deletedAt && tr.faId && bilingualCatalog.faById?.has(tr.faId));
      return firstActive ? firstActive.faId : null;
    }
    return rawId;
  };
  if (cutoverMode === 'bilingual' && bilingualCatalog && targetConcept?.id) {
    const promptId = resolvePromptId();
    const v5Res = promptId ? buildBilingualQuizQuestion(bilingualCatalog, promptId, direction, {
      quizLevel,
      currentUserId: buildOptions?.currentUserId ?? null,
      stageFilter: buildOptions?.stageFilter ?? null,
      maxStage: buildOptions?.maxStage ?? null,
      usedDistractorCounts,
      shuffle: typeof buildOptions?.shuffle === 'function' ? buildOptions.shuffle : ((arr) => shuffleInPlace([...arr])),
    }) : null;
    if (v5Res) {
      if (v5Res.mode === 'FLASHCARD' || !v5Res.quizQuestion) {
        return null;
      }
      const { prompt, promptDir, answer, answerDir, spanishText } = getPromptAndAnswer(targetConcept, direction);
      const validTexts = Array.isArray(v5Res.quizQuestion.validAnswerTexts) ? v5Res.quizQuestion.validAnswerTexts : [];
      const combinedDisplay = v5Res.quizQuestion.combinedAnswerDisplay || validTexts.join('، ') || v5Res.quizQuestion.answer || answer;
      return {
        prompt: v5Res.quizQuestion.prompt || prompt,
        promptDir: direction === 'REVERSE' ? 'rtl' : promptDir,
        answer: combinedDisplay,
        answerDir: direction === 'REVERSE' ? 'ltr' : answerDir,
        spanishText: direction === 'REVERSE'
          ? (validTexts.join(', ') || v5Res.quizQuestion.primaryAnswer || combinedDisplay || spanishText)
          : (v5Res.quizQuestion.prompt || spanishText),
        options: v5Res.quizQuestion.options,
        correctIndex: v5Res.quizQuestion.correctIndex,
        optionIds: v5Res.quizQuestion.optionIds,
        validAnswerTexts: validTexts,
        combinedAnswerDisplay: combinedDisplay,
        cutoverEngine: 'bilingual-v5',
      };
    }
  }

  const { prompt, promptDir, answer, answerDir, answerList, spanishText } = getPromptAndAnswer(targetConcept, direction);
  if (!prompt || !answer) return null;

  const legacyValidTexts = Array.from(new Set(
    (Array.isArray(answerList) ? answerList.map((r) => (typeof r === 'string' ? r : r?.text)).filter(Boolean) : [])
      .concat(answer ? [answer] : [])
  ));
  const combinedAnswer = legacyValidTexts.join('، ') || answer;

  const extraValidAnswers = Array.isArray(buildOptions?.extraValidAnswers) ? buildOptions.extraValidAnswers : [];
  const allValidTexts = [
    combinedAnswer,
    ...legacyValidTexts,
    ...extraValidAnswers.filter((t) => typeof t === 'string' && t.trim().length > 0),
  ];
  const validSemList = [];
  const seenValidCompact = new Set();
  for (const vt of allValidTexts) {
    const sem = QuizDistractorScorer.precomputeSemantic(vt);
    if (sem.compact && !seenValidCompact.has(sem.compact)) {
      seenValidCompact.add(sem.compact);
      validSemList.push(sem);
    }
  }
  const targetCatSet = getConceptCategorySet(targetConcept);

  const pickDistractorsFromPool = (candidatesPool) => {
    const seenCompact = new Set();
    const scoredCandidates = [];
    for (const cand of candidatesPool) {
      if (!cand || cand.id === targetConcept.id || cand.active === false) continue;
      const meta = getCachedCandidateMeta(cand, direction);
      const candAnswer = meta?.candAnswer;
      if (!candAnswer) continue;
      const candSem = QuizDistractorScorer.precomputeSemantic(candAnswer);
      if (!candSem.compact || seenCompact.has(candSem.compact)) continue;
      seenCompact.add(candSem.compact);
      if (validSemList.some((vs) => QuizDistractorScorer.arePrecomputedColliding(vs, candSem))) {
        continue;
      }
      const candCatSet = meta.candCatSet;
      let sameCat = false;
      if (targetCatSet.size > 0 && candCatSet.size > 0) {
        for (const cid of targetCatSet) {
          if (candCatSet.has(cid)) {
            sameCat = true;
            break;
          }
        }
      }
      const score = QuizDistractorScorer.calculateConfusability({
        correctAnswer: combinedAnswer,
        candidateText: candAnswer,
        correctCategory: targetConcept.categoryId || null,
        candidateCategory: cand.categoryId || null,
        correctEntryType: targetConcept.entryType || 'WORD',
        candidateEntryType: cand.entryType || 'WORD',
        sameCategoryOverride: sameCat,
      });
      scoredCandidates.push({
        key: candSem.compact,
        text: candAnswer,
        sem: candSem,
        score,
      });
    }

    const repeatPenalty = (c) => (usedDistractorCounts ? (usedDistractorCounts.get(c.key) || 0) * 0.18 : 0.0);
    const ranked = QuizDistractorScorer.rankCandidatesByLevel(quizLevel, scoredCandidates, (x) => x.score, repeatPenalty);
    const picked = [];
    for (const cand of ranked) {
      if (picked.length >= 3) break;
      let collides = false;
      for (const chosen of picked) {
        if (QuizDistractorScorer.arePrecomputedColliding(chosen.sem, cand.sem)) {
          collides = true;
          break;
        }
      }
      if (!collides) picked.push(cand);
    }
    return picked;
  };

  // Sample up to 200 candidates quickly for O(1) latency on large banks (>350); fall back to full scan if < 3 distractors
  const smallPoolThreshold = 350;
  const maxSample = 200;
  const total = allConcepts.length;
  let distractors;
  if (total <= smallPoolThreshold) {
    distractors = pickDistractorsFromPool(allConcepts);
  } else {
    const sampled = [];
    const pickedIdx = new Set();
    let attempts = 0;
    while (sampled.length < maxSample && attempts < maxSample * 3) {
      attempts++;
      const idx = Math.floor(Math.random() * total);
      if (pickedIdx.has(idx)) continue;
      pickedIdx.add(idx);
      const c = allConcepts[idx];
      if (c && c.id !== targetConcept.id && c.active !== false) sampled.push(c);
    }
    distractors = pickDistractorsFromPool(sampled);
    if (distractors.length < 3) {
      distractors = pickDistractorsFromPool(allConcepts);
    }
  }

  if (distractors.length < 3) {
    return null;
  }

  if (usedDistractorCounts) {
    for (const d of distractors) {
      usedDistractorCounts.set(d.key, (usedDistractorCounts.get(d.key) || 0) + 1);
    }
  }

  const options = [
    { text: combinedAnswer, isCorrect: true },
    ...distractors.map((d) => ({ text: d.text, isCorrect: false })),
  ];
  shuffleInPlace(options);
  const correctIndex = options.findIndex((o) => o.isCorrect);

  const legacyResult = {
    prompt,
    promptDir,
    answer: combinedAnswer,
    answerDir,
    spanishText: direction === 'REVERSE' ? (legacyValidTexts.join(', ') || spanishText) : spanishText,
    options: options.map((o) => o.text),
    correctIndex,
    validAnswerTexts: legacyValidTexts,
    combinedAnswerDisplay: combinedAnswer,
  };
  if (cutoverMode === 'shadow' && bilingualCatalog && targetConcept?.id) {
    const promptId = resolvePromptId();
    const v5Shadow = promptId ? buildBilingualQuizQuestion(bilingualCatalog, promptId, direction, {
      quizLevel,
      currentUserId: buildOptions?.currentUserId ?? null,
      stageFilter: buildOptions?.stageFilter ?? null,
      maxStage: buildOptions?.maxStage ?? null,
      shuffle: typeof buildOptions?.shuffle === 'function' ? buildOptions.shuffle : ((arr) => shuffleInPlace([...arr])),
    }) : null;
    const isFallback = Boolean(v5Shadow && (v5Shadow.mode === 'FLASHCARD' || !v5Shadow.quizQuestion));
    legacyResult.shadowComparison = {
      mode: 'shadow',
      v5Available: Boolean(v5Shadow),
      v5FallbackFlashcard: isFallback,
      v5FallbackReason: v5Shadow?.fallbackReason || null,
      v5ValidAnswerCount: v5Shadow?.question?.validTargets?.length || 0,
      v5OptionCount: v5Shadow?.quizQuestion?.options?.length || 0,
    };
  }
  return legacyResult;
}

export function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}
