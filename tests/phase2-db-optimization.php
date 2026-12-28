<?php
declare(strict_types=1);

/**
 * Automated Phase-2 Database Optimization checks (PHP 8.3 + SQLite/PDO).
 * Covers:
 *  1. reconciliation_status column fix in SyncService::getCutoverStatus().
 *  2. Soft-delete propagation & resurrection protection in Dual-Write.
 *  3. AdminDirectory::compareLearningSummary() and direction-isolated user_card_state reads.
 *  4. Zero-false-positive cursorExpired signaling in SyncService::pull().
 *  5. DatabaseMaintenanceService dry-run and batched cleanup preserving active sessions.
 *  6. DatabaseOptimizationDiagnosticsService Phase-2 fields & read-only contract.
 *  7. LegacyIngressTranslator strictly inactive + safe merge rules.
 */

require_once dirname(__DIR__) . '/bootstrap/app.php';

use Yadin\Security\AuditLogger;
use Yadin\Services\DatabaseMaintenanceService;
use Yadin\Services\DatabaseOptimizationDiagnosticsService;
use Yadin\Services\LegacyIngressTranslator;
use Yadin\Services\PersonalVocabularyService;
use Yadin\Services\SubscriptionEvaluator;
use Yadin\Services\SyncService;
use Yadin\Services\TokenService;
use Yadin\Services\UserService;
use Yadin\Services\VocabularyQueryService;

function p2_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        throw new RuntimeException('FAIL: ' . $msg);
    }
}

// ---------------------------------------------------------------------------
// 1. LegacyIngressTranslator (pure, strictly inactive)
// ---------------------------------------------------------------------------
p2_assert(LegacyIngressTranslator::ACTIVATED === false, 'LegacyIngressTranslator must remain inactive');

$translatedLearning = LegacyIngressTranslator::translate(
    'learning_state',
    'ls-1',
    'upsert',
    [
        'conceptId' => 'es-1',
        'direction' => 'NORMAL',
        'stage' => 'WEEKLY',
        'lastReviewedDay' => '2026-12-28',
        'nextReviewDay' => '2027-01-04',
        'sm2Repetitions' => 3,
        'sm2EasinessFactor' => 2.6,
        'sm2IntervalDays' => 7,
        'clientUpdatedAt' => 1000,
    ],
    'es'
);
p2_assert($translatedLearning !== null && $translatedLearning['entityType'] === 'user_card_state', 'translate learning_state');
p2_assert($translatedLearning['isUntouched'] === false, 'practiced learning_state not untouched');

$inserted = LegacyIngressTranslator::mergeIntoCardState(null, $translatedLearning);
p2_assert($inserted['action'] === 'insert' && $inserted['state']['stage'] === 'WEEKLY', 'lazy insert practiced');

$untouchedLearning = LegacyIngressTranslator::translate(
    'learning_state',
    'ls-2',
    'upsert',
    ['conceptId' => 'es-1', 'direction' => 'NORMAL', 'stage' => 'DAILY', 'clientUpdatedAt' => 2000],
    'es'
);
p2_assert(LegacyIngressTranslator::mergeIntoCardState(null, $untouchedLearning)['action'] === 'skip', 'lazy skip untouched');
p2_assert(
    LegacyIngressTranslator::mergeIntoCardState($inserted['state'], $untouchedLearning)['reason'] === 'BLOCK_UNTOUCHED_DOWNGRADE',
    'block untouched downgrade'
);

$vhState = array_merge($inserted['state'], ['difficulty' => 'VERY_HARD', 'hasReachedVeryHard' => true, 'totalReviews' => 12, 'totalCorrect' => 9]);
$staleEasy = LegacyIngressTranslator::translate(
    'difficulty_state',
    'ds-1',
    'upsert',
    ['conceptId' => 'es-1', 'direction' => 'NORMAL', 'currentDifficulty' => 'EASY', 'hasReachedVeryHard' => false, 'clientUpdatedAt' => 500],
    'es'
);
$mergedVh = LegacyIngressTranslator::mergeIntoCardState($vhState, $staleEasy);
p2_assert($mergedVh['action'] === 'skip' && $mergedVh['state']['hasReachedVeryHard'] === true, 'monotonic very hard on stale patch');
p2_assert($mergedVh['state']['totalReviews'] === 12 && $mergedVh['state']['totalCorrect'] === 9, 'preserve additive counters');

$deletedState = array_merge($vhState, ['deletedAt' => '2026-12-28 00:00:00', 'clientUpdatedAt' => 1500]);
$staleUpsert = LegacyIngressTranslator::translate(
    'learning_state',
    'ls-1',
    'upsert',
    ['conceptId' => 'es-1', 'direction' => 'NORMAL', 'stage' => 'MONTHLY', 'lastReviewedDay' => '2026-12-27', 'clientUpdatedAt' => 1200],
    'es'
);
p2_assert(
    LegacyIngressTranslator::mergeIntoCardState($deletedState, $staleUpsert)['reason'] === 'BLOCK_RESURRECTION',
    'block resurrection of deleted state'
);

