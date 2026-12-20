<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Database\MigrationRunner;
use Yadin\Http\ApiException;
use Yadin\Security\AuditLogger;
use Yadin\Support\Uuid;

/**
 * Manages server-side admin staging drafts for global vocabulary edits, additions,
 * and archives so admins can accumulate many changes across devices and release them
 * manually as a single atomic global revision above the bundled Android baseline.
 */
final class AdminVocabularyDraftService
{
    private bool $schemaChecked = false;

    public function __construct(
        private readonly PDO $pdo,
        private readonly VocabularyPublisherService $publisherService,
        private readonly AuditLogger $auditLogger,
        private readonly ?string $migrationsDir = null
    ) {}

    /**
     * Lists all currently staged global vocabulary drafts along with current revision metadata.
     *
     * @return array<string, mixed>
     */
    public function listDrafts(): array
    {
        $this->ensureSchemaReady();

        $stmt = $this->pdo->query(
            "SELECT
                d.id,
                d.concept_public_id,
                d.operation,
                d.payload_json,
                d.summary_es,
                d.summary_fa,
                d.updated_by,
                d.created_at,
                d.updated_at,
                u.display_name AS updated_by_name,
                c.id AS existing_global_id
             FROM admin_vocabulary_drafts d
             LEFT JOIN users u ON u.id = d.updated_by
             LEFT JOIN concepts c ON c.public_id = d.concept_public_id AND c.owner_user_id IS NULL
             ORDER BY d.updated_at DESC, d.id DESC"
        );
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $items = [];
        $upsertCount = 0;
        $deleteCount = 0;

        foreach ($rows as $row) {
            $op = (string) $row['operation'];
            if ($op === 'delete') {
                $deleteCount++;
            } else {
                $upsertCount++;
            }

            $payload = null;
            if (is_string($row['payload_json']) && $row['payload_json'] !== '') {
                $decoded = json_decode($row['payload_json'], true);
                if (is_array($decoded)) {
                    $payload = $decoded;
                }
            }

            $items[] = [
                'conceptId' => (string) $row['concept_public_id'],
                'operation' => $op,
                'isExistingGlobal' => $row['existing_global_id'] !== null,
                'summaryEs' => (string) ($row['summary_es'] ?? ''),
                'summaryFa' => (string) ($row['summary_fa'] ?? ''),
                'payload' => $payload,
                'updatedByDisplayName' => $row['updated_by_name'] !== null ? (string) $row['updated_by_name'] : null,
                'createdAt' => $this->toIso((string) $row['created_at']),
                'updatedAt' => $this->toIso((string) $row['updated_at']),
            ];
        }

        $currentRev = (int) ($this->pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);

        return [
            'items' => $items,
            'totalCount' => count($items),
            'upsertCount' => $upsertCount,
            'deleteCount' => $deleteCount,
            'currentRevision' => $currentRev,
            'nextRevision' => VocabularyPublisherService::nextRevisionNumber($currentRev),
        ];
    }

