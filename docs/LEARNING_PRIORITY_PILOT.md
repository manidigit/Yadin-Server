# Staged vocabulary selection pilot

For the design and data files, current behavior, and the reported Web quiz discrepancy, see the [review handoff](learning-priority/README.md).

The pilot uses 512 concept IDs from published vocabulary revision 135. The same catalog is bundled in Web and Android. Its four groups contain 236, 188, 69 and 19 concepts. The catalog depends on the published concept IDs being present in a client's vocabulary snapshot.

## Session selection

- **Lock-free waterfall progression:** All priority stages (`1 -> 2 -> 3 -> 4`) are open without achievement locks. In automatic sources (`DAILY`, `RANDOM`, `FSRS`, `SM2` when not `PRACTICED`-only or Focus-only), the engine prioritizes staged due cards (`1..4`), then staged fresh cards (`1 -> 2 -> 3 -> 4`), and waterfalls seamlessly into out-of-table practiced/fresh vocabulary whenever staged capacity runs out so sessions always reach the requested limit.
- **Unrestricted Review Setup counts:** Review Setup source totals, difficulty breakdowns, and start-button candidate counts reflect all eligible concepts in the active filters rather than truncating to Stage 1 (`236`).
- **Reverse direction hierarchy:** Reverse review (`Persian -> Spanish`) preserves `NORMAL LEARNED > NORMAL PRACTICED > NEW`, applying the staged waterfall (`1 -> 2 -> 3 -> 4 -> unclassified`) inside the `NEW` tier without conflicting with learned/practiced priorities.
- **Related flashcard review (+2 stage tolerance):** When `relatedReview` is enabled in Flashcard mode, eligible related concepts within `+2` stages of a staged anchor (`relStage <= anchorStage + 2`) can be promoted immediately behind that anchor within the session limit. Cards scheduled for future dates (`nextReviewDay > today`) are never pulled out of SRS scheduling and remain visible on the back of the card for comparison.
- Flashcards and quizzes share target priority ordering. Explicit `PRACTICED`, Focus, Category, Difficulty, and EntryType filters honor user choices directly.

## Verification

Run `node --test tests/domain-algorithms.test.mjs` (covering fresh-account waterfall flow, out-of-table practiced non-hijack in Quiz/Flashcard, Reverse tier ordering, and +2 stage related tolerance with 30-day SRS protection) and `gradle -p android-reference :app:testDebugUnitTest` to verify Kotlin/Room parity.