$translatedReverse = LegacyIngressTranslator::translate(
    'learning_state',
    'ls-rev-1',
    'upsert',
    [
        'conceptId' => 'es-1',
        'direction' => 'REVERSE',
        'stage' => 'WEEKLY',
        'lastReviewedDay' => '2026-12-28',
        'clientUpdatedAt' => 1000,
    ],
    'es'
);
p2_assert(
    $translatedReverse !== null
        && $translatedReverse['patch']['promptLanguage'] === 'fa'
        && $translatedReverse['patch']['targetLanguage'] === 'es',
    'REVERSE on Spanish concept produces distinct fa->es language pair'
);

// ---------------------------------------------------------------------------
// 2. Database fixtures for SyncService, AdminDirectory, Maintenance, Diagnostics
// ---------------------------------------------------------------------------
$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->exec("
CREATE TABLE users (id INTEGER PRIMARY KEY, public_id TEXT, username TEXT UNIQUE, email TEXT UNIQUE, display_name TEXT, role TEXT, status TEXT, time_zone TEXT, admin_profile_version INTEGER DEFAULT 1, created_at TEXT, updated_at TEXT);
CREATE TABLE admin_user_profiles (user_id INTEGER PRIMARY KEY, first_name TEXT, last_name TEXT, phone_e164 TEXT, birth_date TEXT, country_code TEXT, private_note TEXT, created_at TEXT, updated_at TEXT);
INSERT INTO users VALUES (1, '00000000-0000-4000-8000-000000000001', 'u1', 'u1@test.local', 'User 1', 'member', 'active', 'UTC', 1, datetime('now'), datetime('now'));
CREATE TABLE devices (id INTEGER PRIMARY KEY, user_id INTEGER, device_name TEXT, platform TEXT, last_seen_at TEXT, last_sync_at TEXT, revoked_at TEXT);
INSERT INTO devices VALUES (1, 1, 'Phone', 'android', datetime('now'), datetime('now'), NULL);
CREATE TABLE access_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, device_id INTEGER, expires_at TEXT, revoked_at TEXT, created_at TEXT);
CREATE TABLE refresh_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, device_id INTEGER, expires_at TEXT, revoked_at TEXT, created_at TEXT);
CREATE TABLE rate_limits (bucket_key TEXT PRIMARY KEY, window_started_at TEXT, blocked_until TEXT);
CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_user_id INTEGER, device_id INTEGER, event_type TEXT, target_type TEXT, target_id TEXT, ip_address TEXT, details_json TEXT, created_at TEXT);
CREATE TABLE concepts (id INTEGER PRIMARY KEY, public_id TEXT UNIQUE, language_code TEXT, full_text TEXT, active INTEGER DEFAULT 1, deleted_at TEXT, owner_user_id INTEGER, status TEXT DEFAULT 'published');
INSERT INTO concepts VALUES (1, '10000000-0000-4000-8000-000000000001', 'es', 'hola', 1, NULL, NULL, 'published');
INSERT INTO concepts VALUES (2, '10000000-0000-4000-8000-000000000002', 'fa', 'سلام', 1, NULL, NULL, 'published');
CREATE TABLE contents (id INTEGER PRIMARY KEY, concept_id INTEGER, language_code TEXT, content_type TEXT, content_text TEXT, note TEXT);
INSERT INTO contents VALUES (1, 1, 'es', 'term', 'hola', NULL), (2, 1, 'fa', 'translation', 'سلام', NULL);
CREATE TABLE translations (id INTEGER PRIMARY KEY, es_id INTEGER, fa_id INTEGER, es_public_id TEXT, fa_public_id TEXT, deleted_at TEXT);
INSERT INTO translations VALUES (1, 1, 2, '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', NULL);
CREATE TABLE concept_relations (id INTEGER PRIMARY KEY, source_concept_id INTEGER, target_concept_id INTEGER, source_concept_public_id TEXT, target_concept_public_id TEXT);
CREATE TABLE user_achievements (user_id INTEGER, unlocked_at TEXT);
CREATE TABLE user_daily_stats (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, stat_day TEXT, reviewed INTEGER, correct INTEGER);
CREATE TABLE user_review_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, attempt_id TEXT, created_at TEXT);
CREATE TABLE user_review_history (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, review_attempt_id TEXT, is_correct INTEGER, options_json TEXT, reviewed_day TEXT, reviewed_at INTEGER, created_at TEXT);
CREATE TABLE user_review_sessions (id INTEGER PRIMARY KEY, status TEXT);
CREATE TABLE user_review_session_items (id INTEGER PRIMARY KEY, session_id INTEGER);
CREATE TABLE sync_operations (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, device_id INTEGER, operation_id TEXT, entity_type TEXT, entity_id TEXT, operation TEXT, status TEXT, result_json TEXT, created_at TEXT);
CREATE TABLE sync_change_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, entity_type TEXT, entity_id TEXT, operation TEXT, payload_json TEXT, version INTEGER, created_at TEXT);
CREATE TABLE vocabulary_changes (id INTEGER PRIMARY KEY AUTOINCREMENT, payload_json TEXT, created_at TEXT);
CREATE TABLE vocabulary_revisions (revision_number INTEGER PRIMARY KEY, seed_version TEXT);
INSERT INTO vocabulary_revisions VALUES (149, 'g23_apply');
CREATE TABLE g23_restore (id INTEGER PRIMARY KEY, before_rows TEXT);
INSERT INTO g23_restore VALUES (1, '{}');
CREATE TABLE user_learning_states (
    id INTEGER PRIMARY KEY AUTOINCREMENT, public_id TEXT UNIQUE, user_id INTEGER, concept_id INTEGER, concept_public_id TEXT,
    direction TEXT, stage TEXT, next_review_day TEXT, last_reviewed_day TEXT,
    sm2_repetitions INTEGER DEFAULT 0, sm2_easiness_factor REAL DEFAULT 2.5, sm2_interval_days INTEGER DEFAULT 0,
    fsrs_stability REAL DEFAULT 0.0, fsrs_difficulty REAL DEFAULT 5.0, fsrs_reps INTEGER DEFAULT 0, fsrs_lapses INTEGER DEFAULT 0, fsrs_state INTEGER DEFAULT 0,
    version INTEGER DEFAULT 1, client_created_at INTEGER DEFAULT 0, client_updated_at INTEGER DEFAULT 0,
    deleted_at TEXT, created_at TEXT, updated_at TEXT
);
CREATE TABLE user_difficulty_states (
    id INTEGER PRIMARY KEY AUTOINCREMENT, public_id TEXT UNIQUE, user_id INTEGER, concept_id INTEGER, concept_public_id TEXT,
    direction TEXT, current_difficulty TEXT, consecutive_correct INTEGER DEFAULT 0, consecutive_wrong INTEGER DEFAULT 0,
    has_reached_very_hard INTEGER DEFAULT 0, version INTEGER DEFAULT 1, client_updated_at INTEGER DEFAULT 0,
    deleted_at TEXT, created_at TEXT, updated_at TEXT
);
CREATE TABLE user_card_state (
    id INTEGER PRIMARY KEY AUTOINCREMENT, public_id TEXT UNIQUE, user_id INTEGER, concept_id INTEGER, concept_public_id TEXT,
    direction TEXT, target_language TEXT, prompt_entry_id INTEGER, prompt_language TEXT,
    stage TEXT DEFAULT 'DAILY', next_review_day TEXT, last_reviewed_day TEXT,
    sm2_repetitions INTEGER DEFAULT 0, sm2_easiness_factor REAL DEFAULT 2.5, sm2_interval_days INTEGER DEFAULT 0,
    fsrs_stability REAL DEFAULT 0.0, fsrs_difficulty REAL DEFAULT 5.0, fsrs_reps INTEGER DEFAULT 0, fsrs_lapses INTEGER DEFAULT 0, fsrs_state INTEGER DEFAULT 0,
    difficulty TEXT DEFAULT 'EASY', difficulty_consecutive_correct INTEGER DEFAULT 0, difficulty_consecutive_wrong INTEGER DEFAULT 0,
    has_reached_very_hard INTEGER DEFAULT 0, total_reviews INTEGER DEFAULT 0, total_correct INTEGER DEFAULT 0, lapses INTEGER DEFAULT 0,
    last_attempt_at INTEGER DEFAULT 0, last_device_id INTEGER DEFAULT 0, rev INTEGER DEFAULT 1, client_updated_at INTEGER DEFAULT 0,
    deleted_at TEXT, created_at TEXT, updated_at TEXT,
    UNIQUE(user_id, concept_id, direction),
    UNIQUE(user_id, prompt_entry_id, target_language)
);
CREATE TABLE user_card_state_reconciliation (id INTEGER PRIMARY KEY AUTOINCREMENT, reconciliation_status TEXT NOT NULL);
INSERT INTO user_card_state_reconciliation (reconciliation_status) VALUES ('MAPPED_EXACT'), ('MAPPED_EXACT'), ('CONFIRMATION_REVIEW');
");

