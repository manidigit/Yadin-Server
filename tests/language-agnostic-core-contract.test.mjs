import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  LanguageRegistry,
  getLanguageProfile,
  mergeConceptContents,
  resolveDirectionPair,
} from '../web/js/domain/languageProfile.js';
import { LearningTransition } from '../web/js/domain/learningTransition.js';
import { Sm2Algorithm } from '../web/js/domain/sm2Algorithm.js';
import { DifficultyCalculator } from '../web/js/domain/difficultyCalculator.js';
import {
  LearningTransition as BarrelLearningTransition,
  Sm2Algorithm as BarrelSm2Algorithm,
  FsrsAlgorithm as BarrelFsrsAlgorithm,
  DifficultyCalculator as BarrelDifficultyCalculator,
  QuizDistractorScorer as BarrelQuizDistractorScorer,
  AchievementTierEvaluator as BarrelAchievementTierEvaluator,
} from '../web/js/domain/algorithms.js';
import { FsrsAlgorithm } from '../web/js/domain/fsrsAlgorithm.js';
import { QuizDistractorScorer } from '../web/js/domain/quizDistractorScorer.js';
import { AchievementTierEvaluator } from '../web/js/domain/achievements.js';

const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/language_agnostic_core_contract.json');
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

test('language profiles normalize es, fa, and future languages uniformly', () => {
  for (const row of fixture.languageProfiles) {
    const profile = getLanguageProfile(row.code);
    assert.equal(profile.script, row.script);
    assert.equal(profile.rtl, row.rtl);
    assert.equal(profile.normalizeLowerTrimmed(row.normalizeInput), row.expectedLowerTrimmed);
    assert.equal(profile.foldForComparison(row.normalizeInput), row.expectedFolded);
  }
});

test('direction pair resolver works for any primary and secondary language', () => {
  for (const row of fixture.directionPairs) {
    const pair = resolveDirectionPair(row.mode, row.primaryLang, row.secondaryLang);
    assert.equal(pair.promptLang, row.expectedPromptLang);
    assert.equal(pair.answerLang, row.expectedAnswerLang);
  }
});

test('learning, sm2, and difficulty transitions match shared contract', () => {
  for (const row of fixture.learningTransitions) {
    const res = LearningTransition.calculateNextStage(row.stage, row.isCorrect, row.today);
    assert.equal(res.newStage, row.expectedStage);
    assert.equal(res.nextReviewDay, row.expectedNextReviewDay);
  }
  for (const row of fixture.sm2Transitions) {
    const res = Sm2Algorithm.calculateNextReview(
      {
        easinessFactor: row.easinessFactor,
        repetitions: row.repetitions,
        intervalDays: row.intervalDays,
      },
      row.quality,
      row.today
    );
    assert.equal(res.nextState.repetitions, row.expectedReps);
    assert.equal(res.nextState.intervalDays, row.expectedInterval);
    assert.equal(res.mappedStage, row.expectedStage);
    assert.equal(res.nextReviewDay, row.expectedNextReviewDay);
  }
  for (const row of fixture.difficultyTransitions) {
    const res = DifficultyCalculator.updateDifficulty(
      row.current,
      row.correct,
      row.wrong,
      row.hasReachedVeryHard,
      row.isCorrect,
      row.threshold
    );
    assert.equal(res.newDifficulty, row.expectedDifficulty);
    assert.equal(res.consecutiveCorrect, row.expectedCorrect);
    assert.equal(res.consecutiveWrong, row.expectedWrong);
    assert.equal(res.hasReachedVeryHard, row.expectedHasReachedVeryHard);
  }
});

test('generic word edit merge preserves untouched languages and blank notes', () => {
  for (const row of fixture.wordEditMergeRules) {
    const merged = mergeConceptContents(row.existing, row.incoming);
    assert.equal(merged.length, row.expectedCount);
    assert.deepEqual(
      merged.map((m) => m.languageCode).sort(),
      [...row.expectedPreservedLangs].sort()
    );
    assert.equal(merged.find((m) => m.languageCode === 'es').note, row.expectedEsNote);
    assert.equal(merged.find((m) => m.languageCode === 'fa').note, row.expectedFaNote);
  }
});

test('QuizDistractorScorer works generically on a third language (fr)', () => {
  const score = QuizDistractorScorer.calculateConfusability({
    correctAnswer: 'élève',
    candidateText: 'eleve',
    languageCode: 'fr',
    correctCategory: 'school',
    candidateCategory: 'school',
  });
  assert.equal(score, 1.0);
  assert.equal(LanguageRegistry.resolveDirectionPair('REVERSE', 'fr', 'fa').promptLang, 'fa');
});

test('algorithms.js barrel re-exports identical split module references', () => {
  assert.equal(BarrelLearningTransition, LearningTransition);
  assert.equal(BarrelSm2Algorithm, Sm2Algorithm);
  assert.equal(BarrelFsrsAlgorithm, FsrsAlgorithm);
  assert.equal(BarrelDifficultyCalculator, DifficultyCalculator);
  assert.equal(BarrelQuizDistractorScorer, QuizDistractorScorer);
  assert.equal(BarrelAchievementTierEvaluator, AchievementTierEvaluator);
});
