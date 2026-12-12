-- Keep existing explicit administrator decisions. Apply with 006 before enabling clients.
UPDATE subscription_policies SET enforcement_enabled = 0, policy_version = policy_version + 1
WHERE id = 1 AND policy_version = 1 AND updated_by IS NULL AND enforcement_enabled = 1;
