/**
 * Study review & session lifecycle actions (language-agnostic and direction-agnostic).
 * Extracted from web/js/main.js for modular reuse.
 */

import { formatFaNumber } from '../core/dom.js';
import { uuidV4 } from '../domain/clock.js';
import { relatedScores } from '../domain/learningGroups.js';
import { getRemainingDailyQuota } from '../domain/subscriptionEntitlement.js';
import {
  buildReviewSession,
  recordReviewAnswer,
  resolveEffectiveV5CutoverMode,
} from '../core/reviewEngine.js';

export function createReviewActions({
  db,
  syncManager,
  state,
  actions,
  render,
  showToast,
  hydrateFromLocalDb,
  computeEntitlementFromState,
  reconcileAchievementsFromLocalDb,
  ensureBilingualCatalog,
  clearQuizTimer,
  scheduleQuizAutoAdvance,
}) {
  return {
  quickStartReview: (direction) => {
    state.reviewSetup.direction = direction;
    state.reviewSetup.mode = state.settings.defaultMode || 'FLASHCARD';
    state.reviewSetup.reviewType = state.settings.reviewAlgorithm === 'SM2'
      ? 'SM2'
      : state.settings.reviewAlgorithm === 'YADIN' ? 'DAILY' : 'FSRS';
    actions.startSession();
  },

  startFocusedReview: (freePractice = true) => {
    state.reviewSetup.onlyFocused = true;
    state.reviewSetup.freePracticeFocus = Boolean(freePractice);
    actions.startSession();
  },

  getEffectiveV5CutoverMode: () => resolveEffectiveV5CutoverMode(state.settings, state.serverCutover),

  recordShadowComparison: (itemId, shadowComparison) => {
    if (!itemId || !shadowComparison || shadowComparison.mode !== 'shadow') return;
    if (state.shadowStats.seenItemIds.has(itemId)) return;
    state.shadowStats.seenItemIds.add(itemId);
    state.shadowStats.questionsChecked += 1;
    if (shadowComparison.v5Available) state.shadowStats.v5AvailableCount += 1;
    if (shadowComparison.v5FallbackFlashcard) state.shadowStats.v5FallbackCount += 1;
    if ((shadowComparison.v5ValidAnswerCount || 0) > 1) state.shadowStats.multiEquivalentCount += 1;
    if (shadowComparison.v5Available && !shadowComparison.v5FallbackFlashcard && (shadowComparison.v5OptionCount || 0) !== 4) {
      state.shadowStats.optionDiffCount += 1;
    }
    state.shadowStats.lastMode = shadowComparison.mode || 'shadow';
    state.shadowStats.lastUpdatedAt = Date.now();
  },

  startSession: () => {
    const entitlement = computeEntitlementFromState();
    const v5Mode = resolveEffectiveV5CutoverMode(state.settings, state.serverCutover);
    let s;
    try {
      const activeBilingualCatalog = ensureBilingualCatalog(v5Mode);
      s = buildReviewSession({
        concepts: state.allConcepts,
        learningMap: state.learningMap,
        difficultyMap: state.difficultyMap,
        focusMap: state.focusMap,
        ...state.reviewSetup,
        categories: state.categories,
        achievements: state.achievements,
        relatedScores: (id) => relatedScores(id, state.relationsByConcept, state.learningGroupsByConcept),
        entitlement,
        historyRows: state.historyRows,
        v5CutoverMode: v5Mode,
        bilingualCatalog: activeBilingualCatalog,
        currentUserId: state.user?.id ?? null,
      });
    } catch (err) {
      showToast(`خطا در ساخت جلسه مرور: ${err?.message || 'خطای نامشخص'}`, 'error');
      return;
    }
    if (v5Mode === 'shadow' && Array.isArray(s.items)) {
      for (const sessionItem of s.items) {
        if (sessionItem?.quizQuestion?.shadowComparison) {
          actions.recordShadowComparison(sessionItem.id, sessionItem.quizQuestion.shadowComparison);
        }
      }
    }
    if (s.totalItems === 0) {
      if (s.stopReason === 'DAILY_QUOTA_REACHED') {
        const capNum = formatFaNumber(entitlement?.entitlements?.maxDailyReviews ?? 20);
        showToast(`سقف ${capNum} پاسخ روزانه حالت پایه تکمیل شده است.`, 'error');
      } else if (s.stopReason === 'STAGE_LOCKED_NO_NEW') {
        const maxStage = formatFaNumber(entitlement?.entitlements?.maxNewPublicStage ?? 3);
        showToast(`کلمات عمومی تازه بالای مرحله ${maxStage} نیازمند اشتراک فعال هستند.`, 'error');
      } else if (s.stopReason === 'FILTER_EXCLUDED_ALL') {
        const overallNum = formatFaNumber(s.overallDueCount ?? 0);
        showToast(`در حال حاضر ${overallNum} کلمه آماده مرور است، اما فیلترهای فعال همه را کنار گذاشته است.`, 'warning');
      } else {
        showToast('در حال حاضر کلمه‌ای برای مرور آماده نیست.', 'info');
      }
      return;
    }
    if (s.quizFallback) {
      showToast('گزینه گمراه‌کننده کافی برای آزمون ۴ گزینه‌ای یافت نشد؛ جلسه به‌صورت فلش‌کارت آغاز شد.', 'info');
    }
    state.activeSession = s;
    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;
    state.route = 'study';
    render();
  },

  abandonSession: async () => {
    clearQuizTimer();
    const session = state.activeSession;
    if (session && state.user?.id && session.status === 'ACTIVE') {
      const existing = await db.getUserRecord('reviewSessions', state.user.id, session.id);
      if (existing) {
        const abandonedRecord = {
          ...existing,
          status: 'ABANDONED',
          endedAt: Date.now(),
          currentPosition: session.currentPosition ?? existing.currentPosition ?? 0,
        };
        await db.putUserRecord('reviewSessions', state.user.id, session.id, abandonedRecord);
        await db.deleteReviewSessionItemsForSession(state.user.id, session.id);
        await db.enqueueSyncOp(state.user.id, {
          operationId: uuidV4(),
          entityType: 'review_session',
          entityId: session.id,
          operation: 'upsert',
          baseVersion: existing.version ?? session.version ?? 0,
          payload: abandonedRecord,
        });
      }
    }
    state.activeSession = null;
    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;
    state.route = 'home';
    await hydrateFromLocalDb();
    render();
    actions.syncNow();
  },

  submitStudyAnswer: async (rating, quizMeta = null) => {
    clearQuizTimer();
    const session = state.activeSession;
    if (!session || !state.user?.id) return;
    const item = session.items[session.currentPosition];
    if (!item) return;

    // Preserve card-display entitlement/quotaDay snapshot so mid-card expiry allows completing this single card atomically
    const fallbackEnt = computeEntitlementFromState();
    const itemQuotaDay = item.displayedQuotaDay || fallbackEnt?.quotaDay || session.quotaDay || null;
    const itemTier = item.displayedEntitlementTier
      || (fallbackEnt ? (fallbackEnt.isFullAccess === false ? 'BASIC' : 'FULL') : session.entitlementTier)
      || null;

    const concept = item.concept;
    const key = `${concept.id}:${session.direction}`;
    const res = await recordReviewAnswer({
      db,
      userId: state.user.id,
      session,
      sessionItem: item,
      concept,
      rating,
      existingLearning: state.learningMap.get(key) || null,
      existingDifficulty: state.difficultyMap.get(key) || null,
      settings: state.settings,
      quizMeta,
      quotaDay: itemQuotaDay,
      entitlementTier: itemTier,
    });

    state.learningMap.set(key, res.updatedLearning);
    state.difficultyMap.set(key, res.updatedDifficulty);
    if (res.userCardState) {
      state.userCardStateMap.set(key, res.userCardState);
    }
    const recKey = res.historyRecord?.reviewAttemptId || res.historyRecord?.id;
    const alreadyInHistory = recKey && state.historyRows.some((r) => (r.reviewAttemptId || r.id) === recKey);
    if (!alreadyInHistory) {
      state.historyRows.push(res.historyRecord);
    }
    session.results.push({ conceptId: concept.id, isCorrect: res.isCorrect });

    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;

    const freshEnt = computeEntitlementFromState();
    const freshQuota = getRemainingDailyQuota(freshEnt, state.historyRows);
    const quotaExhaustedMidSession = !res.isFinished
      && freshEnt
      && freshEnt.isFullAccess === false
      && Number.isFinite(freshQuota.remaining)
      && freshQuota.remaining <= 0;

    if (quotaExhaustedMidSession) {
      const endTs = Date.now();
      session.status = 'COMPLETED';
      session.endedAt = endTs;
      const existingSess = await db.getUserRecord('reviewSessions', state.user.id, session.id);
      const completedRecord = {
        ...(existingSess || {
          id: session.id,
          startedAt: session.startedAt,
          reviewType: session.reviewType,
          mode: session.mode,
          direction: session.direction,
          quizLevel: session.quizLevel,
          totalItems: session.totalItems,
          version: session.version ?? 0,
        }),
        status: 'COMPLETED',
        endedAt: endTs,
        currentPosition: session.currentPosition,
      };
      await db.putUserRecord('reviewSessions', state.user.id, session.id, completedRecord);
      await db.deleteReviewSessionItemsForSession(state.user.id, session.id);
      await db.enqueueSyncOp(state.user.id, {
        operationId: uuidV4(),
        entityType: 'review_session',
        entityId: session.id,
        operation: 'upsert',
        baseVersion: existingSess?.version ?? session.version ?? 0,
        payload: completedRecord,
      });
    }

    if (res.isFinished || quotaExhaustedMidSession) {
      await hydrateFromLocalDb();
      const total = session.results.length;
      const correct = session.results.filter((r) => r.isCorrect).length;
      const { newlyUnlocked } = await reconcileAchievementsFromLocalDb({
        pushIfChanged: false,
        extraSessionOverride: { sessionId: session.id, total, correct },
      });

      state.lastSessionSummary = {
        total,
        correct,
        newlyUnlocked,
        endedEarlyReason: quotaExhaustedMidSession ? 'DAILY_QUOTA_REACHED' : null,
        dailyCap: quotaExhaustedMidSession ? freshQuota.limit : null,
      };
      state.activeSession = null;
      state.route = 'session-summary';
      await hydrateFromLocalDb();
      render();
      // Background sync push
      syncManager.pushPendingOperations(state.user.id)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
      return;
    }

    state.pendingOpsCount += 5;
    render();
  },

  selectQuizOption: (optionIndex) => {
    const q = state.currentQuizQuestion;
    if (!q || q.selectedIndex !== null) return;
    q.selectedIndex = optionIndex;
    render();

    clearQuizTimer();
    const autoSec = Number(state.settings.quizAutoAdvanceSeconds ?? 5);
    if (autoSec > 0) {
      scheduleQuizAutoAdvance(() => {
        if (state.route === 'study' && state.currentQuizQuestion && state.currentQuizQuestion.selectedIndex !== null) {
          actions.advanceQuizNext();
        }
      }, autoSec * 1000);
    }
  },

  advanceQuizNext: async () => {
    clearQuizTimer();
    const q = state.currentQuizQuestion;
    if (!q || q.selectedIndex === null) return;
    const isCorrect = q.selectedIndex === q.correctIndex;
    await actions.submitStudyAnswer(isCorrect ? 'GOOD' : 'AGAIN', {
      options: q.options,
      selectedIndex: q.selectedIndex,
      correctIndex: q.correctIndex,
    });
  },
  };
}