$vocabQuery = new VocabularyQueryService($db);
$personal = new PersonalVocabularyService($db, $vocabQuery);
$sync = new SyncService($db, $personal);

// 2a. Verify reconciliation_status fix
$cutover = $sync->getCutoverStatus();
p2_assert(is_array($cutover['reconciliationSummary']), 'reconciliationSummary must not be null');
p2_assert(($cutover['reconciliationSummary']['MAPPED_EXACT'] ?? 0) === 2, 'MAPPED_EXACT count');
p2_assert(($cutover['reconciliationSummary']['total'] ?? 0) === 3, 'reconciliation total count');

// 2b. Verify soft-delete propagation & resurrection protection
$lsPub = '20000000-0000-4000-8000-000000000001';
$conceptPub = '10000000-0000-4000-8000-000000000001';
$sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000001',
    'entityType' => 'learning_state',
    'entityId' => $lsPub,
    'operation' => 'upsert',
    'payload' => [
        'conceptId' => $conceptPub, 'direction' => 'NORMAL', 'stage' => 'LEARNED',
        'lastReviewedDay' => '2026-12-28', 'sm2Repetitions' => 5, 'clientUpdatedAt' => 5000,
    ],
]]);
p2_assert((int) $db->query('SELECT COUNT(*) FROM user_card_state WHERE deleted_at IS NULL')->fetchColumn() === 1, 'UCS created');

$sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000002',
    'entityType' => 'learning_state',
    'entityId' => $lsPub,
    'operation' => 'delete',
    'payload' => ['conceptId' => $conceptPub, 'direction' => 'NORMAL'],
]]);
$deletedAt = $db->query('SELECT deleted_at FROM user_card_state WHERE user_id = 1 AND concept_id = 1')->fetchColumn();
p2_assert($deletedAt !== false && $deletedAt !== null, 'soft delete propagated to user_card_state');

// Stale upsert must NOT resurrect
$resStale = $sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000003',
    'entityType' => 'learning_state',
    'entityId' => $lsPub,
    'operation' => 'upsert',
    'payload' => [
        'conceptId' => $conceptPub, 'direction' => 'NORMAL', 'stage' => 'DAILY',
        'clientUpdatedAt' => 4000,
    ],
]]);
p2_assert($resStale['results'][0]['status'] === 'conflict', 'stale upsert conflicts on deleted row');
$stillDeleted = $db->query('SELECT deleted_at FROM user_card_state WHERE user_id = 1 AND concept_id = 1')->fetchColumn();
p2_assert($stillDeleted !== null && $stillDeleted !== false, 'deleted row not resurrected');

// 2b-ii. Verify difficulty_state soft-delete propagation & resurrection guard
$dsPub = '20000000-0000-4000-8000-000000000002';
$sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000004',
    'entityType' => 'difficulty_state',
    'entityId' => $dsPub,
    'operation' => 'upsert',
    'payload' => [
        'conceptId' => $conceptPub, 'direction' => 'NORMAL',
        'currentDifficulty' => 'VERY_HARD', 'hasReachedVeryHard' => true,
        'clientUpdatedAt' => 6000,
    ],
]]);
$sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000005',
    'entityType' => 'difficulty_state',
    'entityId' => $dsPub,
    'operation' => 'delete',
    'payload' => ['conceptId' => $conceptPub, 'direction' => 'NORMAL'],
]]);
$dsDelAt = $db->query('SELECT deleted_at FROM user_difficulty_states WHERE user_id = 1 AND concept_id = 1')->fetchColumn();
$ucsDelAt = $db->query('SELECT deleted_at FROM user_card_state WHERE user_id = 1 AND concept_id = 1')->fetchColumn();
p2_assert($dsDelAt !== false && $dsDelAt !== null, 'difficulty_state soft deleted');
p2_assert($ucsDelAt !== false && $ucsDelAt !== null, 'difficulty_state delete reflected on user_card_state');
$resDsStale = $sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000006',
    'entityType' => 'difficulty_state',
    'entityId' => $dsPub,
    'operation' => 'upsert',
    'payload' => [
        'conceptId' => $conceptPub, 'direction' => 'NORMAL',
        'currentDifficulty' => 'EASY', 'hasReachedVeryHard' => false,
        'clientUpdatedAt' => 5500,
    ],
]]);
p2_assert($resDsStale['results'][0]['status'] === 'conflict', 'stale difficulty_state upsert conflicts on deleted row');
$ucsStillDel = $db->query('SELECT deleted_at, has_reached_very_hard FROM user_card_state WHERE user_id = 1 AND concept_id = 1')->fetch(PDO::FETCH_ASSOC);
p2_assert($ucsStillDel['deleted_at'] !== null && (int) $ucsStillDel['has_reached_very_hard'] === 1, 'deleted difficulty_state not resurrected and monotonic very_hard kept');

