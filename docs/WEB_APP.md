# Yadin Web App (`https://yadin.manico.es/yadin/`)

The **Yadin Web App** is a zero-build, RTL Persian + LTR Spanish single-page web application served directly by the PHP front controller (`index.php` -> `App::renderWebShell()`) alongside the `/api/v1` REST API on cPanel shared hosting (PHP 8.3 + MariaDB 10.6, deployed via FTPS).

No Node.js build pipeline or runtime is required on the cPanel server: all browser assets live under `/web/` as standard HTML, CSS, and native ES Modules (`<script type="module">`).

---

## 1. Architecture & Routing

| Route / Asset | Served By | Behavior |
|---|---|---|
| `GET /` and `GET /index.php` (e.g. `https://yadin.manico.es/yadin/`) | `App::renderWebShell()` (`src/App.php`) | Serves `/web/index.html` with server-injected `<meta name="yadin-base">`, asset prefixes + automatic `?v=<hash>` cache-busting, strict `Content-Security-Policy` (`script-src 'self' https://accounts.google.com/gsi/client` with zero `'unsafe-inline'`/`'unsafe-eval'`), `X-Frame-Options: DENY`, and `X-Content-Type-Options: nosniff`. |
| `/web/*` (`css/app.css`, `js/**/*.js`, `favicon.svg`, `manifest.webmanifest`) | Apache static files (`.htaccess`) | Served directly with `Cache-Control: no-cache, must-revalidate` for `.js`/`.css` (preventing stale mobile browser caches after deploy), while internal directories (`android-reference`, `bin`, `bootstrap`, `database`, `docs`, `src`, `storage`, `tests`, `vendor`, `.env`) remain HTTP 403 blocked. |
| `/api/v1/*` | PHP API `Router` (`src/App.php`) | Strictly JSON API (unknown `/api/*` routes always return JSON 404, never HTML). |

### Directory Layout (`/web/`)

```text
web/
├── index.html                  # RTL Persian app shell with a brief loading state
├── favicon.svg                 # Vector app icon
├── manifest.webmanifest        # Installable PWA manifest
├── css/
│   └── app.css                 # Android GeminiTheme-aligned light/dark RTL+LTR design system (5 palettes, gradient-bordered cards, pastel tiles, mobile-first + intact desktop layout)
└── js/
    ├── main.js                 # App controller, routing, Google Sign-In hydration, instant-apply settings patcher, keyboard shortcuts, sync orchestration, safe render/boot error fallback
    ├── domain/
    │   ├── clock.js            # Exact port of Android ClockAndDayMath.kt + UUID v4
    │   ├── algorithms.js       # Exact port of Leitner, SM-2, FSRS-4.5, Difficulty, QuizDistractorScorer, Achievements
    │   ├── vocabularyParser.js           # Exact port of Android VocabularyParser.kt + core TextUtilities.kt for multi-line & inline batch import
    │   ├── vocabularyAudit.js            # Exact port of Android VocabularyAuditService.kt for smart pre-scan, text cleanup & duplicate merge
    │   ├── vocabularyDifficultyAudit.js  # Monotonic D62–D69 difficulty calibration audit & calibrated map (1,612 entries)
    │   └── priorityPilot.js              # Full 20-stage learning progression catalog (13,459 concepts across stages 1..20)
    ├── core/
    │   ├── api.js              # /api/v1 client, persistent deviceUuid, single-flight 401 refresh rotation, /auth/config, /auth/google, /vocabulary/relations, /app/version
    │   ├── db.js               # IndexedDB cache (yadin_web_v3) with userId-scoped personal stores (including focusConcepts & personalRelations) & quarantine
    │   ├── dom.js              # Safe DOM builder (textContent + createElementNS; zero innerHTML), clean Persian digits, Android browser detector + 7-day snooze, SVG icon registry, Spanish TTS
    │   ├── reviewEngine.js     # Session builder (Focus/Category/Difficulty filters, free-practice bypass), 4-option quiz generator, answer processor, dashboard stats
    │   └── sync.js             # Two-way global/personal/learning/focus/relations/settings sync & conflict reconciliation
    └── ui/
        ├── views.js            # Login (lazy Google Identity Services sign-in/free-signup + username/password), Android-only top floating install capsule, GeminiTheme Home Dashboard (with Priority Focus card), Library (focus stars, word detail relations graph editor), Progress, Settings
        ├── reviewViews.js      # GeminiTheme Review Setup (Focus Pool + Free Practice, live counts), Flashcard & Quiz Study (star toggles, related concepts)
        └── adminView.js        # Admin Staged Global Release Queue, Difficulty Calibration trigger, User CRUD, password reset, verified seed import, Android OTA Release Manifest Manager
```

