-- MariaDB 10.6. Additive, safe to resume after a partial DDL run.
CREATE TABLE IF NOT EXISTS admin_user_profiles (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  first_name VARCHAR(120) NULL,
  last_name VARCHAR(120) NULL,
  phone_e164 VARCHAR(16) NULL,
  birth_date DATE NULL,
  country_code CHAR(2) NULL,
  private_note TEXT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  CONSTRAINT fk_admin_profile_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_profile_version BIGINT UNSIGNED NOT NULL DEFAULT 1;