// 2c. AdminDirectory compareLearningSummary (both directions isolated)
$audit = new AuditLogger($db);
$eval = new SubscriptionEvaluator($db);
$users = new UserService($db, new TokenService($db, $audit), $audit, $eval);
$db->exec("UPDATE user_learning_states SET deleted_at = NULL WHERE user_id = 1 AND concept_id = 1");
$db->exec("UPDATE user_difficulty_states SET deleted_at = NULL WHERE user_id = 1 AND concept_id = 1");
$db->exec("UPDATE user_card_state SET deleted_at = NULL WHERE user_id = 1 AND concept_id = 1");
$cmpNormal = $users->compareLearningSummary('1', 'NORMAL');
$cmpReverse = $users->compareLearningSummary('1', 'REVERSE');
p2_assert($cmpNormal['matches'] === true && $cmpNormal['legacy']['learnedCount'] === 1 && $cmpNormal['userCardState']['learnedCount'] === 1, 'NORMAL matches');
p2_assert($cmpReverse['matches'] === true && $cmpReverse['legacy']['learnedCount'] === 0 && $cmpReverse['userCardState']['learnedCount'] === 0, 'REVERSE isolated');

// 2c-ii. Concurrent Web (device 2) + Android (device 1) sync & legacy Android client compatibility
$db->exec("INSERT INTO devices VALUES (2, 1, 'Web Browser', 'web', datetime('now'), datetime('now'), NULL)");
$androidRevPush = $sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000010',
    'entityType' => 'learning_state',
    'entityId' => '20000000-0000-4000-8000-000000000010',
    'operation' => 'upsert',
    'payload' => [
        // Legacy Android omits optional clientUpdatedAt and never sends user_card_state
        'conceptId' => $conceptPub, 'direction' => 'REVERSE', 'stage' => 'WEEKLY',
        'lastReviewedDay' => '2026-12-28', 'sm2Repetitions' => 2,
    ],
]]);
p2_assert($androidRevPush['results'][0]['status'] === 'applied', 'legacy Android REVERSE push applied');
$curNormVer = (int) $db->query("SELECT version FROM user_learning_states WHERE user_id = 1 AND concept_id = 1 AND direction = 'NORMAL'")->fetchColumn();
$webStaleNormal = $sync->push(1, 2, [[
    'operationId' => '30000000-0000-4000-8000-000000000011',
    'entityType' => 'learning_state',
    'entityId' => $lsPub,
    'operation' => 'upsert',
    'baseVersion' => max(0, $curNormVer - 1),
    'payload' => [
        'conceptId' => $conceptPub, 'direction' => 'NORMAL', 'stage' => 'DAILY',
        'lastReviewedDay' => '2026-12-27', 'sm2Repetitions' => 1, 'clientUpdatedAt' => 4500,
    ],
]]);
p2_assert($webStaleNormal['results'][0]['status'] === 'conflict', 'concurrent stale web write triggers conflict');
// Verify independent REVERSE state reached both legacy and user_card_state tables without overwriting NORMAL
$normalAfterRev = $db->query("SELECT stage, sm2_repetitions, prompt_language, target_language, deleted_at FROM user_card_state WHERE user_id = 1 AND concept_id = 1 AND direction = 'NORMAL'")->fetch(PDO::FETCH_ASSOC);
$reverseAfterRev = $db->query("SELECT stage, sm2_repetitions, prompt_language, target_language, deleted_at FROM user_card_state WHERE user_id = 1 AND concept_id = 1 AND direction = 'REVERSE'")->fetch(PDO::FETCH_ASSOC);
p2_assert(
    $normalAfterRev !== false && $normalAfterRev['stage'] === 'LEARNED' && (int) $normalAfterRev['sm2_repetitions'] === 5 && $normalAfterRev['target_language'] === 'fa',
    'NORMAL row preserved intact after REVERSE push'
);
p2_assert(
    $reverseAfterRev !== false && $reverseAfterRev['stage'] === 'WEEKLY' && (int) $reverseAfterRev['sm2_repetitions'] === 2 && $reverseAfterRev['prompt_language'] === 'fa' && $reverseAfterRev['target_language'] === 'es',
    'REVERSE row stored independently with fa->es pair'
);
$cmpReverseAfter = $users->compareLearningSummary('1', 'REVERSE');
p2_assert($cmpReverseAfter['matches'] === true && $cmpReverseAfter['userCardState']['practicedCount'] === 1, 'REVERSE tracked independently after Android push');