### Android `GeminiTheme` Mobile Web UI Parity

On mobile viewports (`<= 860px`), all five primary screens (`خانه`, `مرور`, `کتابخانه`, `پیشرفت`, `تنظیمات`) match the Android `GeminiTheme` visual system while keeping the desktop (`> 860px`) sidebar + topbar layout untouched:

- **Shared Design Tokens & Surfaces**: Gradient-bordered, soft-tinted `.gemini-card` containers (`24px` radius) across all 5 color palettes (`gemini`, `ocean`, `emerald`, `sunset`, `royal`) in both Light and Dark mode, clean Persian numerals (`useGrouping: false`, matching Android `۱۳۳۰۷` / `۱۰۲۹۳`), Material-style SVG icon registry built exclusively via `createElementNS` (zero UI emojis, zero `innerHTML`), and a soft Gemini-tinted 5-tab bottom navigation bar with a GraduationCap icon for `مرور` and a pill active indicator.
- **Android-Browser Top Floating Install Capsule (`.android-top-install-pill`)**: Rendered exclusively on Android mobile web browsers (never on iOS, desktop browsers, or already-installed standalone PWA windows) at the top of the Login/Home viewport, displaying the live version fetched from `GET /api/v1/app/version` with a direct `نصب` APK download link, an immediate «نصب دارم ✓» dismissal option, and version-aware memory (`localStorage`) that permanently silences the notification for the installed/dismissed `versionCode` until a newer Android build is released on the server.
- **Home (`خانه`)**: Android brand header (`.gemini-logo-square` sparkles + «یادین» + tappable direction switcher + golden streak pill), a **Priority Focus Pool («مخزن کلمات مهم»)** quick-access card with starred counter and direct free-practice/library buttons, three 4-column pastel summary cards (`خلاصه وضعیت کلمات`, `مراحل یادگیری لایتنر` with ready/total counts, `طیف دشواری کلمات`), and quick-start review CTA.
- **Review Setup (`مرور`)**: Native `.screen-head` header, modular `.gemini-card` panels including **Focus Pool source selector** (`فقط کلمات مهم / ستاره‌دار` with toggle between `مرور زمان‌بندی‌شده (سررسیدها)` and `مرور آزاد (همه کلمات مهم بدون قفل روزانه)`), flashcard/quiz & quiz difficulty selectors, FSRS/SM-2/Leitner live tiles, Category/EntryType dropdowns, 4-col multi-select difficulty tiles, session size pills (`۱۰/۲۰/۳۰/۵۰/۱۰۰`), and CTA `شروع مرور (X از Y واژه)`.
- **Library (`کتابخانه`)**: Header with purple «پالایش و ادغام» pill, full-width pill search bar, quick-filter chip (`فقط کلمات مهم ★`), 2×2 white rounded filter cards (`وضعیت`, `مرحله مرور`, `سطح سختی`, `دسته‌بندی موضوعی`), independent `.gemini-card.word-card` items (star toggle, relation-count pill, Spanish/Iranian flags, Persian translation, stage & difficulty badges, TTS speaker), Word Detail modal with a single clean Focus Pool toggle + note editor and interactive **Semantic Relations (`واژگان مرتبط`)** + inline `+ افزودن ارتباط` target picker, and a mobile floating `+` FAB.
- **Progress (`پیشرفت`)**: Golden streak strip, 3-col summary card, weighted Leitner stability 360° SVG donut gauge (`شاخص پایداری و ماندگاری حافظه` with `100/80/60/35` weights + young/mature review retention & 4-item legend), dual-segment capsule bar chart (`فعالیت مرور`) with Persian weekday labels and `هفتگی / ۲ هفته / ماهانه` toggles, cumulative 3-col upcoming forecast (`پیش‌بینی موعد مرورهای آینده` including overdue due cards), color-coded Leitner & difficulty progress bars, peak study hour & learned-based topic mastery (`میزان تسلط به تفکیک موضوعات`), 4-period accuracy, and tiered Bronze/Silver/Gold/Platinum achievement cards.
- **Settings (`تنظیمات`)**: Modular `.gemini-card` sections for theme/palette, study direction, algorithm/retention, TTS, connected devices, **Android Native App Status (`اپلیکیشن اندروید یادین`)** with toggle between installed/uninstalled and direct APK download, expandable **About & Comprehensive Guide** (including an interactive breakdown of all **20 learning stages**), and backup/restore (JSON **v3** including `focusConcepts` and `personalRelations`, plus CSV export with `GrammarRole`, `IsNegative`, and `Focused` columns) with toggles/selectors that persist immediately to IndexedDB and enqueue background cloud sync (`actions.updateSettingPatch`) without manual "Save" button friction.
- **Admin Panel (`مدیریت`)**: Includes the **Android OTA Release Manifest Manager (`مدیریت انتشار نسخه اندروید (OTA)`)** card (`PUT /api/v1/admin/app/version`) to publish new Android `versionCode` / `versionName` / mandatory flags / Persian release notes with automatic server-side APK size & SHA-256 detection.

