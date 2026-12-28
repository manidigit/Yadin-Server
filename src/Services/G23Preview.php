<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;

/** Only global catalogue fields. Never receives archives, SQL identifiers or paths. */
final class G23Preview
{
    private const QUERIES = [
        'concepts' => 'SELECT c.id,c.public_id,c.language_code,c.full_text,c.entry_type,c.grammar_role,
            c.is_negative,g.public_id AS primary_category_uuid,c.default_difficulty,c.priority_stage,
            c.status,c.active,c.deleted_at,
            (EXISTS(SELECT 1 FROM user_card_state u WHERE u.concept_id=c.id AND u.deleted_at IS NULL)
             OR EXISTS(SELECT 1 FROM user_card_state v WHERE v.prompt_entry_id=c.id AND v.deleted_at IS NULL)) AS has_card
            FROM concepts c LEFT JOIN categories g ON g.id=c.primary_category_id AND g.owner_user_id IS NULL
            WHERE c.owner_user_id IS NULL AND c.id > ? ORDER BY c.id',
        'contents' => 'SELECT x.id,x.public_id,c.public_id AS concept_uuid,x.language_code,x.content_type,
            x.content_text,x.canonical_key,x.note,x.translation_index
            FROM contents x JOIN concepts c ON c.id=x.concept_id AND c.owner_user_id IS NULL
            WHERE x.id > ? ORDER BY x.id',
        'translations' => 'SELECT x.id,x.public_id,x.es_public_id,x.fa_public_id,x.es_order,x.fa_order,
            x.note,x.example,x.source,x.deleted_at
            FROM translations x JOIN concepts a ON a.id=x.es_id AND a.owner_user_id IS NULL
            JOIN concepts b ON b.id=x.fa_id AND b.owner_user_id IS NULL
            WHERE x.owner_user_id IS NULL AND x.id > ? ORDER BY x.id',
        'concept_relations' => 'SELECT x.id,x.public_id,x.source_concept_public_id,x.target_concept_public_id,
            x.relation_type,x.is_bidirectional,x.confidence,x.source,x.note,x.deleted_at
            FROM concept_relations x JOIN concepts a ON a.id=x.source_concept_id AND a.owner_user_id IS NULL
            JOIN concepts b ON b.id=x.target_concept_id AND b.owner_user_id IS NULL
            WHERE x.owner_user_id IS NULL AND x.id > ? ORDER BY x.id',
    ];

    public static function page(PDO $db, array $input): array
    {
        $table = $input['table'] ?? null;
        $cursor = $input['cursor'] ?? null;
        if (!is_string($table) || !isset(self::QUERIES[$table]) || !is_int($cursor) || $cursor < 0 || count($input) !== 2) {
            throw new ApiException('VALIDATION_ERROR', 'Invalid catalogue page.', 422);
        }
        $revision = (string) $db->query('SELECT COALESCE(MAX(revision_number),0) FROM vocabulary_revisions')->fetchColumn();
        $stmt = $db->prepare(self::QUERIES[$table] . ' LIMIT 1500');
        $stmt->execute([$cursor]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $next = count($rows) === 1500 ? (int) $rows[1499]['id'] : null;
        foreach ($rows as &$row) {
            unset($row['id']);
            foreach (['active','is_negative','priority_stage','translation_index','es_order','fa_order','is_bidirectional','has_card'] as $field) {
                if (isset($row[$field])) {
                    $row[$field] = (int) $row[$field];
                }
            }
            if (isset($row['confidence'])) {
                $row['confidence'] = (float) $row['confidence'];
            }
        }
        unset($row);
        return ['revision' => $revision, 'rows' => $rows, 'next' => $next];
    }
}
