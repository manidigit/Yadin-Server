/**
 * Review settings, cutover resolution, labels, and generic prompt/answer extraction.
 * Extracted from reviewEngine.js for single-responsibility modularity.
 */

import { pilotStage } from '../domain/priorityPilot.js';
import { buildReverseFaPromptPool } from '../domain/bilingualReview.js';
import { resolveDirectionPair } from '../domain/languageProfile.js';

export const GRAMMAR_ROLE_LABELS = {
  VERB: 'فعل',
  NOUN: 'اسم',
  ADJECTIVE: 'صفت',
  ADVERB: 'قید',
  EXPRESSION: 'عبارت / اصطلاح',
  OTHER: 'سایر',
};

export const RELATION_TYPE_LABELS = {
  SYNONYM: 'مترادف',
  ANTONYM: 'متضاد',
  USED_IN: 'به‌کاررفته در',
  INFLECTED_FORM: 'شکل صرف‌شده',
  CONTRAST: 'متمایز با',
  EXAMPLE_OF: 'نمونه‌ای از',
  RELATED_TO: 'مرتبط با',
  DERIVED_FROM: 'مشتق از',
  NEGATIVE_FORM: 'شکل منفی',
};

export const BIDIRECTIONAL_RELATION_TYPES = new Set([
  'SYNONYM',
  'ANTONYM',
  'CONTRAST',
  'RELATED_TO',
]);

export const DEFAULT_SETTINGS = {
  // Core scheduling & review settings (synchronized bidirectionally with Android SettingsRepository)
  reviewAlgorithm: 'FSRS',
  desiredRetention: 0.90,
  fsrsDesiredRetention: 0.90,
  dailyGoal: 20,
  defaultSessionLimit: 20,
  defaultDirection: 'NORMAL',
  appLanguageDirection: 'NORMAL',
  defaultMode: 'FLASHCARD',
  defaultReviewMode: 'FLASHCARD',
  defaultQuizLevel: 'BEGINNER',
  difficultyThreshold: 2,
  // Appearance & UI settings (Android parity)
  themeId: 'gemini',
  isDark: true,
  themeMode: 'DARK',
  uiLanguage: 'fa',
  // Audio & Review UX settings (Android parity)
  showCategoryInReview: false,
  ttsEnabled: true,
  ttsAutoPlay: true,
  ttsSpeechRate: 1.0,
  quizAutoAdvanceSeconds: 5,
  // Unified v2 cutover settings (canonical userCardStates single-write & bilingual mode)
  v5BilingualReviewMode: 'bilingual',
  v5LazyCardStateReads: true,
  v5LegacyDualWrite: false,
  v5NToOneRule: 'conservative',
  v5MonitoringWindowDays: 30,
};

export function resolveReviewCutoverMode(settings) {
  const raw = String(settings?.v5BilingualReviewMode || 'bilingual').trim().toLowerCase();
  if (raw === 'legacy' || raw === 'shadow' || raw === 'bilingual') return raw;
  return 'bilingual';
}

export function resolveEffectiveV5CutoverMode(settings, serverCutover = null) {
  const hasExplicitLocal = settings?.v5BilingualReviewMode !== undefined && settings?.v5BilingualReviewMode !== null && String(settings.v5BilingualReviewMode).trim() !== '';
  if (hasExplicitLocal) {
    return resolveReviewCutoverMode(settings);
  }
  const serverRaw = String(serverCutover?.reviewMode || '').trim().toLowerCase();
  if (serverRaw === 'legacy' || serverRaw === 'shadow' || serverRaw === 'bilingual') return serverRaw;
  return 'bilingual';
}

/**
 * Shared prompt-pool selector across Dashboard stats, Review Setup counts, Library view,
 * and Review Session builder so REVERSE deduplicated Persian counts stay strictly consistent.
 */
export function resolveActivePromptPool({
  concepts = [],
  direction = 'NORMAL',
  settings = null,
  v5CutoverMode = null,
  serverCutover = null,
  bilingualCatalog = null,
  currentUserId = null,
} = {}) {
  const activeDir = String(direction || settings?.defaultDirection || settings?.appLanguageDirection || 'NORMAL').toUpperCase() === 'REVERSE'
    ? 'REVERSE'
    : 'NORMAL';
  const effectiveMode = v5CutoverMode
    ? resolveReviewCutoverMode({ v5BilingualReviewMode: v5CutoverMode })
    : resolveEffectiveV5CutoverMode(settings || {}, serverCutover);
  if (activeDir === 'REVERSE' && effectiveMode === 'bilingual') {
    if (!bilingualCatalog?.faById?.size) {
      return {
        pool: [],
        isReverseFaPool: true,
        catalogPreparing: true,
        effectiveMode,
        activeDir,
      };
    }
    return {
      pool: buildReverseFaPromptPool(bilingualCatalog, { currentUserId }),
      isReverseFaPool: true,
      catalogPreparing: false,
      effectiveMode,
      activeDir,
    };
  }
  return {
    pool: Array.isArray(concepts) ? concepts : [],
    isReverseFaPool: false,
    catalogPreparing: false,
    effectiveMode,
    activeDir,
  };
}