---

## 2. Algorithm & Behavior Parity with Android

All scheduling, difficulty, quiz distractor, streak, and achievement calculations in `web/js/domain/` mirror the Kotlin reference implementations under `android-reference/`:

- **Leitner (`LearningTransition`)**: `DAILY -> WEEKLY (+7d) -> MONTHLY (+30d) -> LEARNED (null)`, wrong resets to `DAILY (+1d)`.
- **SM-2 (`Sm2Algorithm`)**: Exact easiness factor formula (`MIN_EASINESS_FACTOR = 1.3`), initial intervals (`1 / 2 / 4` days), monotonic interval previews (`again <= hard < good < easy`), `mapIntervalToStage`, and `resolveEffectiveState` cross-algorithm bridging.
- **FSRS (`FsrsAlgorithm`)**: Exact FSRS-4.5/5 parameter vector `W[0..16]`, retrievability decay `F = 19/81, C = -0.5`, configurable `desiredRetention` (`0.75..0.97`, default `0.90`), monotonic rating previews, and SM-2/Leitner bridging.
- **Difficulty (`DifficultyCalculator`)**: Configurable consecutive threshold (`1..5`, default `3`), `HARD`-rating progression, and monotonic `hasReachedVeryHard` preservation.
- **Quiz Distractors (`QuizDistractorScorer`)**: Persian Arabic-character normalization, grammar clarifier stripping, plural/suffix stemming, semantic collision rejection, 55% lexical / 25% category / 20% entry-type confusability scoring, and level ranking (`BEGINNER`, `NORMAL` targeting `0.52`, `PROFESSIONAL`).
- **Direction Independence & Word Detail Parity**: `NORMAL` (Spanish -> Persian) and `REVERSE` (Persian -> Spanish) maintain completely independent `learning_state` and `difficulty_state` records, and the Library word detail modal (`buildWordDetailModal`) renders stage, `nextReviewDay` (`formatWebDueText`), and difficulty independently for both directions.
- **Review Queue & Progress Analytics Parity (`reviewEngine.js`)**: Enforces the same-day lock (`lastReviewedDay !== today`) and strictly excludes future-scheduled cards (`nextReviewDay > today`) across `FSRS`, `SM2`, `DAILY`, `WEEKLY`, `MONTHLY`, `LEARNED`, and `RANDOM` modes as well as dashboard due counters (`computeDashboardStats`), except when explicitly overridden by **Priority Focus Pool Free-Practice (`onlyFocused && freePracticeFocus`)** for anytime focused drilling. `computeDashboardStats` also aligns `retentionMetrics.retentionScore` (weighted Leitner stability formula), `upcomingForecastSummary` (cumulative tomorrow/3-day/7-day totals including practiced overdue cards), and `categoryMastery` (`learned / total` sorted by category size) with Android's `VocabularyRepository` and `ConceptDao`.
- **Concept Relations & Grammatical Metadata**: Indexes global `relations` plus user `personalRelations` (`buildRelationsIndex`) across 9 directional and bidirectional link types (`SYNONYM`, `ANTONYM`, `USED_IN`, `INFLECTED_FORM`, `CONTRAST`, `EXAMPLE_OF`, `RELATED_TO`, `DERIVED_FROM`, `NEGATIVE_FORM`) alongside `grammarRole` (`VERB`, `NOUN`, `ADJECTIVE`, `ADVERB`, `EXPRESSION`, `OTHER`) and `isNegative`, exposing clickable cross-links in Word Detail and the revealed back of Flashcards.
- **Local Calendar Day (`ClockAndDayMath`)**: Records local `YYYY-MM-DD` dates (`reviewedDay`, `nextReviewDay`, `lastReviewedDay`) verbatim for accurate streaks across time zones.
- **Achievements (`AchievementTierEvaluator` & `reconcileAchievementsFromLocalDb`)**: Full 20-achievement catalog across 5 categories (`VOCABULARY`, `STREAK`, `RETENTION`, `HARD_WORDS`, `QUIZ`) with Bronze/Silver/Gold/Platinum tiers, automatically reconciled after startup, cloud sync, backup restore, Progress view navigation, and review session completion.
- **Batch Vocabulary Import (`vocabularyParser.js`)**: Exact port of Android `VocabularyParser.kt` and `TextUtilities.kt` powering Library & Admin **Batch Import** (`buildBatchImportModal` + `batchImportWords` / `batchImportGlobalDrafts` / `batchImportPersonalWords`). Supports multi-line blocks (Spanish line followed by 1–N Persian meaning lines), all inline cross-language delimiters (`-`, `–`, `—`, `:`, `=`, `->`, `→`, `/`, `;`, CSV/TSV, `word (معنی)`), reversed Persian-Spanish pairs, numbering/comments/separators, metadata & notes (`نکته:`, `توضیح:`, `مثال:`, `تجزیه:`, `حالت دیگر:`, `nota:`, etc.), parenthesis-safe comma splitting, Arabic-to-Persian character & ZWNJ normalization, Spanish inverted punctuation normalization, automatic `WORD`/`PHRASE`/`SENTENCE` classification, live extraction preview with warnings and duplicate badges (including staged drafts), and configurable duplicate policies (`MERGE`, `SKIP`, `SEPARATE`). For **Admin** users, Batch Import defaults to staging entries directly into the server-side **Pending Global Release Queue** (`admin_vocabulary_drafts`, restricted to global categories) with an optional toggle to Personal Library; regular non-admin users import into Personal Library.
- **Smart Library Audit & Merge (`vocabularyAudit.js`)**: Exact pure-JS port of Android `VocabularyAuditService.kt` + `LibraryAuditDialog` (`buildLibraryAuditModal` + `applyLibraryAuditPlan`). Runs a zero-mutation **Pre-Scan** followed by a tabbed UI (**Summary & Deterministic Actions** + **Manual Review Queue**) inside a fixed-header/sticky-footer single-scroll dialog with in-place DOM updates (preventing scroll jumps when reviewing large batches) and **Scope-Aware Apply**: cleans numbering/bullets/quotes, repairs Spanish `¿`/`¡` punctuation, extracts parenthetical Persian/POS notes, normalizes Arabic-to-Persian glyphs & ZWNJ, and merges duplicate entries (definite article aware `El/La`, accent-only variants while protecting diacritical minimal pairs such as `si/sí`, slash dual forms, singular/plural pairs moving plurals to notes, and masculine/feminine pairs while protecting false gender pairs such as `el caso/la casa`) while preserving `grammarRole` and `isNegative` metadata. In `PERSONAL` scope, merges preserve the highest Leitner stage and sync via two-way outbox; for Admins in `GLOBAL_QUEUE` scope, the scan overlays active `admin_vocabulary_drafts` and stages cleaned/merged primary concepts (`upsert`) and redundant duplicates (`delete`) without incrementing the global revision until manually published.
- **Promote Personal Library to Global Queue (Admin)**: Via Library toolbar, Audit modal, or Admin Panel (`buildPromotePersonalToGlobalModal` + `promotePersonalToGlobalDrafts`), Administrators can selectively promote personal words (all pre-checked by default with Select All / Deselect All and live search) directly into `admin_vocabulary_drafts` with `MERGE`/`SKIP`/`SEPARATE` duplicate policies, global category fallback, fresh UUID minting for new global drafts (avoiding `409` owner conflicts), and an optional post-staging personal cleanup toggle (unchecked by default).
- **Global Difficulty Calibration (`vocabularyDifficultyAudit.js`)**: Admin tool accessible via **«کالیبراسیون سطح سختی 🎯»** in the Admin Panel (`buildDifficultyCalibrationModal` + `stageDifficultyCalibrationBatch`). Evaluates active global concepts (skipping concepts already staged for `delete` in `admin_vocabulary_drafts`) against the verified `CALIBRATED_DIFFICULTY_MAP` (`1,612` monotonic upgrades derived from the live snapshot under rules `D62–D69`) plus deterministic `D62–D69` structural heuristics for any uncalibrated `EASY`/`MEDIUM` entries, never downgrading `HARD`/`VERY_HARD`. Previews per-transition counts and example diffs with bilingual reason chips, and stages all approved updates into `admin_vocabulary_drafts` via chunked atomic calls to `PUT /api/v1/admin/vocabulary/drafts/batch` (up to 500 items per request) for single-revision publication.

