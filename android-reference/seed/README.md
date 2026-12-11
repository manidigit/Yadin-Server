# Live Vocabulary Seed Sync (No Static Database in Git)

Yadin no longer commits static `vocabulary_seed.json`, `vocabulary_seed.json.gz`, or `seed_manifest.json` database blobs to GitHub, ensuring builds can never drift out of sync with the live server.

Instead, every Android CI build (`.github/workflows/android.yml`) and Gradle build automatically generates the seed directly from the live production server (`https://yadin.manico.es/yadin/api/v1`) using:

```bash
python3 scripts/sync_live_seed.py
# or from android-reference/:
./gradlew syncLiveSeed
```

Generated artifacts (all gitignored):
- `android-reference/app/src/main/assets/seed/vocabulary_seed.json`
- `android-reference/app/src/main/assets/seed/seed_meta.json`
- `android-reference/seed/vocabulary_seed.json.gz`
- `android-reference/seed/seed_manifest.json`