    /**
     * Stages a global concept addition or edit in admin_vocabulary_drafts without bumping revisionNumber.
     *
     * @param array<string, mixed> $conceptPayload
     * @return array<string, mixed>
     */
    public function stageUpsert(int $adminUserId, array $conceptPayload, string $ipAddress): array
    {
        $this->ensureSchemaReady();

        $validated = $this->publisherService->validateConceptInput($conceptPayload, 0);
        $pubId = $validated['id'];

        // Ensure we never collide with or modify a private user concept
        $existingStmt = $this->pdo->prepare('SELECT id, owner_user_id FROM concepts WHERE public_id = :pub LIMIT 1');
        $existingStmt->execute(['pub' => $pubId]);
        $existing = $existingStmt->fetch(PDO::FETCH_ASSOC);
        if ($existing !== false && $existing['owner_user_id'] !== null) {
            throw new ApiException('CONFLICT', 'This concept belongs to a private user and cannot be edited globally.', 409);
        }

        // Verify referenced global categories exist
        $catIdsToCheck = $validated['categoryIds'];
        if ($validated['categoryId'] !== null) {
            $catIdsToCheck[] = $validated['categoryId'];
        }
        $catIdsToCheck = array_values(array_unique($catIdsToCheck));
        if ($catIdsToCheck !== []) {
            $globalCats = [];
            foreach ($this->pdo->query('SELECT public_id FROM categories WHERE owner_user_id IS NULL')->fetchAll(PDO::FETCH_ASSOC) ?: [] as $r) {
                $globalCats[strtolower((string) $r['public_id'])] = true;
            }
            foreach ($catIdsToCheck as $cid) {
                if (!isset($globalCats[$cid])) {
                    throw new ApiException('VALIDATION_ERROR', "Unknown global categoryId: {$cid}.", 422);
                }
            }
        }

        [$summaryEs, $summaryFa] = $this->extractSummariesFromContents($validated['contents']);
        $payloadJson = json_encode($validated, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        $now = gmdate('Y-m-d H:i:s');

        $this->upsertDraftRow($pubId, 'upsert', $payloadJson, $summaryEs, $summaryFa, $adminUserId, $now);

        $this->auditLogger->log(
            'admin_vocab_draft_staged',
            $adminUserId,
            null,
            'vocabulary_draft',
            $pubId,
            $ipAddress,
            [
                'operation' => 'upsert',
                'isExistingGlobal' => $existing !== false,
                'summaryEs' => $summaryEs,
            ]
        );

        return [
            'draft' => [
                'conceptId' => $pubId,
                'operation' => 'upsert',
                'isExistingGlobal' => $existing !== false,
                'summaryEs' => $summaryEs,
                'summaryFa' => $summaryFa,
                'payload' => $validated,
                'updatedAt' => $this->toIso($now),
            ],
            'totalCount' => $this->countDrafts(),
        ];
    }

    /**
     * Stages up to 500 upsert vocabulary drafts atomically in one transaction.
     *
     * @param list<array<string, mixed>> $concepts
     * @return array<string, mixed>
     */
    public function stageBatch(int $adminUserId, array $concepts, string $ipAddress): array
    {
        $this->ensureSchemaReady();

        if ($concepts === []) {
            throw new ApiException('VALIDATION_ERROR', 'concepts array must not be empty.', 422, ['field' => 'concepts']);
        }
        if (count($concepts) > 500) {
            throw new ApiException('VALIDATION_ERROR', 'Batch draft staging limit is 500 items per request.', 422, ['field' => 'concepts']);
        }

        $globalCats = [];
        foreach ($this->pdo->query('SELECT public_id FROM categories WHERE owner_user_id IS NULL')->fetchAll(PDO::FETCH_ASSOC) ?: [] as $r) {
            $globalCats[strtolower((string) $r['public_id'])] = true;
        }

        $validatedRows = [];
        foreach ($concepts as $idx => $conceptPayload) {
            if (!is_array($conceptPayload)) {
                throw new ApiException('VALIDATION_ERROR', "Invalid concept item at index {$idx}.", 422);
            }
            $validated = $this->publisherService->validateConceptInput($conceptPayload, $idx);
            $catIdsToCheck = $validated['categoryIds'];
            if ($validated['categoryId'] !== null) {
                $catIdsToCheck[] = $validated['categoryId'];
            }
            foreach (array_unique($catIdsToCheck) as $cid) {
                if (!isset($globalCats[$cid])) {
                    throw new ApiException('VALIDATION_ERROR', "Unknown global categoryId: {$cid}.", 422);
                }
            }
            [$summaryEs, $summaryFa] = $this->extractSummariesFromContents($validated['contents']);
            $payloadJson = json_encode($validated, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
            $validatedRows[] = [
                'pubId' => $validated['id'],
                'payloadJson' => $payloadJson,
                'summaryEs' => $summaryEs,
                'summaryFa' => $summaryFa,
            ];
        }

        $now = gmdate('Y-m-d H:i:s');
        $checkStmt = $this->pdo->prepare('SELECT id, owner_user_id FROM concepts WHERE public_id = :pub LIMIT 1');

        $this->pdo->beginTransaction();
        try {
            foreach ($validatedRows as $row) {
                $checkStmt->execute(['pub' => $row['pubId']]);
                $existing = $checkStmt->fetch(PDO::FETCH_ASSOC);
                if ($existing !== false && $existing['owner_user_id'] !== null) {
                    throw new ApiException('CONFLICT', "Concept {$row['pubId']} belongs to a private user and cannot be edited globally.", 409);
                }
                $this->upsertDraftRow(
                    $row['pubId'],
                    'upsert',
                    $row['payloadJson'],
                    $row['summaryEs'],
                    $row['summaryFa'],
                    $adminUserId,
                    $now
                );
            }
            $this->pdo->commit();
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }

        $this->auditLogger->log(
            'admin_vocab_drafts_batch_staged',
            $adminUserId,
            null,
            'vocabulary_draft',
            null,
            $ipAddress,
            ['stagedCount' => count($validatedRows)]
        );

        return [
            'stagedCount' => count($validatedRows),
            'totalCount' => $this->countDrafts(),
        ];
    }

    /**
     * Stages an archive/delete tombstone for an existing global concept, or removes an unpublished new draft.
     *
     * @return array<string, mixed>
     */
    public function stageDelete(int $adminUserId, string $conceptPublicId, string $ipAddress): array
    {
        $this->ensureSchemaReady();

        $pubId = strtolower(trim($conceptPublicId));
        if (!Uuid::isValid($pubId)) {
            throw new ApiException('VALIDATION_ERROR', 'Invalid concept UUID.', 422, ['field' => 'conceptId']);
        }

        $existingStmt = $this->pdo->prepare('SELECT id, owner_user_id FROM concepts WHERE public_id = :pub LIMIT 1');
        $existingStmt->execute(['pub' => $pubId]);
        $existing = $existingStmt->fetch(PDO::FETCH_ASSOC);

        if ($existing !== false && $existing['owner_user_id'] !== null) {
            throw new ApiException('CONFLICT', 'This concept belongs to a private user and cannot be archived globally.', 409);
        }

        // If the concept was never published globally, just remove its staged draft if present
        if ($existing === false) {
            $delStmt = $this->pdo->prepare('DELETE FROM admin_vocabulary_drafts WHERE concept_public_id = :pub');
            $delStmt->execute(['pub' => $pubId]);
            if ($delStmt->rowCount() > 0) {
                $this->auditLogger->log(
                    'admin_vocab_draft_removed',
                    $adminUserId,
                    null,
                    'vocabulary_draft',
                    $pubId,
                    $ipAddress,
                    ['reason' => 'unpublished_draft_discarded']
                );
                return [
                    'removed' => true,
                    'conceptId' => $pubId,
                    'totalCount' => $this->countDrafts(),
                ];
            }
            throw new ApiException('NOT_FOUND', 'Global concept not found.', 404);
        }

        $conceptInternalId = (int) $existing['id'];
        $contentStmt = $this->pdo->prepare(
            'SELECT language_code, content_text FROM contents WHERE concept_id = :cid ORDER BY translation_index ASC, id ASC'
        );
        $contentStmt->execute(['cid' => $conceptInternalId]);
        $contentRows = $contentStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $normalizedContents = array_map(static fn(array $r): array => [
            'languageCode' => (string) $r['language_code'],
            'text' => (string) $r['content_text'],
        ], $contentRows);
        $hasFaSummary = false;
        foreach ($normalizedContents as $nc) {
            if ($nc['languageCode'] === 'fa') {
                $hasFaSummary = true;
                break;
            }
        }
        if (!$hasFaSummary && \Yadin\Support\BilingualCatalogHelper::hasBilingualSchema($this->pdo)) {
            $trStmt = $this->pdo->prepare(
                'SELECT fa.full_text FROM translations t INNER JOIN concepts fa ON fa.id = t.fa_id
                 WHERE t.es_id = :cid AND t.deleted_at IS NULL ORDER BY t.es_order ASC, t.id ASC'
            );
            $trStmt->execute(['cid' => $conceptInternalId]);
            foreach ($trStmt->fetchAll(PDO::FETCH_COLUMN) ?: [] as $faText) {
                if (is_string($faText) && $faText !== '') {
                    $normalizedContents[] = ['languageCode' => 'fa', 'text' => $faText];
                }
            }
        }
        [$summaryEs, $summaryFa] = $this->extractSummariesFromContents($normalizedContents);

        $now = gmdate('Y-m-d H:i:s');
        $this->upsertDraftRow($pubId, 'delete', null, $summaryEs, $summaryFa, $adminUserId, $now);

        $this->auditLogger->log(
            'admin_vocab_draft_staged',
            $adminUserId,
            null,
            'vocabulary_draft',
            $pubId,
            $ipAddress,
            ['operation' => 'delete', 'summaryEs' => $summaryEs]
        );

        return [
            'draft' => [
                'conceptId' => $pubId,
                'operation' => 'delete',
                'isExistingGlobal' => true,
                'summaryEs' => $summaryEs,
                'summaryFa' => $summaryFa,
                'payload' => null,
                'updatedAt' => $this->toIso($now),
            ],
            'totalCount' => $this->countDrafts(),
        ];
    }

    /**
     * Removes a single staged draft without affecting the live published vocabulary.
     *
     * @return array<string, mixed>
     */
    public function removeDraft(int $adminUserId, string $conceptPublicId, string $ipAddress): array
    {
        $this->ensureSchemaReady();

        $pubId = strtolower(trim($conceptPublicId));
        if (!Uuid::isValid($pubId)) {
            throw new ApiException('VALIDATION_ERROR', 'Invalid concept UUID.', 422);
        }

        $stmt = $this->pdo->prepare('DELETE FROM admin_vocabulary_drafts WHERE concept_public_id = :pub');
        $stmt->execute(['pub' => $pubId]);
        $removed = $stmt->rowCount() > 0;

        if ($removed) {
            $this->auditLogger->log(
                'admin_vocab_draft_removed',
                $adminUserId,
                null,
                'vocabulary_draft',
                $pubId,
                $ipAddress
            );
        }

        return [
            'removed' => $removed,
            'conceptId' => $pubId,
            'totalCount' => $this->countDrafts(),
        ];
    }

    /**
     * Clears all pending drafts from the staging queue.
     *
     * @return array<string, mixed>
     */
    public function clearDrafts(int $adminUserId, string $ipAddress): array
    {
        $this->ensureSchemaReady();

        $count = $this->countDrafts();
        $this->pdo->exec('DELETE FROM admin_vocabulary_drafts');

        $this->auditLogger->log(
            'admin_vocab_drafts_cleared',
            $adminUserId,
            null,
            'vocabulary_draft',
            null,
            $ipAddress,
            ['clearedCount' => $count]
        );

        return [
            'clearedCount' => $count,
            'totalCount' => 0,
        ];
    }

    /**
     * Publishes all currently staged drafts as one global vocabulary revision above the bundled Android baseline,
     * then removes the published drafts from the staging table.
     *
     * @param array<string, mixed> $options
     * @return array<string, mixed>
     */
    public function publishAllDrafts(int $adminUserId, array $options, string $ipAddress): array
    {
        $this->ensureSchemaReady();

        $rows = $this->pdo->query(
            'SELECT id, concept_public_id, operation, payload_json, updated_at FROM admin_vocabulary_drafts ORDER BY id ASC'
        )->fetchAll(PDO::FETCH_ASSOC) ?: [];

        if ($rows === []) {
            throw new ApiException('VALIDATION_ERROR', 'No pending vocabulary drafts to publish.', 422);
        }

        $upserts = [];
        $deletes = [];
        /** @var list<array{id: int, updated_at: string, operation: string, payload_hex: string}> $draftSnapshots */
        $draftSnapshots = [];

        foreach ($rows as $row) {
            $draftSnapshots[] = [
                'id' => (int) $row['id'],
                'updated_at' => (string) $row['updated_at'],
                'operation' => (string) $row['operation'],
                'payload_hex' => strtoupper(bin2hex((string) $row['payload_json'])),
            ];
            $op = (string) $row['operation'];
            if ($op === 'delete') {
                $deletes[] = (string) $row['concept_public_id'];
            } else {
                $decoded = is_string($row['payload_json']) ? json_decode($row['payload_json'], true) : null;
                if (!is_array($decoded)) {
                    throw new ApiException('INTERNAL_ERROR', 'Corrupted staged draft payload.', 500);
                }
                $upserts[] = $decoded;
            }
        }

        $changelogFa = isset($options['changelogFa']) && is_string($options['changelogFa']) && trim($options['changelogFa']) !== ''
            ? trim($options['changelogFa'])
            : sprintf('انتشار دسته‌ای (%d ویرایش/افزودن، %d بایگانی)', count($upserts), count($deletes));
        $changelogEn = isset($options['changelogEn']) && is_string($options['changelogEn']) && trim($options['changelogEn']) !== ''
            ? trim($options['changelogEn'])
            : null;
        $seedVersion = isset($options['seedVersion']) && is_string($options['seedVersion']) && trim($options['seedVersion']) !== ''
            ? trim($options['seedVersion'])
            : null;

        // Publish atomically as a single global revision (up to 2000 items per release)
        $result = $this->publisherService->publishRevision(
            $adminUserId,
            [
                'upserts' => $upserts,
                'deletes' => $deletes,
                'changelogFa' => $changelogFa,
                'changelogEn' => $changelogEn,
                'seedVersion' => $seedVersion,
            ],
            $ipAddress,
            2000
        );

        // Compare content too so a draft edited in the same second survives the publish.
        if ($draftSnapshots !== []) {
            $delStmt = $this->pdo->prepare(
                "DELETE FROM admin_vocabulary_drafts
                 WHERE id = :id AND updated_at = :updated_at AND operation = :operation
                   AND COALESCE(HEX(payload_json), '') = :payload_hex"
            );
            foreach ($draftSnapshots as $snap) {
                $delStmt->execute($snap);
            }
        }

        $result['remainingDrafts'] = $this->countDrafts();
        return $result;
    }

    /**
     * Ensures migration 004 (admin_vocabulary_drafts) is applied on live servers without SSH access.
     */
    private function ensureSchemaReady(): void
    {
        if ($this->schemaChecked) {
            return;
        }
        if ($this->tableExists('admin_vocabulary_drafts') && $this->tableExists('concept_relations')) {
            $this->schemaChecked = true;
            return;
        }

        if ($this->migrationsDir !== null && is_dir($this->migrationsDir)) {
            $runner = new MigrationRunner($this->pdo, $this->migrationsDir);
            $runner->migratePending();
        }

        if (!$this->tableExists('admin_vocabulary_drafts')) {
            // Fallback DDL for environments without migration files on disk
            $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'sqlite') {
                $this->pdo->exec(
                    "CREATE TABLE IF NOT EXISTS admin_vocabulary_drafts (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        concept_public_id TEXT NOT NULL UNIQUE,
                        operation TEXT NOT NULL DEFAULT 'upsert',
                        payload_json TEXT NULL,
                        summary_es TEXT NOT NULL DEFAULT '',
                        summary_fa TEXT NOT NULL DEFAULT '',
                        updated_by INTEGER NULL,
                        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
                    )"
                );
            } else {
                $this->pdo->exec(
                    "CREATE TABLE IF NOT EXISTS admin_vocabulary_drafts (
                        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                        concept_public_id CHAR(36) NOT NULL,
                        operation ENUM('upsert', 'delete') NOT NULL DEFAULT 'upsert',
                        payload_json LONGTEXT NULL,
                        summary_es VARCHAR(255) NOT NULL DEFAULT '',
                        summary_fa VARCHAR(255) NOT NULL DEFAULT '',
                        updated_by BIGINT UNSIGNED NULL,
                        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                        PRIMARY KEY (id),
                        UNIQUE KEY uq_admin_vocab_drafts_concept (concept_public_id),
                        KEY idx_admin_vocab_drafts_updated (updated_at),
                        CONSTRAINT fk_admin_vocab_drafts_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
                );
            }
        }

        $this->schemaChecked = true;
    }