---

## 3. Offline Caching, Multi-Device Sync & User Isolation

1. **Global Vocabulary Cache**: Shared read-only IndexedDB stores (`globalConcepts`, `globalCategories`) downloaded once via `/api/v1/vocabulary/snapshot`, incrementally updated via `/api/v1/vocabulary/changes` whenever `/api/v1/vocabulary/manifest` advances (with automatic snapshot refresh across baseline rev `126`), and kept synchronized with `/api/v1/vocabulary/relations` (`_syncGlobalRelations`).
2. **Strict Per-User Isolation**: Every personal IndexedDB store (`personalConcepts`, `personalCategories`, `learningStates`, `difficultyStates`, `reviewSessions`, `reviewSessionItems`, `reviewHistory`, `achievements`, `focusConcepts`, `personalRelations`, `settings`, `pendingOps`, `syncMeta`) is partitioned by `userId` (`user.id`). Switching accounts on the same browser never leaks another user's private words, focus stars, personal relations, progress, or settings.
3. **Two-Way Sync & Conflict Reconciliation**:
   - Every study answer updates local IndexedDB immediately and queues idempotent operations (`operationId` UUID v4, append-only `reviewAttemptId` UUID v4).
   - `YadinSyncManager.syncAll()` pushes queued operations to `POST /api/v1/sync/push` and pulls updates from `GET /api/v1/sync/pull` (cursor-paginated).
   - Stale-version `conflict` responses and pulled changes (`_applyPulledChange`) enforce `clientUpdatedAt` LWW protection against unpracticed or older `learning_state`/`difficulty_state` overwrites and recover missing `nextReviewDay` values while keeping append-only review history intact.
