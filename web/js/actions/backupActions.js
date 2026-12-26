/**
 * Backup export/import actions (JSON full backup + Excel CSV).
 * Extracted from web/js/main.js for modular reuse.
 */

import { formatFaNumber } from '../core/dom.js';
import { uuidV4 } from '../domain/clock.js';
import {
  normalizeUserCardStateBackupRecord,
  shouldApplyBackupProgressRecord,
} from '../domain/backupMerge.js';
import { buildVocabularyCsvContent } from '../domain/vocabularyCsv.js';

export function createBackupActions({
  db,
  state,
  actions,
  render,
  showToast,
  hydrateFromLocalDb,
  reconcileAchievementsFromLocalDb,
}) {
  return {
  exportFullJsonBackup: async () => {
    if (!state.user?.id) return;
    const userId = state.user.id;
    const [
      personalCats,
      personalConcepts,
      focusRows,
      personalRelations,
      learningRows,
      difficultyRows,
      userCardStateRows,
      sessionRows,
      sessionItemRows,
      historyRows,
      achievementRows,
      settingRows,
    ] = await Promise.all([
      db.getUserRecords('personalCategories', userId),
      db.getUserRecords('personalConcepts', userId),
      db.getUserRecords('focusConcepts', userId),
      db.getUserRecords('personalRelations', userId),
      db.getUserRecords('learningStates', userId),
      db.getUserRecords('difficultyStates', userId),
      db.getUserRecords('userCardStates', userId),
      db.getUserRecords('reviewSessions', userId),
      db.getUserRecords('reviewSessionItems', userId),
      db.getUserRecords('reviewHistory', userId),
      db.getUserRecords('achievements', userId),
      db.getUserRecords('settings', userId),
    ]);

    const backupObj = {
      backupVersion: 4,
      exportedAt: new Date().toISOString(),
      source: 'yadin-web',
      user: {
        username: state.user.username,
        displayName: state.user.displayName,
      },
      personalCategories: personalCats,
      personalConcepts,
      focusConcepts: focusRows,
      personalRelations,
      learningStates: learningRows,
      difficultyStates: difficultyRows,
      userCardStates: userCardStateRows,
      reviewSessions: sessionRows,
      reviewSessionItems: sessionItemRows,
      reviewHistory: historyRows,
      achievements: achievementRows,
      settings: settingRows,
    };

    const jsonStr = JSON.stringify(backupObj, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `yadin-backup-${state.user.username || 'user'}-${dateTag}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('فایل پشتیبان JSON با موفقیت دانلود شد.', 'success');
  },

  importFullJsonBackup: async (file) => {
    if (!file || !state.user?.id) return;
    const userId = state.user.id;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object') {
        throw new Error('ساختار فایل پشتیبان معتبر نیست.');
      }

      let restoredLearning = 0;
      let restoredUserCardStates = 0;
      let skippedNewerProgress = 0;
      let restoredHistory = 0;
      let restoredPersonal = 0;
      let restoredFocus = 0;
      let restoredRelations = 0;

      // 1. Personal Categories
      const personalCats = Array.isArray(data.personalCategories) ? data.personalCategories : [];
      const catNameMap = new Map();
      for (const c of state.categories) {
        if (c?.id && c?.name) catNameMap.set(c.id, c.name);
      }
      for (const cat of personalCats) {
        if (!cat || !cat.id || !cat.name) continue;
        const rec = {
          id: cat.id,
          name: String(cat.name).trim(),
          sortOrder: Number(cat.sortOrder ?? 100),
          isDefault: Boolean(cat.isDefault),
          scope: cat.isDefault ? 'global' : 'personal',
          version: Number(cat.version || 1),
        };
        catNameMap.set(rec.id, rec.name);
        if (!rec.isDefault) {
          await db.putUserRecord('personalCategories', userId, rec.id, rec);
          await db.enqueueSyncOp(userId, {
            operationId: uuidV4(),
            entityType: 'personal_category',
            entityId: rec.id,
            operation: 'upsert',
            baseVersion: null,
            payload: rec,
          });
        }
      }

      // 2. Personal Concepts
      const personalConceptList = Array.isArray(data.personalConcepts) ? data.personalConcepts : [];
      for (const pc of personalConceptList) {
        if (!pc || !pc.id) continue;
        const catIds = Array.isArray(pc.categoryIds)
          ? pc.categoryIds
          : (pc.categoryId ? [pc.categoryId] : []);
        const catNames = Array.isArray(pc.categoryNames) && pc.categoryNames.length > 0
          ? pc.categoryNames
          : catIds.map((cid) => catNameMap.get(cid)).filter(Boolean);
        const primaryCatName = pc.categoryName || catNames[0] || null;
        const rec = {
          ...pc,
          id: pc.id,
          scope: 'personal',
          entryType: pc.entryType || 'WORD',
          defaultDifficulty: pc.defaultDifficulty || 'EASY',
          grammarRole: pc.grammarRole || null,
          isNegative: Boolean(pc.isNegative),
          categoryId: pc.categoryId || catIds[0] || null,
          categoryIds: catIds,
          categoryName: primaryCatName,
          categoryNames: catNames,
          active: pc.active !== undefined ? Boolean(pc.active) : true,
          version: Number(pc.version || 1),
          contents: Array.isArray(pc.contents) ? pc.contents : [],
        };
        await db.putUserRecord('personalConcepts', userId, rec.id, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'personal_concept',
          entityId: rec.id,
          operation: 'upsert',
          baseVersion: null,
          payload: rec,
        });
        restoredPersonal++;
      }

      // 2.5 Focus Word Pool (Schema v3 / Android backup parity)
      const focusList = Array.isArray(data.focusConcepts) ? data.focusConcepts : [];
      for (const fc of focusList) {
        const cid = fc?.conceptId || fc?.id;
        if (!cid || fc?.isFocused === false) continue;
        const rec = {
          id: fc.id || cid,
          conceptId: cid,
          isFocused: true,
          priority: Math.max(1, Math.min(5, Number(fc.priority || 1))),
          note: fc.note ? String(fc.note).trim() : null,
          clientUpdatedAt: Number(fc.clientUpdatedAt || Date.now()),
          version: Number(fc.version || 1),
        };
        await db.putUserRecord('focusConcepts', userId, cid, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'focus_concept',
          entityId: cid,
          operation: 'upsert',
          baseVersion: null,
          payload: rec,
        });
        restoredFocus++;
      }

      // 2.6 Personal Concept Relations (Schema v3)
      const relList = Array.isArray(data.personalRelations)
        ? data.personalRelations
        : (Array.isArray(data.conceptRelations)
          ? data.conceptRelations.filter((r) => (r?.source || 'USER') === 'USER')
          : []);
      for (const rel of relList) {
        if (!rel || !rel.sourceConceptId || !rel.targetConceptId || rel.sourceConceptId === rel.targetConceptId) continue;
        const rid = rel.id || uuidV4();
        const rec = {
          id: rid,
          sourceConceptId: rel.sourceConceptId,
          targetConceptId: rel.targetConceptId,
          relationType: rel.relationType || 'RELATED_TO',
          isBidirectional: Boolean(rel.isBidirectional),
          confidence: Number(rel.confidence ?? 1.0),
          source: 'USER',
          note: rel.note ? String(rel.note).trim() : null,
          clientUpdatedAt: Number(rel.clientUpdatedAt || Date.now()),
          version: Number(rel.version || 1),
        };
        await db.putUserRecord('personalRelations', userId, rid, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'personal_relation',
          entityId: rid,
          operation: 'upsert',
          baseVersion: null,
          payload: rec,
        });
        restoredRelations++;
      }

      // 3. Support both Web backup format and Android FullBackupData format for Learning States
      const learningList = Array.isArray(data.learningStates) ? data.learningStates : [];
      for (const ls of learningList) {
        if (!ls || !ls.conceptId || !ls.direction) continue;
        const isPrac = Boolean(
          ls.lastReviewedDay ||
          (ls.stage && ls.stage !== 'DAILY') ||
          (ls.sm2Repetitions || 0) > 0 ||
          (ls.fsrsReps || 0) > 0
        );
        if (!isPrac) continue;
        const rec = {
          id: ls.id || uuidV4(),
          conceptId: ls.conceptId,
          direction: ls.direction,
          stage: ls.stage || 'DAILY',
          nextReviewDay: ls.nextReviewDay || null,
          lastReviewedDay: ls.lastReviewedDay || null,
          sm2Repetitions: Number(ls.sm2Repetitions || 0),
          sm2EasinessFactor: Number(ls.sm2EasinessFactor || 2.5),
          sm2IntervalDays: Number(ls.sm2IntervalDays || 0),
          fsrsStability: Number(ls.fsrsStability || 0),
          fsrsDifficulty: Number(ls.fsrsDifficulty || 5.0),
          fsrsReps: Number(ls.fsrsReps || 0),
          fsrsLapses: Number(ls.fsrsLapses || 0),
          fsrsState: Number(ls.fsrsState || 0),
          version: Number(ls.version || 1),
          clientCreatedAt: Number(ls.createdAt || ls.clientCreatedAt || Date.now()),
          clientUpdatedAt: Number(ls.updatedAt || ls.clientUpdatedAt || Date.now()),
        };
        const lsKey = `${rec.conceptId}:${rec.direction}`;
        const existingLs = await db.getUserRecord('learningStates', userId, lsKey);
        if (!shouldApplyBackupProgressRecord(existingLs, rec)) {
          skippedNewerProgress++;
          continue;
        }
        await db.putUserRecord('learningStates', userId, lsKey, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'learning_state',
          entityId: rec.id,
          operation: 'upsert',
          payload: rec,
        });
        restoredLearning++;
      }

      const diffList = Array.isArray(data.difficultyStates) ? data.difficultyStates : [];
      const practicedKeys = new Set(learningList.filter((l) => l && l.lastReviewedDay).map((l) => `${l.conceptId}:${l.direction}`));
      for (const ds of diffList) {
        if (!ds || !ds.conceptId || !ds.direction) continue;
        const key = `${ds.conceptId}:${ds.direction}`;
        const hasActivity = (ds.consecutiveCorrect || 0) > 0 || (ds.consecutiveWrong || 0) > 0 || practicedKeys.has(key);
        if (!hasActivity) continue;
        const rec = {
          id: ds.id || uuidV4(),
          conceptId: ds.conceptId,
          direction: ds.direction,
          currentDifficulty: ds.currentDifficulty || ds.current || 'EASY',
          consecutiveCorrect: Number(ds.consecutiveCorrect || 0),
          consecutiveWrong: Number(ds.consecutiveWrong || 0),
          hasReachedVeryHard: Boolean(ds.hasReachedVeryHard),
          version: Number(ds.version || 1),
          clientUpdatedAt: Number(ds.updatedAt || ds.clientUpdatedAt || Date.now()),
        };
        const existingDs = await db.getUserRecord('difficultyStates', userId, key);
        if (!shouldApplyBackupProgressRecord(existingDs, rec)) {
          skippedNewerProgress++;
          continue;
        }
        await db.putUserRecord('difficultyStates', userId, key, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'difficulty_state',
          entityId: rec.id,
          operation: 'upsert',
          payload: rec,
        });
      }

      // 3.1 Unified v5 UserCardStates (supports both Web v4 and Android v5 backup exports)
      const ucsList = Array.isArray(data.userCardStates) ? data.userCardStates : [];
      for (const rawUcs of ucsList) {
        const rec = normalizeUserCardStateBackupRecord(rawUcs, uuidV4);
        if (!rec) continue;
        const ucsKey = `${rec.conceptId}:${rec.direction}`;
        const existingUcs = await db.getUserRecord('userCardStates', userId, ucsKey);
        if (!shouldApplyBackupProgressRecord(existingUcs, rec)) {
          skippedNewerProgress++;
          continue;
        }
        await db.putUserRecord('userCardStates', userId, ucsKey, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'user_card_state',
          entityId: rec.id,
          operation: 'upsert',
          payload: rec,
        });
        restoredUserCardStates++;
      }

      const sessionStatusById = new Map();
      const sessionList = Array.isArray(data.reviewSessions) ? data.reviewSessions : [];
      for (const sess of sessionList) {
        if (!sess || !sess.id) continue;
        sessionStatusById.set(sess.id, sess.status || 'COMPLETED');
        await db.putUserRecord('reviewSessions', userId, sess.id, sess);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'review_session',
          entityId: sess.id,
          operation: 'upsert',
          payload: sess,
        });
      }

      const sessionItemList = Array.isArray(data.reviewSessionItems) ? data.reviewSessionItems : [];
      for (const item of sessionItemList) {
        if (!item || !item.sessionId || item.position === undefined) continue;
        if (sessionStatusById.get(item.sessionId) !== 'ACTIVE') continue;
        const itemId = item.id || `${item.sessionId}:${item.position}`;
        const rec = { ...item, id: itemId };
        await db.putUserRecord('reviewSessionItems', userId, `${item.sessionId}:${item.position}`, rec);
      }

      const historyList = Array.isArray(data.reviewHistory) ? data.reviewHistory : [];
      for (const h of historyList) {
        if (!h || !h.conceptId || !h.sessionId) continue;
        const hid = h.id || uuidV4();
        const attemptId = h.reviewAttemptId || hid;
        const rec = {
          ...h,
          id: hid,
          reviewAttemptId: attemptId,
        };
        await db.putUserRecord('reviewHistory', userId, attemptId, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'review_history',
          entityId: hid,
          operation: 'append',
          payload: rec,
        });
        restoredHistory++;
      }

      const achList = Array.isArray(data.achievements) ? data.achievements : [];
      for (const a of achList) {
        const aid = a?.achievementId || a?.id;
        if (!aid || ((a.progress || 0) <= 0 && !a.unlockedAt)) continue;
        const rec = {
          achievementId: aid,
          progress: Number(a.progress || 0),
          unlockedAt: a.unlockedAt || null,
          version: Number(a.version || 1),
        };
        await db.putUserRecord('achievements', userId, aid, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'achievement',
          entityId: aid,
          operation: 'upsert',
          payload: rec,
        });
      }

      // 4. Settings (supports both array of {key, value, version} and key-value object)
      const existingSettings = await db.getUserRecords('settings', userId);
      const existingSettingsMap = new Map(existingSettings.map((s) => [s.key, s]));
      const rawSettings = Array.isArray(data.settings)
        ? data.settings
        : (data.settings && typeof data.settings === 'object'
          ? Object.entries(data.settings).map(([key, value]) => ({ key, value }))
          : []);
      for (const s of rawSettings) {
        if (!s || !s.key) continue;
        const prev = existingSettingsMap.get(s.key);
        const baseVer = prev?.version ?? null;
        const rec = {
          key: String(s.key),
          value: s.value,
          version: Number(prev?.version || s.version || 1),
          clientUpdatedAt: Date.now(),
        };
        await db.putUserRecord('settings', userId, rec.key, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'user_setting',
          entityId: rec.key,
          operation: 'upsert',
          baseVersion: baseVer,
          payload: rec,
        });
      }

      await hydrateFromLocalDb();
      await reconcileAchievementsFromLocalDb({ pushIfChanged: false });
      render();
      const skippedNote = skippedNewerProgress > 0
        ? `، ${formatFaNumber(skippedNewerProgress)} رکورد قدیمی‌تر نادیده گرفته شد`
        : '';
      showToast(
        `پشتیبان بازیابی شد (${formatFaNumber(restoredPersonal)} واژه شخصی، ${formatFaNumber(restoredLearning)} وضعیت یادگیری، ${formatFaNumber(restoredUserCardStates)} کارت v5، ${formatFaNumber(restoredHistory)} تاریخچه، ${formatFaNumber(restoredFocus)} واژه مهم و ${formatFaNumber(restoredRelations)} ارتباط${skippedNote}). در حال همگام‌سازی...`,
        'success'
      );
      actions.syncNow();
    } catch (e) {
      showToast(e?.message || 'خطا در خواندن فایل پشتیبان JSON', 'error');
    }
  },

  exportVocabularyCsv: () => {
    const csvContent = buildVocabularyCsvContent({
      concepts: state.allConcepts,
      categories: state.categories,
      learningMap: state.learningMap,
      difficultyMap: state.difficultyMap,
      focusMap: state.focusMap,
    });
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `yadin-vocabulary-${dateTag}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('فایل اکسل (CSV) کلمات با موفقیت آماده و دانلود شد.', 'success');
  },
  };
}