    private function upsertDraftRow(
        string $pubId,
        string $operation,
        ?string $payloadJson,
        string $summaryEs,
        string $summaryFa,
        int $adminUserId,
        string $now
    ): void {
        $check = $this->pdo->prepare('SELECT id FROM admin_vocabulary_drafts WHERE concept_public_id = :pub LIMIT 1');
        $check->execute(['pub' => $pubId]);
        $existingId = $check->fetchColumn();

        if ($existingId !== false) {
            $this->pdo->prepare(
                'UPDATE admin_vocabulary_drafts
                 SET operation = :op,
                     payload_json = :payload,
                     summary_es = :ses,
                     summary_fa = :sfa,
                     updated_by = :by,
                     updated_at = :now
                 WHERE id = :id'
            )->execute([
                'op' => $operation,
                'payload' => $payloadJson,
                'ses' => $summaryEs,
                'sfa' => $summaryFa,
                'by' => $adminUserId,
                'now' => $now,
                'id' => (int) $existingId,
            ]);
            return;
        }

        $this->pdo->prepare(
            'INSERT INTO admin_vocabulary_drafts
                (concept_public_id, operation, payload_json, summary_es, summary_fa, updated_by, created_at, updated_at)
             VALUES (:pub, :op, :payload, :ses, :sfa, :by, :now, :now2)'
        )->execute([
            'pub' => $pubId,
            'op' => $operation,
            'payload' => $payloadJson,
            'ses' => $summaryEs,
            'sfa' => $summaryFa,
            'by' => $adminUserId,
            'now' => $now,
            'now2' => $now,
        ]);
    }