// Soft-deleting REVERSE must NOT touch NORMAL, and legacy retry (clientUpdatedAt=0) must NOT resurrect REVERSE
$sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000012',
    'entityType' => 'learning_state',
    'entityId' => '20000000-0000-4000-8000-000000000010',
    'operation' => 'delete',
    'payload' => ['conceptId' => $conceptPub, 'direction' => 'REVERSE'],
]]);
$normDelAfterRevDel = $db->query("SELECT deleted_at FROM user_card_state WHERE user_id = 1 AND concept_id = 1 AND direction = 'NORMAL'")->fetchColumn();
$revDelAfterRevDel = $db->query("SELECT deleted_at FROM user_card_state WHERE user_id = 1 AND concept_id = 1 AND direction = 'REVERSE'")->fetchColumn();
p2_assert($normDelAfterRevDel === null, 'deleting REVERSE must not soft-delete NORMAL');
p2_assert($revDelAfterRevDel !== false && $revDelAfterRevDel !== null, 'REVERSE soft-deleted on user_card_state');
$legacyZeroRetry = $sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000013',
    'entityType' => 'learning_state',
    'entityId' => '20000000-0000-4000-8000-000000000010',
    'operation' => 'upsert',
    'payload' => ['conceptId' => $conceptPub, 'direction' => 'REVERSE', 'stage' => 'WEEKLY', 'lastReviewedDay' => '2026-12-28', 'sm2Repetitions' => 2],
]]);
p2_assert($legacyZeroRetry['results'][0]['status'] === 'conflict', 'legacy zero-timestamp retry cannot resurrect deleted row');
$revStillDelLegacy = $db->query("SELECT deleted_at FROM user_learning_states WHERE user_id = 1 AND concept_id = 1 AND direction = 'REVERSE'")->fetchColumn();
$revStillDelUcs = $db->query("SELECT deleted_at FROM user_card_state WHERE user_id = 1 AND concept_id = 1 AND direction = 'REVERSE'")->fetchColumn();
p2_assert($revStillDelLegacy !== null && $revStillDelUcs !== null, 'both legacy and user_card_state keep REVERSE deleted');
// Restore REVERSE deletion flag to keep parity clean for diagnostics snapshot below
$db->exec("UPDATE user_learning_states SET deleted_at = NULL WHERE user_id = 1 AND concept_id = 1 AND direction = 'REVERSE'");
$db->exec("UPDATE user_card_state SET deleted_at = NULL WHERE user_id = 1 AND concept_id = 1 AND direction = 'REVERSE'");

// Simulate migration-024 backfilled REVERSE row with prompt_language='es' and verify Dual-Write repairs it to 'fa'
$db->exec("UPDATE user_card_state SET prompt_language = 'es' WHERE user_id = 1 AND concept_id = 1 AND direction = 'REVERSE'");
$sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000015',
    'entityType' => 'learning_state',
    'entityId' => '20000000-0000-4000-8000-000000000010',
    'operation' => 'upsert',
    'payload' => ['conceptId' => $conceptPub, 'direction' => 'REVERSE', 'stage' => 'MONTHLY', 'lastReviewedDay' => '2026-12-28', 'sm2Repetitions' => 3, 'clientUpdatedAt' => 7000],
]]);
$repairedPromptLang = $db->query("SELECT prompt_language FROM user_card_state WHERE user_id = 1 AND concept_id = 1 AND direction = 'REVERSE'")->fetchColumn();
p2_assert($repairedPromptLang === 'fa', 'learning_state dual-write repairs migration-024 REVERSE prompt_language to fa');

$db->exec("UPDATE user_card_state SET prompt_language = 'es' WHERE user_id = 1 AND concept_id = 1 AND direction = 'REVERSE'");
$sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000016',
    'entityType' => 'difficulty_state',
    'entityId' => '20000000-0000-4000-8000-000000000016',
    'operation' => 'upsert',
    'payload' => ['conceptId' => $conceptPub, 'direction' => 'REVERSE', 'currentDifficulty' => 'MEDIUM', 'consecutiveCorrect' => 1, 'clientUpdatedAt' => 7100],
]]);
$repairedPromptLangDiff = $db->query("SELECT prompt_language FROM user_card_state WHERE user_id = 1 AND concept_id = 1 AND direction = 'REVERSE'")->fetchColumn();
p2_assert($repairedPromptLangDiff === 'fa', 'difficulty_state dual-write repairs migration-024 REVERSE prompt_language to fa');

