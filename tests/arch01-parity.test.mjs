import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildReviewSession,
} from '../web/js/core/reviewEngine.js';
import { todayDayString, addDays } from '../web/js/domain/clock.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.resolve(__dirname, 'fixtures/arch01_review_parity_fixture.json');
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

function buildTestEnvironment() {
  const today = todayDayString();
  const concepts = fixture.concepts.map((c) => ({
    id: c.id,
    scope: c.scope,
    priorityStage: c.priorityStage,
    primaryCategoryId: c.categoryId,
    categoryIds: [c.categoryId],
    entryType: c.entryType,
    grammarRole: c.grammarRole,
    isNegative: c.isNegative,
    active: c.active,
    contents: [
      { languageCode: 'es', text: c.text, canonicalKey: c.text.toLowerCase(), translationIndex: 0 },
      { languageCode: 'fa', text: c.fa, canonicalKey: c.fa, translationIndex: 0 },
    ],
  }));

  const learningMap = new Map();
  const difficultyMap = new Map();
  const focusMap = new Map();

  for (const c of fixture.concepts) {
    if (c.focused) {
      focusMap.set(c.id, { conceptId: c.id, isFocused: true });
    }
    for (const dir of ['NORMAL', 'REVERSE']) {
      const st = c.states[dir];
      learningMap.set(`${c.id}:${dir}`, {
        conceptId: c.id,
        direction: dir,
        stage: st.stage,
        lastReviewedDay: st.lastReviewedDayOffset === null ? null : addDays(today, st.lastReviewedDayOffset),
        nextReviewDay: st.nextReviewDayOffset === null ? null : addDays(today, st.nextReviewDayOffset),
        sm2Repetitions: st.sm2Repetitions,
        fsrsReps: st.fsrsReps,
      });
      difficultyMap.set(`${c.id}:${dir}`, {
        conceptId: c.id,
        direction: dir,
        current: c.difficulty,
      });
    }
  }

  return {
    concepts,
    categories: fixture.categories,
    learningMap,
    difficultyMap,
    focusMap,
    stageById: new Map(fixture.concepts.map((c) => [c.id, c.priorityStage])),
  };
}

for (const scenario of fixture.scenarios) {
  test(`ARCH-01 Web parity: ${scenario.name}`, () => {
    const env = buildTestEnvironment();
    const categoryId = Array.isArray(scenario.categoryIds) && scenario.categoryIds.length > 0
      ? scenario.categoryIds[0]
      : 'ALL';

    const entitlement = scenario.isFullAccess
      ? { isFullAccess: true, entitlements: { maxNewPublicStage: 20, maxDailyReviews: null } }
      : { isFullAccess: false, entitlements: { maxNewPublicStage: scenario.maxNewPublicStage ?? 3, maxDailyReviews: 100 } };

    const session = buildReviewSession({
      concepts: env.concepts,
      learningMap: env.learningMap,
      difficultyMap: env.difficultyMap,
      focusMap: env.focusMap,
      onlyFocused: Boolean(scenario.onlyFocused),
      freePracticeFocus: Boolean(scenario.freePracticeFocus),
      onlyNegatives: Boolean(scenario.onlyNegatives),
      reviewType: scenario.reviewType,
      practiceFilter: scenario.practiceFilter || 'ALL',
      mode: 'FLASHCARD',
      direction: scenario.direction,
      categoryId,
      categories: env.categories,
      limit: scenario.limit,
      relatedReview: false,
      achievements: Math.max(0, (scenario.userStage || 1) - 1),
      entitlement,
      usedBasicToday: 0,
    });

    if (scenario.expectedPreEntitlementCount !== undefined) {
      const preSession = buildReviewSession({
        concepts: env.concepts,
        learningMap: env.learningMap,
        difficultyMap: env.difficultyMap,
        focusMap: env.focusMap,
        onlyFocused: Boolean(scenario.onlyFocused),
        freePracticeFocus: Boolean(scenario.freePracticeFocus),
        onlyNegatives: Boolean(scenario.onlyNegatives),
        reviewType: scenario.reviewType,
        practiceFilter: scenario.practiceFilter || 'ALL',
        mode: 'FLASHCARD',
        direction: scenario.direction,
        categoryId,
        categories: env.categories,
        limit: 100,
        relatedReview: false,
        achievements: Math.max(0, (scenario.userStage || 1) - 1),
        entitlement: { isFullAccess: true, entitlements: { maxNewPublicStage: 20, maxDailyReviews: null } },
        usedBasicToday: 0,
      });
      assert.equal(preSession.totalItems, scenario.expectedPreEntitlementCount);
    }

    const uncappedSession = buildReviewSession({
      concepts: env.concepts,
      learningMap: env.learningMap,
      difficultyMap: env.difficultyMap,
      focusMap: env.focusMap,
      onlyFocused: Boolean(scenario.onlyFocused),
      freePracticeFocus: Boolean(scenario.freePracticeFocus),
      onlyNegatives: Boolean(scenario.onlyNegatives),
      reviewType: scenario.reviewType,
      practiceFilter: scenario.practiceFilter || 'ALL',
      mode: 'FLASHCARD',
      direction: scenario.direction,
      categoryId,
      categories: env.categories,
      limit: 100,
      relatedReview: false,
      achievements: Math.max(0, (scenario.userStage || 1) - 1),
      entitlement,
      usedBasicToday: 0,
    });
    assert.equal(uncappedSession.totalItems, scenario.expectedEligibleCount);
    assert.equal(session.items.length, scenario.expectedSelectedCount);

    const selectedIds = session.items.map((item) => item.conceptId);

    if (scenario.expectedHigherCount !== undefined && scenario.expectedPriorityCount !== undefined) {
      let higherCount = 0;
      let priorityCount = 0;
      for (const id of selectedIds) {
        const st = env.stageById.get(id) ?? scenario.userStage;
        if (st > scenario.userStage) higherCount += 1;
        else priorityCount += 1;
      }
      assert.equal(higherCount, scenario.expectedHigherCount);
      assert.equal(priorityCount, scenario.expectedPriorityCount);
    }

    if (scenario.expectedMustContainIds) {
      for (const id of scenario.expectedMustContainIds) {
        assert.ok(selectedIds.includes(id), `Expected ${id} in ${selectedIds}`);
      }
    }

    if (scenario.expectedExcludedIds) {
      for (const id of scenario.expectedExcludedIds) {
        assert.ok(!selectedIds.includes(id), `Expected ${id} to be excluded`);
      }
    }

    if (scenario.expectedExactIds) {
      assert.deepEqual(selectedIds, scenario.expectedExactIds);
    }

    if (scenario.expectedExactIdsSet) {
      assert.deepEqual(new Set(selectedIds), new Set(scenario.expectedExactIdsSet));
    }
  });
}