    private function countDrafts(): int
    {
        return (int) ($this->pdo->query('SELECT COUNT(*) FROM admin_vocabulary_drafts')->fetchColumn() ?: 0);
    }

    private function tableExists(string $table): bool
    {
        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'sqlite') {
            $stmt = $this->pdo->prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = :name LIMIT 1");
            $stmt->execute(['name' => $table]);
            return $stmt->fetchColumn() !== false;
        }

        $stmt = $this->pdo->prepare(
            'SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :name LIMIT 1'
        );
        $stmt->execute(['name' => $table]);
        return $stmt->fetchColumn() !== false;
    }

    /**
     * @param list<array<string, mixed>> $contents
     * @return array{0: string, 1: string}
     */
    private function extractSummariesFromContents(array $contents): array
    {
        $esList = [];
        $faList = [];
        foreach ($contents as $ct) {
            $lang = strtolower((string) ($ct['languageCode'] ?? ''));
            $text = trim((string) ($ct['text'] ?? ''));
            if ($text === '') {
                continue;
            }
            if ($lang === 'es') {
                $esList[] = $text;
            } elseif ($lang === 'fa') {
                $faList[] = $text;
            }
        }
        $es = mb_substr(implode(' / ', $esList), 0, 240, 'UTF-8');
        $fa = mb_substr(implode('، ', $faList), 0, 240, 'UTF-8');
        return [$es, $fa];
    }

    private function toIso(string $dt): string
    {
        return str_replace(' ', 'T', $dt) . 'Z';
    }
}