// Untouched EASY difficulty_state upsert with newer timestamp must NOT resurrect a deleted difficulty_state
$db->exec("UPDATE user_difficulty_states SET deleted_at = datetime('now') WHERE user_id = 1 AND concept_id = 1 AND direction = 'NORMAL'");
$db->exec("UPDATE user_card_state SET deleted_at = datetime('now') WHERE user_id = 1 AND concept_id = 1 AND direction = 'NORMAL'");
$untouchedDsResurrect = $sync->push(1, 1, [[
    'operationId' => '30000000-0000-4000-8000-000000000014',
    'entityType' => 'difficulty_state',
    'entityId' => $dsPub,
    'operation' => 'upsert',
    'payload' => ['conceptId' => $conceptPub, 'direction' => 'NORMAL', 'currentDifficulty' => 'EASY', 'consecutiveCorrect' => 0, 'consecutiveWrong' => 0, 'hasReachedVeryHard' => false, 'clientUpdatedAt' => 9999],
]]);
p2_assert($untouchedDsResurrect['results'][0]['status'] === 'conflict', 'untouched difficulty_state cannot resurrect deleted row');
$db->exec("UPDATE user_difficulty_states SET deleted_at = NULL WHERE user_id = 1 AND concept_id = 1 AND direction = 'NORMAL'");
$db->exec("UPDATE user_card_state SET deleted_at = NULL WHERE user_id = 1 AND concept_id = 1 AND direction = 'NORMAL'");

// 2d. cursorExpired detection: zero false positive, ahead-of-server, and 14/30/90+ day offline pruned logs
$pullOk = $sync->pull(1, 1, 50);
p2_assert($pullOk['cursorExpired'] === false, 'normal pull not expired');
p2_assert(isset($pullOk['changes'], $pullOk['nextCursor'], $pullOk['hasMore'], $pullOk['serverTime']), 'legacy pull fields preserved');
$pullAhead = $sync->pull(1, 99999, 50);
p2_assert($pullAhead['cursorExpired'] === true && $pullAhead['cursorExpiredReason'] === 'CURSOR_AHEAD_OF_SERVER', 'ahead cursor expired');

