-- Yadin forward-only migration 017: Vocabulary audit, duplicate merges, ghost archival, and relation cleanup
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)
-- Guarded for live revision >= 140 so clean fixture / pre-seed databases skip as a safe no-op.

START TRANSACTION;

CREATE TEMPORARY TABLE y017_env (
    rev_num BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y017_env (rev_num)
SELECT v.n
FROM (SELECT GREATEST(140, COALESCE(MAX(revision_number), 0)) + 1 AS n FROM vocabulary_revisions) v
WHERE (SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND active = 1 AND status = 'published') > 0
  AND (SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions) >= 140
  AND NOT EXISTS (SELECT 1 FROM vocabulary_revisions WHERE seed_version = 'rev_audit_017');

CREATE TEMPORARY TABLE y017_merges (
    old_pub CHAR(36) PRIMARY KEY,
    new_pub CHAR(36) NOT NULL,
    old_id BIGINT UNSIGNED NULL,
    new_id BIGINT UNSIGNED NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y017_merges (old_pub, new_pub)
SELECT v.old_pub, v.new_pub FROM (
    SELECT '27bc6876-2c5c-499b-86cd-3b9aad6bad5f' AS old_pub, '40f912fa-92ef-5352-a5a5-ae2d8b8794c6' AS new_pub
    UNION ALL SELECT 'd12cda86-9f2c-44bf-bdfe-df11d3f2c23f' AS old_pub, '7f8e35e7-a848-4967-918e-b7264a7adf48' AS new_pub
    UNION ALL SELECT 'cf9f0b43-11e7-407c-886e-2bfeaad3fba8' AS old_pub, '93150b00-140e-4b45-99cf-5549e2a888c5' AS new_pub
    UNION ALL SELECT '32eacec1-3d9d-486c-a39d-083179ac4bd0' AS old_pub, 'ffdc1700-114a-4aa1-996a-d1c73a1129b6' AS new_pub
    UNION ALL SELECT '21a9bd73-040a-4f55-9c4e-8f2bc361df51' AS old_pub, 'fb652edc-4d7d-5996-acbf-2a76078a86a4' AS new_pub
    UNION ALL SELECT 'fe0e877d-45f9-4568-af0d-76eab12cfb95' AS old_pub, '43db69b4-c3cb-5b6b-8b93-d5d43db03cc1' AS new_pub
    UNION ALL SELECT 'f9e175f0-6c6e-4dc0-bf27-9731a38855a1' AS old_pub, '3f639166-525b-4cb1-8629-8e9f1cd27ba2' AS new_pub
    UNION ALL SELECT '00d283de-5b0a-404b-aef4-a6addad3e75c' AS old_pub, 'a203e563-4586-55d5-b057-dbe4d733ea1c' AS new_pub
    UNION ALL SELECT '07d95ff5-17d8-410d-8451-bf2dc52f2a4f' AS old_pub, '53b42950-d3a7-53b0-864b-b1797a5bcce1' AS new_pub
    UNION ALL SELECT '8ee1ac79-3864-4912-a3e0-d8350ea8377c' AS old_pub, '048e4ac0-a1b7-52ea-acdc-ef2d0e82ae14' AS new_pub
    UNION ALL SELECT 'a6cab207-5c66-4ea5-a120-0967ad4b960e' AS old_pub, '3ae13bbc-d231-53b2-9222-69449cc1a84d' AS new_pub
    UNION ALL SELECT 'd30dcf18-a755-4c38-9589-6ba3777094c5' AS old_pub, '6e196ec2-1a96-4250-b4da-abf08e307d95' AS new_pub
    UNION ALL SELECT '31abe1fc-5378-4bc9-bc20-c0aec9d417c1' AS old_pub, '7e247f56-c4c7-546f-aad1-7ffbf8b77a4f' AS new_pub
    UNION ALL SELECT '071d9972-0066-448c-9035-950b67a35ade' AS old_pub, '116b6aab-5168-56d2-83ed-40062ce3d5d5' AS new_pub
    UNION ALL SELECT '6fd4739b-d4bc-42ae-a942-fe82dbca731c' AS old_pub, 'aa6b9e77-8e98-453b-af8a-b0802b5f42a4' AS new_pub
    UNION ALL SELECT '44ff3c5e-4b60-453d-98ff-cccef0c22367' AS old_pub, 'adb1b6f9-6a9c-551c-911b-fb095bcbba65' AS new_pub
    UNION ALL SELECT 'a2121db6-c4e4-4431-abe6-420c08946bc1' AS old_pub, '1228dff1-3fe1-4738-a537-6177323a1614' AS new_pub
    UNION ALL SELECT '3245bebf-2eca-4cdb-a154-78a9a3620d8f' AS old_pub, '9acc0bae-a06d-5636-ba60-559baa747362' AS new_pub
    UNION ALL SELECT '950176db-a162-40c2-94f6-8dcd4913ace6' AS old_pub, '905c3870-009b-4c58-9f97-ed4ebfcb4195' AS new_pub
    UNION ALL SELECT '7e9a8589-e5a9-4cdc-931a-b4636621282a' AS old_pub, '5758fc12-527d-5435-82e2-7424fa70027c' AS new_pub
    UNION ALL SELECT 'f13e2b3b-eb4e-40f6-8705-14d452de9875' AS old_pub, '01046223-0775-43a1-9910-2b81965718c7' AS new_pub
) v
WHERE EXISTS (SELECT 1 FROM y017_env);

UPDATE y017_merges m
JOIN concepts co ON co.public_id = m.old_pub AND co.owner_user_id IS NULL AND co.active = 1
JOIN concepts cn ON cn.public_id = m.new_pub AND cn.owner_user_id IS NULL AND cn.active = 1
SET m.old_id = co.id, m.new_id = cn.id;

-- Preserve user progress & review history across merged duplicate concepts
DELETE uls_old
FROM user_learning_states uls_old
JOIN y017_merges m ON m.old_id IS NOT NULL AND m.new_id IS NOT NULL AND uls_old.concept_id = m.old_id
JOIN user_learning_states uls_new ON uls_new.user_id = uls_old.user_id
    AND uls_new.concept_id = m.new_id
    AND uls_new.direction = uls_old.direction;

UPDATE user_learning_states uls
JOIN y017_merges m ON m.old_id IS NOT NULL AND m.new_id IS NOT NULL AND uls.concept_id = m.old_id
SET uls.concept_id = m.new_id,
    uls.concept_public_id = m.new_pub,
    uls.version = uls.version + 1;

DELETE uds_old
FROM user_difficulty_states uds_old
JOIN y017_merges m ON m.old_id IS NOT NULL AND m.new_id IS NOT NULL AND uds_old.concept_id = m.old_id
JOIN user_difficulty_states uds_new ON uds_new.user_id = uds_old.user_id
    AND uds_new.concept_id = m.new_id
    AND uds_new.direction = uds_old.direction;

UPDATE user_difficulty_states uds
JOIN y017_merges m ON m.old_id IS NOT NULL AND m.new_id IS NOT NULL AND uds.concept_id = m.old_id
SET uds.concept_id = m.new_id,
    uds.concept_public_id = m.new_pub,
    uds.version = uds.version + 1;

DELETE ufc_old
FROM user_focus_concepts ufc_old
JOIN y017_merges m ON m.old_id IS NOT NULL AND m.new_id IS NOT NULL AND ufc_old.concept_id = m.old_id
JOIN user_focus_concepts ufc_new ON ufc_new.user_id = ufc_old.user_id
    AND ufc_new.concept_id = m.new_id;

UPDATE user_focus_concepts ufc
JOIN y017_merges m ON m.old_id IS NOT NULL AND m.new_id IS NOT NULL AND ufc.concept_id = m.old_id
SET ufc.concept_id = m.new_id,
    ufc.concept_public_id = m.new_pub,
    ufc.version = ufc.version + 1;

UPDATE user_review_session_items ursi
JOIN y017_merges m ON m.old_id IS NOT NULL AND m.new_id IS NOT NULL AND ursi.concept_id = m.old_id
SET ursi.concept_id = m.new_id,
    ursi.concept_public_id = m.new_pub,
    ursi.version = ursi.version + 1;

UPDATE user_review_history urh
JOIN y017_merges m ON m.old_id IS NOT NULL AND m.new_id IS NOT NULL AND urh.concept_id = m.old_id
SET urh.concept_id = m.new_id,
    urh.concept_public_id = m.new_pub;

-- Archive merged old concepts and ghost entries (soft archive, preserving FK integrity)
CREATE TEMPORARY TABLE y017_archive (
    public_id CHAR(36) PRIMARY KEY,
    merged_into_public_id CHAR(36) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y017_archive (public_id, merged_into_public_id)
SELECT old_pub, new_pub FROM y017_merges WHERE old_id IS NOT NULL AND new_id IS NOT NULL;

INSERT INTO y017_archive (public_id, merged_into_public_id)
SELECT v.public_id, NULL FROM (
    SELECT '877c362e-8982-4a17-89eb-6336cffcb68f' AS public_id
    UNION ALL SELECT '569327be-7849-47e1-abd4-dda2b6f22dde' AS public_id
    UNION ALL SELECT 'bc7600d0-dcd1-48c7-9637-5609eee257fc' AS public_id
    UNION ALL SELECT '4afc1033-4cac-4e5b-95a8-c7cc45f7c40e' AS public_id
) v
WHERE EXISTS (SELECT 1 FROM y017_env);

UPDATE concepts c
JOIN y017_archive a ON c.public_id = a.public_id
SET c.active = 0,
    c.status = 'archived',
    c.deleted_at = COALESCE(c.deleted_at, UTC_TIMESTAMP()),
    c.version = c.version + 1
WHERE c.owner_user_id IS NULL
  AND (c.active = 1 OR c.status <> 'archived');

-- Delete obsolete / junk / duplicate Persian translation rows (no table FKs contents.id)
DELETE ct
FROM contents ct
JOIN concepts c ON c.id = ct.concept_id AND c.owner_user_id IS NULL
WHERE EXISTS (SELECT 1 FROM y017_env)
  AND ct.public_id IN (
    '0c26309c-f389-53f4-ac9e-3f6bfc3ba93a',
    '52a5f552-e62a-4241-873c-65c5bfb6974d',
    '6a2454c9-b60a-4ee2-abf2-84cf88e84856',
    'c483a943-c0f2-4297-8f9c-a322a7fcc657',
    '1b912578-620f-412b-8bd0-4d43f75e912c',
    'e0558a14-b5f7-4558-93de-7806eb278f61',
    '99bb5fba-84ec-46ab-9057-b2d00a25e273',
    'e82ec615-cdb8-42ba-acef-5f1f04e53f45',
    '7c732c47-c463-46cb-966f-67b16e99af89'
);

-- Update refined / corrected Spanish terms and Persian translations
CREATE TEMPORARY TABLE y017_ct_updates (
    content_pub CHAR(36) PRIMARY KEY,
    new_text TEXT NULL,
    new_idx INT NULL,
    new_note TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y017_ct_updates (content_pub, new_text, new_idx, new_note)
SELECT v.content_pub, v.new_text, v.new_idx, v.new_note FROM (
    SELECT '036e0e09-b510-55a6-a893-40d63da7ebc6' AS content_pub, 'لگن و پهلو' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '0427380a-598e-4714-96fd-8f3d7c9829d1' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '06898f7c-2e2e-415a-8e1f-963c25a846cf' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '06941fe8-58d9-4915-81cb-4f61d29c7fc3' AS content_pub, 'ریاست یا اداره مرکزی (مانند اداره راهنمایی و رانندگی: Jefatura de Tráfico)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '07b3d3b0-91a5-497d-8033-4d70ae086dd0' AS content_pub, 'سیستم الکترونیکی پایش و هشدار نقطه کور (BSD یا BLIS)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '08f43dbc-3347-43c7-ba13-a9cc9c788a97' AS content_pub, NULL AS new_text, 4 AS new_idx, NULL AS new_note
    UNION ALL SELECT '0a04dce1-72af-4767-b2ca-7893240b2ae8' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '0ce0896d-d49d-4b2f-92ad-207baee18e7f' AS content_pub, 'سرد بودن / احساس سرما کردن' AS new_text, 4 AS new_idx, NULL AS new_note
    UNION ALL SELECT '0d15e8d0-be88-4f01-8e43-5e561f609dc2' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '0d5e1ba6-779c-4169-8a6e-b2526b408862' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '0f54bd4d-57f4-45af-8657-6708934374ad' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '0faf5fe6-2c37-4f1f-8fd5-7b8622238e28' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '10549dc6-4f9d-4942-abe7-2f537cc79962' AS content_pub, 'رقصنده در طول اجرای فلامنکو با جذابیت بسیار کمر و لگنش را حرکت داد' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '10ea5be6-6326-4de4-86c3-1d1775309220' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '10f61856-b826-493e-a6a8-24b8d5c52101' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '10f87391-5954-4f5f-b89c-baecde6910fc' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '12430673-838e-4016-9952-6471fdbd4313' AS content_pub, NULL AS new_text, 8 AS new_idx, NULL AS new_note
    UNION ALL SELECT '1499ec90-d14c-478b-8879-a54e5c475f56' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT '15bc780b-b689-4293-9ef7-fe305eff1258' AS content_pub, 'بی‌پروا و خطرناک' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '17b80dbb-18fd-4a6c-b3e7-b390e237f06f' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '1a9e7f3e-8f72-4d21-9e90-1d40aad2cec4' AS content_pub, 'پایداری و تعادل' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '1af684a6-6df9-40c8-9b49-5bdcbdd00f7f' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '1b3859ad-00b7-4293-9063-350beb9b254a' AS content_pub, 'محرومیت قانونی از حق (مانند گواهینامه یا شغل)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '1ccfc7fd-65f3-4afa-ac1f-ed9a142cf631' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '1e01ad4c-498a-4a31-9632-e2f2fc00a67f' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '1f67e886-ae9b-42a1-b0ad-899e874cf95b' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '20662d39-6e79-4c0c-a736-8efa273ba8b4' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '21b177b3-5850-4e41-90f3-b4e8136a4ae2' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '21be2005-8307-45a2-8e6d-5dd09e0676fa' AS content_pub, 'سیستم الکترونیکی پایش و هشدار نقطه کور (صورت نادرست monitorización)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '249186cd-851b-41a5-b492-5f8657dffdd2' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '27340693-92fb-445d-8776-b60f713f1fd8' AS content_pub, NULL AS new_text, NULL AS new_idx, 'فرم جمع: Avisadores de radar (هشداردهنده موقعیت رادار (سیستم‌های مبتنی بر GPS که مکان دوربین‌های ثابت را از روی نقشه اعلام می‌کنند و مجاز هستند))' AS new_note
    UNION ALL SELECT '278213fc-eb15-4c70-84bd-8da9bd27801a' AS content_pub, 'بایست (امر فعل parar)' AS new_text, 4 AS new_idx, NULL AS new_note
    UNION ALL SELECT '27a667be-b912-4a40-8ae5-f05a1ccc42f1' AS content_pub, 'حذفی (مرحله یا خطای حذفی)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '289ec583-1019-48df-9532-79bf55ab95a9' AS content_pub, 'دستی (جمع مؤنث/اهرم‌های دستی)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '2afb73b1-184a-4eda-b298-f71a8286321a' AS content_pub, 'سیستم موقعیت‌یاب جهانی و مسیریاب ماهواره‌ای (GPS)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '2cd3443d-ffa8-49f9-9686-0143fd27f730' AS content_pub, 'عرضی (جمع؛ از جمله خط‌کشی‌های عرضی)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '2f3586fe-bdcf-490e-aff7-dd0e8dab4bd2' AS content_pub, 'خون‌ریزی‌ها' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '32f2e162-5a91-4bec-ba4e-d4a4fa9a215f' AS content_pub, 'اجرا و پیاده‌سازی' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '332bd57d-5721-4a9a-a69b-bd5f62db79f9' AS content_pub, 'پایگاه و بانک اطلاعاتی خودروهای دارای بیمه‌نامه (FIVA)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '34dffca2-3f65-418e-b7cb-425c8d4fdeeb' AS content_pub, 'سیستم‌ها و ویژگی‌هایی که از بروز حادثه جلوگیری می‌کنند' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '34e6f261-8fc2-484e-86bc-c727d9396cd7' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '35e51743-91eb-42e5-ad62-c2e74b1966bb' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '39b5857a-d28c-4b98-9736-d17a1b625fb3' AS content_pub, NULL AS new_text, 4 AS new_idx, NULL AS new_note
    UNION ALL SELECT '3a3ab763-0310-4096-b683-2348c66bbb9b' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '3a9cd7be-6c8c-4cf4-9c2d-8cd10a1f4665' AS content_pub, 'سیستم هیدرولیک یا روغن‌فشاری' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '3bf09746-b81c-4070-b413-3007b8a59d0e' AS content_pub, 'چراغ جادو (استعاره یا اصطلاح آموزشی)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '3c9d8e85-f2e4-417e-9ee4-aa1fa7a747cf' AS content_pub, 'سیستم راداری پایش مسیر و هوا' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '3d5a4fc9-39a3-4eb5-9333-350a8f3c19c8' AS content_pub, NULL AS new_text, 6 AS new_idx, NULL AS new_note
    UNION ALL SELECT '3eb871aa-293d-528d-996d-0a6f7b2611cc' AS content_pub, 'با وجود این (فقط در عبارت sin embargo)' AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '3fd7e19e-bc97-46aa-92ff-9e81fd4c7c0e' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '3fe26e4c-d6b5-493a-9520-dfac5ce8bf98' AS content_pub, 'Arcén intransitable' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '40e3e9fa-61a2-536b-94d5-3c3ff29fd5ec' AS content_pub, 'های من / ـَم (صفت ملکی جمع با mis: mis casas)' AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '41dbc022-ecfa-4a33-b69d-8fe3e534d06d' AS content_pub, 'عصر امروز / امروز غروب' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '4267aef7-a6dc-4e9f-a6c8-a8b1a565e919' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '43694b59-d3bc-4e28-ba83-a712b9d7849b' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '43a30f08-e88f-4b3b-8e70-6776e3fa8631' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '47be92d7-7750-46a5-a9e8-cb24a99b147d' AS content_pub, 'سیستم تماس خودکار اضطراری در تصادفات خودرو' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '4a2d66db-b807-4891-96c1-bec843e82e66' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '4b08d4fa-2f03-53cb-8d25-12db9f14238d' AS content_pub, 'مال من / ـَم (صفت ملکی برای اسم مفرد: mi casa)' AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '4b2ab396-1098-4c63-9023-d05768e72737' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '4ba81d53-b568-5aaf-a6cb-3dd62022fab1' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT '4bd53744-e1c2-482b-a40c-dd4fbf9d91c4' AS content_pub, 'کلاس تمرینی عضلات پایین‌تنه، شکم و پا (GAP)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '4c478333-20a2-4705-b424-7287e8976030' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '4c8a12ac-42d9-4b30-a518-f909c194c4bf' AS content_pub, 'آسیب‌پذیر (عابران، دوچرخه‌سواران و افراد کم‌توان)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '4cf87bf3-2fbd-4a64-811f-a37b66ac63f6' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '4e87e1c5-e602-4141-b192-2d762198c05a' AS content_pub, 'اشباع و تراکم بیش از حد (از جمله در ترافیک)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '4f29d925-a5f8-563d-a657-2fb3e2526e8b' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '4fc483f8-5463-4da5-bc90-c8269369707a' AS content_pub, 'خواندن (متن)' AS new_text, 4 AS new_idx, NULL AS new_note
    UNION ALL SELECT '5533a622-c6ed-4743-b4e1-64ba056317f0' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '55de3834-2bca-4770-adbc-130b99cdb870' AS content_pub, 'دکمه یا سیستم تماس خودکار اضطراری خودرو (eCall)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '5686ecde-e816-4758-a21f-322c7b26175c' AS content_pub, 'زردها (جمع مؤنث؛ از جمله خط‌کشی‌های زرد)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '5b1bc541-5a00-406c-8d83-30ef56dac5a7' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '5d55712f-3fe7-4172-8591-8901ad4fff03' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '5df09f89-542a-4f03-90fa-2ec09a5bdf6d' AS content_pub, 'عبور و گذر / گذرگاه جاده از داخل شهر' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '5dfae047-dfbf-4193-87e1-571cf0a84c99' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT '5e2ef4d5-5d8d-4035-9519-be331a2826cf' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '5fd90450-9108-4ff1-8c0a-32fa0f6d94a9' AS content_pub, 'روش مورس و پرچم‌های علامتی دریایی (در ریشه‌شناسی)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '604eddc6-a45d-4cdf-8b1c-43d3c4477b3d' AS content_pub, 'چرخه / دوره زمانی' AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '60cf7124-c7c2-4b21-b4e7-2c48b92a2aba' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT '61f44911-8f83-4413-8d4d-c799ded08082' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '6218f799-f75b-40ea-aa6d-b61cce95b02c' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '6259d1c2-1f69-49f5-83b9-361555f720c8' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '6288e6fe-1d3c-40ea-b75a-c303ba8ce62a' AS content_pub, 'سیستم خودتراز (حفظ تعادل خودکار در اسکوترها و سگ‌وی)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '62b3fab1-e646-4135-8087-1f7837c9abcc' AS content_pub, 'کشش (اصطلاح تمرین بدنسازی)' AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '63e1e341-27fb-4209-b577-ccb9a46796ca' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '64c1cd8f-e089-5a68-afde-e2d51396a042' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '65a61398-456a-4a85-a279-0d570883977d' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '65b57825-8a84-471c-95fe-99e57cee7a89' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '65e1c48e-da61-4959-a4ab-ca7c6b29c32f' AS content_pub, 'مدارها و سیم‌کشی برقی خودرو' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '66e5b8f9-e811-420f-87d0-3aec3cfaafa2' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '6a2511c6-49d2-46b9-a32f-a08e715382e3' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '6a82656f-dcf8-4917-b117-b071dd8ed571' AS content_pub, 'سیستم ممانعت از قفل‌شدن چرخ‌ها هنگام ترمز شدید' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '6b35f66c-0287-4455-9ad3-3a543746fb5b' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '6ca34f65-1743-4fc6-8338-ea8ce9ecbf6d' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '6d3d5091-ec77-4222-b293-9c4b05fe9109' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '6e1fe9a4-3c67-4cf1-b863-84753692f9a9' AS content_pub, 'مجوز و گواهینامه (مثلاً گواهینامه رانندگی یا کار)' AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '6fe9f957-4dcf-5990-a43a-9e9d2235fb24' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT '701f3b6c-4680-466a-ad53-e6bae3f3cfca' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '705d3b98-5081-427c-817e-5839947f668e' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '70bc6172-4dd4-4c2b-b514-bde991a43b08' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '74a0a2b3-85b2-5d0e-9ff1-328aeb713e96' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '74b629be-efc4-4640-99dd-b49467a7cb3f' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '75aedbee-a364-43ff-b81f-f24e848c0480' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '777be9e2-aa38-4ff3-b6ec-07685de0c243' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '781c7d5e-4039-45f9-9586-434f9391a976' AS content_pub, 'سوختگی‌ها' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '7bcd0800-9e3a-4f87-a4d6-aa3cf7b6bc0d' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT '7d22e308-f613-4350-98f3-db0b56c79d35' AS content_pub, 'خوانش / قرائت' AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '81ceb192-9c19-432b-a421-9467a1197047' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '825c4f2f-9a2d-4ef2-ab02-c97e97e61f4e' AS content_pub, 'طولی (جمع؛ از جمله خط‌کشی‌های طولی)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '83eb0dee-ce0c-4b63-b377-077b5cd845b4' AS content_pub, 'داروها (داروهای درمانی؛ از جمله بررسی اثر آن‌ها بر رانندگی)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '84598a6a-f547-48f7-9b17-917ee9f92aeb' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '85a881b1-87ff-44a4-af1d-988ac799cb6b' AS content_pub, 'سیستم پایش و هشدار نقطه کور (BLIS)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '860de409-6e3c-4acf-a4fc-e7b73efe189d' AS content_pub, 'سیستم انتقال قدرت به تمامی چرخ‌ها' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '873b8f89-bc15-44cd-a6be-1404368ac95c' AS content_pub, 'خیلی دوست دارد / خیلی خوشش می‌آید' AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '87f1eb1d-edf0-4df6-95f0-ce7fc531ae93' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '881eb754-93c7-42d0-a589-a7071da64ad3' AS content_pub, 'تجهیزات مهار و ایمنی کودک در خودرو (صندلی مخصوص کودک)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '8869517a-6be4-5f52-add9-2fd5287ddaed' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '88a5f814-5295-45c8-9d0b-6f99e5e27dbe' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '891e89b5-bd64-4f96-af0b-d21dec8d9512' AS content_pub, NULL AS new_text, 5 AS new_idx, NULL AS new_note
    UNION ALL SELECT '8ad04f4b-ebe4-5592-9670-8056cf608f19' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '8b043f2e-c86c-44a8-9614-4391d601c9c7' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '8b8dd213-a11d-49e4-abc0-61b69c3fd2ce' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT '8d8009b0-540e-4676-973e-9a24e7a0b16d' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '8d91b19f-0fe8-459a-aaad-9de0b543ba8b' AS content_pub, 'مجاور و چسبیده (مانند لاین مجاور)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '8ea72ce5-f4ea-4384-84a5-4585396f13b1' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '8ec9065e-61b9-43ce-939a-1ea679a15cde' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '921595bb-9921-43c4-8cdf-f7997b4992e5' AS content_pub, 'تمبر پستی' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '924b775f-4be7-42d5-986a-21035612c593' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '9586ea95-73d6-46e3-8f3a-9084a1200f8f' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT '95ae9871-54ba-42cd-b981-37527eae59e8' AS content_pub, 'شیفته می‌سازد / مسحور می‌کند' AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT '9745cd7b-8940-4481-bf1a-6fad150c58ff' AS content_pub, 'مجوز خودروی کرایه با راننده (تاکسی اینترنتی نظیر اوبر و کبفای)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '97e2480e-3738-49f0-94d5-20d8d188e7fc' AS content_pub, 'شوک (شوک پزشکی یا روانی)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '9925095e-df10-412e-890d-896dd5ddcc9b' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT '9ca8793d-8002-4341-9f53-b2a3581acd6c' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '9ce96993-968f-4ad2-97e8-c1d892cdb59a' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT '9cfe9483-6cc0-4438-baad-660e7da4cb73' AS content_pub, 'سیستم‌های پیشرفته کمک‌راننده (ADAS)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '9d2560c4-b9a3-407f-b923-d197149ce4a6' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT '9e74994b-d50d-4845-83a8-f910c0929a92' AS content_pub, 'سیستم کمکی شروع حرکت در شیب و سربالایی (Hill Start Assist)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '9e80b69e-308f-4c27-b0d6-acdeee714f24' AS content_pub, 'اشباع‌شده و کاملاً پر' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT '9f4bdba6-d553-4065-8839-c6ee08e7e746' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'a1d85d22-129f-4efe-a3b5-7950f4a4cdd2' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'a4f216ca-f13c-490e-9c3e-8bf566cc91a7' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'a553019e-f21a-4833-b9bd-2ad330cefa3f' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'a564b45f-b1d9-4a34-9412-629e5ae5795b' AS content_pub, 'ضدیخ (سیستم یا مایع ضدیخ)' AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'a591eddb-77a5-4554-8674-223901e7ca94' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'a5a298b2-0168-4cee-899d-9b72aef6d3b4' AS content_pub, 'سیستم کمکی جلوگیری از عقب‌روی خودرو در سربالایی (Hill Hold)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'a5d07fff-05b3-4f7b-8d9b-a277909b8af9' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'a6044aca-a2f1-4593-84a4-bc067dfb3e51' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'a73bb521-612b-4cfd-8948-e9d0bf2d5c6e' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'a93bb680-182d-5632-8345-ca6bd7eea675' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'aa4a1235-36d3-4633-936a-2e192ae27b19' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'aa8c9bb4-568d-47df-93fa-88b49a7fff8c' AS content_pub, NULL AS new_text, 7 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'ab44c498-f9a6-4347-a2e8-c4fc6c672a84' AS content_pub, 'سنگ‌فرش یا آسفالت (سطح مسیر)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'ad54b842-9f07-4348-af00-8b4c51a7321e' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'ad840c61-6d8d-5715-8be3-7626db816077' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'afd99f02-a5e4-449f-ad2a-6a31b45296cd' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'b1265821-f1d9-4732-aaf6-d385cf0a11b5' AS content_pub, NULL AS new_text, 6 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'b13016f6-ebfd-4bf9-8495-9e93307c9d36' AS content_pub, 'کیک‌بک پایین‌تنه سیم‌کش' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'b13540c8-2771-41d0-8f51-cb029af14580' AS content_pub, 'سرنشین / ساکن یا متصرف مکان' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'b3e7cc4c-9f46-4db7-b2a4-cd72ec1e6f7e' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'b7b55b57-3152-5bc4-acdd-120669704f72' AS content_pub, 'نشیمنگاه' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'bbbfd8bf-60f8-41bf-9bbf-94dfed84c7bf' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'bcc90ca0-bd6b-4eba-82f4-5664c1905835' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'bdfea9c4-840e-424b-a51d-021eb4f8865a' AS content_pub, 'سیستم تقویت قدرت فرمان' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'be28d1ed-2db8-4695-bc92-16e7dd6b60c8' AS content_pub, NULL AS new_text, 4 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'bf1bf25b-f43a-4a34-bac3-e52cc4dde8eb' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'c00affd8-1f1b-485f-9e78-bb6b8e02b325' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'c05aaf46-d710-44f7-a8dd-12e66c5debef' AS content_pub, NULL AS new_text, 5 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'c072651b-b217-48e8-bc48-e94a9c2c08df' AS content_pub, 'چینش، آرایش و توزیع (از جمله چیدمان بار)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'c0b6176d-61b8-4e6d-bb46-7af368f90642' AS content_pub, NULL AS new_text, 5 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'c287bdb4-54fa-4a8c-8bae-3ddb83abcf00' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'c4af425b-c55f-46eb-97bc-73300b536ace' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'c5870608-ac48-49cf-b1c0-ed6a98001da6' AS content_pub, 'restrictiva' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'c692f497-3cd8-418e-bfa2-3e5b1a51f892' AS content_pub, 'شوخی نبودن و دست‌کم نگرفتنی بودن (به معنی چیز بسیار مهم، جدی یا ارزشمند بودن در جمله منفی)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'c6a1d419-26b3-45f3-8133-2e9915699e95' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'c7c6cccb-2aed-4d37-9861-522995d6e0b8' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'ca9e0f68-e5d3-5292-8b5c-6f5ee3571eb9' AS content_pub, 'حقیر و پست' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'cb2941ac-ca2e-506d-ac87-26c7ad46ebfb' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'cbd37ef8-51e0-44fc-ac92-0fa33a4255a3' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'cd689ca3-33e2-4bd6-89a2-12f32d776c55' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'ce731f58-8aa4-46a7-acd6-1b3635871cf4' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'cedf5faa-35f8-454f-8bf1-8b97acfbddcc' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'd14df39b-3bc2-47df-b8df-f2b5f30470c4' AS content_pub, 'بی‌حرکت‌سازی یا توقیف (خودرو یا عضو آسیب‌دیده)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'd229bf49-69c3-4138-95fd-ce4c5ce8db57' AS content_pub, 'سیستم ثبت سوابق رانندگان متخلف' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'd3473fc1-38fb-44cc-8798-df2989c11d70' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'd537c3ea-bc48-4e7a-b405-193733a9a3cc' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'd5a165bb-ddfd-425a-8e88-306dc4bd4203' AS content_pub, 'سیستم‌های کمکی رانندگی (تجهیزات کمکی هوشمند)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'd6cb6a1d-c79f-4b80-9944-d8096764dd6b' AS content_pub, 'سیستم پرداخت الکترونیکی و خودکار عوارض آزادراه بدون توقف' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'd701fbe1-eafe-406c-acb5-a6b571692b02' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'd8c69ef3-1986-45c4-87e0-3a092994bcf7' AS content_pub, 'No ser moco de pavo' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'd905d32e-9fc4-4b47-a683-d60e022a9ba3' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'd9a5baf9-a540-439a-a790-0b5d2f91a545' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'dc66f2b6-058a-4b53-999f-3b2cb888fa78' AS content_pub, 'تجهیزات و سیستم‌های شب‌نما' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'dc8b8fcb-2a4e-4674-98cf-61a1d5de512c' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'ddb178a4-8de2-40c9-99ab-9f9779a6805c' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'deca59f1-e187-4ac5-8c82-61189cb36d07' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'df98720a-17e1-4368-bc00-0a127164c68d' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e0c473cf-d1cd-43b0-bfe5-9433d07dbcb4' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e0dd2bad-93ce-545b-bffa-d0a96000eb72' AS content_pub, 'با این حال (فقط در عبارت sin embargo)' AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e218a2f0-818e-4281-9e36-ac4afb180eda' AS content_pub, 'antihielo' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e22c557e-72fa-49f2-a548-ab82c44140c8' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e309e375-0cde-42c9-9135-bbaca23023c5' AS content_pub, 'هم‌زیستی و تردد مشترک' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e3164af8-acba-4162-95b3-febf25e7da13' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e3fbad43-43a8-430c-b7bc-3ab88fb793ef' AS content_pub, 'عقب‌نشینی، برداشت یا ضبط (مانند توقیف یا کسر امتیاز گواهینامه)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e42eff21-4696-4178-8b7b-87521ed99148' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e47ce024-1ca4-4ed5-9a06-10e4a69ef627' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e5bddaf3-bf23-4245-a221-e8a9a080e07f' AS content_pub, 'a punto de' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e628d723-4f0f-4599-8ff6-7c3367ff7ac4' AS content_pub, NULL AS new_text, 5 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e71b3bd6-24df-4f22-855f-0bd85ed5bffa' AS content_pub, 'محاسبه و شمارش' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e79e51d6-2df4-4460-92be-038b887b818e' AS content_pub, 'بازیابی و احیا (از جمله بازیابی امتیاز گواهینامه)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e7bf811a-4ade-4d79-909e-5c4d27373427' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e85c9b33-ef9e-421a-9011-1c1599ee3043' AS content_pub, 'تقاطع‌ها / مربوط به تقاطع‌ها (از جمله عبور از تقاطع‌ها)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'e94c83f2-c184-455c-bac5-1f0b773ddf49' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'ea0acfb8-c167-49f3-b895-6168d0caf1bc' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'ebfa9a16-69de-4fc9-8bf1-934e6777dfa5' AS content_pub, NULL AS new_text, 5 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'ed78df02-3ad5-4e35-8fda-0d85c3186101' AS content_pub, NULL AS new_text, 5 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'efcf2834-4fe6-4ef4-b12a-c825d019be54' AS content_pub, NULL AS new_text, 6 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f11c3cd8-b3d9-41a6-a79d-df32de5a638f' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f187b8a7-e7da-4044-a9ea-b8ea0737e2ac' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f1f6e556-00f0-4415-8810-b9820459cac0' AS content_pub, 'دستگاه ردیاب رادار پلیس' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f2d6d115-ea81-434f-9bbd-77ba3976d6d3' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f302f6db-a60a-43f4-8381-c99f971d0a75' AS content_pub, 'کاربر سیستم یا استفاده‌کننده از راه و خدمات عمومی' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f32142fe-0008-4324-ad2b-cca07aeb20e2' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f3a4de34-117e-4ffd-947e-216340cb049d' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f3d69957-befa-4e12-8c87-8df083e4efd6' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f4e132dc-aebb-4a98-8e76-92152bcc58fa' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f517cb1b-2622-4c92-913e-bdb60b6359d7' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f597ae35-7b14-407e-9b19-8ebe4984f718' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f6074119-ee06-4d12-a425-8a8457edfd56' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f755b8b9-55e0-4484-89a4-b9f5c4f682c9' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'f925ed28-439a-41e5-95df-3b4bb1139efa' AS content_pub, NULL AS new_text, 1 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'fa2ba7fb-c804-4517-a21b-4dad17692606' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'faa23367-fa8b-44fc-9930-7e2d4f5e164e' AS content_pub, NULL AS new_text, 0 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'fb756805-505e-45a0-9fc8-61c7e141e079' AS content_pub, NULL AS new_text, 2 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'fb7ea65a-3acd-429f-91b2-9d74c941e2ef' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'fca31d21-f352-4b56-8a36-6241c600869d' AS content_pub, 'حرکت پل عضلات پایین‌تنه (Glute Bridge)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'fcbf5b10-8f89-4154-a220-9b02d4272a2f' AS content_pub, 'موقعیت‌یابی جغرافیایی (سیستم ارسال موقعیت مکانی اضطراری)' AS new_text, NULL AS new_idx, NULL AS new_note
    UNION ALL SELECT 'fd27ccea-631f-4a0a-911d-e5f7579a3f73' AS content_pub, NULL AS new_text, 3 AS new_idx, NULL AS new_note
    UNION ALL SELECT 'ff2d2122-4aa0-4b6d-aed0-6ba2b51d87a2' AS content_pub, NULL AS new_text, 4 AS new_idx, NULL AS new_note
) v
WHERE EXISTS (SELECT 1 FROM y017_env);

UPDATE contents ct
JOIN concepts c ON c.id = ct.concept_id AND c.owner_user_id IS NULL
JOIN y017_ct_updates u ON u.content_pub = ct.public_id
SET ct.content_text = COALESCE(u.new_text, ct.content_text),
    ct.canonical_key = LOWER(TRIM(COALESCE(u.new_text, ct.content_text))),
    ct.translation_index = COALESCE(u.new_idx, ct.translation_index),
    ct.note = COALESCE(u.new_note, ct.note);

-- Insert missing Persian translations on merged target concepts
INSERT IGNORE INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, note, translation_index)
SELECT
    v.ct_pub,
    c.id,
    'fa',
    'translation',
    v.txt,
    LOWER(TRIM(v.txt)),
    NULL,
    v.idx
FROM (
    SELECT '5f8c9b6d-e8bf-5b81-b866-2da6a86f1ecc' AS ct_pub, 'ffdc1700-114a-4aa1-996a-d1c73a1129b6' AS c_pub, 'جلویی (چراغ جلو، محور جلو یا پیشین)' AS txt, 2 AS idx
    UNION ALL SELECT 'a73025fc-36a4-58d4-91bc-c2467cc6a128' AS ct_pub, 'fb652edc-4d7d-5996-acbf-2a76078a86a4' AS c_pub, 'سیستم جرقه و احتراق (el encendido)' AS txt, 3 AS idx
    UNION ALL SELECT '3ebf7444-9b3e-5b49-933f-bc62d3b85c90' AS ct_pub, 'a203e563-4586-55d5-b057-dbe4d733ea1c' AS c_pub, 'معدن‌کاری و صنعت استخراج معادن (la minería)' AS txt, 2 AS idx
    UNION ALL SELECT 'dde6b743-a794-527f-b907-e73222116995' AS ct_pub, '9acc0bae-a06d-5636-ba60-559baa747362' AS c_pub, 'تهی' AS txt, 3 AS idx
) v
JOIN concepts c ON c.public_id = v.c_pub AND c.owner_user_id IS NULL AND c.active = 1
WHERE EXISTS (SELECT 1 FROM y017_env);

-- Bump version on global concepts whose contents were changed
CREATE TEMPORARY TABLE y017_ct_touched (
    concept_pub CHAR(36) PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO y017_ct_touched (concept_pub)
SELECT DISTINCT c.public_id
FROM concepts c
JOIN contents ct ON ct.concept_id = c.id
JOIN y017_ct_updates u ON u.content_pub = ct.public_id
WHERE c.owner_user_id IS NULL AND c.active = 1 AND c.status = 'published';

INSERT IGNORE INTO y017_ct_touched (concept_pub)
SELECT v.c_pub FROM (
    SELECT '10a1eb04-7e7b-4b67-9f56-b96b630cec69' AS c_pub
    UNION ALL SELECT '159d2a39-ccd3-41fe-b1ae-c3a72c76baca' AS c_pub
    UNION ALL SELECT '1a0eb7cc-31e3-42aa-90e5-32083efa19f3' AS c_pub
    UNION ALL SELECT '1dabccf8-48de-4110-847c-df0174371b5b' AS c_pub
    UNION ALL SELECT '2107dd9d-2973-5ab9-96cb-c6a3da7e8fb4' AS c_pub
    UNION ALL SELECT '49ac06aa-a0ad-4189-93a3-8ebc1991bf08' AS c_pub
    UNION ALL SELECT '6af1b14a-21bd-4de9-a142-6a70d3a72825' AS c_pub
    UNION ALL SELECT '9acc0bae-a06d-5636-ba60-559baa747362' AS c_pub
    UNION ALL SELECT 'a203e563-4586-55d5-b057-dbe4d733ea1c' AS c_pub
    UNION ALL SELECT 'e3e65d7e-a742-5b19-ab4b-74ae62b6e200' AS c_pub
    UNION ALL SELECT 'fb652edc-4d7d-5996-acbf-2a76078a86a4' AS c_pub
    UNION ALL SELECT 'ffdc1700-114a-4aa1-996a-d1c73a1129b6' AS c_pub
) v
WHERE EXISTS (SELECT 1 FROM y017_env);

UPDATE concepts c
JOIN y017_ct_touched t ON t.concept_pub = c.public_id
SET c.version = c.version + 1
WHERE c.owner_user_id IS NULL AND c.active = 1;

-- Soft-delete invalid CONTRAST, false prefix/semantic ANTONYM, and false-homonym SYNONYM relations
CREATE TEMPORARY TABLE y017_rel_delete (
    rel_pub CHAR(36) PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y017_rel_delete (rel_pub)
SELECT v.rel_pub FROM (
    SELECT '00ceba27-ec09-4aee-b9da-e7359d4b02c9' AS rel_pub
    UNION ALL SELECT '0145eab7-6c5e-4d37-8aac-da44409b4409' AS rel_pub
    UNION ALL SELECT '02679920-e6ba-4794-a6a3-6284d356af7e' AS rel_pub
    UNION ALL SELECT '02e9707e-e8c4-4de1-b2c0-f525bb88e204' AS rel_pub
    UNION ALL SELECT '030ef46e-d158-4439-bed2-255b47f21d68' AS rel_pub
    UNION ALL SELECT '0319e3c5-74d4-42de-b878-6bdceb4c5916' AS rel_pub
    UNION ALL SELECT '033da0d4-7f9a-4689-9345-1750db6a2d0b' AS rel_pub
    UNION ALL SELECT '03994324-c590-4133-9c0f-a203b3f4c072' AS rel_pub
    UNION ALL SELECT '041d1771-31f4-4ee5-a371-bf17e976161f' AS rel_pub
    UNION ALL SELECT '0480f883-c657-403e-a37f-9fe83a47d5ea' AS rel_pub
    UNION ALL SELECT '054ecb43-6965-454a-bf33-b85665e60f81' AS rel_pub
    UNION ALL SELECT '058b8790-1cb7-45f1-967e-b04e53e7647a' AS rel_pub
    UNION ALL SELECT '05d5834e-275a-471d-bbf6-1bfe1c92d81a' AS rel_pub
    UNION ALL SELECT '068690f9-3907-4a26-9f6d-0fca379b5f03' AS rel_pub
    UNION ALL SELECT '0698a048-e16f-45de-8cba-c95c233732ad' AS rel_pub
    UNION ALL SELECT '0735364b-d2d7-4b23-bfbe-552e6038ba46' AS rel_pub
    UNION ALL SELECT '082e202f-4645-45b8-be10-142fd826c326' AS rel_pub
    UNION ALL SELECT '0975d375-3fb8-47dd-99c5-93cc43baea1d' AS rel_pub
    UNION ALL SELECT '0986bc16-f16e-4843-ad43-ad59e5433a80' AS rel_pub
    UNION ALL SELECT '099cf352-78fc-44a4-96ee-0cbf9af3a9b7' AS rel_pub
    UNION ALL SELECT '0a4fd99d-851a-4977-9792-0a79e80a9bd3' AS rel_pub
    UNION ALL SELECT '0b431dc2-2189-4a0b-b110-ca9a0a0fe11f' AS rel_pub
    UNION ALL SELECT '0c114f70-0bbc-4350-bfb4-a2ab57e71009' AS rel_pub
    UNION ALL SELECT '0c1e9c21-f5d2-48e9-b8f8-da6189ddfed5' AS rel_pub
    UNION ALL SELECT '0c3f9715-e0d2-4de0-a867-7738d7e888c7' AS rel_pub
    UNION ALL SELECT '0ceb1127-4d5b-4903-a538-4fb8f5896465' AS rel_pub
    UNION ALL SELECT '0e2952eb-da0c-452f-a3fe-0769f4c37c70' AS rel_pub
    UNION ALL SELECT '0f7fc612-abd0-4dee-9df8-cc4b7ad61092' AS rel_pub
    UNION ALL SELECT '10c7b6d1-87d0-416f-9e86-b27380a6086d' AS rel_pub
    UNION ALL SELECT '10d3cd83-930e-4405-b653-9c1252048f52' AS rel_pub
    UNION ALL SELECT '11b9d8d5-7931-4ad4-a82e-855c59b33047' AS rel_pub
    UNION ALL SELECT '12886d6d-f688-4e82-a4c7-c0dc47069454' AS rel_pub
    UNION ALL SELECT '12ad3f20-f983-46ac-8128-d434ee1f873f' AS rel_pub
    UNION ALL SELECT '12c4ef2a-691f-436c-b80a-984279b086a6' AS rel_pub
    UNION ALL SELECT '1314d8c8-619b-49d9-a2ac-b1d5421fd154' AS rel_pub
    UNION ALL SELECT '1333353b-b7d1-426d-959d-b02437c53351' AS rel_pub
    UNION ALL SELECT '133a9f44-2b7c-43dc-a62f-2fbc0c75475f' AS rel_pub
    UNION ALL SELECT '153218ff-05c7-4692-a4fa-ce674788e8f6' AS rel_pub
    UNION ALL SELECT '16d28ee1-5a69-41c8-8cd6-9c642ec7b5dc' AS rel_pub
    UNION ALL SELECT '178bc0ca-7f82-4857-a261-51ef65c498fd' AS rel_pub
    UNION ALL SELECT '17b7386b-fe6e-4007-ba53-db722c4cc9b6' AS rel_pub
    UNION ALL SELECT '17d5505c-80a1-448f-885a-977da4235537' AS rel_pub
    UNION ALL SELECT '1806ef99-3ccd-4794-9659-c2ee3b5786cd' AS rel_pub
    UNION ALL SELECT '186a983f-a251-4ac3-b915-f59d079d1864' AS rel_pub
    UNION ALL SELECT '187083c2-f6cc-4e66-a548-8a10d28da033' AS rel_pub
    UNION ALL SELECT '18ee6df0-5238-422b-b384-1c86e6929cd9' AS rel_pub
    UNION ALL SELECT '1969403a-03a2-463e-b756-0cbd86b7e657' AS rel_pub
    UNION ALL SELECT '199e6b29-c25d-4ec5-86c6-546cf6edef8a' AS rel_pub
    UNION ALL SELECT '1b36d4d6-c660-4a37-9d19-96c9afa837b1' AS rel_pub
    UNION ALL SELECT '1b40fda8-5248-4c1c-86fa-dbb51b21c978' AS rel_pub
    UNION ALL SELECT '1b779223-43d8-41b2-a61c-f2b123a899af' AS rel_pub
    UNION ALL SELECT '1b8d218e-a401-49c1-a656-ecd1967a9a39' AS rel_pub
    UNION ALL SELECT '1bc9b4dc-84f3-4bba-aa4c-ccb4a414b222' AS rel_pub
    UNION ALL SELECT '1d949bd6-b589-4845-ab37-5b871cdc4a36' AS rel_pub
    UNION ALL SELECT '1eb6d410-5dba-406c-9201-0079458e2272' AS rel_pub
    UNION ALL SELECT '1ee95fdc-c112-447b-8571-464cd95f50bb' AS rel_pub
    UNION ALL SELECT '1fe1408f-a343-41aa-ba04-a9f822a6f510' AS rel_pub
    UNION ALL SELECT '20ef6d31-b608-47c3-87ad-6774bb12d864' AS rel_pub
    UNION ALL SELECT '20f66451-3e9d-4c00-99a9-c9e1aad09919' AS rel_pub
    UNION ALL SELECT '2162083a-fd38-4d36-b893-f302df368701' AS rel_pub
    UNION ALL SELECT '21e5651c-4734-44be-854b-0c0fad4697bd' AS rel_pub
    UNION ALL SELECT '222d102b-6a2b-495c-93ae-f174bbdf042b' AS rel_pub
    UNION ALL SELECT '2277429e-ab8e-410e-8365-74d109ddb4ac' AS rel_pub
    UNION ALL SELECT '23115503-53a4-42c7-80ad-d28fc3355330' AS rel_pub
    UNION ALL SELECT '232712b7-1868-4d9b-b112-e7fe89bf89b6' AS rel_pub
    UNION ALL SELECT '23fba68e-2837-4147-a3c3-a26b67be3d40' AS rel_pub
    UNION ALL SELECT '24d1cc80-cdeb-44c3-ac0b-ba2631c20772' AS rel_pub
    UNION ALL SELECT '24d2593c-13d4-4829-9206-9a05a1b53339' AS rel_pub
    UNION ALL SELECT '24fa41e8-6e9d-4e28-9f56-d9a208dde0e1' AS rel_pub
    UNION ALL SELECT '250dca34-eb0f-43a3-816c-82b49c71b4ee' AS rel_pub
    UNION ALL SELECT '25270fa3-a49b-4a18-a823-f12dd27b1ed7' AS rel_pub
    UNION ALL SELECT '2546b80f-cca2-481e-9fec-d64505cea55a' AS rel_pub
    UNION ALL SELECT '26345d8b-1a08-42c4-a925-3ee37787462e' AS rel_pub
    UNION ALL SELECT '26473648-43a8-45df-9603-d2b287dffc0f' AS rel_pub
    UNION ALL SELECT '26aaaa90-4133-4f3c-905c-4ad885d3b08f' AS rel_pub
    UNION ALL SELECT '26ebcc6f-f9e2-4472-8908-ad8eaee5b103' AS rel_pub
    UNION ALL SELECT '276d5b6c-c914-4025-9fcf-bfa0654a3e31' AS rel_pub
    UNION ALL SELECT '27726b87-4351-462a-b025-87a71a55fe56' AS rel_pub
    UNION ALL SELECT '288c362e-f9fc-4b4b-a720-159ebcd7ec68' AS rel_pub
    UNION ALL SELECT '28a0b571-8373-4a2e-8b92-13b0364d62fe' AS rel_pub
    UNION ALL SELECT '292dbae7-45d0-4275-8d9f-fdfb3125cd6b' AS rel_pub
    UNION ALL SELECT '2a4b013a-9216-4c62-be07-6c05b54405ed' AS rel_pub
    UNION ALL SELECT '2c63bcf6-6ae8-4535-8d0b-1dbbe1721de7' AS rel_pub
    UNION ALL SELECT '2d16a0b8-a640-4c5a-ba22-1e23256dba45' AS rel_pub
    UNION ALL SELECT '2d4e28a4-7639-4f48-aa8e-53ad3bbc1402' AS rel_pub
    UNION ALL SELECT '2de46f82-9c02-48c4-93fb-fc5b9f0ed765' AS rel_pub
    UNION ALL SELECT '2def4129-637b-48a3-bd33-4cad721dfad1' AS rel_pub
    UNION ALL SELECT '2e40d6b3-f94b-4667-8199-333b8614fe20' AS rel_pub
    UNION ALL SELECT '2eabd065-55b9-4ab5-88a1-3437218d50a3' AS rel_pub
    UNION ALL SELECT '2f4461db-1025-4b08-9393-0b1d1d63136a' AS rel_pub
    UNION ALL SELECT '313735b3-5d64-43f7-bd79-34991e099025' AS rel_pub
    UNION ALL SELECT '31c62000-8ff4-41cc-9624-f976ea3cedd1' AS rel_pub
    UNION ALL SELECT '32f6135f-9737-4099-bbe1-f7ab94738d2e' AS rel_pub
    UNION ALL SELECT '33251157-0c06-4397-8c0f-42056af6cf72' AS rel_pub
    UNION ALL SELECT '33735531-84af-4902-87cb-1bd965fab41b' AS rel_pub
    UNION ALL SELECT '3438703c-4f11-48f5-b8d6-2a1ede3be820' AS rel_pub
    UNION ALL SELECT '34b4aac6-a1bb-4634-89ce-dd89cb351b97' AS rel_pub
    UNION ALL SELECT '34b95442-63d6-455c-ab3b-c9bdb0eea736' AS rel_pub
    UNION ALL SELECT '35f98f44-4dc2-4187-9b7f-190b806ed815' AS rel_pub
    UNION ALL SELECT '37674797-51cc-4a64-ae43-e355a389e86b' AS rel_pub
    UNION ALL SELECT '377b838e-4197-49e5-8eca-868af1836868' AS rel_pub
    UNION ALL SELECT '380df9eb-c0e1-4480-a838-01fb274f5e57' AS rel_pub
    UNION ALL SELECT '3849a5bd-1136-49e9-915b-c19944ea0743' AS rel_pub
    UNION ALL SELECT '3873a543-65a9-4569-8900-fc0898dfa355' AS rel_pub
    UNION ALL SELECT '38a50380-14ec-40e8-8033-afab234382df' AS rel_pub
    UNION ALL SELECT '38db819f-8d11-48e7-aed0-31a4821e9f35' AS rel_pub
    UNION ALL SELECT '3957b173-f21c-4c49-abed-30854f3e7a36' AS rel_pub
    UNION ALL SELECT '39cba1bf-81e7-4528-b746-b7d878b12f69' AS rel_pub
    UNION ALL SELECT '39cf85e8-0996-44ec-8c1c-374075b16c42' AS rel_pub
    UNION ALL SELECT '3d78dc37-efad-4454-b4d1-83514acb9d5d' AS rel_pub
    UNION ALL SELECT '3e5d02d3-9201-475c-8c95-8f8e9f7d844c' AS rel_pub
    UNION ALL SELECT '3ec53388-d778-4f81-8187-cc0b63693ff1' AS rel_pub
    UNION ALL SELECT '3fee7ef4-1187-4065-93a5-92d8e4902b3d' AS rel_pub
    UNION ALL SELECT '40be340f-ac21-479a-8016-a5bcc3e8e805' AS rel_pub
    UNION ALL SELECT '41c69fb8-5710-48e8-aedd-9a428d09dddc' AS rel_pub
    UNION ALL SELECT '41f5f2d2-5c98-40c0-8975-53795731d18f' AS rel_pub
    UNION ALL SELECT '425a5e68-b186-4622-90ee-4d4f53abf8d3' AS rel_pub
    UNION ALL SELECT '425e29a2-5832-4a14-9fc7-c1c830c2c489' AS rel_pub
    UNION ALL SELECT '42e8b717-2b0d-4bce-a880-0b81c708ef32' AS rel_pub
    UNION ALL SELECT '4372e79a-3858-4981-b051-6fda0892eff5' AS rel_pub
    UNION ALL SELECT '47edae6e-fb81-4c85-815a-4a287124bc41' AS rel_pub
    UNION ALL SELECT '489e174a-92b6-482f-bd94-9ba5cfb8283e' AS rel_pub
    UNION ALL SELECT '48a5c1cd-47be-46d7-a00c-a50d6c3564ce' AS rel_pub
    UNION ALL SELECT '498528df-2135-4df3-89c7-ba7e482d1804' AS rel_pub
    UNION ALL SELECT '498bfc15-8ca4-4978-975f-50ece7f72a21' AS rel_pub
    UNION ALL SELECT '4a357fde-4a7e-4694-921f-3ebcbe70c05f' AS rel_pub
    UNION ALL SELECT '4a3ef881-a6a4-4d28-84fa-2cfe1995f9b9' AS rel_pub
    UNION ALL SELECT '4ad847af-72bf-44fd-9245-eb9b290e7563' AS rel_pub
    UNION ALL SELECT '4be1f0b2-19ed-4e38-a497-004324ea5d47' AS rel_pub
    UNION ALL SELECT '4c7836e1-b002-4dfb-90ea-97ebe1f9ecc9' AS rel_pub
    UNION ALL SELECT '4c8e8693-0c4b-4fd8-beec-6b2d5ecdf677' AS rel_pub
    UNION ALL SELECT '4d153c8a-c4ae-486b-b6f1-0f649f91d949' AS rel_pub
    UNION ALL SELECT '4e5ee8fb-0a0e-47ca-9134-ef9f02fcb54c' AS rel_pub
    UNION ALL SELECT '5009b729-16e5-404c-8651-8784c2acfb5e' AS rel_pub
    UNION ALL SELECT '50215f02-16b8-4080-9d38-a74818bca3ab' AS rel_pub
    UNION ALL SELECT '504a8577-f9ba-49e2-8811-f24571d0a606' AS rel_pub
    UNION ALL SELECT '50945e4c-edd0-4b4f-bebc-3dca1c1322b1' AS rel_pub
    UNION ALL SELECT '50c5b3ce-0425-4757-9f53-bfa085f2902c' AS rel_pub
    UNION ALL SELECT '510d013a-6f21-4671-b4ff-dc7746cb1149' AS rel_pub
    UNION ALL SELECT '51370668-666e-4dbe-8451-ae2eec0d4de2' AS rel_pub
    UNION ALL SELECT '518bf2d6-bb59-401a-8ae0-e8054143a7a7' AS rel_pub
    UNION ALL SELECT '51bbf5a0-e393-4855-ab75-4c44b23bc503' AS rel_pub
    UNION ALL SELECT '540c9466-4fac-4098-9dd9-ba61d3b874da' AS rel_pub
    UNION ALL SELECT '541fcfe9-9fa3-4a10-9a34-d80a02db5f9a' AS rel_pub
    UNION ALL SELECT '54308e97-bcc5-488e-9566-0a6ea318afee' AS rel_pub
    UNION ALL SELECT '54b1021b-7aa6-488a-a5a2-91e8e9cb8913' AS rel_pub
    UNION ALL SELECT '55245cc1-9d9f-49bc-be7b-1dbc817dce4d' AS rel_pub
    UNION ALL SELECT '552e9c63-d746-4f41-b411-2ac1a7aac403' AS rel_pub
    UNION ALL SELECT '5535a077-01c0-415e-9425-889f7d973506' AS rel_pub
    UNION ALL SELECT '559a640c-3317-4aba-8552-07f86ee80a29' AS rel_pub
    UNION ALL SELECT '563e7f09-9d69-4d74-a625-5e3d46f6e57b' AS rel_pub
    UNION ALL SELECT '5701594a-b7e0-4d99-be84-8578602f5347' AS rel_pub
    UNION ALL SELECT '57635aeb-f779-4700-842c-5f7cc80a08bd' AS rel_pub
    UNION ALL SELECT '57cae963-cf48-4817-9744-b6de9a917d1e' AS rel_pub
    UNION ALL SELECT '57d40ca5-c0e7-400d-9cb3-217cbe26398f' AS rel_pub
    UNION ALL SELECT '58e46ef1-7a90-491a-a70d-22e6ea2a19aa' AS rel_pub
    UNION ALL SELECT '59547ea6-1148-4c61-8caf-e6a858f17268' AS rel_pub
    UNION ALL SELECT '5aaa71fe-d88a-42da-9c3a-705048d8585b' AS rel_pub
    UNION ALL SELECT '5b4d5999-8251-447a-aa95-8a47e1e3ff7c' AS rel_pub
    UNION ALL SELECT '5b945e2f-8681-467b-b3c8-e13daa322892' AS rel_pub
    UNION ALL SELECT '5cefb0f9-33e4-4642-a761-ba125e4361f6' AS rel_pub
    UNION ALL SELECT '5dcaddc3-1221-442c-9d56-23a4e88d463c' AS rel_pub
    UNION ALL SELECT '5f7124e5-6fa2-4ba5-9f40-1a076b22fee8' AS rel_pub
    UNION ALL SELECT '5f7b6ec1-1af7-424f-8b7f-5336dde3d9df' AS rel_pub
    UNION ALL SELECT '5fa9b045-843b-435e-bda4-4add850d41f9' AS rel_pub
    UNION ALL SELECT '5fb0a955-afe9-4384-ac71-cfb9d49f48a5' AS rel_pub
    UNION ALL SELECT '601c06e8-970f-46ee-87c3-bd48409ed960' AS rel_pub
    UNION ALL SELECT '60536d52-6586-41a0-8b02-a913e702e38a' AS rel_pub
    UNION ALL SELECT '60aa5a4e-742e-49db-88e3-2af9fd4d2db8' AS rel_pub
    UNION ALL SELECT '6138ee5d-150b-443d-b300-7b0482c9106a' AS rel_pub
    UNION ALL SELECT '61c3e27d-32a3-46cc-adb8-81b006e6a228' AS rel_pub
    UNION ALL SELECT '61c97580-ce80-415c-91bb-c0e709d67695' AS rel_pub
    UNION ALL SELECT '6253190d-cc3e-4ea3-9bf2-3f76076f9ec2' AS rel_pub
    UNION ALL SELECT '625f6ce6-db16-43b9-bede-66a100ed04d7' AS rel_pub
    UNION ALL SELECT '629aece0-34c6-4e57-aaa1-f858903c0ee1' AS rel_pub
    UNION ALL SELECT '63e9c459-19d4-4189-8494-5609babba606' AS rel_pub
    UNION ALL SELECT '6455f0a7-dd61-47e3-b255-16efc71e366d' AS rel_pub
    UNION ALL SELECT '65c98411-990c-4d21-bae7-f06117737405' AS rel_pub
    UNION ALL SELECT '6638690d-d81c-4eec-b33a-7d9d351e069a' AS rel_pub
    UNION ALL SELECT '668cea8e-0bef-4c13-9a89-fadde817802a' AS rel_pub
    UNION ALL SELECT '66f484f6-e6ec-4141-adec-59fbe9f18d01' AS rel_pub
    UNION ALL SELECT '676f839f-8c38-425c-9917-764e17e509e4' AS rel_pub
    UNION ALL SELECT '67955cd1-b7f3-4566-8b2e-84b892870a27' AS rel_pub
    UNION ALL SELECT '68338df6-3645-41ab-ad94-0e76694cbc5d' AS rel_pub
    UNION ALL SELECT '68ccf8e7-8a82-4ec6-878f-a1e82e779c01' AS rel_pub
    UNION ALL SELECT '69aa6d59-638e-4d16-b59b-5dd135161ee8' AS rel_pub
    UNION ALL SELECT '69aa9b4a-3594-45df-99cb-7b9c8584bf33' AS rel_pub
    UNION ALL SELECT '6a01281c-c612-4257-ba94-f495dae0025c' AS rel_pub
    UNION ALL SELECT '6aa7f592-66be-4d99-9d3b-441d52ef39ef' AS rel_pub
    UNION ALL SELECT '6aad0313-aeac-4cc1-a557-628e88b78d63' AS rel_pub
    UNION ALL SELECT '6ab59c8d-7b5d-44d7-b07a-dfc9393f2f2a' AS rel_pub
    UNION ALL SELECT '6b571cc3-496d-49e5-b681-c9cebbd1efd6' AS rel_pub
    UNION ALL SELECT '6b912187-6580-4b6e-8137-e9bcc7bfaebf' AS rel_pub
    UNION ALL SELECT '6bc759ed-1af5-44de-a6bb-f9a48c5b488a' AS rel_pub
    UNION ALL SELECT '6bec08f0-6720-4a4d-a67e-6a618463774b' AS rel_pub
    UNION ALL SELECT '6bed77bf-e0cf-4125-b3a8-8a37b6660f62' AS rel_pub
    UNION ALL SELECT '6bf92e25-8fbd-49e0-9137-4dade00f32c9' AS rel_pub
    UNION ALL SELECT '6c4481d2-0a0f-47f3-8755-fc6937916c73' AS rel_pub
    UNION ALL SELECT '6e35a101-3bf5-4108-9b8b-f083bc4c023e' AS rel_pub
    UNION ALL SELECT '6e521076-2ef0-4742-8d6d-b828ef722d59' AS rel_pub
    UNION ALL SELECT '6e778b94-e04f-4eca-8e09-aad328a734af' AS rel_pub
    UNION ALL SELECT '6ece82c2-9b90-400a-b0be-eb3d600720ef' AS rel_pub
    UNION ALL SELECT '6f14d288-50be-4d8a-b3ff-6589a2edd115' AS rel_pub
    UNION ALL SELECT '6f5b64f2-1556-43f9-ac36-840bd4a33bc6' AS rel_pub
    UNION ALL SELECT '7019e590-6d3e-4124-af0e-6cf40c1aab11' AS rel_pub
    UNION ALL SELECT '701ecb92-c9e7-4408-a0ea-89994442d227' AS rel_pub
    UNION ALL SELECT '703dd614-5114-47c8-b7e8-b0a6b8fef86f' AS rel_pub
    UNION ALL SELECT '7097c853-7be0-49e5-8ee6-69b5cb7d70cb' AS rel_pub
    UNION ALL SELECT '744235d5-50d2-4058-99d8-f3cc1cd757cf' AS rel_pub
    UNION ALL SELECT '7445c1ad-1af5-4cf0-addc-6e0a2409d522' AS rel_pub
    UNION ALL SELECT '74539933-cb0d-44ad-ae3a-9cb79c770d00' AS rel_pub
    UNION ALL SELECT '748e1d44-58f5-4cb8-b582-c28beffca463' AS rel_pub
    UNION ALL SELECT '74d4d1d7-c0d0-4b15-bb93-b66c9975ca59' AS rel_pub
    UNION ALL SELECT '7522e538-c566-4b78-ae95-b46d358a05b6' AS rel_pub
    UNION ALL SELECT '76074f31-6c09-4854-b962-4f5896e69bea' AS rel_pub
    UNION ALL SELECT '768acd35-a934-4dc2-b51a-827350633dc5' AS rel_pub
    UNION ALL SELECT '77661b4b-e3de-445d-84b1-bf02f41c6a13' AS rel_pub
    UNION ALL SELECT '78013c51-349c-4e1c-b91b-4856cf497eab' AS rel_pub
    UNION ALL SELECT '786230f4-2adf-4181-a167-e1a90c434502' AS rel_pub
    UNION ALL SELECT '790e204a-dd5b-41cd-94c1-a51eddd2f768' AS rel_pub
    UNION ALL SELECT '7921b47b-bd4d-4708-9b04-800fc87ec101' AS rel_pub
    UNION ALL SELECT '79b111f7-c192-4e49-8ce7-d89eb4d0a996' AS rel_pub
    UNION ALL SELECT '7ad42a1b-c8ab-4e37-8d2f-14acef47cf00' AS rel_pub
    UNION ALL SELECT '7bdc8cb2-9f2e-40ba-9d7d-696474d44a03' AS rel_pub
    UNION ALL SELECT '7cd4ab09-9f09-4b81-8228-3d1b92925026' AS rel_pub
    UNION ALL SELECT '7d8a0246-c139-47b4-a38b-564ff13c5002' AS rel_pub
    UNION ALL SELECT '7dcc8b24-3b63-46fd-b016-dfdb8969f3c1' AS rel_pub
    UNION ALL SELECT '7e9f39c5-9437-4fc3-843d-8dccea585d39' AS rel_pub
    UNION ALL SELECT '7ecaff8f-5525-4f3c-a5c1-5c906bc7358c' AS rel_pub
    UNION ALL SELECT '7f4427db-a55c-4437-b5d3-46ff8d9f050c' AS rel_pub
    UNION ALL SELECT '8025de9e-f6be-4bf1-86df-4da5f6e96d6d' AS rel_pub
    UNION ALL SELECT '8031a7f9-d2f3-4bc2-998b-a1f3b3c6035f' AS rel_pub
    UNION ALL SELECT '80d3f050-5cb4-4227-9f1c-ef269557b0b2' AS rel_pub
    UNION ALL SELECT '80ff7fc3-355f-4fc8-8edf-5352ba1ccd9a' AS rel_pub
    UNION ALL SELECT '814c98e3-ae5a-460d-8f1c-f8e8860cd421' AS rel_pub
    UNION ALL SELECT '8272a087-9cfa-4207-b1ea-b5aff184f8c1' AS rel_pub
    UNION ALL SELECT '82e2ca11-3ecc-4026-af18-0c4c464cd75a' AS rel_pub
    UNION ALL SELECT '8315d9f3-124d-47db-8fe5-766d3f94a5dc' AS rel_pub
    UNION ALL SELECT '84cbdec1-fe11-4c5a-8219-ae6eed87b4ee' AS rel_pub
    UNION ALL SELECT '852555f4-48e0-4e1c-8394-ed245444bc8b' AS rel_pub
    UNION ALL SELECT '85d9de17-8f67-45d0-8057-429200631879' AS rel_pub
    UNION ALL SELECT '85faa90d-016c-4ec9-88d4-180c8d5ec45d' AS rel_pub
    UNION ALL SELECT '864a7d16-c5bb-4e7e-9a54-e93669ec64f4' AS rel_pub
    UNION ALL SELECT '86c6902e-7789-4511-8dda-98fef6d744bb' AS rel_pub
    UNION ALL SELECT '87896b1b-224c-4b9b-914a-9dc822d0703d' AS rel_pub
    UNION ALL SELECT '87d4698f-53b5-4765-8f51-68b4f82ded38' AS rel_pub
    UNION ALL SELECT '88962a0c-791d-4b48-b6e4-15afa9d54494' AS rel_pub
    UNION ALL SELECT '8ac2c772-dc18-4061-8916-2c4a048c5530' AS rel_pub
    UNION ALL SELECT '8b4f6871-06d3-48ed-b8aa-895917fd586b' AS rel_pub
    UNION ALL SELECT '8bec4f1d-f19f-49e0-acb0-df68848cd901' AS rel_pub
    UNION ALL SELECT '8c4af78c-16e2-4551-a191-fa4061e2bb45' AS rel_pub
    UNION ALL SELECT '8de517b8-4ee0-4d97-beea-35be3133f1f6' AS rel_pub
    UNION ALL SELECT '8e677cb2-6b3f-4136-b93d-e59cfb218a6e' AS rel_pub
    UNION ALL SELECT '8e790020-99fa-4d7e-9e70-d2b25f6eb12a' AS rel_pub
    UNION ALL SELECT '8eed030b-9b00-429a-9367-2b7b083e7f90' AS rel_pub
    UNION ALL SELECT '901e5c2d-f396-42c7-ac9b-bb678c5c4f3b' AS rel_pub
    UNION ALL SELECT '917a5cc1-66b6-4125-b588-006b99222711' AS rel_pub
    UNION ALL SELECT '91a1e297-cf29-4f66-a8ae-25f9d5b5b11e' AS rel_pub
    UNION ALL SELECT '9214a014-199f-46d6-9275-d08c7b93499c' AS rel_pub
    UNION ALL SELECT '92a598bf-2cdc-434d-a2bd-e7c3870b4382' AS rel_pub
    UNION ALL SELECT '92f930b7-7a21-4991-ae07-72c938560bdf' AS rel_pub
    UNION ALL SELECT '9365eaaa-662b-4aea-a495-efbb6907361b' AS rel_pub
    UNION ALL SELECT '93dd40cb-18d7-41a5-a44f-736127f11690' AS rel_pub
    UNION ALL SELECT '9400d43b-72b8-4685-af6b-59bc566d96d1' AS rel_pub
    UNION ALL SELECT '94d836c6-b096-40d1-9125-fd5347c5dae2' AS rel_pub
    UNION ALL SELECT '95ac5512-be6e-4c48-869f-791a0241032e' AS rel_pub
    UNION ALL SELECT '96c0ba03-6752-430c-8b09-3d0cbe6fdae7' AS rel_pub
    UNION ALL SELECT '96f642bb-e314-4f35-a2e8-b801e204fe37' AS rel_pub
    UNION ALL SELECT '976cd968-f82a-453a-aace-04f75308d53a' AS rel_pub
    UNION ALL SELECT '977e001a-ecf0-486e-abac-923bfe588521' AS rel_pub
    UNION ALL SELECT '9815fc65-8623-46b5-9a1f-f506437bbd33' AS rel_pub
    UNION ALL SELECT '98610cee-babd-40ad-a505-370ac1c048ad' AS rel_pub
    UNION ALL SELECT '989ee2ea-baac-451b-b9f4-0c10c147e571' AS rel_pub
    UNION ALL SELECT '98c89a76-8c0f-4a52-ab91-ef0ab5a4d375' AS rel_pub
    UNION ALL SELECT '98eec7f1-e183-4f7c-a1b5-4537538a9c05' AS rel_pub
    UNION ALL SELECT '998bec62-989a-428d-9ce9-bd97d9d25317' AS rel_pub
    UNION ALL SELECT '9a1a1bea-81d7-4bf6-b07c-dd6e0ce1f684' AS rel_pub
    UNION ALL SELECT '9a4e4cbe-6a6a-41e1-a41a-e94c27f85996' AS rel_pub
    UNION ALL SELECT '9b16c11a-2e07-4ad7-a7d5-c84dd8afe9aa' AS rel_pub
    UNION ALL SELECT '9b84f61b-ca44-433f-891c-1ea87e8b8bad' AS rel_pub
    UNION ALL SELECT '9c153ecc-fa37-4b12-a27e-73ad952dccfe' AS rel_pub
    UNION ALL SELECT '9c1b34a3-c9e9-450d-8df7-7e2437c24ce1' AS rel_pub
    UNION ALL SELECT '9c83d67f-ceab-44e2-a9ef-9d89944b3cfd' AS rel_pub
    UNION ALL SELECT '9ca37a34-ee8d-4c8f-b05e-96eb60e42b03' AS rel_pub
    UNION ALL SELECT '9ce828d1-dae9-4bb1-9aa3-f7a01a96f858' AS rel_pub
    UNION ALL SELECT '9e14c6f7-aae8-4994-921d-0869208ecc6b' AS rel_pub
    UNION ALL SELECT '9e2799df-5f1d-46e7-8b4b-f19992d559c5' AS rel_pub
    UNION ALL SELECT '9eae1ba0-b1a7-4ab9-b4a2-906b9f55260c' AS rel_pub
    UNION ALL SELECT 'a017c16a-6991-4c26-8ef6-5218f67929c7' AS rel_pub
    UNION ALL SELECT 'a0f990a4-38df-4458-b9c9-1a8be12248a3' AS rel_pub
    UNION ALL SELECT 'a117b685-f9ba-49e6-b4cd-94522bef1221' AS rel_pub
    UNION ALL SELECT 'a18d179b-735b-416c-858e-f41df1024ad2' AS rel_pub
    UNION ALL SELECT 'a361ed1d-4630-4e5f-801f-fbaedc90cfe6' AS rel_pub
    UNION ALL SELECT 'a42c3ea9-0294-4eee-b5a2-6dda72cf0ae4' AS rel_pub
    UNION ALL SELECT 'a462a3df-e1a9-4576-ab79-9f71a6924645' AS rel_pub
    UNION ALL SELECT 'a470ab35-d966-44ed-af01-dc3d0d135eb5' AS rel_pub
    UNION ALL SELECT 'a4832027-cb3c-4b07-bd0a-af36f29426a5' AS rel_pub
    UNION ALL SELECT 'a49e51cf-dd82-4f56-b681-c6a517e40b44' AS rel_pub
    UNION ALL SELECT 'a6577afc-8230-4983-9fc4-90e88bd15bea' AS rel_pub
    UNION ALL SELECT 'a6585c66-eaaa-4e21-82de-7fcc15d98c34' AS rel_pub
    UNION ALL SELECT 'a7a15694-39b9-4206-b601-e2a576fc316c' AS rel_pub
    UNION ALL SELECT 'a8d6f5f5-6bec-4ddd-be8e-dbff8a148273' AS rel_pub
    UNION ALL SELECT 'abf8c003-030a-4998-8d27-f2d6521c8017' AS rel_pub
    UNION ALL SELECT 'ac8097bd-7a86-46f3-914e-fed9fe8eb628' AS rel_pub
    UNION ALL SELECT 'aceaa31a-12eb-4f24-b2b4-c47dbe08d306' AS rel_pub
    UNION ALL SELECT 'ae90f43c-80ab-4a3c-8002-98508fc88c76' AS rel_pub
    UNION ALL SELECT 'afa7faf8-0ff4-40be-b651-082b631996e3' AS rel_pub
    UNION ALL SELECT 'b060e302-287f-4f94-9970-6b6c621b0528' AS rel_pub
    UNION ALL SELECT 'b0decd7d-6235-49b6-bfd9-b59808213265' AS rel_pub
    UNION ALL SELECT 'b17ecd90-70b6-48b5-90f1-b8b730928ff6' AS rel_pub
    UNION ALL SELECT 'b249017b-bc03-4db8-8c73-32b2c708ae79' AS rel_pub
    UNION ALL SELECT 'b42f8b5c-f1ec-4eb4-a7b5-d308a8f486b9' AS rel_pub
    UNION ALL SELECT 'b481d3ba-7743-44f3-8cbc-1207111f4e28' AS rel_pub
    UNION ALL SELECT 'b500d35e-5c4c-4f58-9e6b-2e6057df604c' AS rel_pub
    UNION ALL SELECT 'b5413ffd-5ed9-4b9d-a955-b34c2854544f' AS rel_pub
    UNION ALL SELECT 'b541616e-85ff-4693-a686-f6b35c5bb7dd' AS rel_pub
    UNION ALL SELECT 'b56f91e9-1a95-4bac-a638-d1fe6305139e' AS rel_pub
    UNION ALL SELECT 'b57fbfd5-ab37-4ab0-94e5-fb6ff7910f96' AS rel_pub
    UNION ALL SELECT 'b61298d8-1719-4861-bcef-5f314b64c302' AS rel_pub
    UNION ALL SELECT 'b6803f40-d461-4743-b705-3e775a52251a' AS rel_pub
    UNION ALL SELECT 'b69dfb0f-51f5-4a11-bb5f-c8d6357a1e40' AS rel_pub
    UNION ALL SELECT 'b6bf2ada-817d-4f7c-8c49-20ce8b5b9258' AS rel_pub
    UNION ALL SELECT 'b6c457c7-237a-45c3-9878-233fb46a99a5' AS rel_pub
    UNION ALL SELECT 'b6f3e8ee-e24f-4fb3-b865-f179921e1b42' AS rel_pub
    UNION ALL SELECT 'b7548c13-f0fd-426d-b1f6-0cbcd80ea9af' AS rel_pub
    UNION ALL SELECT 'b8848d7d-0088-4000-b689-f155e11a1e4e' AS rel_pub
    UNION ALL SELECT 'b9391b0f-813c-4d1c-a3a8-3e797c08dfdd' AS rel_pub
    UNION ALL SELECT 'b9df4b0d-fc66-41a3-916c-a49be326075e' AS rel_pub
    UNION ALL SELECT 'bc5c0e4b-55bd-4028-b5d8-ee0ee87f03ad' AS rel_pub
    UNION ALL SELECT 'be8decc5-b4d2-46a6-9ccb-d1f06876b271' AS rel_pub
    UNION ALL SELECT 'be9b8d2b-e4c3-4809-8c47-646959c92217' AS rel_pub
    UNION ALL SELECT 'befb37dd-a9a4-48c9-a8ff-1906d9e4c382' AS rel_pub
    UNION ALL SELECT 'bf095230-52d1-4b28-9803-a00d2ffc0ce4' AS rel_pub
    UNION ALL SELECT 'c04305fe-5fe1-4f30-9349-7fb3d1dd64a7' AS rel_pub
    UNION ALL SELECT 'c0677ef9-50eb-496a-af9f-dc3c946f70e3' AS rel_pub
    UNION ALL SELECT 'c06a4666-eec0-4187-b9fa-d5a4b5d56ad1' AS rel_pub
    UNION ALL SELECT 'c0711bcf-f44d-4f56-9d31-3ce7ffecaf91' AS rel_pub
    UNION ALL SELECT 'c1dc1d3f-577c-4bb5-8433-8951bb64aa22' AS rel_pub
    UNION ALL SELECT 'c22e9f03-1e96-4db5-8487-e9154cb4ac58' AS rel_pub
    UNION ALL SELECT 'c2b4a0eb-a95f-42e5-a8bd-cbb5fc13c9f9' AS rel_pub
    UNION ALL SELECT 'c2f7c2f2-9b06-416c-846d-8a7d910ff092' AS rel_pub
    UNION ALL SELECT 'c44ff944-1004-4616-9084-e4bfea668618' AS rel_pub
    UNION ALL SELECT 'c4c8d29c-0e04-48fd-bd7b-67ca911009d0' AS rel_pub
    UNION ALL SELECT 'c4f3cb0f-27df-4891-9944-18d0f86d703d' AS rel_pub
    UNION ALL SELECT 'c544c103-7ec8-4088-b852-f3853eb6ac22' AS rel_pub
    UNION ALL SELECT 'c6a892a1-5d9d-41fe-8b54-8951bcfb4c0f' AS rel_pub
    UNION ALL SELECT 'c7277a97-46d6-4392-bb96-5f196117f269' AS rel_pub
    UNION ALL SELECT 'c7540cbf-6ce7-452e-9ca9-56953a7067a0' AS rel_pub
    UNION ALL SELECT 'c7bf148d-796f-41a1-952c-0390b3f4c4e9' AS rel_pub
    UNION ALL SELECT 'c7c49f01-5c6b-4f0c-9e38-5a352eb1a000' AS rel_pub
    UNION ALL SELECT 'c83d1bc8-21bf-422c-a9b7-eca1fbc655a3' AS rel_pub
    UNION ALL SELECT 'c918d353-ee3a-41b2-b2e9-87a06795ec78' AS rel_pub
    UNION ALL SELECT 'cac36598-b089-4520-9071-4a3ee60de6d9' AS rel_pub
    UNION ALL SELECT 'cb794a7c-405a-4715-b244-e0638bda0821' AS rel_pub
    UNION ALL SELECT 'cd5eb13d-603a-4683-9631-f4b3cb0781c7' AS rel_pub
    UNION ALL SELECT 'cf39eece-dd47-4413-b28a-20ba878b3420' AS rel_pub
    UNION ALL SELECT 'd0b9cf02-3783-49b7-84f1-befbbc6317ee' AS rel_pub
    UNION ALL SELECT 'd0c6267d-16d3-4cb2-b46d-281b0627203a' AS rel_pub
    UNION ALL SELECT 'd116f383-f01d-420e-9c39-ef15ace03f4e' AS rel_pub
    UNION ALL SELECT 'd1890c0f-5341-4e42-a2e1-d1720c0d4337' AS rel_pub
    UNION ALL SELECT 'd1b3e4d7-edc1-461b-b124-0653eba70781' AS rel_pub
    UNION ALL SELECT 'd1b490fc-1619-4cce-857a-f47400254768' AS rel_pub
    UNION ALL SELECT 'd2c8460b-21cc-4a6a-9dd4-14fc9f110b25' AS rel_pub
    UNION ALL SELECT 'd3693053-aa92-42f3-bbf5-ca2c329ff60d' AS rel_pub
    UNION ALL SELECT 'd3af1f61-a7e9-4f69-bf28-e6572bd36ca6' AS rel_pub
    UNION ALL SELECT 'd40aa84d-e4e2-426a-ac0f-bad8fc0b9bad' AS rel_pub
    UNION ALL SELECT 'd42452a9-4be3-4ec8-8d15-c82ec46ead31' AS rel_pub
    UNION ALL SELECT 'd477a901-2046-44ce-8c44-61aa9e717e70' AS rel_pub
    UNION ALL SELECT 'd49c1232-de77-4c3c-a0e3-488bf8dc396a' AS rel_pub
    UNION ALL SELECT 'd510ebf4-74a1-403b-bc66-1bd85e501bb2' AS rel_pub
    UNION ALL SELECT 'd517ca6c-94ea-49a1-927a-7e509a04d515' AS rel_pub
    UNION ALL SELECT 'd57bd3d1-4811-493b-8cac-470a4d319d39' AS rel_pub
    UNION ALL SELECT 'd5e22e0c-52e0-4c10-bfc9-9bd24dbc162d' AS rel_pub
    UNION ALL SELECT 'd6051132-5339-4df3-a9bd-5428e086b131' AS rel_pub
    UNION ALL SELECT 'd64a6c8b-c323-473d-b020-b876e812d487' AS rel_pub
    UNION ALL SELECT 'd850c1b6-3b8a-460f-9a8a-351602b66617' AS rel_pub
    UNION ALL SELECT 'd86a604a-1bcb-48fa-bf1a-9a7fe85bfcd5' AS rel_pub
    UNION ALL SELECT 'd92b7efc-161e-400d-b712-b325e227f40f' AS rel_pub
    UNION ALL SELECT 'd92b8c2a-4451-41e3-a7bb-fbb9f109c68f' AS rel_pub
    UNION ALL SELECT 'd97bd49a-993d-456d-9e3d-bbd087153480' AS rel_pub
    UNION ALL SELECT 'da85f698-30b7-410b-8524-efe7c0c3c17c' AS rel_pub
    UNION ALL SELECT 'db80f95c-98c3-4af5-ad48-e38ac9a611f5' AS rel_pub
    UNION ALL SELECT 'dbe0e50f-7f9a-40a7-97dc-b132450331a7' AS rel_pub
    UNION ALL SELECT 'dc37807a-d3ef-4ebb-a658-d82d510d8de0' AS rel_pub
    UNION ALL SELECT 'dc6eb403-1ef5-4cc8-805d-248046566c45' AS rel_pub
    UNION ALL SELECT 'dca0cb8d-fe44-4856-813a-8d3c95cf0401' AS rel_pub
    UNION ALL SELECT 'dca47a0a-180e-4b64-bcf5-77300219573c' AS rel_pub
    UNION ALL SELECT 'dd4a49fc-ec8f-4180-bc8e-06155227cfec' AS rel_pub
    UNION ALL SELECT 'ddb670a2-7d63-4778-b371-a0f93ef146dc' AS rel_pub
    UNION ALL SELECT 'df7beecb-478e-4189-94d1-4b5f89cc219b' AS rel_pub
    UNION ALL SELECT 'dfcb1c1a-41d5-459a-addb-64755054bd03' AS rel_pub
    UNION ALL SELECT 'e095033f-4c09-485e-8b6e-0ffc1dfa6ceb' AS rel_pub
    UNION ALL SELECT 'e13b0d81-e022-4bd5-be52-ff9e5d18a15f' AS rel_pub
    UNION ALL SELECT 'e1ab90e7-28e4-4a9d-a938-2ef9d3e678fc' AS rel_pub
    UNION ALL SELECT 'e2163ec1-ddeb-47c6-b75a-e5fe89566a88' AS rel_pub
    UNION ALL SELECT 'e257ff35-2f1b-4ff0-b05a-d11037cc9480' AS rel_pub
    UNION ALL SELECT 'e263e89d-439f-4b0f-b719-67ca9a00f29d' AS rel_pub
    UNION ALL SELECT 'e2937f5b-5eb9-4ed3-8f0f-e369bef61c06' AS rel_pub
    UNION ALL SELECT 'e2bdce5a-3cd5-498a-ba57-d99fb137280c' AS rel_pub
    UNION ALL SELECT 'e31c1912-18f9-4fb7-a138-b16f3e386f26' AS rel_pub
    UNION ALL SELECT 'e3426e2c-6ee8-4670-bc06-a3a4327e1594' AS rel_pub
    UNION ALL SELECT 'e3f01f7d-8cdf-4afd-9297-bfb47b88f0a6' AS rel_pub
    UNION ALL SELECT 'e40c56b4-744e-42d2-8d72-b35832efd0c3' AS rel_pub
    UNION ALL SELECT 'e459d043-7f4f-47a6-ac37-ecac76a90a1b' AS rel_pub
    UNION ALL SELECT 'e46cd9b8-ebe1-459f-a006-a0454b139358' AS rel_pub
    UNION ALL SELECT 'e4741ad2-7bfd-4cf1-b387-1395e0a5bb50' AS rel_pub
    UNION ALL SELECT 'e4769146-cb86-4ce7-8f31-b48d4a798f07' AS rel_pub
    UNION ALL SELECT 'e483cd4f-623a-4d9d-8415-3eb3bb16fb2a' AS rel_pub
    UNION ALL SELECT 'e4926bce-759b-42d5-8be2-0f4fb13152a0' AS rel_pub
    UNION ALL SELECT 'e600cafa-b68a-464f-9a4d-5a9b2b9e5a7a' AS rel_pub
    UNION ALL SELECT 'e67b0933-4cf4-429c-ac57-4017a10fe530' AS rel_pub
    UNION ALL SELECT 'e772e0c7-818b-41ac-8d0a-bb7222546fad' AS rel_pub
    UNION ALL SELECT 'e7926de5-279f-4852-a868-aa46fbe7f008' AS rel_pub
    UNION ALL SELECT 'e7b61785-3342-413b-9c96-7b9c3c92cc63' AS rel_pub
    UNION ALL SELECT 'e8196c52-3927-42fc-a5cb-580c821364e0' AS rel_pub
    UNION ALL SELECT 'e8943afc-cd13-4c32-80a5-d4d8f9938d6a' AS rel_pub
    UNION ALL SELECT 'e8ba9411-279a-4ebf-bac8-bfd9d9004e53' AS rel_pub
    UNION ALL SELECT 'e8e34593-255e-49a0-9900-07afa3c0ef8b' AS rel_pub
    UNION ALL SELECT 'e9aba930-d6bd-4008-ab11-e4118d7981bc' AS rel_pub
    UNION ALL SELECT 'e9d8ae89-c169-40c5-ae1e-75fee410f967' AS rel_pub
    UNION ALL SELECT 'ea0c9b65-b8d6-4bd0-ab38-ce885763b2bb' AS rel_pub
    UNION ALL SELECT 'ea9ee075-ac75-4149-b92f-9629f3666e4e' AS rel_pub
    UNION ALL SELECT 'eccf3ef4-f1d9-4982-bc4c-7963565ff327' AS rel_pub
    UNION ALL SELECT 'ed1739a1-5f5c-4bcc-abd7-663d300c9155' AS rel_pub
    UNION ALL SELECT 'eecdf627-e2f5-401c-9aec-257ecb0b8bcd' AS rel_pub
    UNION ALL SELECT 'ef5b2b32-b93c-49d9-b965-b91c18fb0035' AS rel_pub
    UNION ALL SELECT 'efaba721-cdb4-4347-b0df-4da30bf92477' AS rel_pub
    UNION ALL SELECT 'f0093b61-66cb-4660-b2ed-71f552e8db85' AS rel_pub
    UNION ALL SELECT 'f07f5023-423d-437e-8aed-63fce6311ff2' AS rel_pub
    UNION ALL SELECT 'f0faa2e5-c6ea-401e-9b0f-20b7f8057f8e' AS rel_pub
    UNION ALL SELECT 'f1621885-d5e2-48a8-81a7-294788defa4e' AS rel_pub
    UNION ALL SELECT 'f1c60374-5ceb-4f11-b0ef-1ebc193141c9' AS rel_pub
    UNION ALL SELECT 'f1ffa686-dac7-4bd9-ac79-cdcf539010d4' AS rel_pub
    UNION ALL SELECT 'f33f70f5-22f8-4700-a4a5-f2e2a2ca6157' AS rel_pub
    UNION ALL SELECT 'f518096f-851a-46fc-a45d-60249f3865ab' AS rel_pub
    UNION ALL SELECT 'f549ca16-78d4-437d-90b3-4cd154291861' AS rel_pub
    UNION ALL SELECT 'f54aa01f-58b3-4c03-bb88-395f7c13e328' AS rel_pub
    UNION ALL SELECT 'f5f00fcb-f0b2-4ffb-913a-d9870aeb6392' AS rel_pub
    UNION ALL SELECT 'f6216d5f-7688-4e21-a75e-d00bc41b1b50' AS rel_pub
    UNION ALL SELECT 'f6b5559f-df21-4370-a75b-ff72afb8d348' AS rel_pub
    UNION ALL SELECT 'f6c49e9a-25d7-409b-80d6-0c1f13b49d4c' AS rel_pub
    UNION ALL SELECT 'f6ea8165-3742-4027-93f7-61c340ff814d' AS rel_pub
    UNION ALL SELECT 'f71d6681-d163-4b16-992e-742f603bbe4f' AS rel_pub
    UNION ALL SELECT 'f7c85bc5-e6a2-42ce-8991-417fb153e345' AS rel_pub
    UNION ALL SELECT 'f7f43ead-89bf-4901-8ce9-272909383291' AS rel_pub
    UNION ALL SELECT 'f875e2f5-3f3c-4d4e-ad24-b95b2e401476' AS rel_pub
    UNION ALL SELECT 'f8790880-d440-41a8-98e0-a829ce005cc0' AS rel_pub
    UNION ALL SELECT 'fb0d2808-9136-45d7-9b2e-276391118de3' AS rel_pub
    UNION ALL SELECT 'fba4a508-f4c8-4e3d-b03e-2e21beb3c7aa' AS rel_pub
    UNION ALL SELECT 'fbcbdd71-9a3f-4744-985f-d524682d73a6' AS rel_pub
    UNION ALL SELECT 'fc32a691-4342-4097-a5c8-6c0105b8eac3' AS rel_pub
    UNION ALL SELECT 'fc96daeb-76b3-40c2-95f7-ab1819c0f205' AS rel_pub
    UNION ALL SELECT 'fd629ba3-430f-4485-b8db-0e67f60747b3' AS rel_pub
    UNION ALL SELECT 'fdce13c4-e478-42d7-a451-c85d6f551f73' AS rel_pub
    UNION ALL SELECT 'fe154bef-f8b3-49ef-b27c-bc31f54a57a5' AS rel_pub
    UNION ALL SELECT 'ff14d3e0-575e-4faf-8375-afa55f79eef6' AS rel_pub
    UNION ALL SELECT 'ffb0ecde-bca6-4930-8b98-aceedf7c1a23' AS rel_pub
) v
WHERE EXISTS (SELECT 1 FROM y017_env);

UPDATE concept_relations r
JOIN y017_rel_delete d ON r.public_id = d.rel_pub
SET r.deleted_at = UTC_TIMESTAMP(),
    r.version = r.version + 1
WHERE r.owner_user_id IS NULL AND r.deleted_at IS NULL;

-- Remap non-colliding relations from merged old concepts onto canonical surviving concepts
CREATE TEMPORARY TABLE y017_rel_remaps (
    rel_pub CHAR(36) PRIMARY KEY,
    new_src_pub CHAR(36) NULL,
    new_dst_pub CHAR(36) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y017_rel_remaps (rel_pub, new_src_pub, new_dst_pub)
SELECT v.rel_pub, v.new_src_pub, v.new_dst_pub FROM (
    SELECT 'ad3e2435-7096-460d-af80-c1698e67b454' AS rel_pub, '40f912fa-92ef-5352-a5a5-ae2d8b8794c6' AS new_src_pub, NULL AS new_dst_pub
    UNION ALL SELECT 'ec151166-490c-4926-b43f-07cf9b404fcc' AS rel_pub, 'aa6b9e77-8e98-453b-af8a-b0802b5f42a4' AS new_src_pub, NULL AS new_dst_pub
    UNION ALL SELECT '75f6df51-edf1-46db-8311-7af8bf012a81' AS rel_pub, NULL AS new_src_pub, '116b6aab-5168-56d2-83ed-40062ce3d5d5' AS new_dst_pub
    UNION ALL SELECT '46155822-5920-451a-bc41-fe1d4b4ca457' AS rel_pub, NULL AS new_src_pub, '116b6aab-5168-56d2-83ed-40062ce3d5d5' AS new_dst_pub
    UNION ALL SELECT '6d0671cf-244c-465c-ba34-d2b8f0aceee2' AS rel_pub, NULL AS new_src_pub, '116b6aab-5168-56d2-83ed-40062ce3d5d5' AS new_dst_pub
    UNION ALL SELECT '3d1de94b-305b-4368-8a93-b6a750c14986' AS rel_pub, NULL AS new_src_pub, '116b6aab-5168-56d2-83ed-40062ce3d5d5' AS new_dst_pub
    UNION ALL SELECT 'c7296094-98a3-4196-8d0e-75c26790b48d' AS rel_pub, NULL AS new_src_pub, '116b6aab-5168-56d2-83ed-40062ce3d5d5' AS new_dst_pub
) v
WHERE EXISTS (SELECT 1 FROM y017_env);

UPDATE concept_relations r
JOIN y017_rel_remaps rm ON rm.rel_pub = r.public_id
LEFT JOIN concepts cs ON cs.public_id = COALESCE(rm.new_src_pub, r.source_concept_public_id) AND cs.owner_user_id IS NULL AND cs.active = 1
LEFT JOIN concepts ct ON ct.public_id = COALESCE(rm.new_dst_pub, r.target_concept_public_id) AND ct.owner_user_id IS NULL AND ct.active = 1
SET r.source_concept_id = COALESCE(cs.id, r.source_concept_id),
    r.source_concept_public_id = COALESCE(cs.public_id, r.source_concept_public_id),
    r.target_concept_id = COALESCE(ct.id, r.target_concept_id),
    r.target_concept_public_id = COALESCE(ct.public_id, r.target_concept_public_id),
    r.version = r.version + 1
WHERE r.owner_user_id IS NULL
  AND r.deleted_at IS NULL
  AND cs.id IS NOT NULL
  AND ct.id IS NOT NULL
  AND cs.id <> ct.id
  AND NOT EXISTS (
      SELECT 1 FROM concept_relations dup
      WHERE dup.owner_scope_key = 0
        AND dup.source_concept_id = cs.id
        AND dup.target_concept_id = ct.id
        AND dup.relation_type = r.relation_type
        AND dup.id <> r.id
  );

-- Upgrade relation types, directions, and Persian notes (CONTRAST->INFLECTED_FORM, séptimo->RELATED_TO, curated CONTRAST notes)
CREATE TEMPORARY TABLE y017_rel_updates (
    rel_pub CHAR(36) PRIMARY KEY,
    new_src_pub CHAR(36) NULL,
    new_dst_pub CHAR(36) NULL,
    new_type VARCHAR(24) NULL,
    new_bidir TINYINT(1) NULL,
    new_note VARCHAR(255) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y017_rel_updates (rel_pub, new_src_pub, new_dst_pub, new_type, new_bidir, new_note)
SELECT v.rel_pub, v.new_src_pub, v.new_dst_pub, v.new_type, v.new_bidir, v.new_note FROM (
    SELECT '0b0eb7c7-ff7d-435c-b013-34390bdaecaa' AS rel_pub, '2ee77e0b-bf8a-5fd5-bc8e-48269925a198' AS new_src_pub, 'c516c941-e578-49cc-bc4b-be10f296a365' AS new_dst_pub, 'INFLECTED_FORM' AS new_type, 0 AS new_bidir, 'صورت صرف‌شده از فعل subir (سوم‌شخص مفرد ماضی ساده)' AS new_note
    UNION ALL SELECT 'af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7' AS rel_pub, 'd8a3ee25-6052-514b-b658-c5812420092a' AS new_src_pub, 'e66c2bb4-621a-5fb3-9e92-e174576d72b1' AS new_dst_pub, 'INFLECTED_FORM' AS new_type, 0 AS new_bidir, 'صورت صرف‌شده از فعل depender (سوم‌شخص جمع حال ساده)' AS new_note
    UNION ALL SELECT 'c71ed12c-bf08-412f-a37f-6ab227c10207' AS rel_pub, '44895497-5e6b-55eb-9da6-fb5b474484d9' AS new_src_pub, 'b1388f06-0570-5591-8a9b-677ef3a9c4ff' AS new_dst_pub, 'INFLECTED_FORM' AS new_type, 0 AS new_bidir, 'صورت صرف‌شده از فعل indicar (سوم‌شخص جمع حال ساده)' AS new_note
    UNION ALL SELECT '61d7bd9c-7691-4e2d-ab47-62f1bfd5c872' AS rel_pub, '78442270-e340-540d-b779-20389c3eb913' AS new_src_pub, '9d087181-91f2-53bc-ac99-362506d9f1a8' AS new_dst_pub, 'INFLECTED_FORM' AS new_type, 0 AS new_bidir, 'صورت صرف‌شده از فعل participar (سوم‌شخص جمع حال ساده)' AS new_note
    UNION ALL SELECT 'e3c3747e-fd85-49f5-af4b-9a01db115a46' AS rel_pub, '7c0f137d-003f-5a84-9053-8a6ad0042f34' AS new_src_pub, '163333f1-fb1f-545a-b39b-d20cd70065ff' AS new_dst_pub, 'INFLECTED_FORM' AS new_type, 0 AS new_bidir, 'صورت صرف‌شده از فعل prometer (سوم‌شخص جمع حال ساده)' AS new_note
    UNION ALL SELECT '3fcea680-8976-48ea-bc76-10edcc58970a' AS rel_pub, '0bf89355-4347-5e22-944c-5f63bb2457f9' AS new_src_pub, 'e488edb6-fbdf-53a2-82fa-2246a64d5fa3' AS new_dst_pub, 'INFLECTED_FORM' AS new_type, 0 AS new_bidir, 'صورت صرف‌شده از فعل gustar (سوم‌شخص جمع حال ساده)' AS new_note
    UNION ALL SELECT '7530540d-c40d-479c-978e-54cbc82fef40' AS rel_pub, '18943996-ac7c-522e-9ef8-437e5841d581' AS new_src_pub, 'b27fbdf0-6902-5462-aa04-7eb7d8029758' AS new_dst_pub, 'INFLECTED_FORM' AS new_type, 0 AS new_bidir, 'صورت صرف‌شده از فعل quitar (سوم‌شخص جمع حال ساده)' AS new_note
    UNION ALL SELECT '866d4768-3779-4a27-944a-6de7c018053c' AS rel_pub, '89627b5a-74a4-5716-92fa-08adc39f0177' AS new_src_pub, 'ccdeeb82-bb18-5c70-9f96-df3ad4757b8f' AS new_dst_pub, 'RELATED_TO' AS new_type, 1 AS new_bidir, 'عدد اصلی (هفت) و عدد ترتیبی (هفتم)' AS new_note
    UNION ALL SELECT 'bb285d31-a669-44c3-9156-3dd04049b454' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'متضاد (جهت جغرافیایی: شرق ↔ غرب)' AS new_note
    UNION ALL SELECT '4a63640c-0dc2-4687-9f3e-c87750d343db' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'Calle خیابان است و llave کلید. با وجود تشابه پایانی (-e)، آغاز و املای c / ll و v تفاوت دارد.' AS new_note
    UNION ALL SELECT '83abc95b-d376-4242-b237-6bc3d890bb34' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'در seña (s و ñ) نشانه یا اشاره مدنظر است و در cena (c و n) شام یا وعده شام.' AS new_note
    UNION ALL SELECT '1f6b2eed-4c96-4ffa-abe4-c3868c2b1092' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'در vano / vana (v و n) یعنی بیهوده یا پوچ، و در baño (b و ñ) یعنی حمام.' AS new_note
    UNION ALL SELECT '08ef420f-3c1b-4237-8e1d-b8e33ecc2ccb' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'La cera موم است (با c و بدون تکیه) و será یعنی خواهد بود (با s و تکیه روی á).' AS new_note
    UNION ALL SELECT '9f7da168-6155-4e66-abdb-abd3fc08bd44' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'Vídeo با v و تکیه روی í یعنی ویدیو، و fideo با f یعنی رشته.' AS new_note
    UNION ALL SELECT '0827355a-8e7a-494c-bd38-ca5cfbd7a6da' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'Busto به معنی نیم‌تنه است و buscó به معنی جست‌وجو کرد (با تفاوت املایی در پایان کلمه).' AS new_note
    UNION ALL SELECT '46a736c7-19f7-432a-b003-8e8004b13fc3' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'Calzón به معنی شورت است و calzos به معنی گوه‌های ایمنی مهار چرخ.' AS new_note
    UNION ALL SELECT '2ac41f5b-90f6-4114-816a-bc366ea87004' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'Único/a یعنی یگانه یا تنها (با ú و c) و unido/a یعنی متحد یا پیوسته (با u و d).' AS new_note
    UNION ALL SELECT 'cd5b39fd-dcbc-4496-8510-412a62934ecb' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'Latido ضربان قلب است (بدون تکیه و با d) و látigo شلاق است (با á و g).' AS new_note
    UNION ALL SELECT '907b6e29-ca46-48eb-8433-eeaca30193ae' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'Coral مرجان است (با یک r) و corral آغل یا حیاط حیوانات است (با دو r: rr).' AS new_note
    UNION ALL SELECT 'bb8df6ef-f1b6-4d19-a265-aef904aa2fd3' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'Corro حلقه افراد است (با دو r: rr) و coro گروه هم‌سرایان است (با یک r).' AS new_note
    UNION ALL SELECT 'ad365e00-774a-4ffd-969d-4aea9140d9d6' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'Chorro فواره است (با ch و دو r) و coro گروه کر است (با یک r).' AS new_note
    UNION ALL SELECT '7fbbd04d-1dc1-4a11-8b5e-b0f64441e8c2' AS rel_pub, NULL AS new_src_pub, NULL AS new_dst_pub, NULL AS new_type, NULL AS new_bidir, 'Despedido/a صفت یا اسم مفعول به معنی اخراج‌شده یا بدرقه‌شده است و la despedida اسم به معنی خداحافظی.' AS new_note
) v
WHERE EXISTS (SELECT 1 FROM y017_env);

UPDATE concept_relations r
JOIN y017_rel_updates u ON u.rel_pub = r.public_id
LEFT JOIN concepts cs ON cs.public_id = COALESCE(u.new_src_pub, r.source_concept_public_id) AND cs.owner_user_id IS NULL AND cs.active = 1
LEFT JOIN concepts ct ON ct.public_id = COALESCE(u.new_dst_pub, r.target_concept_public_id) AND ct.owner_user_id IS NULL AND ct.active = 1
SET r.source_concept_id = COALESCE(cs.id, r.source_concept_id),
    r.source_concept_public_id = COALESCE(cs.public_id, r.source_concept_public_id),
    r.target_concept_id = COALESCE(ct.id, r.target_concept_id),
    r.target_concept_public_id = COALESCE(ct.public_id, r.target_concept_public_id),
    r.relation_type = COALESCE(u.new_type, r.relation_type),
    r.is_bidirectional = COALESCE(u.new_bidir, r.is_bidirectional),
    r.note = COALESCE(u.new_note, r.note),
    r.version = r.version + 1
WHERE r.owner_user_id IS NULL
  AND r.deleted_at IS NULL
  AND cs.id IS NOT NULL
  AND ct.id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM concept_relations dup
      WHERE dup.owner_scope_key = 0
        AND dup.source_concept_id = cs.id
        AND dup.target_concept_id = ct.id
        AND dup.relation_type = COALESCE(u.new_type, r.relation_type)
        AND dup.id <> r.id
  );

-- Insert curated missing CONTRAST pairs (nueve/nuevo, noble/nube, mientras/mentira)
INSERT INTO concept_relations (
    public_id, owner_user_id,
    source_concept_id, source_concept_public_id,
    target_concept_id, target_concept_public_id,
    relation_type, is_bidirectional, confidence, source, note
)
SELECT
    p.rel_pub, NULL,
    a.id, a.public_id,
    b.id, b.public_id,
    'CONTRAST', 1, 0.95, 'SEED', p.note
FROM (
    SELECT '5d3ab13a-62ac-591e-935e-40c407c71028' AS rel_pub, '786bf28c-9780-4f07-ad6b-c4ed69c9efef' AS src_pub, '99f647a2-72c0-5a09-8996-4a1c477379c9' AS dst_pub, 'Nueve با صدای «و» و بدون تغییر جنسیت عدد ۹ است، و nuevo / nueva به معنی جدید است (با تفاوت پایان واژه).' AS note
    UNION ALL SELECT '4733964b-475b-5bc7-b461-2b02198abd2a' AS rel_pub, '743b7537-85ba-538e-94af-06a73d60be8f' AS src_pub, 'aeead18d-3ec3-461e-a50c-f16ad1971bad' AS dst_pub, 'Noble یعنی شریف و اصیل (با حرف o و پایانی le) و nube یعنی ابر (با حرف u و پایان be).' AS note
    UNION ALL SELECT '5e30bb33-2dac-5567-959b-277f1d881d8b' AS rel_pub, 'e0ac880f-0ba7-4f14-973d-2462b6110d40' AS src_pub, 'f54d30d8-30e3-5f23-876f-8376a6c01aa0' AS dst_pub, 'Mientras یعنی در حالی که (قید ربط زمانی) و la mentira یعنی دروغ (اسم مؤنث).' AS note
) p
JOIN concepts a ON a.public_id = p.src_pub AND a.owner_user_id IS NULL AND a.active = 1 AND a.status = 'published'
JOIN concepts b ON b.public_id = p.dst_pub AND b.owner_user_id IS NULL AND b.active = 1 AND b.status = 'published'
WHERE EXISTS (SELECT 1 FROM y017_env)
  AND NOT EXISTS (SELECT 1 FROM concept_relations r0 WHERE r0.public_id = p.rel_pub)
  AND NOT EXISTS (
      SELECT 1 FROM concept_relations r
      WHERE r.owner_scope_key = 0
        AND ((r.source_concept_id = a.id AND r.target_concept_id = b.id)
          OR (r.source_concept_id = b.id AND r.target_concept_id = a.id))
  );

-- Publish single vocabulary revision + tombstones + upserts for all touched global concepts
INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, changelog_fa, changelog_en, published_at)
SELECT
    e.rev_num,
    'rev_audit_017',
    (SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND active = 1 AND status = 'published'),
    'پالایش جامع واژگان، ادغام تکراری‌ها، پاک‌سازی روابط نادرست و بهینه‌سازی معانی پرکاربرد فارسی',
    'Comprehensive vocabulary audit, duplicate merges, relation cleanup, and primary Persian gloss refinement',
    UTC_TIMESTAMP()
FROM y017_env e;

INSERT IGNORE INTO vocabulary_obsolete_ids (public_id, merged_into_public_id, revision_number, created_at)
SELECT a.public_id, a.merged_into_public_id, e.rev_num, UTC_TIMESTAMP()
FROM y017_archive a
JOIN y017_env e ON 1 = 1;

INSERT IGNORE INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
SELECT vr.id, c.id, c.public_id, 'delete', NULL, UTC_TIMESTAMP()
FROM y017_archive a
JOIN concepts c ON c.public_id = a.public_id AND c.owner_user_id IS NULL
JOIN vocabulary_revisions vr ON vr.seed_version = 'rev_audit_017';

CREATE TEMPORARY TABLE y017_upserts (
    concept_pub CHAR(36) PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO y017_upserts (concept_pub)
SELECT v.concept_pub FROM (
    SELECT '0027d6fa-f35e-5c64-9dd3-01748cae9e81' AS concept_pub
    UNION ALL SELECT '002e015a-172a-55df-a313-4d5c31464feb' AS concept_pub
    UNION ALL SELECT '00e3d031-5618-5710-9dbe-26dbdd245a6b' AS concept_pub
    UNION ALL SELECT '01046223-0775-43a1-9910-2b81965718c7' AS concept_pub
    UNION ALL SELECT '0187517e-7b4b-4ba2-a223-fea1fe3a382c' AS concept_pub
    UNION ALL SELECT '01acc9e0-a140-53d3-957f-21ce4db10ae5' AS concept_pub
    UNION ALL SELECT '01c37523-a5ca-4a47-80b5-30f2718624c8' AS concept_pub
    UNION ALL SELECT '01cf7ef3-5591-4137-b33c-6f3eb51d664e' AS concept_pub
    UNION ALL SELECT '01f2c719-3499-5746-8e1f-23d1ebb82641' AS concept_pub
    UNION ALL SELECT '01f6455e-8c36-5e8e-8181-ef0fc2a4149d' AS concept_pub
    UNION ALL SELECT '02e39970-dbe3-544a-85ae-984bee918a0d' AS concept_pub
    UNION ALL SELECT '03548d6b-2706-59b7-9477-43201d08fff0' AS concept_pub
    UNION ALL SELECT '03c0dcbc-9a3f-58ac-b865-9ab98f83a812' AS concept_pub
    UNION ALL SELECT '03d4fef7-0de5-429c-97ca-9f768cfd8043' AS concept_pub
    UNION ALL SELECT '04317897-582c-46a2-ae2e-74f484100746' AS concept_pub
    UNION ALL SELECT '048e4ac0-a1b7-52ea-acdc-ef2d0e82ae14' AS concept_pub
    UNION ALL SELECT '04b57a42-f1bf-4f32-8bf4-014f15168a61' AS concept_pub
    UNION ALL SELECT '04c67581-10fa-5bc5-ada6-b44ad232ce39' AS concept_pub
    UNION ALL SELECT '04efb8c7-93eb-408c-b9e8-f22c022484f8' AS concept_pub
    UNION ALL SELECT '0522f8ff-7921-5c0f-b848-bd414b7d90e4' AS concept_pub
    UNION ALL SELECT '053e53b8-624e-5c88-8331-a8773dce1309' AS concept_pub
    UNION ALL SELECT '054d7638-a8cd-4e52-a4a3-aead6832a9f7' AS concept_pub
    UNION ALL SELECT '055af918-d12a-48ab-9d94-aa4b03d1b7a2' AS concept_pub
    UNION ALL SELECT '058789b9-c7db-5294-b542-4ebd3f760a17' AS concept_pub
    UNION ALL SELECT '05b12ee9-f0dd-5b88-916e-306382208ba7' AS concept_pub
    UNION ALL SELECT '05dc0125-9897-4af0-8910-74fc6ba2579c' AS concept_pub
    UNION ALL SELECT '06919cf6-8532-4b6b-8a14-c1d228251c8f' AS concept_pub
    UNION ALL SELECT '06bb9392-ac00-5c73-a2b0-1e8e5be41c74' AS concept_pub
    UNION ALL SELECT '0712ef1c-931e-4e77-9ffc-0da15a92410f' AS concept_pub
    UNION ALL SELECT '07b62c3d-cdae-5c33-9ca5-d9352737b2e8' AS concept_pub
    UNION ALL SELECT '083a8685-6481-55ec-b650-b1bbc2a3f72c' AS concept_pub
    UNION ALL SELECT '0901f5be-9941-477e-9f49-41c4ea0c9d11' AS concept_pub
    UNION ALL SELECT '09410455-f3b4-5a05-87e5-9ea6a543304b' AS concept_pub
    UNION ALL SELECT '09da657a-f88e-5d0c-964f-df89615cd55b' AS concept_pub
    UNION ALL SELECT '09f697e2-f18f-4b27-b7b1-ca0c17dd11b1' AS concept_pub
    UNION ALL SELECT '0a6e5681-5f83-4727-b7ff-0c49f3278348' AS concept_pub
    UNION ALL SELECT '0abf3166-503d-5390-aa1f-ecf9325c6383' AS concept_pub
    UNION ALL SELECT '0b03a3d9-210e-5753-b940-a6c913b5f20c' AS concept_pub
    UNION ALL SELECT '0bdf161c-3adf-4ac4-b674-af065cd203d8' AS concept_pub
    UNION ALL SELECT '0be6207c-7e78-530f-a5bc-f858bfdb6aae' AS concept_pub
    UNION ALL SELECT '0bf89355-4347-5e22-944c-5f63bb2457f9' AS concept_pub
    UNION ALL SELECT '0c50843f-5653-4522-b395-262d987530cf' AS concept_pub
    UNION ALL SELECT '0c95b720-2bbb-59d1-97f2-23f4545b6efa' AS concept_pub
    UNION ALL SELECT '0d62af13-2ead-57bc-903d-13e98d8b8187' AS concept_pub
    UNION ALL SELECT '0d98c206-b6fd-4701-9996-7cef8aada743' AS concept_pub
    UNION ALL SELECT '0da46ae1-ef0d-5838-b455-baf49cb86212' AS concept_pub
    UNION ALL SELECT '0df5e845-486e-4bf8-b181-85724114c01e' AS concept_pub
    UNION ALL SELECT '0e1b5aa7-291c-4ae3-b528-cad8b557b364' AS concept_pub
    UNION ALL SELECT '0ee455b6-90f3-4e05-b638-71c42be7d24e' AS concept_pub
    UNION ALL SELECT '0f0d534c-c2a2-5ae5-b467-d73efea72a9f' AS concept_pub
    UNION ALL SELECT '0f193d7e-3705-5b8d-88fb-d4261293f1cd' AS concept_pub
    UNION ALL SELECT '0fd443ef-ddbf-44b3-bf60-e4029ea89d5b' AS concept_pub
    UNION ALL SELECT '0fd9539b-5826-4a9f-86bc-606a9cc419e0' AS concept_pub
    UNION ALL SELECT '0fdef06e-ae37-5f49-b13c-f0b0a2edb0d5' AS concept_pub
    UNION ALL SELECT '102706e9-f74d-4e94-9109-522a5238fb93' AS concept_pub
    UNION ALL SELECT '1055968d-6db4-5c4e-80fd-e97ebfcab802' AS concept_pub
    UNION ALL SELECT '105db7a2-0451-56e4-ab45-d1e798a37e69' AS concept_pub
    UNION ALL SELECT '10a1eb04-7e7b-4b67-9f56-b96b630cec69' AS concept_pub
    UNION ALL SELECT '110a3b07-545a-4765-9b4f-618a5806f567' AS concept_pub
    UNION ALL SELECT '116b6aab-5168-56d2-83ed-40062ce3d5d5' AS concept_pub
    UNION ALL SELECT '12115858-7793-548c-b234-225d173afb57' AS concept_pub
    UNION ALL SELECT '1228dff1-3fe1-4738-a537-6177323a1614' AS concept_pub
    UNION ALL SELECT '1269d2cf-3586-5f66-a126-5d9b094d2c08' AS concept_pub
    UNION ALL SELECT '12d9b16a-2f88-5049-856f-2b93b3f6c329' AS concept_pub
    UNION ALL SELECT '130d3ed2-8ed4-455b-8fa1-78e2213dae24' AS concept_pub
    UNION ALL SELECT '14122fab-58a8-571a-9403-63a330efd03a' AS concept_pub
    UNION ALL SELECT '1424d8a4-c4fb-4981-baf9-1231b6fa4c52' AS concept_pub
    UNION ALL SELECT '14a3f4b3-dde6-4891-a068-dcc3b19ab29a' AS concept_pub
    UNION ALL SELECT '150eadfe-333c-51ee-93f7-3c08e93b6369' AS concept_pub
    UNION ALL SELECT '159d2a39-ccd3-41fe-b1ae-c3a72c76baca' AS concept_pub
    UNION ALL SELECT '15f1b00d-34c1-5628-bad2-2d15afc79e9c' AS concept_pub
    UNION ALL SELECT '1604fb8a-6bcc-5b75-8fbb-d7dfb505c915' AS concept_pub
    UNION ALL SELECT '16329cc7-02fc-49ed-8190-3ac1e0f6bc9a' AS concept_pub
    UNION ALL SELECT '163333f1-fb1f-545a-b39b-d20cd70065ff' AS concept_pub
    UNION ALL SELECT '1736a5f2-be82-5f3d-8e14-0bdf94ad2a35' AS concept_pub
    UNION ALL SELECT '17e11a4d-53dd-4783-841a-e6c2c34a8a97' AS concept_pub
    UNION ALL SELECT '1854eabb-6834-48a9-8f9b-fbec5e6bb0fa' AS concept_pub
    UNION ALL SELECT '186a8aa9-0684-4312-9254-94ea9ae6f7da' AS concept_pub
    UNION ALL SELECT '186fa90f-faa0-57da-89ae-89245deca58c' AS concept_pub
    UNION ALL SELECT '189017cd-a401-594f-888e-a97cbedaabdf' AS concept_pub
    UNION ALL SELECT '18943996-ac7c-522e-9ef8-437e5841d581' AS concept_pub
    UNION ALL SELECT '18a44c9e-2eda-4d99-b427-e06138c4b463' AS concept_pub
    UNION ALL SELECT '1974e513-ef95-5d3f-b509-52d9ee5e0afe' AS concept_pub
    UNION ALL SELECT '1992d144-08a8-5b5e-97d3-5a00ebbde34f' AS concept_pub
    UNION ALL SELECT '19b12476-20f7-5896-a306-2cb6c7b203fa' AS concept_pub
    UNION ALL SELECT '19b7de6e-d775-5439-9ca6-8281d4ef43d1' AS concept_pub
    UNION ALL SELECT '19e274ea-e236-5bb8-bab0-56e0ebf7ad22' AS concept_pub
    UNION ALL SELECT '1a0c5147-43a9-400b-a994-f0128656ea57' AS concept_pub
    UNION ALL SELECT '1a0eb7cc-31e3-42aa-90e5-32083efa19f3' AS concept_pub
    UNION ALL SELECT '1a7af1b7-f7d0-4ad5-b851-367da469f923' AS concept_pub
    UNION ALL SELECT '1a99cbb4-a8d9-472d-bd7a-43920cf26fff' AS concept_pub
    UNION ALL SELECT '1aac8d9c-176b-4f02-98ce-97f27332e891' AS concept_pub
    UNION ALL SELECT '1b247b0f-227d-53c4-ab67-fe980da2b9ab' AS concept_pub
    UNION ALL SELECT '1b4b6d20-d48b-49ee-be05-328c131caf04' AS concept_pub
    UNION ALL SELECT '1b98f942-2730-52de-b562-9099c5dc8367' AS concept_pub
    UNION ALL SELECT '1bc40477-7295-4fa9-87ce-93a16dc99fe9' AS concept_pub
    UNION ALL SELECT '1becf4e3-d336-4a0e-bd22-5d9364c0eedc' AS concept_pub
    UNION ALL SELECT '1c132591-4724-4973-8093-6b68bad3876d' AS concept_pub
    UNION ALL SELECT '1c56d769-bad7-5605-bf60-9614f8ee320c' AS concept_pub
    UNION ALL SELECT '1c5d6983-652c-5a9a-8695-d1164d959c16' AS concept_pub
    UNION ALL SELECT '1cd19900-d6a6-4ffe-9839-7822d00088ee' AS concept_pub
    UNION ALL SELECT '1ce05065-ab44-5f5f-a1b8-6077ddcef987' AS concept_pub
    UNION ALL SELECT '1cf4fc49-6652-5e07-861c-e843e1f44181' AS concept_pub
    UNION ALL SELECT '1d5153b3-cb24-595b-803b-7a33f6afd9f2' AS concept_pub
    UNION ALL SELECT '1d8e02f8-3549-4112-b45e-db2c6d4600c2' AS concept_pub
    UNION ALL SELECT '1d964ca8-2c9e-48b1-963f-f0799db04ba1' AS concept_pub
    UNION ALL SELECT '1dabccf8-48de-4110-847c-df0174371b5b' AS concept_pub
    UNION ALL SELECT '1e2359df-2b37-471a-a4b9-3bf131f290d7' AS concept_pub
    UNION ALL SELECT '1e6e80b3-99b2-5fe5-bf0d-ea729eb9a912' AS concept_pub
    UNION ALL SELECT '1e9fc953-9418-4dd8-a73a-a84a66aacc79' AS concept_pub
    UNION ALL SELECT '1ee6bccc-2fb0-5e5e-9e40-6dbc2e08c50e' AS concept_pub
    UNION ALL SELECT '1ef981a3-d348-5d5b-a81c-5ea761f7d894' AS concept_pub
    UNION ALL SELECT '200251d8-b878-55a9-bba3-d3445cbbb346' AS concept_pub
    UNION ALL SELECT '20142bf2-90b5-4ff0-9b56-e7f3e9a9fb1a' AS concept_pub
    UNION ALL SELECT '2025bde2-6dfc-5785-96a6-20bf03151f16' AS concept_pub
    UNION ALL SELECT '203f69ff-09df-4c53-bdc4-062448739826' AS concept_pub
    UNION ALL SELECT '2073beab-ac3e-5d02-a889-5d548e300ca9' AS concept_pub
    UNION ALL SELECT '207c46a1-5bce-46c7-855f-ff39a84605ed' AS concept_pub
    UNION ALL SELECT '20af32e1-c7a2-451e-9a5f-2e1229ecf73a' AS concept_pub
    UNION ALL SELECT '20c51375-e16b-5ca7-9429-f7b68b702e24' AS concept_pub
    UNION ALL SELECT '20d13df6-d6dc-5575-af5d-a96bb57696c4' AS concept_pub
    UNION ALL SELECT '20d60354-7413-520a-8cd4-6e4d0e12208d' AS concept_pub
    UNION ALL SELECT '20e66768-ba16-4524-9c83-0999d960468f' AS concept_pub
    UNION ALL SELECT '20f31f6b-254d-5cc6-8ad5-fe6f8ba7ade2' AS concept_pub
    UNION ALL SELECT '2107dd9d-2973-5ab9-96cb-c6a3da7e8fb4' AS concept_pub
    UNION ALL SELECT '210c02f2-9fe6-5ec5-af4e-ef247e1f1c1c' AS concept_pub
    UNION ALL SELECT '21af216f-3b76-52eb-b054-4681a7075b1b' AS concept_pub
    UNION ALL SELECT '21b2c323-38dd-5aac-b30e-782baaa5073a' AS concept_pub
    UNION ALL SELECT '221469f6-0d2e-5e32-bed5-1060eea86009' AS concept_pub
    UNION ALL SELECT '227ad140-d7f0-54b3-aa35-4d14c056cd6c' AS concept_pub
    UNION ALL SELECT '228b602a-a40c-5f77-8619-13c361b80792' AS concept_pub
    UNION ALL SELECT '22f2a4a6-4b63-4d84-8e04-716823243a49' AS concept_pub
    UNION ALL SELECT '22f5d293-3d6a-4d3f-b06f-e1a63f2d21d0' AS concept_pub
    UNION ALL SELECT '231f7a39-7214-5a87-95f5-19f518f8d62d' AS concept_pub
    UNION ALL SELECT '237dfdaa-f3f4-52b4-9acd-7bf35eb62a99' AS concept_pub
    UNION ALL SELECT '23ce3948-1852-4857-87c4-aa10da733d22' AS concept_pub
    UNION ALL SELECT '2401fd7b-f819-58f5-8a8b-c73602fa79af' AS concept_pub
    UNION ALL SELECT '2464cf6b-ab06-4f58-bbe9-501b9d653c32' AS concept_pub
    UNION ALL SELECT '2467ae2c-2e41-4064-9b3b-a1f8f72b9024' AS concept_pub
    UNION ALL SELECT '2556b10f-7c51-5a82-8dd2-8845cdcc6c4f' AS concept_pub
    UNION ALL SELECT '261034d1-433a-5dd3-b482-334c531539d2' AS concept_pub
    UNION ALL SELECT '265f2bdc-c432-4b1d-8342-b6da0eba79a2' AS concept_pub
    UNION ALL SELECT '26c2ecea-66b5-5889-b0b5-92047a77d6ed' AS concept_pub
    UNION ALL SELECT '27ce7f70-63f6-5473-b43a-95f28ee9be4f' AS concept_pub
    UNION ALL SELECT '27d3113c-4a1b-4060-8bb2-f02f0009966c' AS concept_pub
    UNION ALL SELECT '27d5de84-d2fa-4023-9f37-d57fde051391' AS concept_pub
    UNION ALL SELECT '28463aaa-2b97-5b22-a747-8ef8153768dc' AS concept_pub
    UNION ALL SELECT '28595705-f456-57ee-a250-fa5e3720e6a9' AS concept_pub
    UNION ALL SELECT '290272f6-b7ec-486b-bf4a-7c3372ccda27' AS concept_pub
    UNION ALL SELECT '29c27e49-d59b-4cb5-9ec1-625abbc40be7' AS concept_pub
    UNION ALL SELECT '29e5c5b1-9627-53df-bcc7-f9d2b230b316' AS concept_pub
    UNION ALL SELECT '2a1caf37-1783-54ad-8c8b-a28c97278a97' AS concept_pub
    UNION ALL SELECT '2a502ef2-7453-4243-99bf-fe6d7c8c243a' AS concept_pub
    UNION ALL SELECT '2b0c5b05-c430-4fe5-b7e7-661f07ea88ed' AS concept_pub
    UNION ALL SELECT '2b509df4-d304-5275-ac66-cf866dab6c2d' AS concept_pub
    UNION ALL SELECT '2b9870aa-1e59-44fa-b618-0fed1dd7b32c' AS concept_pub
    UNION ALL SELECT '2bb8b6e3-8d79-5765-b079-1354536c30f5' AS concept_pub
    UNION ALL SELECT '2caeb8af-eeae-48f0-a7fe-dfbf5d029fa1' AS concept_pub
    UNION ALL SELECT '2cc9ab4d-112e-490c-90a5-502c27874d99' AS concept_pub
    UNION ALL SELECT '2de81ece-aa5a-524c-8723-6a39c24205c1' AS concept_pub
    UNION ALL SELECT '2e3b0813-8b5b-5352-b07d-9287ddbf5332' AS concept_pub
    UNION ALL SELECT '2e6a50e0-965a-5afd-b84b-1d0b0c4f0e9e' AS concept_pub
    UNION ALL SELECT '2ee64a74-969c-4e4d-a038-57d22c935912' AS concept_pub
    UNION ALL SELECT '2ee77e0b-bf8a-5fd5-bc8e-48269925a198' AS concept_pub
    UNION ALL SELECT '2ee77e0b-c7e1-4a20-a837-7a42e7522ca0' AS concept_pub
    UNION ALL SELECT '2f2b9bd7-74eb-4929-9e0b-9c25171d4972' AS concept_pub
    UNION ALL SELECT '2febf045-e265-48df-99ee-e6eb5935d4f5' AS concept_pub
    UNION ALL SELECT '3049a1e9-e068-5696-b59a-5f3f38b8792f' AS concept_pub
    UNION ALL SELECT '305e1021-437b-40c4-815c-32ef863c8cb0' AS concept_pub
    UNION ALL SELECT '30c36157-7957-5d73-9310-f5d560328db1' AS concept_pub
    UNION ALL SELECT '30f30bcd-7eff-445a-b82f-665bc4cfd257' AS concept_pub
    UNION ALL SELECT '30f77a5c-19ee-4caf-a5c2-6d59e690efcb' AS concept_pub
    UNION ALL SELECT '31094a35-f388-49da-b47b-4a83240d6fd9' AS concept_pub
    UNION ALL SELECT '313066e7-4561-5907-8692-7a47b2f89294' AS concept_pub
    UNION ALL SELECT '31749a91-0da5-5f47-8a06-5b69c81a5201' AS concept_pub
    UNION ALL SELECT '325c6900-0750-598e-87fe-f47aec2c29e1' AS concept_pub
    UNION ALL SELECT '3265877f-6561-53f6-b9d2-eda84818dced' AS concept_pub
    UNION ALL SELECT '32691477-b52f-5b3b-a92b-86583c17a852' AS concept_pub
    UNION ALL SELECT '329f3e77-1b22-4e3d-b5f9-04484c9ee16b' AS concept_pub
    UNION ALL SELECT '32a0e0a0-a2fd-5d1e-828b-d8601e06de58' AS concept_pub
    UNION ALL SELECT '32ab9a0b-af41-4051-a108-02296240376e' AS concept_pub
    UNION ALL SELECT '33563681-018d-50e5-aea1-f837f9b970fe' AS concept_pub
    UNION ALL SELECT '33c83479-8410-523e-a2e0-7c79940a8f94' AS concept_pub
    UNION ALL SELECT '3557bd10-2692-5ba4-a9b1-1064f43648ac' AS concept_pub
    UNION ALL SELECT '3560aa5c-df02-5819-9f06-274fdd804bd3' AS concept_pub
    UNION ALL SELECT '358fdb4f-13e2-5cc5-8df5-3309258299a4' AS concept_pub
    UNION ALL SELECT '35d56abf-cec5-584a-8330-346a5ce16f76' AS concept_pub
    UNION ALL SELECT '35e98b87-da65-5d55-ae2a-f22d721df883' AS concept_pub
    UNION ALL SELECT '35ea768e-46b7-4a09-ac91-86a4be3d753d' AS concept_pub
    UNION ALL SELECT '367c1aa6-359a-5c23-9eb9-4dd2ba3ef07f' AS concept_pub
    UNION ALL SELECT '36e8a28b-ecb4-4db7-bff5-8d8d544109fe' AS concept_pub
    UNION ALL SELECT '37133499-ee79-4509-a933-f26f9d9c4425' AS concept_pub
    UNION ALL SELECT '37e38fdd-fd12-56d6-a46e-e5961f394a74' AS concept_pub
    UNION ALL SELECT '38078656-83f7-4541-8480-33b3177d9ffe' AS concept_pub
    UNION ALL SELECT '38085d33-bbac-4fcf-8798-fb7add184420' AS concept_pub
    UNION ALL SELECT '3848651c-b2f9-582b-ab21-1d7bc4c0c489' AS concept_pub
    UNION ALL SELECT '38eb39b9-efa9-592e-9d69-5eda78b56f89' AS concept_pub
    UNION ALL SELECT '392c3823-1138-5d56-aae9-3ef8cc168101' AS concept_pub
    UNION ALL SELECT '39dd5e55-297f-4602-a63d-0654861d61a3' AS concept_pub
    UNION ALL SELECT '3a2f3277-79ca-49fc-b337-e3279d1fffcd' AS concept_pub
    UNION ALL SELECT '3a6d215e-e38c-483c-81ae-3a1bb8055c7f' AS concept_pub
    UNION ALL SELECT '3a732909-c7fa-4aeb-abef-06560038eb36' AS concept_pub
    UNION ALL SELECT '3ac16697-cc35-5d30-a10d-270fd40b8c25' AS concept_pub
    UNION ALL SELECT '3ae13bbc-d231-53b2-9222-69449cc1a84d' AS concept_pub
    UNION ALL SELECT '3b0ffdd4-331c-5080-80b8-2f36d1b19be8' AS concept_pub
    UNION ALL SELECT '3b30982f-3a20-442e-967a-df4f8c6415fe' AS concept_pub
    UNION ALL SELECT '3bf6cb52-9fbe-511e-b39f-816980b8fab9' AS concept_pub
    UNION ALL SELECT '3c23f9d2-e866-5625-b553-2a0825a271a4' AS concept_pub
    UNION ALL SELECT '3c3079d9-a582-4890-b61e-43c2674c4c77' AS concept_pub
    UNION ALL SELECT '3c34c74c-e0c1-4ef2-8bef-3459b8603ffa' AS concept_pub
    UNION ALL SELECT '3c88ac44-c804-5d4b-9350-fd120a4fbc90' AS concept_pub
    UNION ALL SELECT '3ccecb8e-08f3-5015-96f6-4be9876ab353' AS concept_pub
    UNION ALL SELECT '3d145be6-97d8-41f3-b378-27ec18eceab9' AS concept_pub
    UNION ALL SELECT '3d4ba970-886f-5a09-98b0-492d66d62f3b' AS concept_pub
    UNION ALL SELECT '3d758ac8-c927-52a6-b436-e644ac9e9538' AS concept_pub
    UNION ALL SELECT '3dd33fa2-b9f7-5f54-a660-c076654d7324' AS concept_pub
    UNION ALL SELECT '3dd8e571-d7ac-4b13-b392-bb296d93998b' AS concept_pub
    UNION ALL SELECT '3e885ea8-2fb3-5c2f-86b7-c60fe3fd08d8' AS concept_pub
    UNION ALL SELECT '3eaff56d-789d-5c90-a2ad-7d05b6780051' AS concept_pub
    UNION ALL SELECT '3f15913c-8167-5a73-8073-8b1b68b34226' AS concept_pub
    UNION ALL SELECT '3f639166-525b-4cb1-8629-8e9f1cd27ba2' AS concept_pub
    UNION ALL SELECT '3fcf421f-e543-516f-ab42-cf401db25d8b' AS concept_pub
    UNION ALL SELECT '403f5408-52e2-4541-b7c1-955c22848f6a' AS concept_pub
    UNION ALL SELECT '40603d9f-e56b-52ce-884f-e22d2e2bd7e0' AS concept_pub
    UNION ALL SELECT '40f912fa-92ef-5352-a5a5-ae2d8b8794c6' AS concept_pub
    UNION ALL SELECT '413cc2b1-cdfd-509e-ac4e-0b238e1935d0' AS concept_pub
    UNION ALL SELECT '418fcec2-9098-4362-9294-bef9195ac356' AS concept_pub
    UNION ALL SELECT '41a5030c-47e8-5222-95c6-84f06a4096d1' AS concept_pub
    UNION ALL SELECT '420f89f6-a2df-551f-8f8b-0f752257c3a4' AS concept_pub
    UNION ALL SELECT '4232189e-e7f7-4bba-8475-882f61288cf7' AS concept_pub
    UNION ALL SELECT '4299861e-a815-5869-a0b0-87ccdfe88c3e' AS concept_pub
    UNION ALL SELECT '4300f95b-c00c-5b28-995b-3c4513b5530a' AS concept_pub
    UNION ALL SELECT '43059365-ca2a-4f2c-bcb7-9533de8bd6f8' AS concept_pub
    UNION ALL SELECT '4344887f-5941-5479-8aa6-e422dbcf2a29' AS concept_pub
    UNION ALL SELECT '43db69b4-c3cb-5b6b-8b93-d5d43db03cc1' AS concept_pub
    UNION ALL SELECT '44012510-a8cf-5736-84a0-0861d2d181e6' AS concept_pub
    UNION ALL SELECT '441d6f22-61bc-456e-aa95-4865fc752334' AS concept_pub
    UNION ALL SELECT '44895497-5e6b-55eb-9da6-fb5b474484d9' AS concept_pub
    UNION ALL SELECT '45634889-21ae-46f8-a491-34d960146b6a' AS concept_pub
    UNION ALL SELECT '458f743c-f6bf-4d4c-a3b4-4989bf2e0c02' AS concept_pub
    UNION ALL SELECT '45a30ceb-157b-5dc9-b930-e2a3dbd83763' AS concept_pub
    UNION ALL SELECT '45ab591d-eac4-57cd-887c-7c298f7b2b4d' AS concept_pub
    UNION ALL SELECT '45b4ff9b-8457-43d4-8188-94fb9c102400' AS concept_pub
    UNION ALL SELECT '45bc4b26-731c-5ec2-8df3-2238ce762055' AS concept_pub
    UNION ALL SELECT '464d1457-7c61-574e-9680-231c5a58ffe7' AS concept_pub
    UNION ALL SELECT '469031e1-4d50-4d52-8ae1-bd39ca7b911a' AS concept_pub
    UNION ALL SELECT '473614ef-0655-43ca-b96a-a471f940903d' AS concept_pub
    UNION ALL SELECT '474a97e6-1c4e-425f-9eda-e06642c33718' AS concept_pub
    UNION ALL SELECT '482e04e9-1582-5e25-bbe6-3291fe1e3c84' AS concept_pub
    UNION ALL SELECT '486a7dd6-61a8-52e8-86a9-77b1ebf22913' AS concept_pub
    UNION ALL SELECT '48d229e7-4a24-478f-8fc8-2f5193e39560' AS concept_pub
    UNION ALL SELECT '49286fda-c159-4474-a8de-38cc284c009a' AS concept_pub
    UNION ALL SELECT '49ac06aa-a0ad-4189-93a3-8ebc1991bf08' AS concept_pub
    UNION ALL SELECT '49d1e070-6f4b-4170-b116-90f6e59700b6' AS concept_pub
    UNION ALL SELECT '4a577cc9-36a3-467c-b200-26c1524ee6b8' AS concept_pub
    UNION ALL SELECT '4b4a5f8e-1d54-5ef7-8680-16107e9761cd' AS concept_pub
    UNION ALL SELECT '4cbe9e35-6e2b-5673-95bd-a30f4fcdbb20' AS concept_pub
    UNION ALL SELECT '4cc3cc88-4fa4-537e-94ad-7103017d9ba8' AS concept_pub
    UNION ALL SELECT '4d1677df-0b78-4e83-b164-e7c511126b09' AS concept_pub
    UNION ALL SELECT '4dc0cfe8-c789-4105-9754-e5cebf0dfbca' AS concept_pub
    UNION ALL SELECT '4ea8d045-6283-5b2c-8bca-98fb8510bb7d' AS concept_pub
    UNION ALL SELECT '5016e82c-3d77-581a-85af-218383ef4564' AS concept_pub
    UNION ALL SELECT '50e84c72-e39c-495b-9896-905e089c3254' AS concept_pub
    UNION ALL SELECT '50fe35f6-f70f-5b63-a826-4fab81f5d218' AS concept_pub
    UNION ALL SELECT '510308f5-39e3-5666-837b-b9080c1e7857' AS concept_pub
    UNION ALL SELECT '511bdf3e-b01a-5e27-810f-51fb8092bc61' AS concept_pub
    UNION ALL SELECT '51942107-ed46-573a-9123-0f5db956118f' AS concept_pub
    UNION ALL SELECT '51f7c79b-0917-575a-b8ca-47f01ed933a0' AS concept_pub
    UNION ALL SELECT '52055bc7-26e9-51f2-9570-fe71a3cb4304' AS concept_pub
    UNION ALL SELECT '526f5bf2-d5f9-5258-ae8b-36b1920c61c4' AS concept_pub
    UNION ALL SELECT '5272d892-6cb1-4f78-95ee-9e095cb92d5b' AS concept_pub
    UNION ALL SELECT '5297a2aa-378d-5f52-844f-8911c8774065' AS concept_pub
    UNION ALL SELECT '52acbb2b-80b4-47a9-ab26-59bf168e6370' AS concept_pub
    UNION ALL SELECT '52e24194-6251-5005-877b-76a2aaf50631' AS concept_pub
    UNION ALL SELECT '52f37175-203c-4507-a938-5d16122db4bd' AS concept_pub
    UNION ALL SELECT '531cc0ad-47b6-4754-b724-f34bf93142fe' AS concept_pub
    UNION ALL SELECT '53b42950-d3a7-53b0-864b-b1797a5bcce1' AS concept_pub
    UNION ALL SELECT '54410c4d-534a-5261-b1eb-c16d699a9d04' AS concept_pub
    UNION ALL SELECT '5488599a-9b20-5c81-ac9d-08bc1df079a9' AS concept_pub
    UNION ALL SELECT '54e183ce-a147-4136-9200-c85f7e14d8e4' AS concept_pub
    UNION ALL SELECT '557a6d66-578b-516a-b8b1-aa96df4adedc' AS concept_pub
    UNION ALL SELECT '55ca9076-c0e9-444e-85d5-a9123b909e2a' AS concept_pub
    UNION ALL SELECT '564e6411-ca08-4e73-bb4c-fecae91e6586' AS concept_pub
    UNION ALL SELECT '56985f39-70e4-414a-9d28-9c63a4589386' AS concept_pub
    UNION ALL SELECT '5699a6f2-7c2d-426b-a335-342bb47f6279' AS concept_pub
    UNION ALL SELECT '56e67a64-7a91-5275-af94-a664615e551b' AS concept_pub
    UNION ALL SELECT '571f18a0-8acb-4540-8339-f4495f4980b6' AS concept_pub
    UNION ALL SELECT '571f9e25-2e53-5358-8fd5-2f737ae84950' AS concept_pub
    UNION ALL SELECT '5758fc12-527d-5435-82e2-7424fa70027c' AS concept_pub
    UNION ALL SELECT '581de776-b642-4371-9669-4db9e37c68be' AS concept_pub
    UNION ALL SELECT '582ffa9a-b8ac-4e42-a639-fc31b86cdb34' AS concept_pub
    UNION ALL SELECT '588e1de5-0333-4441-8328-f1022a29fcb9' AS concept_pub
    UNION ALL SELECT '5899ec38-6ab0-4797-b898-a28674a447b1' AS concept_pub
    UNION ALL SELECT '592e1b79-e998-5f86-88d4-7e7108917b83' AS concept_pub
    UNION ALL SELECT '5ac2c6e0-a80e-5dfb-830b-ed933d085107' AS concept_pub
    UNION ALL SELECT '5b055986-7789-514f-ae08-09bef6ca73df' AS concept_pub
    UNION ALL SELECT '5b281e9f-9c13-5cb1-87a7-f6c83d40ebd4' AS concept_pub
    UNION ALL SELECT '5b52c030-554e-4971-98b5-15c64d4f03f5' AS concept_pub
    UNION ALL SELECT '5b647611-64fd-40fd-bf66-856b78a5a41e' AS concept_pub
    UNION ALL SELECT '5bd4c506-cf6a-58ac-8cc6-59f6d0e76cb9' AS concept_pub
    UNION ALL SELECT '5bde9dc9-0f04-4d3a-955a-cb247f27bf82' AS concept_pub
    UNION ALL SELECT '5c6a9577-c2ac-4193-806e-e066a8cd97c3' AS concept_pub
    UNION ALL SELECT '5ca1a014-dc8c-5a79-9872-b3122174f504' AS concept_pub
    UNION ALL SELECT '5d3cfa24-39bc-5120-b0b6-e39ce6f82431' AS concept_pub
    UNION ALL SELECT '5d4c2c47-3071-5493-8e14-03890eadf725' AS concept_pub
    UNION ALL SELECT '5d526be0-2183-4cbc-9acd-b1a4bf40a002' AS concept_pub
    UNION ALL SELECT '5ddc5da9-fd33-50a5-add2-e6006739cbec' AS concept_pub
    UNION ALL SELECT '5ddec81a-f6da-5339-b115-66d3b9d289d9' AS concept_pub
    UNION ALL SELECT '5e178acd-f73c-5433-96e8-3c9cace30ce8' AS concept_pub
    UNION ALL SELECT '5e60dd22-aba5-5eef-8080-9bc4c8a6a279' AS concept_pub
    UNION ALL SELECT '5e613786-e017-423e-be73-e20066ba1b84' AS concept_pub
    UNION ALL SELECT '5e94e68c-92de-53a2-bcc5-725f7f928d4b' AS concept_pub
    UNION ALL SELECT '5ec6ee8e-6f78-592b-ae16-18d003d01cf6' AS concept_pub
    UNION ALL SELECT '5ecf0a1c-72f9-491a-bab3-c83cb94f0799' AS concept_pub
    UNION ALL SELECT '5ed2bd42-1288-45a2-b268-fa0569733b7b' AS concept_pub
    UNION ALL SELECT '5efcb6fe-77e0-59b0-82af-d154332bda3e' AS concept_pub
    UNION ALL SELECT '5f0dc3a9-3095-5614-9443-c7b3aa843843' AS concept_pub
    UNION ALL SELECT '5f28fc5c-6eed-5d70-ba41-f73101ad8990' AS concept_pub
    UNION ALL SELECT '5f526d2c-e7e4-54b2-aa2f-f7effd90ccc0' AS concept_pub
    UNION ALL SELECT '5fe0b00c-8351-5916-b826-93f49dc197db' AS concept_pub
    UNION ALL SELECT '60dde27e-32db-4c18-b2fa-c9d2dc98b3af' AS concept_pub
    UNION ALL SELECT '617051dd-7e89-5067-adad-96ddb9cb1915' AS concept_pub
    UNION ALL SELECT '62f2d8f3-89b7-4b1f-8eaa-b43cdb56c632' AS concept_pub
    UNION ALL SELECT '63270c57-5c89-45d0-ae70-4f131b83fd24' AS concept_pub
    UNION ALL SELECT '63532c8a-6887-478e-b1df-5cea31f22563' AS concept_pub
    UNION ALL SELECT '63584cf9-91b0-441f-ba92-f40964425cb9' AS concept_pub
    UNION ALL SELECT '639386f9-cc7c-4b95-a6b8-18bb9b5e2d66' AS concept_pub
    UNION ALL SELECT '64571de6-dc98-4247-9701-63044c283d0a' AS concept_pub
    UNION ALL SELECT '64691b51-dede-5456-9d09-9da144d36b25' AS concept_pub
    UNION ALL SELECT '64b11c3e-9dbe-40a3-9cdc-be65b23667cf' AS concept_pub
    UNION ALL SELECT '64d5be71-618b-4b5b-b649-07008d29ce36' AS concept_pub
    UNION ALL SELECT '65bb7694-d68b-4cb0-8a1d-983092791854' AS concept_pub
    UNION ALL SELECT '65d59139-9b32-4aa4-8442-f7f862f5723b' AS concept_pub
    UNION ALL SELECT '660374cf-4330-45db-b410-d2d132fe696b' AS concept_pub
    UNION ALL SELECT '66b19eca-871e-46f5-8e58-f58e2b67db91' AS concept_pub
    UNION ALL SELECT '66b3565f-51fe-5114-b574-6cf4bcf0803b' AS concept_pub
    UNION ALL SELECT '66ff3130-8d8b-53ae-b9d1-21b9496889c3' AS concept_pub
    UNION ALL SELECT '67658c92-a08d-456a-8aa9-7e98fd5c3e80' AS concept_pub
    UNION ALL SELECT '67f4e9be-5724-5071-93d3-004786a21282' AS concept_pub
    UNION ALL SELECT '685d75d2-fd5b-4ecc-a4e6-82eb850488fc' AS concept_pub
    UNION ALL SELECT '68d2266e-f75d-516d-bce9-a4388ea936ec' AS concept_pub
    UNION ALL SELECT '69a4e23c-f554-5796-964d-824066607393' AS concept_pub
    UNION ALL SELECT '69b252b6-0c28-5a59-a4eb-1c53e370f1ba' AS concept_pub
    UNION ALL SELECT '6a1e3818-a74c-52bd-8286-eca93ffe4ca5' AS concept_pub
    UNION ALL SELECT '6a5912c9-20af-52c6-8b8d-a2891a0a1f1c' AS concept_pub
    UNION ALL SELECT '6a77b485-8424-5fbc-85ac-87b938a0a70c' AS concept_pub
    UNION ALL SELECT '6a7a1578-5333-5295-9da8-04e8c08e3430' AS concept_pub
    UNION ALL SELECT '6a9c887c-8668-568c-863b-0b90be675b63' AS concept_pub
    UNION ALL SELECT '6af1b14a-21bd-4de9-a142-6a70d3a72825' AS concept_pub
    UNION ALL SELECT '6b1527c7-723c-49ce-bd67-3e5883f43685' AS concept_pub
    UNION ALL SELECT '6c513869-3189-41c1-84cc-4016c1c3318f' AS concept_pub
    UNION ALL SELECT '6c54411b-4a57-583e-b255-9efc250dae86' AS concept_pub
    UNION ALL SELECT '6cde51df-ab78-4c3e-a024-ba95b5be265e' AS concept_pub
    UNION ALL SELECT '6d0ee942-ec4e-5d71-a4c2-a795a2a6839a' AS concept_pub
    UNION ALL SELECT '6d573cf8-4681-4fd6-94e6-0abfb9824cb5' AS concept_pub
    UNION ALL SELECT '6dc69a90-3053-5cf4-b4a7-ce113e6a6d23' AS concept_pub
    UNION ALL SELECT '6e196ec2-1a96-4250-b4da-abf08e307d95' AS concept_pub
    UNION ALL SELECT '6e2e3b28-2b48-4b7b-977e-79124ac6c155' AS concept_pub
    UNION ALL SELECT '6e738ba1-460f-4af7-aa21-5fdb2ec4e005' AS concept_pub
    UNION ALL SELECT '6e8ef4a1-29c4-5fc9-bebe-7cdbc246578a' AS concept_pub
    UNION ALL SELECT '6ecd5c23-659a-59b0-bbc0-2b83b9a2a030' AS concept_pub
    UNION ALL SELECT '6ef7b65e-841f-523a-81ad-5cc01227c2f1' AS concept_pub
    UNION ALL SELECT '6f8cc6fe-d2c2-4041-95a0-839f899de698' AS concept_pub
    UNION ALL SELECT '6fc394a5-54b6-58c9-8bd4-70f6de903ad4' AS concept_pub
    UNION ALL SELECT '6fd31e4e-82e1-533e-9d83-24b2963f25d3' AS concept_pub
    UNION ALL SELECT '6fffb11b-66a3-450f-9df0-5ba9d58a3841' AS concept_pub
    UNION ALL SELECT '704cecf6-0590-48c4-ba55-0acb8f87e1ac' AS concept_pub
    UNION ALL SELECT '70740b4d-3416-479c-b8e0-b8773d4aa099' AS concept_pub
    UNION ALL SELECT '71274acf-c15c-4651-bcba-5da327baf99e' AS concept_pub
    UNION ALL SELECT '716e464c-8b95-46fb-9c0f-a0a97119f6b1' AS concept_pub
    UNION ALL SELECT '71a6ab9b-d74d-58c3-aab8-391c1df0959a' AS concept_pub
    UNION ALL SELECT '73b09800-28ce-4d3e-954e-9d5cbd31f078' AS concept_pub
    UNION ALL SELECT '73d05640-c7f5-5245-83cb-bfceecd02435' AS concept_pub
    UNION ALL SELECT '742ddaf5-8ccd-5af0-8cb9-99b250b99f9c' AS concept_pub
    UNION ALL SELECT '743b7537-85ba-538e-94af-06a73d60be8f' AS concept_pub
    UNION ALL SELECT '74b4dea5-2e8c-5bf2-bd4d-01083108be0a' AS concept_pub
    UNION ALL SELECT '74cbce8c-6e5a-5c63-8bac-9d3b90130fa1' AS concept_pub
    UNION ALL SELECT '74e577d0-d0e0-5e1f-b3b6-087cb28493b4' AS concept_pub
    UNION ALL SELECT '759967b6-f5ff-56de-9df6-cef8a92e3b1e' AS concept_pub
    UNION ALL SELECT '75d196b3-caf2-5393-96c1-a82e6ffb4c12' AS concept_pub
    UNION ALL SELECT '76190e70-41d6-4678-bd13-1eb7fc2ced95' AS concept_pub
    UNION ALL SELECT '767629dd-8ec2-589b-a643-e34b458916b4' AS concept_pub
    UNION ALL SELECT '76888c48-b6bd-4f18-bfc7-9686e6379887' AS concept_pub
    UNION ALL SELECT '76cbd2c5-b025-4893-8acc-4ae0c708e954' AS concept_pub
    UNION ALL SELECT '779c6e00-6888-5d90-84dd-631f0cf045f9' AS concept_pub
    UNION ALL SELECT '77abb8f0-eac7-4003-8351-4346b668e7c5' AS concept_pub
    UNION ALL SELECT '77f51ab7-c1e6-40cb-a67f-15ecbfc1a3e2' AS concept_pub
    UNION ALL SELECT '7810f24b-0605-5582-99de-7386bb515eff' AS concept_pub
    UNION ALL SELECT '7823365f-2fee-4b15-8c84-639fca492584' AS concept_pub
    UNION ALL SELECT '78442270-e340-540d-b779-20389c3eb913' AS concept_pub
    UNION ALL SELECT '786bf28c-9780-4f07-ad6b-c4ed69c9efef' AS concept_pub
    UNION ALL SELECT '789a2a71-3d1c-52f3-9efa-ee55cbbb6a23' AS concept_pub
    UNION ALL SELECT '78beef3a-16b7-534c-87e5-3a22cddbbebb' AS concept_pub
    UNION ALL SELECT '7988b965-51f3-511c-a792-e0970e79da9d' AS concept_pub
    UNION ALL SELECT '798ecca4-d3bb-4526-9537-ea039ec48bf8' AS concept_pub
    UNION ALL SELECT '79d41e0f-5903-4fc4-a53d-d3c53d2f7301' AS concept_pub
    UNION ALL SELECT '7a8602e5-d387-5fd5-8807-cd95a619afb9' AS concept_pub
    UNION ALL SELECT '7ae5469c-da6e-4433-bb17-a7a5e739d567' AS concept_pub
    UNION ALL SELECT '7b4f7c2a-5170-501b-8490-e03a7fd23dac' AS concept_pub
    UNION ALL SELECT '7bb70a0f-99a8-44ac-8f73-e35c7c482150' AS concept_pub
    UNION ALL SELECT '7bba0e6f-2392-4289-907f-2f1b4fe52449' AS concept_pub
    UNION ALL SELECT '7c0f137d-003f-5a84-9053-8a6ad0042f34' AS concept_pub
    UNION ALL SELECT '7c5454fe-5699-4497-a339-10d8502b98f1' AS concept_pub
    UNION ALL SELECT '7c6d1467-511c-5455-a0fe-055103ca1370' AS concept_pub
    UNION ALL SELECT '7ca1a476-8f45-5e0b-acf5-2dd032ee1125' AS concept_pub
    UNION ALL SELECT '7df17629-239b-52db-ab19-c87abdc3fe72' AS concept_pub
    UNION ALL SELECT '7e2159d5-da5a-5fcd-96df-ca1a23698ba5' AS concept_pub
    UNION ALL SELECT '7e247f56-c4c7-546f-aad1-7ffbf8b77a4f' AS concept_pub
    UNION ALL SELECT '7e3f7894-cf00-4e98-b358-cbb7b34a57ce' AS concept_pub
    UNION ALL SELECT '7e7868e7-683b-416c-a57c-022463fe8a38' AS concept_pub
    UNION ALL SELECT '7f08a526-65bf-59d8-9e4a-7ae1c7095359' AS concept_pub
    UNION ALL SELECT '7f2d7596-286d-4845-85a5-c552cc0ea092' AS concept_pub
    UNION ALL SELECT '7f3caeff-dc5e-502b-8d19-ef1be755fab3' AS concept_pub
    UNION ALL SELECT '7f8e35e7-a848-4967-918e-b7264a7adf48' AS concept_pub
    UNION ALL SELECT '7fb37b52-6540-464f-9078-8752d1cff5e6' AS concept_pub
    UNION ALL SELECT '7fc14225-8afc-5756-ab89-d05141a00f7b' AS concept_pub
    UNION ALL SELECT '804a8a99-f7db-5426-8e56-3e5ace3004fe' AS concept_pub
    UNION ALL SELECT '804fc4f0-9981-594b-8aa3-a62a78c34b5e' AS concept_pub
    UNION ALL SELECT '80b778b6-6988-5a36-96ee-63638e9826e3' AS concept_pub
    UNION ALL SELECT '813cb529-42ca-5a27-9ad0-aef36e7c3cc5' AS concept_pub
    UNION ALL SELECT '81728d3d-b1db-5f3c-9625-691fdc3a655e' AS concept_pub
    UNION ALL SELECT '81c19c37-6cd6-5a20-a12d-1dd819ee5e68' AS concept_pub
    UNION ALL SELECT '81e412aa-d1c6-5217-9f97-ddf5cd26dc13' AS concept_pub
    UNION ALL SELECT '821e8699-5132-5869-aff5-8293fdd7f8b2' AS concept_pub
    UNION ALL SELECT '82c81cd4-8b27-43d0-b103-74a558f487b1' AS concept_pub
    UNION ALL SELECT '832cc346-2506-4049-a02b-b5f36bd09935' AS concept_pub
    UNION ALL SELECT '83738d7e-cd8c-4011-bfc6-5b0b8eca96bc' AS concept_pub
    UNION ALL SELECT '838fd0b4-048e-4b37-8053-1245cecd5fb1' AS concept_pub
    UNION ALL SELECT '83a65182-0d5f-5e42-987a-33e98eb65842' AS concept_pub
    UNION ALL SELECT '83ee8eca-ddc3-49b6-930b-ce0ea047e886' AS concept_pub
    UNION ALL SELECT '8430c50e-abad-504a-a653-b93a3a978a44' AS concept_pub
    UNION ALL SELECT '84467df2-82b7-5d11-8166-aea202e41380' AS concept_pub
    UNION ALL SELECT '84846130-a5f1-443c-b3ed-233b826970d6' AS concept_pub
    UNION ALL SELECT '848c6645-aa85-54c8-a713-27358f71f234' AS concept_pub
    UNION ALL SELECT '8533666c-c9d2-4655-bbd9-44588959d1be' AS concept_pub
    UNION ALL SELECT '8534c3ff-ad92-5c3f-8bbb-eccaa7b7059c' AS concept_pub
    UNION ALL SELECT '855cb8ad-c344-5e5f-bfc7-c60eb141355a' AS concept_pub
    UNION ALL SELECT '85712ce7-0d2a-5722-9cab-747ff8075e03' AS concept_pub
    UNION ALL SELECT '857febc5-f481-55d9-b6cf-83395948b7f8' AS concept_pub
    UNION ALL SELECT '858f626f-99db-5ff5-8dd8-ed9a8f4e0a48' AS concept_pub
    UNION ALL SELECT '85a86801-7b04-47b5-b9bb-e09a0f01aceb' AS concept_pub
    UNION ALL SELECT '85fc3041-9de3-4b00-a9bb-675ae9a2e42e' AS concept_pub
    UNION ALL SELECT '860653a8-09f4-4037-995c-0b89f2b7e227' AS concept_pub
    UNION ALL SELECT '861d250c-fe3b-49b3-a287-b2356bd1d0d0' AS concept_pub
    UNION ALL SELECT '8629a2ea-b095-5811-95dc-d3b2063e38e3' AS concept_pub
    UNION ALL SELECT '86799c4e-a514-5f9d-a018-e7ea3ba49a45' AS concept_pub
    UNION ALL SELECT '8708194b-a366-5e15-8013-fe02c8ac9696' AS concept_pub
    UNION ALL SELECT '8720da79-9648-4ac2-97d9-9577fd59a626' AS concept_pub
    UNION ALL SELECT '877aa6a1-060b-4d2f-a49c-ceb0e0934012' AS concept_pub
    UNION ALL SELECT '87d35c5b-d9f3-5fc4-bf8c-ef4d9a6d891c' AS concept_pub
    UNION ALL SELECT '87d97fbb-4e82-5722-aa94-387928f7f623' AS concept_pub
    UNION ALL SELECT '87e10857-752c-5456-874d-53e022bc220e' AS concept_pub
    UNION ALL SELECT '87e6848c-1e51-5ad6-8814-56c771393057' AS concept_pub
    UNION ALL SELECT '8859b185-ba68-5e0a-ac52-e0eb42c15dd6' AS concept_pub
    UNION ALL SELECT '88898038-79a4-4275-b3fa-971fb17afa48' AS concept_pub
    UNION ALL SELECT '88f02656-8c78-4b3f-a12a-acc4174e411d' AS concept_pub
    UNION ALL SELECT '89627b5a-74a4-5716-92fa-08adc39f0177' AS concept_pub
    UNION ALL SELECT '898214ce-7d0f-418f-8be8-35264eb1a09b' AS concept_pub
    UNION ALL SELECT '8a9360fe-be00-4c43-bcd9-8e49689c69b8' AS concept_pub
    UNION ALL SELECT '8ab77996-29ef-52d2-8aae-0179a4f025af' AS concept_pub
    UNION ALL SELECT '8afd57e7-c792-5565-a9cf-712091ce1197' AS concept_pub
    UNION ALL SELECT '8b173dea-1af8-4537-87a1-54c0d9a0843d' AS concept_pub
    UNION ALL SELECT '8c1910c0-aa18-446f-8f49-c522d55816b1' AS concept_pub
    UNION ALL SELECT '8c1f481d-b8d9-4e41-9c7a-9807d0e36aac' AS concept_pub
    UNION ALL SELECT '8c9cf234-3611-509b-821d-9e0d558556cd' AS concept_pub
    UNION ALL SELECT '8d68c722-18d0-5a28-a722-2bc6d3ef4150' AS concept_pub
    UNION ALL SELECT '8d773e54-4542-4ab2-9fd0-a1436f506ce5' AS concept_pub
    UNION ALL SELECT '8d8678c0-5206-4546-b745-f708ec00b164' AS concept_pub
    UNION ALL SELECT '8ddaa81c-6020-513d-bcc9-f07207ca2169' AS concept_pub
    UNION ALL SELECT '8f019c86-9b86-5a0d-b742-cda4e594520e' AS concept_pub
    UNION ALL SELECT '8f2bb0ef-222d-4e1d-a195-8861f2143dc7' AS concept_pub
    UNION ALL SELECT '8f83c9f7-6cdd-5818-a195-36867f306cca' AS concept_pub
    UNION ALL SELECT '8f886f1f-a4d7-572e-a197-2cb4277a444c' AS concept_pub
    UNION ALL SELECT '8fad3e64-7d82-592a-8472-05e85fa7e32a' AS concept_pub
    UNION ALL SELECT '8fc1f8c2-b080-48b7-b616-442ea0acb1e3' AS concept_pub
    UNION ALL SELECT '8fd6817d-1572-4ade-afe9-7a8e66e98d40' AS concept_pub
    UNION ALL SELECT '905c3870-009b-4c58-9f97-ed4ebfcb4195' AS concept_pub
    UNION ALL SELECT '90a66c85-eba7-4993-8947-82d446afefe6' AS concept_pub
    UNION ALL SELECT '91e2ac4b-3495-5407-a7c5-942924976bfd' AS concept_pub
    UNION ALL SELECT '9203cbb4-fb6a-4f12-afc4-90415c106572' AS concept_pub
    UNION ALL SELECT '9203d6b9-452d-52d0-98f1-efba92488a7d' AS concept_pub
    UNION ALL SELECT '92461542-6dfa-525c-ab3d-776ae7f5aa61' AS concept_pub
    UNION ALL SELECT '92c3cef6-f14c-4530-969a-61914a46ea81' AS concept_pub
    UNION ALL SELECT '92d48af6-ee7e-4471-b5c1-dc4ea926c966' AS concept_pub
    UNION ALL SELECT '9312f469-2488-4e70-b09d-6725fe2ce48d' AS concept_pub
    UNION ALL SELECT '93150b00-140e-4b45-99cf-5549e2a888c5' AS concept_pub
    UNION ALL SELECT '93bb3b90-869b-42ae-959e-de72a1af5e30' AS concept_pub
    UNION ALL SELECT '93d2ea1d-756c-5083-bdcc-068a76894926' AS concept_pub
    UNION ALL SELECT '94fadd28-ff4f-4b76-ab1e-7be7ace708a8' AS concept_pub
    UNION ALL SELECT '9660d1c1-8852-5d1e-a3e9-fae3646d082d' AS concept_pub
    UNION ALL SELECT '9698639c-90c0-5e8c-bb84-d4ebcf268d32' AS concept_pub
    UNION ALL SELECT '96b71c9a-5d3b-5bc9-a335-97c1f71febfa' AS concept_pub
    UNION ALL SELECT '9876636b-ccab-52b3-a825-b1daeeed399a' AS concept_pub
    UNION ALL SELECT '98c003b7-3d24-5283-8328-9653a7e73017' AS concept_pub
    UNION ALL SELECT '98e95f1a-7aa6-4367-8c46-cef405f17cca' AS concept_pub
    UNION ALL SELECT '99708320-e2d9-5029-8cfe-11b29825d51e' AS concept_pub
    UNION ALL SELECT '997ad9ad-43fa-4ad2-a51f-6a0365a65008' AS concept_pub
    UNION ALL SELECT '998ccbb2-2ea4-4baa-ab85-bbe836fb05e0' AS concept_pub
    UNION ALL SELECT '99d446eb-1c79-4a7c-8904-16ac7232bee9' AS concept_pub
    UNION ALL SELECT '99e5578b-493c-5473-87db-60c6f50a947f' AS concept_pub
    UNION ALL SELECT '99f647a2-72c0-5a09-8996-4a1c477379c9' AS concept_pub
    UNION ALL SELECT '9a2cb370-b409-5bcc-a94d-f155f379645d' AS concept_pub
    UNION ALL SELECT '9a5f51c3-8891-5371-bd63-aeb0dd4d8d7e' AS concept_pub
    UNION ALL SELECT '9a74a0b5-24fc-5161-8e2d-cd3e32d2412e' AS concept_pub
    UNION ALL SELECT '9acc0bae-a06d-5636-ba60-559baa747362' AS concept_pub
    UNION ALL SELECT '9b06a0fd-776b-4ce3-87bb-ce5971ad2eba' AS concept_pub
    UNION ALL SELECT '9b86f3bc-2b4c-5502-9948-c12e3deacc98' AS concept_pub
    UNION ALL SELECT '9b8ec61c-12d6-5dce-9861-2d35f68eeded' AS concept_pub
    UNION ALL SELECT '9c21c454-0bbf-5382-92d2-8a4c67652bdc' AS concept_pub
    UNION ALL SELECT '9cabff00-bfe5-4c20-b2c1-60859005a27b' AS concept_pub
    UNION ALL SELECT '9cff94a3-4538-560e-8da5-7c54e13f0ad0' AS concept_pub
    UNION ALL SELECT '9d087181-91f2-53bc-ac99-362506d9f1a8' AS concept_pub
    UNION ALL SELECT '9d15041d-120d-5923-a042-e305ba8d1cdc' AS concept_pub
    UNION ALL SELECT '9d765fff-a4fe-52c7-8aec-00cc2fe6f6b9' AS concept_pub
    UNION ALL SELECT '9dd13994-2e09-4090-8c9d-ba9294c32f82' AS concept_pub
    UNION ALL SELECT '9ddc1c48-3ae2-4699-aca6-910133de4c4b' AS concept_pub
    UNION ALL SELECT '9df4514d-fc9f-51dc-ad44-883cdc108435' AS concept_pub
    UNION ALL SELECT '9e214cd8-22d7-44e7-96f9-af4cf543073d' AS concept_pub
    UNION ALL SELECT '9e5c0d10-b7ff-5298-a99f-bd550b75a643' AS concept_pub
    UNION ALL SELECT '9e9b78de-bfea-5c76-9726-3ed5f21fe798' AS concept_pub
    UNION ALL SELECT '9ea7130b-7295-5a2f-8b67-56368da200d0' AS concept_pub
    UNION ALL SELECT '9f250149-59bd-591c-9a91-9324ef297fb6' AS concept_pub
    UNION ALL SELECT '9f26c5f8-049b-5158-88a0-ecf35c75264c' AS concept_pub
    UNION ALL SELECT '9fe784a3-5294-424b-87ee-0196d1844001' AS concept_pub
    UNION ALL SELECT 'a001ca23-d5d3-4f9d-9475-31f6e7da100b' AS concept_pub
    UNION ALL SELECT 'a0160422-53d4-5ee4-a080-2d16e03297eb' AS concept_pub
    UNION ALL SELECT 'a034cd36-ac6b-565b-9ed4-5af268eb3646' AS concept_pub
    UNION ALL SELECT 'a0dcb84f-8237-57e0-a362-518a02a27b65' AS concept_pub
    UNION ALL SELECT 'a11ce56f-aa3e-5116-8901-9d71c2fd8311' AS concept_pub
    UNION ALL SELECT 'a130b25d-0848-5f70-be57-2e0ab58d4a1b' AS concept_pub
    UNION ALL SELECT 'a1495605-c528-47d4-a9df-d8de8f5028fc' AS concept_pub
    UNION ALL SELECT 'a16a06a7-50f3-4098-bbef-e7d81087d81a' AS concept_pub
    UNION ALL SELECT 'a203e563-4586-55d5-b057-dbe4d733ea1c' AS concept_pub
    UNION ALL SELECT 'a21db722-178c-4b6a-9b21-5488d83c9daa' AS concept_pub
    UNION ALL SELECT 'a22757f8-61af-5095-9eea-96a9271a0a4b' AS concept_pub
    UNION ALL SELECT 'a237bb39-62e0-5968-9aae-47c338518978' AS concept_pub
    UNION ALL SELECT 'a30d60f5-268e-536b-81d3-7e04f24a0a2b' AS concept_pub
    UNION ALL SELECT 'a35674fb-4857-578e-b64f-a8a25d2cd716' AS concept_pub
    UNION ALL SELECT 'a37d049a-b06c-5bae-8c25-5e3679efc689' AS concept_pub
    UNION ALL SELECT 'a437d2b7-29c2-596c-8168-28d78aabade3' AS concept_pub
    UNION ALL SELECT 'a443c40f-d082-5271-9447-f2223ce855d1' AS concept_pub
    UNION ALL SELECT 'a4830222-afb7-4f3a-b05b-551324b5d6fc' AS concept_pub
    UNION ALL SELECT 'a4a04029-5411-4c37-b0d8-aae35296f505' AS concept_pub
    UNION ALL SELECT 'a4a70643-240c-5424-87af-e35aa7637bb7' AS concept_pub
    UNION ALL SELECT 'a4d2f726-088a-55ac-bdda-c291996b6f3b' AS concept_pub
    UNION ALL SELECT 'a4fe8ec5-638f-5751-bf24-de4257c27733' AS concept_pub
    UNION ALL SELECT 'a5121bc2-2d0c-5725-9784-e40af745d75a' AS concept_pub
    UNION ALL SELECT 'a550b69c-38f0-453d-9a1b-21f110ea6e86' AS concept_pub
    UNION ALL SELECT 'a5667d0b-5c06-4520-911c-116e3ac62737' AS concept_pub
    UNION ALL SELECT 'a622b77b-1560-5e57-b6de-5ba938854355' AS concept_pub
    UNION ALL SELECT 'a627a986-1270-4f71-aa74-ed589642770c' AS concept_pub
    UNION ALL SELECT 'a66241c1-5bf4-4500-8d71-8f3c6be533b3' AS concept_pub
    UNION ALL SELECT 'a6ea1e83-7b5c-5916-a481-40cd81acf5e0' AS concept_pub
    UNION ALL SELECT 'a6fe933a-1f30-5f85-a47d-cd33a4512400' AS concept_pub
    UNION ALL SELECT 'a7183b7e-a3e6-4a91-8c24-1c46eb539ad9' AS concept_pub
    UNION ALL SELECT 'a7313208-d763-43b6-bcce-f83904aa2253' AS concept_pub
    UNION ALL SELECT 'a74c787b-3670-5f6e-b24b-0ab42d9db636' AS concept_pub
    UNION ALL SELECT 'a7643cf9-4b58-4359-8f0d-74052a225b20' AS concept_pub
    UNION ALL SELECT 'a7990931-9835-59d6-8e5a-6fc2fa5480dc' AS concept_pub
    UNION ALL SELECT 'a79d5012-1c53-519c-9d7d-0a56f38886b9' AS concept_pub
    UNION ALL SELECT 'a7afbb59-334a-55e4-9dd5-e2c12e20f616' AS concept_pub
    UNION ALL SELECT 'a7b5c809-6968-5e8c-933b-93c1868c952b' AS concept_pub
    UNION ALL SELECT 'a7bdf755-1126-4c7a-bdb6-b1d7cd8d14bf' AS concept_pub
    UNION ALL SELECT 'a817c920-a6d4-4273-8963-42eb63152d5b' AS concept_pub
    UNION ALL SELECT 'a882b063-617c-5608-b7a7-59309d39b638' AS concept_pub
    UNION ALL SELECT 'a91a40af-b762-438a-b6eb-9db17b922715' AS concept_pub
    UNION ALL SELECT 'a9757193-d70a-42de-a71b-2ea2c46bbdb7' AS concept_pub
    UNION ALL SELECT 'a9ae9b8f-d4ec-55f4-9254-79d27fc5eff4' AS concept_pub
    UNION ALL SELECT 'a9d93152-e39e-51c0-8c4d-70a108c8a17d' AS concept_pub
    UNION ALL SELECT 'aa01881f-5099-4ba8-97e0-cb953a2a5853' AS concept_pub
    UNION ALL SELECT 'aa6b9e77-8e98-453b-af8a-b0802b5f42a4' AS concept_pub
    UNION ALL SELECT 'aaaf9bf0-a5cc-5ec0-9cf5-304191fe8c48' AS concept_pub
    UNION ALL SELECT 'aad9eac8-eec0-5d2e-b660-c14474d8dca0' AS concept_pub
    UNION ALL SELECT 'ab2116ae-9bc8-4c5d-bd11-c0adb0b99186' AS concept_pub
    UNION ALL SELECT 'ab2a4b69-918b-5052-a403-5e13af513d29' AS concept_pub
    UNION ALL SELECT 'aba32ff8-6ffb-40a8-818b-953db28b092b' AS concept_pub
    UNION ALL SELECT 'ac1b2a3f-8306-53be-a983-675d7acc6e74' AS concept_pub
    UNION ALL SELECT 'ac55e600-9671-4a5b-b40c-1674e31f511b' AS concept_pub
    UNION ALL SELECT 'ac6f4dae-abe9-5bee-ab96-c04f7d9dfa23' AS concept_pub
    UNION ALL SELECT 'ac7332ab-328c-4c6a-bb28-c52ad63c9719' AS concept_pub
    UNION ALL SELECT 'ac90c7af-9341-4c2d-9afc-3eaca0d8e41c' AS concept_pub
    UNION ALL SELECT 'acc573ea-650b-4097-b3e5-b08ca17563f8' AS concept_pub
    UNION ALL SELECT 'ace8b9d0-ad55-521e-a8b7-9055ec30a556' AS concept_pub
    UNION ALL SELECT 'ad7b159b-2226-593f-8f4f-1c0a8134893e' AS concept_pub
    UNION ALL SELECT 'ad883431-594e-5690-84cc-530a2c530c1e' AS concept_pub
    UNION ALL SELECT 'ad8ce11f-2bbd-4e7d-bccd-457e156c9a92' AS concept_pub
    UNION ALL SELECT 'adb1b6f9-6a9c-551c-911b-fb095bcbba65' AS concept_pub
    UNION ALL SELECT 'adc250c8-4804-4801-8c2c-dd6f542e2e9c' AS concept_pub
    UNION ALL SELECT 'ade97ee2-d5b6-59d6-9cfd-b702b028b799' AS concept_pub
    UNION ALL SELECT 'ae015ba3-54bf-4953-af96-bff3672ed6e5' AS concept_pub
    UNION ALL SELECT 'ae0f35de-4bfe-4a6f-81e3-571cdb49fb36' AS concept_pub
    UNION ALL SELECT 'ae267654-7a70-58d9-b6e9-150d010e5898' AS concept_pub
    UNION ALL SELECT 'aee19d58-5393-5fc6-9b85-df537c7a1ac0' AS concept_pub
    UNION ALL SELECT 'aee95d9b-75ca-4d75-9d2b-4754a37f96f2' AS concept_pub
    UNION ALL SELECT 'aeead18d-3ec3-461e-a50c-f16ad1971bad' AS concept_pub
    UNION ALL SELECT 'aeff32f2-c17f-43a5-8237-89f73d3f64bf' AS concept_pub
    UNION ALL SELECT 'af4972a2-88f7-4a2a-b4dd-bf6ad7b25313' AS concept_pub
    UNION ALL SELECT 'afd51500-883b-5e93-a71b-ad51a82bf532' AS concept_pub
    UNION ALL SELECT 'afeb7df5-e813-5e33-8540-d02a7622e05e' AS concept_pub
    UNION ALL SELECT 'b047e2b1-480b-5d21-8858-c9caeed0f221' AS concept_pub
    UNION ALL SELECT 'b08d7d9b-cfd1-4748-a7c4-c421f37f78f3' AS concept_pub
    UNION ALL SELECT 'b0b476fc-0c63-5d8d-b40d-9a97ccce0c8e' AS concept_pub
    UNION ALL SELECT 'b111996b-1330-460d-9e20-237643ef9e9f' AS concept_pub
    UNION ALL SELECT 'b1388f06-0570-5591-8a9b-677ef3a9c4ff' AS concept_pub
    UNION ALL SELECT 'b25e7f6d-f3b4-47fa-9455-327415b562ca' AS concept_pub
    UNION ALL SELECT 'b27fbdf0-6902-5462-aa04-7eb7d8029758' AS concept_pub
    UNION ALL SELECT 'b2e97adb-1d08-561d-a212-0bbcb8fc74f3' AS concept_pub
    UNION ALL SELECT 'b346ca72-20a3-5198-a806-0d749a27cb6e' AS concept_pub
    UNION ALL SELECT 'b352fbb2-a5c9-4962-96c9-93a9d07a6f30' AS concept_pub
    UNION ALL SELECT 'b37d7aba-4e15-5607-8732-bcb43e35c124' AS concept_pub
    UNION ALL SELECT 'b465cfbc-29f2-5e9f-b368-36f31c0aacd6' AS concept_pub
    UNION ALL SELECT 'b55b16eb-4738-578c-b51d-84aed094ddee' AS concept_pub
    UNION ALL SELECT 'b58bf3f9-908e-47d3-b2d9-1cd7b3bbd39a' AS concept_pub
    UNION ALL SELECT 'b5b5ab98-17e4-42eb-a301-c51d857a78f9' AS concept_pub
    UNION ALL SELECT 'b5de0e72-2203-56ac-a085-708b158ed690' AS concept_pub
    UNION ALL SELECT 'b5eb1e42-be57-54f4-a9d5-29dc6643ec94' AS concept_pub
    UNION ALL SELECT 'b6b4923a-40bb-4d95-b89c-3a82029ae17b' AS concept_pub
    UNION ALL SELECT 'b73d5fd2-9013-5376-ae8b-9cf6a0a6d6e7' AS concept_pub
    UNION ALL SELECT 'b74ab283-481b-5093-a166-0bc68b1773e3' AS concept_pub
    UNION ALL SELECT 'b89c6a09-57aa-5d08-b24a-c7fe43fcf599' AS concept_pub
    UNION ALL SELECT 'b8cefc32-269d-57b3-8514-b6bca92b547a' AS concept_pub
    UNION ALL SELECT 'b935a1fd-2571-50d2-9a83-34bb7523be8c' AS concept_pub
    UNION ALL SELECT 'b95ca505-e563-5a7a-bc4c-11161612703a' AS concept_pub
    UNION ALL SELECT 'b970d657-83b1-57e0-9b24-1232b36d10de' AS concept_pub
    UNION ALL SELECT 'b9bc907e-e6f4-449d-84ac-35ee4741cbb9' AS concept_pub
    UNION ALL SELECT 'bad4c91b-3d1b-5844-b05b-1eaac555bbea' AS concept_pub
    UNION ALL SELECT 'bafec6d5-42a3-4134-affc-92e3da8e36f9' AS concept_pub
    UNION ALL SELECT 'bb0d7f1f-424d-5fc6-a1f7-ddbd0adcabd2' AS concept_pub
    UNION ALL SELECT 'bb64a63e-534e-47da-9b95-57df5cbd52f5' AS concept_pub
    UNION ALL SELECT 'bb774373-ba17-4056-88da-25d9b495f540' AS concept_pub
    UNION ALL SELECT 'bb974b70-6a51-5d93-acab-608aaaae39b2' AS concept_pub
    UNION ALL SELECT 'bbc363b3-7cb8-573d-a79c-01c928ec7ee6' AS concept_pub
    UNION ALL SELECT 'bc02aa4b-ad2b-4ff3-864a-f61aed0163f4' AS concept_pub
    UNION ALL SELECT 'bc0d3a11-7e96-592b-a2aa-b5d47d03d9f9' AS concept_pub
    UNION ALL SELECT 'bc349d88-83fc-45f3-b7a2-20d2f2d9bcf8' AS concept_pub
    UNION ALL SELECT 'bc5bfece-09a0-5cee-8e8c-ab71387b27fa' AS concept_pub
    UNION ALL SELECT 'bcb771a5-e895-5399-a347-0921a15b73ce' AS concept_pub
    UNION ALL SELECT 'bd05b6f2-8439-5ab2-a825-5540d2af7bc4' AS concept_pub
    UNION ALL SELECT 'bf27da95-d89c-41ed-ab38-946ba6940d00' AS concept_pub
    UNION ALL SELECT 'c00c68e1-4a23-41bb-8cde-bd48d42f240a' AS concept_pub
    UNION ALL SELECT 'c05fb052-b4f5-55a2-af0d-c44a4742b130' AS concept_pub
    UNION ALL SELECT 'c138562f-30cc-5074-9a50-cb0594f29cc9' AS concept_pub
    UNION ALL SELECT 'c14ffcf4-3e26-43d1-8062-8900ae595db7' AS concept_pub
    UNION ALL SELECT 'c162f0c9-4800-53aa-83e8-916e95f0fce0' AS concept_pub
    UNION ALL SELECT 'c178642a-d0ed-49f4-a0fd-eb6deddd0d8d' AS concept_pub
    UNION ALL SELECT 'c1db67ec-98a7-5441-b104-52ed3eafd7cb' AS concept_pub
    UNION ALL SELECT 'c23972ff-69d6-440f-bf3c-57ccaccf6860' AS concept_pub
    UNION ALL SELECT 'c242eb06-5b85-515b-be60-59a404e78bc4' AS concept_pub
    UNION ALL SELECT 'c24a1d7e-ae1e-59a1-a85a-fefbb7597c7e' AS concept_pub
    UNION ALL SELECT 'c2a08ab5-1b3d-571f-93a4-ec2e061293ef' AS concept_pub
    UNION ALL SELECT 'c2ad1395-5ce6-5e19-bd5c-92f857cca6e1' AS concept_pub
    UNION ALL SELECT 'c2e9b20a-3da3-4e87-85b8-829385bcea75' AS concept_pub
    UNION ALL SELECT 'c3008084-2973-456b-a845-1bbcd038e5d4' AS concept_pub
    UNION ALL SELECT 'c33bf053-9548-5a2a-b9d8-101df35a6628' AS concept_pub
    UNION ALL SELECT 'c3668ef0-ed05-4f36-98bd-97faebc20272' AS concept_pub
    UNION ALL SELECT 'c3df37d2-ea59-5cf1-967b-e4be189babe3' AS concept_pub
    UNION ALL SELECT 'c4139331-9d00-475e-bcbd-89e630733860' AS concept_pub
    UNION ALL SELECT 'c435b515-bca3-5c09-b4da-c5c4c0345d51' AS concept_pub
    UNION ALL SELECT 'c4b0380d-e20c-5e83-8487-9d747f38e032' AS concept_pub
    UNION ALL SELECT 'c516c941-e578-49cc-bc4b-be10f296a365' AS concept_pub
    UNION ALL SELECT 'c51e0f67-f00b-562f-b179-a8639b1b3d28' AS concept_pub
    UNION ALL SELECT 'c52a8fed-9c20-4c27-aaa4-69d336312c97' AS concept_pub
    UNION ALL SELECT 'c5328d20-5342-5b19-a21d-1c5d1c0fbe29' AS concept_pub
    UNION ALL SELECT 'c53bb883-9a0c-545c-9504-a56aaa1b6cc4' AS concept_pub
    UNION ALL SELECT 'c54fd90c-c08d-40db-876f-93303dd72f00' AS concept_pub
    UNION ALL SELECT 'c55dee1d-4bb6-58c4-9ca7-59ba03f1fd36' AS concept_pub
    UNION ALL SELECT 'c6f64875-292e-5657-b500-15b59d789947' AS concept_pub
    UNION ALL SELECT 'c7cfae9d-2672-44c9-a421-f93f35c4ef8a' AS concept_pub
    UNION ALL SELECT 'c9211b7d-0be8-4761-b33c-7c36a80d48ae' AS concept_pub
    UNION ALL SELECT 'c9831042-9dbb-5a1d-8625-e85122ba91a7' AS concept_pub
    UNION ALL SELECT 'c9a55e28-9dd9-55cd-9669-29411b36273c' AS concept_pub
    UNION ALL SELECT 'ca3d15df-cab6-406a-8a48-5a020cfd5f34' AS concept_pub
    UNION ALL SELECT 'cb93f432-337f-57f8-a0e2-1219f2ecbd82' AS concept_pub
    UNION ALL SELECT 'cba74904-3ac1-45a0-a3f0-82d7450aed0d' AS concept_pub
    UNION ALL SELECT 'cbde9c03-768a-5018-b95b-1f3fd967378d' AS concept_pub
    UNION ALL SELECT 'cc1bcdf5-801d-58da-b869-b9a04227d8c0' AS concept_pub
    UNION ALL SELECT 'cc666ff8-5bdc-5a40-9750-6fb50c363d88' AS concept_pub
    UNION ALL SELECT 'ccbad396-0af7-4bf0-a60c-6dd021e818bd' AS concept_pub
    UNION ALL SELECT 'ccdeeb82-bb18-5c70-9f96-df3ad4757b8f' AS concept_pub
    UNION ALL SELECT 'cd0ba9bd-113f-447d-b7be-ad2093962f20' AS concept_pub
    UNION ALL SELECT 'cdabdf72-31bc-5985-a1aa-13ef1f6a21dc' AS concept_pub
    UNION ALL SELECT 'ce06165e-87ee-5427-aa10-7fa5b8f866b3' AS concept_pub
    UNION ALL SELECT 'ce73df07-478d-4ff6-8d9c-5afbc5efcea5' AS concept_pub
    UNION ALL SELECT 'ce933a3b-8e5b-405d-8d1a-e0347313bef5' AS concept_pub
    UNION ALL SELECT 'cf3422fd-888e-400a-ae26-d1dbd2f7dc19' AS concept_pub
    UNION ALL SELECT 'cfc67ba1-8908-44ef-8b45-b76035a08f09' AS concept_pub
    UNION ALL SELECT 'd0d516e7-fb70-5bbd-bd23-b8d8bafd0b8f' AS concept_pub
    UNION ALL SELECT 'd0dae460-8111-4197-86ac-d6475f82de15' AS concept_pub
    UNION ALL SELECT 'd130a760-d420-5cde-b900-97d960e7612a' AS concept_pub
    UNION ALL SELECT 'd16371b6-43de-434c-80ae-e29f7613547e' AS concept_pub
    UNION ALL SELECT 'd164b498-8e3d-42da-8f93-b9e020a82810' AS concept_pub
    UNION ALL SELECT 'd1ce8d27-6de1-4d52-99d2-10f453fc1662' AS concept_pub
    UNION ALL SELECT 'd1d1bf88-26f8-429c-b9af-627ceb47e6a0' AS concept_pub
    UNION ALL SELECT 'd1d8cb98-bfb4-4651-a152-911dae321aef' AS concept_pub
    UNION ALL SELECT 'd203c470-883d-572d-abf6-69227c364308' AS concept_pub
    UNION ALL SELECT 'd37a2460-614a-5664-b19a-c3607ae709c4' AS concept_pub
    UNION ALL SELECT 'd44c1363-013b-5053-9318-0eee5602406a' AS concept_pub
    UNION ALL SELECT 'd4605426-f5d6-514d-9578-3f8885553f3e' AS concept_pub
    UNION ALL SELECT 'd5321d5c-6a70-5566-9da8-9d746d4ad795' AS concept_pub
    UNION ALL SELECT 'd53ff7e4-8a28-487d-be3b-715b54e590d1' AS concept_pub
    UNION ALL SELECT 'd60c483a-8228-5f92-b098-b27a2de5147d' AS concept_pub
    UNION ALL SELECT 'd6291d6c-42b5-4d35-ab5b-4956a19459b0' AS concept_pub
    UNION ALL SELECT 'd68124c5-2a91-5733-adcf-8ebe8ff50b80' AS concept_pub
    UNION ALL SELECT 'd7359e27-76ff-4066-bbe9-2a73f5369ec9' AS concept_pub
    UNION ALL SELECT 'd7e73a2e-034a-55b8-bd6e-bea322515ca0' AS concept_pub
    UNION ALL SELECT 'd7f20656-ab92-56f4-988f-75e01a1373cf' AS concept_pub
    UNION ALL SELECT 'd7fe2c40-4b38-52d5-b232-33c806a48a97' AS concept_pub
    UNION ALL SELECT 'd84d2579-96c7-4ac9-8691-2a80cf8ae24d' AS concept_pub
    UNION ALL SELECT 'd8504e96-0e73-5073-9390-c015bd24c26f' AS concept_pub
    UNION ALL SELECT 'd867cba1-891f-554e-b064-7e02a71013e2' AS concept_pub
    UNION ALL SELECT 'd883310d-073e-5b94-a16f-c018151d729e' AS concept_pub
    UNION ALL SELECT 'd8a249e3-495c-580a-b008-c3e4f0a9fcf1' AS concept_pub
    UNION ALL SELECT 'd8a3ee25-6052-514b-b658-c5812420092a' AS concept_pub
    UNION ALL SELECT 'd8e7ec5a-9d86-4c9b-8688-540de6cfb48d' AS concept_pub
    UNION ALL SELECT 'd9325f67-bbf1-4c55-a2a6-2491ded72932' AS concept_pub
    UNION ALL SELECT 'd944a692-02d7-5404-a07a-b87c2f73cdcd' AS concept_pub
    UNION ALL SELECT 'd94e2a3d-03e7-4070-9fce-ab4e870738c7' AS concept_pub
    UNION ALL SELECT 'da27e4d1-3a15-5dad-ae8d-176fe0a17751' AS concept_pub
    UNION ALL SELECT 'dbe32425-6886-53d9-a32f-0960ec3f7fbf' AS concept_pub
    UNION ALL SELECT 'dc42d303-f92b-541a-a2b7-46ad3bbbf73b' AS concept_pub
    UNION ALL SELECT 'dcaff97d-8f5c-45a1-8a32-5814d1b6b88a' AS concept_pub
    UNION ALL SELECT 'dd9e86c8-2dd2-492a-b3a4-fc42be42cdab' AS concept_pub
    UNION ALL SELECT 'dddaa38e-5582-4440-8f59-8402feac3d34' AS concept_pub
    UNION ALL SELECT 'ddde189e-bcff-5150-8f02-65f4137829ae' AS concept_pub
    UNION ALL SELECT 'ddf5e6e9-c241-4cec-8cab-d1ff4a5c3596' AS concept_pub
    UNION ALL SELECT 'de20ce64-8c84-4a65-8ee0-0085b5148287' AS concept_pub
    UNION ALL SELECT 'de8be326-e020-592c-a411-d17b02deb0ad' AS concept_pub
    UNION ALL SELECT 'df2a2fb8-23f1-4df7-a185-0367910d01b9' AS concept_pub
    UNION ALL SELECT 'df48993d-df92-5f54-9cc1-5d610023d618' AS concept_pub
    UNION ALL SELECT 'df5fa30c-35e7-5d35-8d5a-50a815105e26' AS concept_pub
    UNION ALL SELECT 'df7383d7-19ed-4767-b435-c954afa9d4d3' AS concept_pub
    UNION ALL SELECT 'dfb4de05-12b3-4ac4-b2e9-a7b768da5d41' AS concept_pub
    UNION ALL SELECT 'e05275b0-2ffd-41f8-b009-fd5f5848c6aa' AS concept_pub
    UNION ALL SELECT 'e057fbbc-1bb6-5b0d-bd47-41cff18abc19' AS concept_pub
    UNION ALL SELECT 'e070b7ec-83da-451d-a1ed-3ad785f8fc7d' AS concept_pub
    UNION ALL SELECT 'e091bf8f-6541-46d3-85cb-4514de0b3ce6' AS concept_pub
    UNION ALL SELECT 'e0ac880f-0ba7-4f14-973d-2462b6110d40' AS concept_pub
    UNION ALL SELECT 'e0efb45e-c7c7-45ac-a045-4edba3199cd1' AS concept_pub
    UNION ALL SELECT 'e12298d6-04d0-562a-8528-333371d5e585' AS concept_pub
    UNION ALL SELECT 'e12e2e5f-e0ae-460c-accd-7d3515594790' AS concept_pub
    UNION ALL SELECT 'e14564dc-f578-48fc-95e3-0adca421712a' AS concept_pub
    UNION ALL SELECT 'e17ae23e-bbad-5449-9936-b96e33adfcc2' AS concept_pub
    UNION ALL SELECT 'e1d3b2b0-969a-5618-acd5-5cdcb10dac8d' AS concept_pub
    UNION ALL SELECT 'e2fbb821-920c-4597-9acc-75995ffa3a3e' AS concept_pub
    UNION ALL SELECT 'e31c7888-1aa7-4106-8d4b-c469e2c995a6' AS concept_pub
    UNION ALL SELECT 'e3e65d7e-a742-5b19-ab4b-74ae62b6e200' AS concept_pub
    UNION ALL SELECT 'e488edb6-fbdf-53a2-82fa-2246a64d5fa3' AS concept_pub
    UNION ALL SELECT 'e4d43092-82f3-56ea-96e9-9b22eedc1bbb' AS concept_pub
    UNION ALL SELECT 'e625756f-70a0-4427-8ce6-80ecdf8a6d79' AS concept_pub
    UNION ALL SELECT 'e638e4df-8ffd-5d77-88df-77440f9aeb54' AS concept_pub
    UNION ALL SELECT 'e66c2bb4-621a-5fb3-9e92-e174576d72b1' AS concept_pub
    UNION ALL SELECT 'e6e0388e-b26c-50b1-9bfb-3b8cfffe823e' AS concept_pub
    UNION ALL SELECT 'e6f2f302-3e6b-583d-95b9-aa91855e6dbf' AS concept_pub
    UNION ALL SELECT 'e77df096-ea51-5bd9-97d6-898deb833e4d' AS concept_pub
    UNION ALL SELECT 'e8b24589-a721-409c-9e8f-fe18e632575e' AS concept_pub
    UNION ALL SELECT 'e997ba7e-24e1-5a95-83a1-551c56110739' AS concept_pub
    UNION ALL SELECT 'e9a105c8-01f9-49b0-8d6e-967492fb2c40' AS concept_pub
    UNION ALL SELECT 'e9d2568d-983c-444e-8410-f520014eb14e' AS concept_pub
    UNION ALL SELECT 'e9e22eb4-c9aa-4778-b78f-7682698c4dd8' AS concept_pub
    UNION ALL SELECT 'ea214d2e-a166-5e8e-97c6-25816dc541a6' AS concept_pub
    UNION ALL SELECT 'ea63c8d8-aacc-5636-96a1-7ce7fa21c165' AS concept_pub
    UNION ALL SELECT 'eabe7aab-fd89-5178-8faa-1e82904d9c37' AS concept_pub
    UNION ALL SELECT 'eb27e941-c999-573d-9492-cc44343aff50' AS concept_pub
    UNION ALL SELECT 'eb990c4e-464d-51f9-876f-999d556eef70' AS concept_pub
    UNION ALL SELECT 'eba1cb5e-f2d7-51cb-8bc2-a1fd41867a02' AS concept_pub
    UNION ALL SELECT 'ec1d886d-c840-58a3-9c66-e6e44c2236ad' AS concept_pub
    UNION ALL SELECT 'ed24b91a-bf02-4a1e-a752-fc0099b5e711' AS concept_pub
    UNION ALL SELECT 'ed2a8474-17c1-5de5-960f-fbb2607be033' AS concept_pub
    UNION ALL SELECT 'ed6badb4-772a-4a6f-bbbb-503f5308bc88' AS concept_pub
    UNION ALL SELECT 'edcf2f96-0999-50c2-9463-dfd697a32330' AS concept_pub
    UNION ALL SELECT 'ee5c317f-05d8-5bd7-8a69-63a2a0db1a62' AS concept_pub
    UNION ALL SELECT 'ee71db96-af9a-4e30-ad8e-cf97e26d3183' AS concept_pub
    UNION ALL SELECT 'ee97dba5-adb6-5289-947d-4d6f7d406aa9' AS concept_pub
    UNION ALL SELECT 'ef14cc0c-9849-54d4-9ab2-71ba014cc7e9' AS concept_pub
    UNION ALL SELECT 'ef17d728-2949-5930-8168-40cb6d27dbc6' AS concept_pub
    UNION ALL SELECT 'ef710847-f40f-442e-9c04-4a29a306b111' AS concept_pub
    UNION ALL SELECT 'ef9317d2-3083-4e16-b93c-476b6aec3834' AS concept_pub
    UNION ALL SELECT 'f01c094e-1c80-5f0f-a232-722148592af6' AS concept_pub
    UNION ALL SELECT 'f02816e0-16fd-4837-8e0f-26086c2bcbdf' AS concept_pub
    UNION ALL SELECT 'f049ac61-625a-51ec-b907-f026b34235c1' AS concept_pub
    UNION ALL SELECT 'f06486f2-201d-5d29-99fc-d4ca6ab4d162' AS concept_pub
    UNION ALL SELECT 'f0a628c1-d1a9-582d-b4a2-2deb0c445e8d' AS concept_pub
    UNION ALL SELECT 'f1096753-1a21-4aee-a6d3-97c71cf909b1' AS concept_pub
    UNION ALL SELECT 'f11b0763-4e1a-436c-bac5-9086ac011ae3' AS concept_pub
    UNION ALL SELECT 'f11eeebf-1779-54e9-a32d-635a141ce410' AS concept_pub
    UNION ALL SELECT 'f15db4fa-5744-4ae0-a5ff-27ab851b49c0' AS concept_pub
    UNION ALL SELECT 'f1704677-9424-59c4-a643-68c8229d3fba' AS concept_pub
    UNION ALL SELECT 'f1df2b82-8322-4434-bd71-3ac5f7b9ef13' AS concept_pub
    UNION ALL SELECT 'f20a8c0d-686a-53ed-980a-0a0e0769be39' AS concept_pub
    UNION ALL SELECT 'f28ed2e2-f302-5125-aedc-bd1399ac866a' AS concept_pub
    UNION ALL SELECT 'f29b2c0d-d51d-5abc-bdfc-9438eb75b0fd' AS concept_pub
    UNION ALL SELECT 'f2a2224a-f319-447c-97ce-df52aeb2abc9' AS concept_pub
    UNION ALL SELECT 'f2f5b521-61e7-40fd-b17d-ca62ce0ac8f3' AS concept_pub
    UNION ALL SELECT 'f32e7399-a8f4-51d8-b92e-deac566a959a' AS concept_pub
    UNION ALL SELECT 'f378f953-7985-577a-a4a5-a8624911a4d4' AS concept_pub
    UNION ALL SELECT 'f3b258dc-9ff3-4dbc-95b5-06099c2e827b' AS concept_pub
    UNION ALL SELECT 'f3d52487-526d-5ea5-9c30-a950a4b6dc10' AS concept_pub
    UNION ALL SELECT 'f4018825-454f-5a13-82ad-70939bc15abc' AS concept_pub
    UNION ALL SELECT 'f4230a1c-ad85-4286-bc8f-b2d10cfeb872' AS concept_pub
    UNION ALL SELECT 'f4330d3b-e4e4-5b92-9662-73ac6843dffe' AS concept_pub
    UNION ALL SELECT 'f4ff8a1c-21ad-4ca4-9146-c25b98d84eb5' AS concept_pub
    UNION ALL SELECT 'f54d30d8-30e3-5f23-876f-8376a6c01aa0' AS concept_pub
    UNION ALL SELECT 'f5991e25-af26-5fbf-b104-ee5fea27b16e' AS concept_pub
    UNION ALL SELECT 'f5b9e6ca-2d3b-54f3-a6b4-88958619fa65' AS concept_pub
    UNION ALL SELECT 'f5f02119-8e32-471b-a428-e9f4d0de4a2c' AS concept_pub
    UNION ALL SELECT 'f5f1ff26-ecbc-4e84-b57a-78aa84167256' AS concept_pub
    UNION ALL SELECT 'f69ec081-a00a-5dbf-9641-1e7eab6f44ac' AS concept_pub
    UNION ALL SELECT 'f6abcc84-090f-5d5e-a5a0-8a46223a498e' AS concept_pub
    UNION ALL SELECT 'f6bc140b-f38b-5369-8a98-22cbd220ecff' AS concept_pub
    UNION ALL SELECT 'f6d1b1c5-4656-5b51-9d2a-0042f8fbfe59' AS concept_pub
    UNION ALL SELECT 'f6f89186-3ae7-5e85-9930-d870c0e1072a' AS concept_pub
    UNION ALL SELECT 'f75de2a5-e29d-4f9a-a604-fdb7926b68cf' AS concept_pub
    UNION ALL SELECT 'f8390a8e-cb49-5999-81f0-6d25344f346b' AS concept_pub
    UNION ALL SELECT 'f8482bb6-db6d-576a-8e4f-53af390545e5' AS concept_pub
    UNION ALL SELECT 'f866953b-5d0b-5ed5-ac0e-84ce295f3ea6' AS concept_pub
    UNION ALL SELECT 'f8949eff-f710-4d6a-af1b-6cdaf2976f8e' AS concept_pub
    UNION ALL SELECT 'f8fc1682-1e8d-5cec-acdd-d37a32a6c185' AS concept_pub
    UNION ALL SELECT 'f90c6825-3ba7-436f-85f9-06c8285b19b9' AS concept_pub
    UNION ALL SELECT 'f96c21aa-d8d3-4eb7-980f-3ebd6a80b8fc' AS concept_pub
    UNION ALL SELECT 'f98f8252-0658-4fa1-bdeb-2c8230df327d' AS concept_pub
    UNION ALL SELECT 'f9aa78fe-6bf5-57a1-86c2-18df90fcdaeb' AS concept_pub
    UNION ALL SELECT 'fa111fd7-6581-4ae7-a944-244f3a0b07af' AS concept_pub
    UNION ALL SELECT 'fb652edc-4d7d-5996-acbf-2a76078a86a4' AS concept_pub
    UNION ALL SELECT 'fca131fa-b26e-4f69-9db4-1035bc548fc5' AS concept_pub
    UNION ALL SELECT 'fcae03b3-3289-4221-a3ab-197ebee492df' AS concept_pub
    UNION ALL SELECT 'fd1b721e-5319-52da-b1d3-3e991505f829' AS concept_pub
    UNION ALL SELECT 'fd8faf7a-af8e-43ad-8385-18ea87579a5b' AS concept_pub
    UNION ALL SELECT 'fdaf84de-25fd-4986-98ac-0b8d801007d4' AS concept_pub
    UNION ALL SELECT 'fddda4ad-5a4e-4235-b7cd-0476ac4b59af' AS concept_pub
    UNION ALL SELECT 'fde433ec-72da-434d-b241-b83d051d903b' AS concept_pub
    UNION ALL SELECT 'fe757154-a537-532d-b0cb-f29fc6f85382' AS concept_pub
    UNION ALL SELECT 'fe89e220-cf21-4bbe-b4d3-27ff8ad7b859' AS concept_pub
    UNION ALL SELECT 'fedbef9b-4406-4e1e-8776-c9eea97b5fc4' AS concept_pub
    UNION ALL SELECT 'fefe5167-4509-4781-b888-59b1825ac0b9' AS concept_pub
    UNION ALL SELECT 'ff4f6f27-13e2-5d20-9388-e1136411e8f7' AS concept_pub
    UNION ALL SELECT 'ff81e4ea-aff9-44f1-a046-0add1ec23d23' AS concept_pub
    UNION ALL SELECT 'ff957ff5-d1fe-4573-8c67-e2d735a1b269' AS concept_pub
    UNION ALL SELECT 'ffdc1700-114a-4aa1-996a-d1c73a1129b6' AS concept_pub
    UNION ALL SELECT 'fff92e76-dfa0-5f1a-8b90-9d35a12468c8' AS concept_pub
) v
WHERE EXISTS (SELECT 1 FROM y017_env);

INSERT IGNORE INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
SELECT vr.id, c.id, c.public_id, 'upsert', NULL, UTC_TIMESTAMP()
FROM y017_upserts u
JOIN concepts c ON c.public_id = u.concept_pub AND c.owner_user_id IS NULL AND c.active = 1 AND c.status = 'published'
JOIN vocabulary_revisions vr ON vr.seed_version = 'rev_audit_017';

DROP TEMPORARY TABLE y017_upserts;
DROP TEMPORARY TABLE y017_rel_updates;
DROP TEMPORARY TABLE y017_rel_remaps;
DROP TEMPORARY TABLE y017_rel_delete;
DROP TEMPORARY TABLE y017_ct_touched;
DROP TEMPORARY TABLE y017_ct_updates;
DROP TEMPORARY TABLE y017_archive;
DROP TEMPORARY TABLE y017_merges;
DROP TEMPORARY TABLE y017_env;

COMMIT;
