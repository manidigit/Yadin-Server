-- Phase 1.1: the 015 attempts backfill duplicated 18k history rows (about 5.9 MB measured on the live
-- database) and nothing reads user_review_attempts yet: de-duplication and quota still use
-- user_review_history. Drop the copied rows and the quota index; new pushes keep filling the table.
-- The quota index and a backfill are added in the phase that moves quota reading to attempts.

TRUNCATE TABLE user_review_attempts;

ALTER TABLE user_review_attempts DROP INDEX IF EXISTS idx_review_attempts_quota;
