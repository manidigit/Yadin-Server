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
  resolveNextStudyPosition,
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
  let activeQuizCommit = null;

  async function finalizeStudySession(session, { quotaExhaustedMidSession = false, persistCompletion = true } = {}) {
    if (!session || !state.user?.id) return;
    if (persistCompletion) {
      const endTs = session.endedAt || Date.now();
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
      if (typeof db.deleteReviewSessionItemsForSession === 'function') {
        await db.deleteReviewSessionItemsForSession(state.user.id, session.id);
      }
      await db.enqueueSyncOp(state.user.id, {
        operationId: uuidV4(),
        entityType: 'review_session',
        entityId: session.id,
        operation: 'upsert',
        baseVersion: existingSess?.version ?? session.version ?? 0,
        payload: completedRecord,
      });
    }

    const freshEnt = quotaExhaustedMidSession ? computeEntitlementFromState() : null;
    const freshQuota = quotaExhaustedMidSession ? getRemainingDailyQuota(freshEnt, state.historyRows) : null;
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
      dailyCap: quotaExhaustedMidSession ? freshQuota?.limit ?? null : null,
    };
    state.activeSession = null;
    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;
    state.route = 'session-summary';
    await hydrateFromLocalDb();
    render();
    syncManager.pushPendingOperations(state.user.id)
      .then(() => hydrateFromLocalDb())
      .then(() => render())
      .catch(() => {});
  }

  return {
  quickStartReview: (direction) => {
    state.reviewSetup.direction = direction;
    state.reviewSetup.mode = state.settings.defaultMode || 'FLASHCARD';
    state.reviewSetup.reviewType = state.settings.reviewAlgorithm === 'SM2'
      ? 'SM2'
      : state.settings.reviewAlgorithm === 'YADIN' ? 'DAILY' : 'FSRS';
    state.reviewSetup.limit = state.settings.defaultSessionLimit || state.reviewSetup.limit || 20;
    state.reviewSetup.onlyFocused = false;
    state.reviewSetup.freePracticeFocus = false;
    state.reviewSetup.categoryId = 'ALL';
    state.reviewSetup.scope = 'ALL';
    state.reviewSetup.entryTypeFilter = 'ALL';
    state.reviewSetup.difficultyFilter = 'ALL';
    actions.startSession();
  },

  startFocusedReview: (freePractice = true) => {
    state.reviewSetup.onlyFocused = true;
    state.reviewSetup.freePracticeFocus = Boolean(freePractice);
    state.reviewSetup.categoryId = 'ALL';
    state.reviewSetup.scope = 'ALL';
    state.reviewSetup.entryTypeFilter = 'ALL';
    state.reviewSetup.difficultyFilter = 'ALL';
    state.reviewSetup.practiceFilter = 'ALL';
    state.reviewSetup.limit = state.settings.defaultSessionLimit || 20;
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
    activeQuizCommit = null;
    s.answerRecords = s.answerRecords || {};
    state.activeSession = s;
    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;
    state.route = 'study';
    render();
  },

  abandonSession: async () => {
    clearQuizTimer();
    if (activeQuizCommit) {
      await activeQuizCommit.catch(() => {});
    }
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

  submitStudyAnswer: async (rating, quizMeta = null, options = {}) => {
    const {
      targetIndex = null,
      deferSessionCompletion = false,
      stayOnCurrentItem = false,
    } = options;
    clearQuizTimer();
    const session = state.activeSession;
    if (!session || !state.user?.id) return null;
    const idx = targetIndex != null ? targetIndex : session.currentPosition;
    const item = session.items[idx];
    if (!item || (!stayOnCurrentItem && (session.answerRecords?.[idx] || item.state === 'ANSWERED'))) {
      return null;
    }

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
      skipAdvancePosition: true,
      deferSessionCompletion,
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
    session.answerRecords = session.answerRecords || {};
    session.answerRecords[idx] = {
      ...(session.answerRecords[idx] || {}),
      isCorrect: res.isCorrect,
      rating,
      selectedIndex: quizMeta?.selectedIndex ?? null,
      correctIndex: quizMeta?.correctIndex ?? null,
    };

    const freshEnt = computeEntitlementFromState();
    const freshQuota = getRemainingDailyQuota(freshEnt, state.historyRows);
    const allAnswered = session.items.every((it, i) => it?.state === 'ANSWERED' || Boolean(session.answerRecords?.[i]));
    const quotaExhaustedMidSession = !allAnswered
      && freshEnt
      && freshEnt.isFullAccess === false
      && Number.isFinite(freshQuota.remaining)
      && freshQuota.remaining <= 0;

    if (quotaExhaustedMidSession) {
      session.quotaExhaustedMidSession = true;
    }

    if (stayOnCurrentItem) {
      state.pendingOpsCount += 5;
      return { res, quotaExhaustedMidSession, allAnswered };
    }

    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;

    if (res.isFinished || quotaExhaustedMidSession) {
      await finalizeStudySession(session, {
        quotaExhaustedMidSession,
        persistCompletion: quotaExhaustedMidSession || !res.isFinished,
      });
      return { res, quotaExhaustedMidSession, allAnswered: true };
    }

    const nextPos = resolveNextStudyPosition(session, idx);
    session.currentPosition = nextPos;
    state.pendingOpsCount += 5;
    render();
    return { res, quotaExhaustedMidSession: false, allAnswered: false };
  },

  goToSessionItem: async (targetIndex) => {
    clearQuizTimer();
    if (activeQuizCommit) {
      await activeQuizCommit.catch(() => {});
    }
    const session = state.activeSession;
    if (!session || !Array.isArray(session.items)) return;
    if (targetIndex < 0 || targetIndex >= session.items.length) return;
    session.currentPosition = targetIndex;
    const recorded = session.answerRecords?.[targetIndex] || null;
    if (session.mode === 'FLASHCARD') {
      state.studyCardRevealed = Boolean(recorded);
      state.currentQuizQuestion = null;
    } else {
      state.studyCardRevealed = false;
      state.currentQuizQuestion = recorded?.quizQuestion ? { ...recorded.quizQuestion } : null;
    }
    render();
  },

  previousSessionItem: async () => {
    const session = state.activeSession;
    if (!session) return;
    if (session.currentPosition > 0) {
      await actions.goToSessionItem(session.currentPosition - 1);
    }
  },

  nextSessionItem: async () => {
    const session = state.activeSession;
    if (!session) return;
    const idx = session.currentPosition;
    const allAnswered = session.items.every((it, i) => it?.state === 'ANSWERED' || Boolean(session.answerRecords?.[i]));
    if (session.quotaExhaustedMidSession || allAnswered) {
      await finalizeStudySession(session, {
        quotaExhaustedMidSession: Boolean(session.quotaExhaustedMidSession),
        persistCompletion: true,
      });
      return;
    }
    const nextIdx = idx + 1 < session.items.length
      ? idx + 1
      : resolveNextStudyPosition(session, idx);
    await actions.goToSessionItem(nextIdx);
  },

  selectQuizOption: (optionIndex) => {
    const session = state.activeSession;
    const q = state.currentQuizQuestion;
    if (!session || !q) return;
    const idx = session.currentPosition;
    if (q.selectedIndex !== null || session.answerRecords?.[idx]) return;

    const isCorrect = optionIndex === q.correctIndex;
    const rating = isCorrect ? 'GOOD' : 'AGAIN';
    const recordedQuestion = { ...q, selectedIndex: optionIndex };
    q.selectedIndex = optionIndex;
    session.answerRecords = session.answerRecords || {};
    session.answerRecords[idx] = {
      isCorrect,
      rating,
      selectedIndex: optionIndex,
      correctIndex: q.correctIndex,
      quizQuestion: recordedQuestion,
    };

    const commitPromise = actions.submitStudyAnswer(
      rating,
      {
        options: q.options,
        selectedIndex: optionIndex,
        correctIndex: q.correctIndex,
      },
      {
        targetIndex: idx,
        deferSessionCompletion: true,
        stayOnCurrentItem: true,
      }
    ).catch((err) => {
      if (state.activeSession === session) {
        delete session.answerRecords[idx];
        if (session.items[idx]) session.items[idx].state = 'PENDING';
        if (state.currentQuizQuestion && state.currentQuizQuestion.itemId === q.itemId) {
          state.currentQuizQuestion.selectedIndex = null;
        }
        showToast(`خطا در ثبت پاسخ آزمون: ${err?.message || 'خطای نامشخص'}`, 'error');
        render();
      }
    }).finally(() => {
      if (activeQuizCommit === commitPromise) {
        activeQuizCommit = null;
      }
    });
    activeQuizCommit = commitPromise;

    render();

    clearQuizTimer();
    const autoSec = Number(state.settings.quizAutoAdvanceSeconds ?? 5);
    if (autoSec > 0) {
      scheduleQuizAutoAdvance(() => {
        if (
          state.route === 'study'
          && state.activeSession === session
          && session.currentPosition === idx
          && state.currentQuizQuestion
          && state.currentQuizQuestion.selectedIndex !== null
        ) {
          actions.advanceQuizNext();
        }
      }, autoSec * 1000);
    }
  },

  advanceQuizNext: async () => {
    clearQuizTimer();
    if (activeQuizCommit) {
      await activeQuizCommit.catch(() => {});
    }
    const session = state.activeSession;
    if (!session) return;
    const idx = session.currentPosition;
    const q = state.currentQuizQuestion;
    const recorded = session.answerRecords?.[idx];
    if (!recorded && (!q || q.selectedIndex === null)) return;

    const allAnswered = session.items.every((it, i) => it?.state === 'ANSWERED' || Boolean(session.answerRecords?.[i]));
    if (session.quotaExhaustedMidSession || allAnswered) {
      await finalizeStudySession(session, {
        quotaExhaustedMidSession: Boolean(session.quotaExhaustedMidSession),
        persistCompletion: true,
      });
      return;
    }

    const nextIdx = idx + 1 < session.items.length
      ? idx + 1
      : resolveNextStudyPosition(session, idx);
    await actions.goToSessionItem(nextIdx);
  },
  };
}
