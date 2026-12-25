<?php
declare(strict_types=1);

namespace Yadin\Support;

use PDO;

/**
 * Shared dual-write and canonicalization helpers for the v5 bilingual catalog
 * (es + fa concepts, bidirectional translations, and canonical symmetric concept_relations).
 */
final class BilingualCatalogHelper
{
    public const SYMMETRIC_RELATION_TYPES = ['SYNONYM', 'ANTONYM', 'CONTRAST', 'RELATED_TO'];

    /** @var array<string, bool> */
    private static array $schemaCache = [];

    public static function isSymmetricRelationType(string $relationType): bool
    {
        return in_array(strtoupper(trim($relationType)), self::SYMMETRIC_RELATION_TYPES, true);
    }

    /**
     * Canonicalizes symmetric relations so source_concept_id < target_concept_id and is_bidirectional = 1.
     *
     * @return array{
     *   sourceId: int,
     *   sourcePubId: string,
     *   targetId: int,
     *   targetPubId: string,
     *   isBidirectional: int
     * }
     */
    public static function canonicalizeRelationEndpoints(
        int $sourceId,
        string $sourcePubId,
        int $targetId,
        string $targetPubId,
        string $relationType,
        int $isBidirectional
    ): array {
        if (self::isSymmetricRelationType($relationType)) {
            $isBidirectional = 1;
            if ($sourceId > $targetId) {
                return [
                    'sourceId' => $targetId,
                    'sourcePubId' => $targetPubId,
                    'targetId' => $sourceId,
                    'targetPubId' => $sourcePubId,
                    'isBidirectional' => 1,
                ];
            }
        }

        return [
            'sourceId' => $sourceId,
            'sourcePubId' => $sourcePubId,
            'targetId' => $targetId,
            'targetPubId' => $targetPubId,
            'isBidirectional' => $isBidirectional,
        ];
    }

    /**
     * Extracts the primary cleaned Spanish text for concepts.full_text.
     *
     * @param list<array<string, mixed>> $contents
     */
    public static function extractEsFullText(array $contents): ?string
    {
        $sorted = $contents;
        usort($sorted, static fn(array $a, array $b): int => ((int) ($a['translationIndex'] ?? 0)) <=> ((int) ($b['translationIndex'] ?? 0)));
        foreach ($sorted as $ct) {
            if (strtolower(trim((string) ($ct['languageCode'] ?? ''))) !== 'es') {
                continue;
            }
            $cleaned = TextNormalizer::cleanText((string) ($ct['text'] ?? ''));
            if ($cleaned !== '') {
                return mb_substr($cleaned, 0, 1024, 'UTF-8');
            }
        }
        return null;
    }

    /**
     * Checks whether the v5 bilingual schema (concepts.language_code + translations table) is present.
     */
    public static function hasBilingualSchema(PDO $pdo): bool
    {
        $key = spl_object_id($pdo) . ':' . ((string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME));
        if (isset(self::$schemaCache[$key])) {
            return self::$schemaCache[$key];
        }

        try {
            $pdo->query('SELECT language_code, full_text FROM concepts LIMIT 0');
            $pdo->query('SELECT id, es_id, fa_id FROM translations LIMIT 0');
            return self::$schemaCache[$key] = true;
        } catch (\Throwable) {
            return self::$schemaCache[$key] = false;
        }
    }

