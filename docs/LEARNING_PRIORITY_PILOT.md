# Staged vocabulary selection pilot

For the design and data files, current behavior, and the reported Web quiz discrepancy, see the [review handoff](learning-priority/README.md).

The pilot uses 512 concept IDs from published vocabulary revision 135. The same catalog is bundled in Web and Android. Its four groups contain 236, 188, 69 and 19 concepts. The catalog depends on the published concept IDs being present in a client's vocabulary snapshot.

## Session selection

- The unlocked stage is the number of earned achievements plus one, capped at 20. The pilot has vocabulary for stages 1 through 4. Every earlier stage remains available.
- Existing filters and scheduling eligibility apply first. In the automatic sources that can include new items (Daily, Random, FSRS and SM-2), practiced items are considered before introducing new ones. The pilot uses its catalog for new items. A shortfall produces a shorter session.
- Reverse review first draws from concepts learned in the normal direction, then from concepts practiced in the normal direction. The remaining selection applies the pilot to new items. Previous practice and scheduling are evaluated in the appropriate direction.
- The stage buckets are sampled in ascending order. Web shuffles eligible items. Android keeps random sampling before the candidate limit and retains category interleaving within a bucket.
- Flashcards and quizzes share target selection. Quiz distractors, flashcard relation ordering, focus drills and the existing four-option fallback follow their current rules.
- The rest of the vocabulary will need stage assignments before a full rollout. Publishing this pilot on the production branch would affect all users in the applicable review sources.

## Verification

Run the Web session builder for a fresh account and for an account with an unlocked achievement. Check both modes and both directions, including a reverse session with learned and practiced normal-direction items. Verify that future-scheduled cards stay out and that unclassified new cards do not fill a shortage in the pilot.

On Android, the SQLite query checks cover the candidate tiers, practiced and new buckets, stage IDs, scheduling, focus and counts. Finish with the full Gradle build and an Android session against the published vocabulary so the catalog IDs and Room integration are exercised together.
