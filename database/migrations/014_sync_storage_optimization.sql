-- Yadin forward-only migration 014: Index sync_change_log by (user_id, entity_type, entity_id)
-- Enables O(1) replacement of mutable entity snapshots so sync_change_log never accumulates duplicate versions.

CREATE INDEX IF NOT EXISTS idx_sync_change_log_user_entity
    ON sync_change_log (user_id, entity_type, entity_id);