    /**
     * Synchronizes concepts.full_text (on the ES concept), deduplicated FA concepts, and bidirectional
     * translations rows for a single ES concept inside an active transaction.
     *
     * Enforces strict scope isolation: global ES concepts (ownerUserId === null) only link to global
     * FA concepts; personal ES concepts only link to FA concepts owned by the same $ownerUserId.
     *
     * @param list<array<string, mixed>> $contents
     */
    public static function syncConceptTranslations(
        PDO $pdo,
        int $esConceptId,
        string $esPublicId,
        ?int $ownerUserId,
        string $esStatus,
        int $esActive,
        string $entryType,
        array $contents,
        string $now,
        string $source = 'SEED'
    ): void {
        if (!self::hasBilingualSchema($pdo)) {
            return;
        }

        $scopeKey = $ownerUserId ?? 0;
        $esPubLower = strtolower(trim($esPublicId));
        $esFullText = self::extractEsFullText($contents);
        if ($esFullText !== null) {
            $pdo->prepare("UPDATE concepts SET language_code = 'es', full_text = :ft WHERE id = :id")
                ->execute(['ft' => $esFullText, 'id' => $esConceptId]);
        }

        // Collect unique Persian texts (exact binary equality after cleanText), preserving first note & lowest order
        $faItems = [];
        foreach ($contents as $idx => $ct) {
            if (strtolower(trim((string) ($ct['languageCode'] ?? ''))) !== 'fa') {
                continue;
            }
            $cleaned = TextNormalizer::cleanText((string) ($ct['text'] ?? ''));
            if ($cleaned === '') {
                continue;
            }
            $cleaned = mb_substr($cleaned, 0, 1024, 'UTF-8');
            $order = isset($ct['translationIndex']) ? (int) $ct['translationIndex'] : (int) $idx;
            $note = isset($ct['note']) && is_string($ct['note']) && trim($ct['note']) !== '' ? trim($ct['note']) : null;
            if (!isset($faItems[$cleaned])) {
                $faItems[$cleaned] = [
                    'text' => $cleaned,
                    'order' => $order,
                    'note' => $note,
                ];
            } else {
                if ($order < $faItems[$cleaned]['order']) {
                    $faItems[$cleaned]['order'] = $order;
                }
                if ($faItems[$cleaned]['note'] === null && $note !== null) {
                    $faItems[$cleaned]['note'] = $note;
                }
            }
        }

        $activeFaIds = [];
        $trDeletedAt = ($esActive === 1 && $esStatus !== 'archived') ? null : $now;

        if ($faItems !== []) {
            $isMysql = ((string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME)) === 'mysql';
            $textCond = $isMysql ? 'CAST(full_text AS BINARY) = CAST(:ft AS BINARY)' : 'full_text = :ft';
            $scopeWhere = $ownerUserId === null ? 'owner_user_id IS NULL' : 'owner_user_id = :uid';

            $findFaStmt = $pdo->prepare(
                "SELECT id, public_id, active, status
                 FROM concepts
                 WHERE {$scopeWhere}
                   AND language_code = 'fa'
                   AND {$textCond}
                 LIMIT 1"
            );
            $findFaByPubStmt = $pdo->prepare('SELECT id, public_id, owner_user_id FROM concepts WHERE public_id = :pub LIMIT 1');
            $insFaStmt = $pdo->prepare(
                "INSERT INTO concepts (
                    public_id, owner_user_id, language_code, full_text, entry_type,
                    primary_category_id, default_difficulty, priority_stage,
                    status, active, version, deleted_at, created_at, updated_at
                 ) VALUES (
                    :pub, :uid, 'fa', :ft, :etype,
                    NULL, 'EASY', NULL,
                    :status, :active, 1, :del, :now, :now2
                 )"
            );
            $reactivateFaStmt = $pdo->prepare(
                "UPDATE concepts
                 SET status = 'published', active = 1, deleted_at = NULL, updated_at = :now
                 WHERE id = :id"
            );

            $findTrStmt = $pdo->prepare(
                'SELECT id, deleted_at, es_order, note
                 FROM translations
                 WHERE owner_scope_key = :scope AND es_id = :es_id AND fa_id = :fa_id
                 LIMIT 1'
            );
            $updTrStmt = $pdo->prepare(
                'UPDATE translations
                 SET es_order = :ord,
                     note = :note,
                     source = :src,
                     deleted_at = :del,
                     version = version + 1,
                     updated_at = :now
                 WHERE id = :id'
            );
            $insTrStmt = $pdo->prepare(
                'INSERT INTO translations (
                    public_id, owner_user_id, es_id, fa_id, es_public_id, fa_public_id,
                    es_order, fa_order, note, example, source, version, created_at, updated_at, deleted_at
                 ) VALUES (
                    :pub, :uid, :es_id, :fa_id, :es_pub, :fa_pub,
                    :ord, 0, :note, NULL, :src, 1, :now, :now2, :del
                 )'
            );

