-- Yadin forward-only migration 011: Google Sign-In identity linking & passwordless free self-signup
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)

ALTER TABLE users
    MODIFY COLUMN password_hash VARCHAR(255) NULL,
    ADD COLUMN google_sub VARCHAR(64) NULL AFTER email,
    ADD UNIQUE KEY uq_users_google_sub (google_sub);