function parseBoolSetting(val, fallback) {
  if (typeof val === 'boolean') return val;
  if (val === 'true' || val === '1' || val === 1) return true;
  if (val === 'false' || val === '0' || val === 0) return false;
  return fallback;
}

const CONCEPT_TEXTS_CACHE = new WeakMap();

/**
 * Extracts ordered Spanish and Persian content lists from a concept object.
 */
export function extractConceptTexts(concept) {
  const contents = Array.isArray(concept?.contents) ? concept.contents : [];
  if (concept && typeof concept === 'object') {
    const cached = CONCEPT_TEXTS_CACHE.get(concept);
    if (cached && cached.contentsRef === contents && cached.contentsLen === contents.length) {
      return cached.result;
    }
  }

  const esRows = contents
    .filter((c) => c.languageCode === 'es')
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0));
  const faRows = contents
    .filter((c) => c.languageCode === 'fa')
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0));

  const primaryEs = esRows[0]?.text || contents[0]?.text || '';
  const primaryFa = faRows[0]?.text || '';
  const allFaTexts = faRows.map((r) => r.text).filter(Boolean);
  const allEsTexts = esRows.map((r) => r.text).filter(Boolean);

  const result = {
    esRows,
    faRows,
    primaryEs,
    primaryFa,
    allFaTexts,
    allEsTexts,
    combinedFa: allFaTexts.join('، '),
  };
  if (concept && typeof concept === 'object') {
    CONCEPT_TEXTS_CACHE.set(concept, {
      contentsRef: contents,
      contentsLen: contents.length,
      result,
    });
  }
  return result;
}

export function getPromptAndAnswer(concept, direction) {
  const texts = extractConceptTexts(concept);
  if (direction === 'REVERSE') {
    return {
      prompt: texts.primaryFa || texts.primaryEs,
      promptDir: 'rtl',
      answer: texts.primaryEs,
      answerDir: 'ltr',
      answerList: texts.esRows,
      promptList: texts.faRows,
      spanishText: texts.primaryEs,
    };
  }
  return {
    prompt: texts.primaryEs,
    promptDir: 'ltr',
    answer: texts.primaryFa,
    answerDir: 'rtl',
    answerList: texts.faRows,
    promptList: texts.esRows,
    spanishText: texts.primaryEs,
  };
}