            foreach ($faItems as $faItem) {
                $faText = $faItem['text'];
                $params = ['ft' => $faText];
                if ($ownerUserId !== null) {
                    $params['uid'] = $ownerUserId;
                }
                $findFaStmt->execute($params);
                $faRow = $findFaStmt->fetch(PDO::FETCH_ASSOC);

                if ($faRow !== false) {
                    $faId = (int) $faRow['id'];
                    $faPub = (string) $faRow['public_id'];
                    if ($esActive === 1 && ((int) $faRow['active'] !== 1 || (string) $faRow['status'] !== 'published')) {
                        $reactivateFaStmt->execute(['now' => $now, 'id' => $faId]);
                    }
                } else {
                    $faPub = Uuid::bilingualConceptId($scopeKey, 'fa', $faText);
                    $findFaByPubStmt->execute(['pub' => $faPub]);
                    $pubRow = $findFaByPubStmt->fetch(PDO::FETCH_ASSOC);
                    if ($pubRow !== false) {
                        $existingOwner = $pubRow['owner_user_id'] !== null ? (int) $pubRow['owner_user_id'] : null;
                        if ($existingOwner === $ownerUserId) {
                            $faId = (int) $pubRow['id'];
                            $faPub = (string) $pubRow['public_id'];
                        } else {
                            // Extremely unlikely UUIDv5 collision across scopes; fallback to random v4
                            $faPub = Uuid::v4();
                            $insFaStmt->execute([
                                'pub' => $faPub,
                                'uid' => $ownerUserId,
                                'ft' => $faText,
                                'etype' => $entryType,
                                'status' => $esStatus,
                                'active' => $esActive,
                                'del' => $trDeletedAt,
                                'now' => $now,
                                'now2' => $now,
                            ]);
                            $faId = (int) $pdo->lastInsertId();
                        }
                    } else {
                        $insFaStmt->execute([
                            'pub' => $faPub,
                            'uid' => $ownerUserId,
                            'ft' => $faText,
                            'etype' => $entryType,
                            'status' => $esStatus,
                            'active' => $esActive,
                            'del' => $trDeletedAt,
                            'now' => $now,
                            'now2' => $now,
                        ]);
                        $faId = (int) $pdo->lastInsertId();
                    }
                }

                $activeFaIds[$faId] = true;

                $findTrStmt->execute([
                    'scope' => $scopeKey,
                    'es_id' => $esConceptId,
                    'fa_id' => $faId,
                ]);
                $trRow = $findTrStmt->fetch(PDO::FETCH_ASSOC);
                if ($trRow !== false) {
                    $sameNote = ($trRow['note'] === null && $faItem['note'] === null)
                        || ((string) $trRow['note'] === (string) $faItem['note']);
                    $sameDeleted = ($trRow['deleted_at'] === null && $trDeletedAt === null)
                        || ($trRow['deleted_at'] !== null && $trDeletedAt !== null);
                    if ((int) $trRow['es_order'] !== $faItem['order'] || !$sameNote || !$sameDeleted) {
                        $updTrStmt->execute([
                            'ord' => $faItem['order'],
                            'note' => $faItem['note'],
                            'src' => $source,
                            'del' => $trDeletedAt,
                            'now' => $now,
                            'id' => (int) $trRow['id'],
                        ]);
                    }
                } else {
                    $trPub = Uuid::translationId($scopeKey, $esPubLower, $faPub);
                    $insTrStmt->execute([
                        'pub' => $trPub,
                        'uid' => $ownerUserId,
                        'es_id' => $esConceptId,
                        'fa_id' => $faId,
                        'es_pub' => $esPubLower,
                        'fa_pub' => $faPub,
                        'ord' => $faItem['order'],
                        'note' => $faItem['note'],
                        'src' => $source,
                        'now' => $now,
                        'now2' => $now,
                        'del' => $trDeletedAt,
                    ]);
                }
            }
        }

        // Soft-delete any translations no longer attached to this ES concept
        $existingTrStmt = $pdo->prepare(
            'SELECT id, fa_id FROM translations WHERE owner_scope_key = :scope AND es_id = :es_id AND deleted_at IS NULL'
        );
        $existingTrStmt->execute(['scope' => $scopeKey, 'es_id' => $esConceptId]);
        $softDelTr = $pdo->prepare('UPDATE translations SET deleted_at = :now, version = version + 1, updated_at = :now2 WHERE id = :id');
        foreach ($existingTrStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $fid = (int) $row['fa_id'];
            if (!isset($activeFaIds[$fid])) {
                $softDelTr->execute(['now' => $now, 'now2' => $now, 'id' => (int) $row['id']]);
            }
        }
    }

    /**
     * Marks active translation links from an archived/deleted ES concept as soft-deleted.
     */
    public static function markConceptTranslationsDeleted(PDO $pdo, int $esConceptId, string $now): void
    {
        if (!self::hasBilingualSchema($pdo)) {
            return;
        }
        $pdo->prepare(
            'UPDATE translations
             SET deleted_at = :now, version = version + 1, updated_at = :now2
             WHERE es_id = :es_id AND deleted_at IS NULL'
        )->execute([
            'now' => $now,
            'now2' => $now,
            'es_id' => $esConceptId,
        ]);
    }

    /**
     * Archives active global Persian (fa) concepts that no longer have any active translation links
     * after a publish batch updates/merges ES concept Persian texts.
     */
    public static function archiveOrphanedGlobalFaConcepts(PDO $pdo, string $now): int
    {
        if (!self::hasBilingualSchema($pdo)) {
            return 0;
        }
        $stmt = $pdo->prepare(
            "UPDATE concepts fa
             SET fa.status = 'archived',
                 fa.active = 0,
                 fa.deleted_at = :now,
                 fa.version = fa.version + 1,
                 fa.updated_at = :now2
             WHERE fa.owner_user_id IS NULL
               AND fa.language_code = 'fa'
               AND fa.active = 1
               AND fa.deleted_at IS NULL
               AND NOT EXISTS (
                   SELECT 1
                   FROM translations t
                   WHERE t.owner_scope_key = 0
                     AND t.fa_id = fa.id
                     AND t.deleted_at IS NULL
               )"
        );
        $stmt->execute(['now' => $now, 'now2' => $now]);
        return $stmt->rowCount();
    }
}