foreach ([16, 35, 95] as $offlineDays) {
    $db->exec('DELETE FROM user_review_history');
    $db->exec('DELETE FROM sync_change_log');
    $db->prepare("INSERT INTO user_review_history (user_id, review_attempt_id, is_correct, options_json, reviewed_day, reviewed_at, created_at) VALUES
      (1, ?, 1, NULL, '2026-09-01', 100, datetime('now', ?)),
      (1, ?, 1, NULL, '2026-12-27', 200, datetime('now', '-1 days'))")
        ->execute(["old-{$offlineDays}", "-{$offlineDays} days", "new-{$offlineDays}"]);
    $db->prepare("INSERT INTO sync_change_log (seq, user_id, entity_type, entity_id, operation, payload_json, version, created_at) VALUES
      (100, 1, 'review_history', ?, 'upsert', '{}', 1, datetime('now', '-1 days'))")
        ->execute(["new-{$offlineDays}"]);

    $pullGap = $sync->pull(1, 5, 50);
    p2_assert(
        $pullGap['cursorExpired'] === true
            && $pullGap['cursorExpiredReason'] === 'HISTORY_LOG_PRUNED'
            && $pullGap['recommendedResetCursor'] === '0',
        "offline {$offlineDays}d pruned history triggers cursorExpired"
    );

    $resetPull = $sync->pull(1, (int) $pullGap['recommendedResetCursor'], 50);
    p2_assert($resetPull['cursorExpired'] === false && count($resetPull['changes']) === 1, "offline {$offlineDays}d reset pull succeeds");
}

// Fully pruned review_history log (>14d old) must NOT false-positive cursorExpired for an up-to-date user
$db->exec('DELETE FROM sync_change_log');
$db->exec("INSERT INTO sync_change_log (seq, user_id, entity_type, entity_id, operation, payload_json, version, created_at) VALUES
  (100, 1, 'learning_state', '20000000-0000-4000-8000-000000000001', 'upsert', '{}', 1, datetime('now', '-1 days'))");
$pullCaughtUp = $sync->pull(1, 100, 50);
p2_assert($pullCaughtUp['cursorExpired'] === false, 'fully pruned history log does not trigger false positive for caught-up user');
$pullBehindAll = $sync->pull(1, 5, 50);
p2_assert($pullBehindAll['cursorExpired'] === true && $pullBehindAll['cursorExpiredReason'] === 'HISTORY_LOG_PRUNED', 'cursor behind earliest surviving log entry triggers cursorExpired');

// Surviving older non-history log entries (e.g. seq=1 created 30d ago) must still detect a stale cursor (seq=5)
// behind pruned review_history (20d ago), while NOT false-positiving a recent cursor (seq=99, 2d ago).
$db->exec('DELETE FROM user_review_history');
$db->exec('DELETE FROM sync_change_log');
$db->exec("INSERT INTO user_review_history (user_id, review_attempt_id, is_correct, options_json, reviewed_day, reviewed_at, created_at) VALUES
  (1, 'pruned-20d', 1, NULL, '2026-12-08', 150, datetime('now', '-20 days'))");
$db->exec("INSERT INTO sync_change_log (seq, user_id, entity_type, entity_id, operation, payload_json, version, created_at) VALUES
  (1, 1, 'learning_state', '20000000-0000-4000-8000-000000000001', 'upsert', '{}', 1, datetime('now', '-30 days')),
  (99, 1, 'learning_state', '20000000-0000-4000-8000-000000000001', 'upsert', '{}', 2, datetime('now', '-2 days')),
  (100, 1, 'learning_state', '20000000-0000-4000-8000-000000000001', 'upsert', '{}', 3, datetime('now', '-1 days'))");
$pullStaleWithOldLog = $sync->pull(1, 5, 50);
p2_assert(
    $pullStaleWithOldLog['cursorExpired'] === true && $pullStaleWithOldLog['cursorExpiredReason'] === 'HISTORY_LOG_PRUNED',
    'stale cursor behind pruned review_history triggers cursorExpired even when old non-history log survives'
);
$pullRecentWithOldLog = $sync->pull(1, 99, 50);
p2_assert(
    $pullRecentWithOldLog['cursorExpired'] === false && count($pullRecentWithOldLog['changes']) === 1,
    'recent cursor newer than pruned review_history does not false-positive cursorExpired'
);

// 2e. Maintenance dry-run & active session preservation
$db->exec("INSERT INTO access_tokens (user_id, device_id, expires_at, revoked_at, created_at) VALUES
  (1, 1, datetime('now', '-48 hours'), NULL, datetime('now', '-72 hours')),
  (1, 1, datetime('now', '+24 hours'), NULL, datetime('now'))");
$db->exec("INSERT INTO refresh_tokens (user_id, device_id, expires_at, revoked_at, created_at) VALUES
  (1, 1, datetime('now', '-10 days'), NULL, datetime('now', '-20 days')),
  (1, 1, datetime('now', '+10 days'), NULL, datetime('now'))");
$db->exec("INSERT INTO rate_limits (bucket_key, window_started_at, blocked_until) VALUES
  ('old_bucket', datetime('now', '-72 hours'), NULL),
  ('active_bucket', datetime('now', '-1 hours'), datetime('now', '+10 minutes'))");

$maint = new DatabaseMaintenanceService($db);
$dry = $maint->dryRunExpiredAuthAndRateLimits(100);
p2_assert($dry['dryRun'] === true && $dry['executed'] === false, 'dryRun flag enforced');
p2_assert($dry['tables']['access_tokens']['eligibleForDeletion'] === 1 && $dry['tables']['access_tokens']['activeSessionsPreserved'] === 1, 'access_tokens dryRun');
p2_assert($dry['tables']['refresh_tokens']['eligibleForDeletion'] === 1 && $dry['tables']['refresh_tokens']['activeSessionsPreserved'] === 1, 'refresh_tokens dryRun');
p2_assert($dry['tables']['rate_limits']['eligibleForDeletion'] === 1 && $dry['tables']['rate_limits']['activeSessionsPreserved'] === 1, 'rate_limits dryRun');
p2_assert((int) $db->query('SELECT COUNT(*) FROM access_tokens')->fetchColumn() === 2, 'dryRun deletes nothing');

// Verify real cleanup deletes ONLY expired rows (in isolated in-memory test DB only!)
$real = $maint->cleanupExpiredAuthAndRateLimits(false, 1, 5);
p2_assert($real['dryRun'] === false && $real['totalAffected'] === 3, 'cleanup removes only 3 stale rows');
p2_assert((int) $db->query('SELECT COUNT(*) FROM access_tokens')->fetchColumn() === 1, 'active access token preserved');
p2_assert((int) $db->query('SELECT COUNT(*) FROM refresh_tokens')->fetchColumn() === 1, 'active refresh token preserved');
p2_assert((int) $db->query('SELECT COUNT(*) FROM rate_limits')->fetchColumn() === 1, 'active rate limit preserved');

// 2f. Diagnostics service Phase-2 fields
$diag = (new DatabaseOptimizationDiagnosticsService($db))->collect();
p2_assert($diag['readOnly'] === true && $diag['legacyCleanupPermitted'] === false, 'diag readOnly enforced');
p2_assert(isset($diag['dualWriteStatus'], $diag['learningMigrationStatus'], $diag['provableRedundancy'], $diag['authCleanupPreview']), 'diag phase-2 sections present');
p2_assert($diag['dualWriteStatus']['legacyIngressTranslatorActivated'] === false, 'translator inactive in diag');
p2_assert($diag['g23RollbackSafety']['undoCurrentlyActive'] === true, 'G23 rollback safety reported');

echo "Phase 2 database optimization checks passed\n";