4. **Device Session & Token Security**:
   - Each browser generates a persistent `deviceUuid` and signs in as `platform: "web"`.
   - Expired access tokens trigger a single-flight `POST /api/v1/auth/refresh` rotation lock so parallel API calls never cause false reuse revocations.
   - Users can inspect and revoke active Android and Web devices from **Settings -> Connected Devices**.

---

## 4. Keyboard Shortcuts & Speech Synthesis

During active review sessions on desktop keyboards:

- **Flashcard mode**:
  - `Space` / `Enter`: Reveal answer (flip card)
  - `1`–`4` (SM-2 / FSRS): Rate `Again` (`1`), `Hard` (`2`), `Good` (`3`), `Easy` (`4`)
  - `1` / `2` (Leitner): Mark Wrong (`1`) or Correct (`2`)
- **Quiz mode**:
  - `1`–`4`: Select option 1–4
  - `Space` / `Enter`: Proceed to next question after answering
- **Pronunciation**: Built-in Web Speech API (`speechSynthesis`, `es-ES`) button for Spanish terms and examples when supported by the browser.

---

## 5. Security Controls

- **Zero Untrusted HTML Injection**: Every view constructs DOM nodes exclusively via `el()` (`textContent`) with zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `eval()`.
- **Strict CSP**: Served with `script-src 'self' https://accounts.google.com/gsi/client`, `style-src 'self' https://accounts.google.com/gsi/style`, `frame-src https://accounts.google.com/gsi/`, `connect-src 'self' https://accounts.google.com/gsi/`, `img-src 'self' data: https://*.googleusercontent.com`, `object-src 'none'; frame-ancestors 'none'; base-uri 'self'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`.
- **Safe Subdirectory Base Injection**: `App::renderWebShell()` strips any characters outside `[A-Za-z0-9._/-]` and HTML-escapes the resolved base path before injecting `<meta name="yadin-base">` and asset URLs.
- **Google Free Self-Signup, Admin Provisioning & One-Time Setup Wizard**: Passwordless **Google Sign-In** (`GET /api/v1/auth/config` + `POST /api/v1/auth/google`) lazily loads Google Identity Services on the login screen and lets new users register automatically on the `free` plan while preserving existing email/password login and linking matching verified emails seamlessly (manual password signup stays disabled; administrators manage accounts in **Admin Panel**). On a brand-new server with zero admins, the login screen checks `GET /api/v1/admin/setup/status` and presents a guarded **Initial Setup Wizard** (`POST /api/v1/admin/setup`) protected by `ADMIN_BOOTSTRAP_TOKEN`, with a browser-local `crypto.getRandomValues()` strong password generator & copy button. Once the first administrator is created, setup locks permanently (`409`). When an administrator signs in with an empty vocabulary database, a one-click banner imports the SHA-256-verified seed from `.htaccess`-protected `storage/seed/` (when present on host).
- **Admin Staged Global Vocabulary Editing & Manual Batch Release**: Administrators can click any global concept in **Library** to stage an edit (preserving `public_id`, alternate Spanish forms, multiple ordered Persian translations, per-translation notes, category, entry type, and difficulty) or stage an archive tombstone, and can stage new, audited/merged, calibrated, or promoted global words singly, via **Batch Import**, via **Smart Library Audit & Merge** (`GLOBAL_QUEUE`), via **Difficulty Calibration** (`PUT /api/v1/admin/vocabulary/drafts/batch`), or via **Promote Personal Library** from either **Library** or the **Admin Panel** staging card. All pending changes are stored server-side in `admin_vocabulary_drafts` (shared across admin devices) without incrementing `revisionNumber`. A live topbar pill shows the pending change count; clicking **Publish New Version** in **Admin Panel** atomically releases the entire batch as ONE single `revisionNumber + 1` so Web and Android clients incrementally pull only the changed records via `/api/v1/vocabulary/changes`.