export function mergeSettings(dbRows) {
  const raw = {};
  for (const row of dbRows || []) {
    if (row && row.key && row.value !== undefined && row.value !== null) {
      raw[row.key] = row.value;
    }
  }

  const merged = { ...DEFAULT_SETTINGS, ...raw };

  // Synchronize Android <-> Web alias keys seamlessly
  const dir = String(raw.appLanguageDirection || raw.defaultDirection || DEFAULT_SETTINGS.defaultDirection).toUpperCase();
  merged.defaultDirection = dir === 'REVERSE' ? 'REVERSE' : 'NORMAL';
  merged.appLanguageDirection = merged.defaultDirection;

  const mode = String(raw.defaultReviewMode || raw.defaultMode || DEFAULT_SETTINGS.defaultMode).toUpperCase();
  merged.defaultMode = mode === 'QUIZ' ? 'QUIZ' : 'FLASHCARD';
  merged.defaultReviewMode = merged.defaultMode;

  const ret = Number(raw.fsrsDesiredRetention ?? raw.desiredRetention ?? DEFAULT_SETTINGS.desiredRetention);
  const validRet = Number.isFinite(ret) && ret >= 0.75 && ret <= 0.97 ? ret : DEFAULT_SETTINGS.desiredRetention;
  merged.desiredRetention = validRet;
  merged.fsrsDesiredRetention = validRet;

  const algo = String(raw.reviewAlgorithm || DEFAULT_SETTINGS.reviewAlgorithm).toUpperCase();
  merged.reviewAlgorithm = ['FSRS', 'SM2', 'YADIN'].includes(algo) ? algo : 'FSRS';

  const qLevel = String(raw.defaultQuizLevel || DEFAULT_SETTINGS.defaultQuizLevel).toUpperCase();
  merged.defaultQuizLevel = ['BEGINNER', 'NORMAL', 'PROFESSIONAL'].includes(qLevel) ? qLevel : DEFAULT_SETTINGS.defaultQuizLevel;

  const threshold = Number(raw.difficultyThreshold ?? DEFAULT_SETTINGS.difficultyThreshold);
  merged.difficultyThreshold = Number.isFinite(threshold) ? Math.max(1, Math.min(5, Math.round(threshold))) : DEFAULT_SETTINGS.difficultyThreshold;

  const goal = Number(raw.dailyGoal ?? DEFAULT_SETTINGS.dailyGoal);
  merged.dailyGoal = Number.isFinite(goal) ? Math.max(5, Math.min(500, Math.round(goal))) : DEFAULT_SETTINGS.dailyGoal;

  const sessionLimit = Number(raw.defaultSessionLimit ?? DEFAULT_SETTINGS.defaultSessionLimit);
  merged.defaultSessionLimit = Number.isFinite(sessionLimit)
    ? Math.max(1, Math.min(100, Math.round(sessionLimit)))
    : DEFAULT_SETTINGS.defaultSessionLimit;

  merged.themeId = String(raw.themeId || DEFAULT_SETTINGS.themeId).toLowerCase();
  if (raw.isDark !== undefined) {
    merged.isDark = parseBoolSetting(raw.isDark, DEFAULT_SETTINGS.isDark);
    merged.themeMode = merged.isDark ? 'DARK' : 'LIGHT';
  } else if (raw.themeMode) {
    const tm = String(raw.themeMode).toUpperCase();
    merged.themeMode = tm;
    merged.isDark = tm === 'DARK';
  }

  merged.showCategoryInReview = parseBoolSetting(raw.showCategoryInReview, DEFAULT_SETTINGS.showCategoryInReview);
  merged.ttsEnabled = parseBoolSetting(raw.ttsEnabled, DEFAULT_SETTINGS.ttsEnabled);
  merged.ttsAutoPlay = parseBoolSetting(raw.ttsAutoPlay, DEFAULT_SETTINGS.ttsAutoPlay);

  const rate = Number(raw.ttsSpeechRate ?? DEFAULT_SETTINGS.ttsSpeechRate);
  merged.ttsSpeechRate = Number.isFinite(rate) && rate >= 0.5 && rate <= 2.0 ? rate : DEFAULT_SETTINGS.ttsSpeechRate;

  const autoAdv = Number(raw.quizAutoAdvanceSeconds ?? DEFAULT_SETTINGS.quizAutoAdvanceSeconds);
  merged.quizAutoAdvanceSeconds = Number.isFinite(autoAdv) && autoAdv >= 0 && autoAdv <= 10 ? Math.round(autoAdv) : DEFAULT_SETTINGS.quizAutoAdvanceSeconds;

  merged.v5BilingualReviewMode = resolveReviewCutoverMode(raw);
  merged.v5LazyCardStateReads = parseBoolSetting(raw.v5LazyCardStateReads, DEFAULT_SETTINGS.v5LazyCardStateReads);
  merged.v5LegacyDualWrite = raw.v5LegacyDualWrite === undefined
    ? DEFAULT_SETTINGS.v5LegacyDualWrite
    : parseBoolSetting(raw.v5LegacyDualWrite, false);
  merged.v5NToOneRule = String(raw.v5NToOneRule || DEFAULT_SETTINGS.v5NToOneRule).trim().toLowerCase() || 'conservative';
  const monDays = Number(raw.v5MonitoringWindowDays ?? DEFAULT_SETTINGS.v5MonitoringWindowDays);
  merged.v5MonitoringWindowDays = Number.isFinite(monDays)
    ? Math.max(14, Math.min(365, Math.round(monDays)))
    : DEFAULT_SETTINGS.v5MonitoringWindowDays;

  return merged;
}

export function formatLocalDayOffset(offsetDays) {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function resolveEffectiveAlgorithm(sessionOrReviewType, settings) {
  const rt = String(
    typeof sessionOrReviewType === 'string'
      ? sessionOrReviewType
      : (sessionOrReviewType?.reviewType || '')
  ).toUpperCase();
  if (rt === 'FSRS') return 'FSRS';
  if (rt === 'SM2') return 'SM2';
  if (rt === 'YADIN' || rt === 'LEITNER' || ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED', 'RANDOM'].includes(rt)) {
    return 'YADIN';
  }
  const fallback = String(settings?.reviewAlgorithm || 'FSRS').toUpperCase();
  return ['FSRS', 'SM2', 'YADIN'].includes(fallback) ? fallback : 'FSRS';
}
