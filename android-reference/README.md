# Android Reference Snapshot

This folder contains a read-only reference copy of the existing Android application source from `manidigit/Yadin`.

- Source snapshot tree: `93bdf96e325861b73619345a37e6db0df4341247`
- Mirrored files retain their original relative paths beneath this folder.
- Kotlin source, Room schema/entities/DAOs, repositories, algorithms, ViewModels, UI source, tests, text resources, Gradle configuration and product documentation are included.
- This is not a second Android project to develop inside the backend repository. Use it to understand and preserve existing behavior while implementing the PHP API.
- `app/build.gradle.kts` has the embedded signing-keystore value removed for security.
- Binary UI assets (fonts/icons) are not mirrored because they are not required to implement the backend.
- Canonical compressed vocabulary seed is stored at `seed/vocabulary_seed.json.gz`; its manifest is `seed/seed_manifest.json`. The seed-sync workflow obtains the exact compressed file from the public Android source and verifies its SHA-256.

Start with `../ANDROID_AUDIT_AND_GEMINI_INSTRUCTIONS.md` and `../GEMINI_HANDOFF.md`.