---

## 6. Verification & Deployment

### Automated Tests

```bash
# 1. PHP syntax check + full backend & web-shell integration tests
find . -path './vendor' -prune -o -name '*.php' -print0 | xargs -0 -n1 php -l
php tests/run.php

# 2. JavaScript syntax check + Android-to-Web domain algorithm parity tests
find web/js -name '*.js' -print0 | xargs -0 -n1 node --check
node --test tests/domain-algorithms.test.mjs
```

### CI & cPanel FTPS Deployment

`.github/workflows/deploy.yml` automatically:
1. Runs PHP lint, `php tests/run.php`, Node.js `node --check`, and `node --test tests/domain-algorithms.test.mjs`.
2. Bundles `index.php`, `.htaccess`, `bootstrap/`, `database/`, `src/`, `vendor/`, and `web/` and deploys over explicit FTPS (`ssl:verify-certificate true`).
3. Probes `https://yadin.manico.es/yadin/`, `/yadin/api/v1/health`, and `/yadin/api/v1/ready` to confirm HTTP 200.

> **Important:** Production database migrations (`002`–`005`) are never run automatically on push. Ensure a full MariaDB backup is taken and migrations are applied manually before enabling live multi-user traffic.

## پنل مدیریت پس از مهاجرت ۰۰۹

«کاربران و اشتراک‌ها» آمار کل، ایجاد حساب، جست‌وجو در همهٔ صفحات، ویرایش پروفایل و سیاست عمومی را نشان می‌دهد. برای مشاهدهٔ آمار همگام‌شده یا لغو یک دستگاه، «ویرایش کاربر» را باز کنید. بازنشانی رمز و تغییر اشتراک مستقل‌اند. پیش از ورود به این دو بخش، تغییرات فرم را ذخیره کنید. تاریخ ورودی اشتراک به وقت دستگاه است و پیش از ثبت زمان UTC هم نمایش داده می‌شود. در تعارض ویرایش، ابتدا اطلاعات واردشده را بررسی و سپس بازخوانی کنید.

«محتوا و انتشار» صف، ابزارهای واژگان، انتشار اندروید، ورود بسته و نگهداری سرور را در بخش‌های بازشونده نگه می‌دارد. میان‌بر بالای صفحه مستقیماً صف را باز می‌کند. پیش از مهاجرت ۰۰۹ پنل قبلی برای اجرای مهاجرت باقی می‌ماند.

## شروع نسخه وب و تغییر اشتراک — ۲۰۲۶/۱۲/۱۲

در شروع، بررسی حساب و خواندن داده‌های مرورگر هم‌زمان انجام می‌شوند. تا روشن شدن وضعیت کتابخانه، داشبورد تعداد ساختگی یا پیشنهاد دریافت کلمات نشان نمی‌دهد. تعداد کلمات از داده‌های کتابخانه به دست می‌آید. دریافت دستی کلمات در بخش مدیریت در دسترس است.

برای نسخه یکسان، همگام‌سازی می‌تواند از فهرست خوانده‌شده در حافظه استفاده کند. نشانگر global_complete_snapshot_rev دریافت کامل نسخه را ثبت می‌کند تا نبود اطلاعات دستوری به تنهایی باعث تکرار دریافت نشود. خالی بودن فهرست با وجود کلمات روی سرور همچنان به دریافت نیاز دارد.

در مدیریت اشتراک، برای تبدیل اشتراک نامحدود به مدت‌دار، مدیر مدت انتخابی را در پیام فارسی می‌بیند. انصراف هیچ درخواستی نمی‌فرستد. پس از تأیید، confirmDowngrade همراه درخواست ارسال می‌شود. کنترل سرور برقرار است.

برای آزمون، ورود با مرورگر خالی و ورود مجدد با همان نسخه را بررسی کنید. در حساب آزمایشی نامحدود، تغییر به ۳۰ روز را یک بار لغو کنید و بار دیگر در محیط آزمایشی تأیید کنید.
