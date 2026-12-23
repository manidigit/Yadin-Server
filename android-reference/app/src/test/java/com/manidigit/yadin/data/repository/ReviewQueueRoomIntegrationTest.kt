package com.manidigit.yadin.data.repository

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SmartPracticeFilter
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * BUG-05: Real in-memory Room SQLite integration tests verifying
 * [LearningEligibilityQueryBuilder], [LearningDao], and [ReviewRepository] end-to-end.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ReviewQueueRoomIntegrationTest {

    private lateinit var db: YadinDatabase
    private lateinit var repo: ReviewRepository
    private lateinit var today: String
    private lateinit var tomorrow: String
    private lateinit var yesterday: String

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(
            ApplicationProvider.getApplicationContext(),
            YadinDatabase::class.java
        )
            .allowMainThreadQueries()
            .build()
        repo = ReviewRepository(
            conceptDao = db.conceptDao(),
            learningDao = db.learningDao(),
            reviewSessionDao = db.reviewSessionDao(),
            achievementDao = db.achievementDao(),
            database = db
        )
        today = ClockAndDayMath.todayDayString()
        tomorrow = ClockAndDayMath.addDays(today, 1)
        yesterday = ClockAndDayMath.addDays(today, -1)
    }

    @After
    fun tearDown() {
        db.close()
    }

    private suspend fun seedRichVocabulary() {
        val conceptDao = db.conceptDao()
        val learningDao = db.learningDao()
        val focusDao = db.focusConceptDao()

        conceptDao.insertCategories(
            listOf(
                CategoryEntity(id = "cat_food", name = "Food", sortOrder = 1),
                CategoryEntity(id = "cat_travel", name = "Travel", sortOrder = 2)
            )
        )

        val concepts = listOf(
            // 1. Global stage 1, DAILY due today, NOUN, not negative, focused
            ConceptEntity(
                id = "c_daily_due",
                entryType = EntryType.WORD,
                categoryId = "cat_food",
                active = true,
                grammarRole = GrammarRole.NOUN,
                isNegative = false,
                scope = "global",
                priorityStage = 1,
                languageCode = "es",
                fullText = "pan"
            ),
            // 2. Global stage 2, WEEKLY due today, VERB, negative
            ConceptEntity(
                id = "c_weekly_due",
                entryType = EntryType.WORD,
                categoryId = "cat_travel",
                active = true,
                grammarRole = GrammarRole.VERB,
                isNegative = true,
                scope = "global",
                priorityStage = 2,
                languageCode = "es",
                fullText = "no ir"
            ),
            // 3. Global stage 10, MONTHLY due today, PHRASE
            ConceptEntity(
                id = "c_monthly_due",
                entryType = EntryType.PHRASE,
                categoryId = "cat_travel",
                active = true,
                grammarRole = GrammarRole.PHRASE,
                isNegative = false,
                scope = "global",
                priorityStage = 10,
                languageCode = "es",
                fullText = "buen viaje"
            ),
            // 4. Global stage 1, LEARNED unscheduled (legacy learned)
            ConceptEntity(
                id = "c_learned_unscheduled",
                entryType = EntryType.WORD,
                categoryId = "cat_food",
                active = true,
                grammarRole = GrammarRole.NOUN,
                isNegative = false,
                scope = "global",
                priorityStage = 1,
                languageCode = "es",
                fullText = "agua"
            ),
            // 5. Global stage 1, LEARNED with SM2 reps > 0 and due today
            ConceptEntity(
                id = "c_learned_sm2_due",
                entryType = EntryType.WORD,
                categoryId = "cat_food",
                active = true,
                grammarRole = GrammarRole.NOUN,
                isNegative = false,
                scope = "global",
                priorityStage = 1,
                languageCode = "es",
                fullText = "leche"
            ),
            // 6. Due tomorrow (excluded from today's queue)
            ConceptEntity(
                id = "c_due_tomorrow",
                entryType = EntryType.WORD,
                categoryId = "cat_food",
                active = true,
                grammarRole = GrammarRole.NOUN,
                isNegative = false,
                scope = "global",
                priorityStage = 1,
                languageCode = "es",
                fullText = "sal"
            ),
            // 7. Already reviewed today (excluded from today's queue)
            ConceptEntity(
                id = "c_reviewed_today",
                entryType = EntryType.WORD,
                categoryId = "cat_food",
                active = true,
                grammarRole = GrammarRole.NOUN,
                isNegative = false,
                scope = "global",
                priorityStage = 1,
                languageCode = "es",
                fullText = "té"
            ),
            // 8. Personal card with null priorityStage (always entitled even on Basic)
            ConceptEntity(
                id = "c_personal_null_stage",
                entryType = EntryType.WORD,
                categoryId = "cat_food",
                active = true,
                grammarRole = GrammarRole.ADJECTIVE,
                isNegative = false,
                scope = "personal",
                priorityStage = null,
                languageCode = "es",
                fullText = "rico"
            ),
            // 9. Global card with null priorityStage -> local classifier ("el / la alguacil" -> stage 18, locked on Basic)
            ConceptEntity(
                id = "c_global_null_stage_high",
                entryType = EntryType.WORD,
                categoryId = "cat_travel",
                active = true,
                grammarRole = GrammarRole.NOUN,
                isNegative = false,
                scope = "global",
                priorityStage = null,
                languageCode = "es",
                fullText = "el / la alguacil"
            ),
            // 10. Inactive concept (never eligible)
            ConceptEntity(
                id = "c_inactive",
                entryType = EntryType.WORD,
                categoryId = "cat_food",
                active = false,
                grammarRole = GrammarRole.NOUN,
                isNegative = false,
                scope = "global",
                priorityStage = 1,
                languageCode = "es",
                fullText = "inactivo"
            )
        )
        conceptDao.insertConcepts(concepts)

        val contents = concepts.flatMap { c ->
            listOf(
                ContentEntity(
                    id = "${c.id}_es",
                    conceptId = c.id,
                    languageCode = "es",
                    text = c.fullText ?: c.id,
                    canonicalKey = (c.fullText ?: c.id).lowercase()
                ),
                ContentEntity(
                    id = "${c.id}_fa",
                    conceptId = c.id,
                    languageCode = "fa",
                    text = "معنی_${c.id}",
                    canonicalKey = "معنی_${c.id}"
                )
            )
        }
        conceptDao.insertContents(contents)

        val states = mutableListOf<LearningStateEntity>()
        val diffs = mutableListOf<DifficultyStateEntity>()
        for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
            states += LearningStateEntity(
                id = "ls_daily_due_${dir.name}",
                conceptId = "c_daily_due",
                direction = dir,
                stage = Stage.DAILY,
                nextReviewDay = null,
                lastReviewedDay = null
            )
            states += LearningStateEntity(
                id = "ls_weekly_due_${dir.name}",
                conceptId = "c_weekly_due",
                direction = dir,
                stage = Stage.WEEKLY,
                nextReviewDay = today,
                lastReviewedDay = yesterday
            )
            states += LearningStateEntity(
                id = "ls_monthly_due_${dir.name}",
                conceptId = "c_monthly_due",
                direction = dir,
                stage = Stage.MONTHLY,
                nextReviewDay = yesterday,
                lastReviewedDay = yesterday
            )
            states += LearningStateEntity(
                id = "ls_learned_unsched_${dir.name}",
                conceptId = "c_learned_unscheduled",
                direction = dir,
                stage = Stage.LEARNED,
                nextReviewDay = null,
                lastReviewedDay = yesterday,
                sm2Repetitions = 0,
                fsrsReps = 0
            )
            states += LearningStateEntity(
                id = "ls_learned_sm2_${dir.name}",
                conceptId = "c_learned_sm2_due",
                direction = dir,
                stage = Stage.LEARNED,
                nextReviewDay = today,
                lastReviewedDay = yesterday,
                sm2Repetitions = 2,
                fsrsReps = 2
            )
            states += LearningStateEntity(
                id = "ls_due_tomorrow_${dir.name}",
                conceptId = "c_due_tomorrow",
                direction = dir,
                stage = Stage.DAILY,
                nextReviewDay = tomorrow,
                lastReviewedDay = yesterday
            )
            states += LearningStateEntity(
                id = "ls_reviewed_today_${dir.name}",
                conceptId = "c_reviewed_today",
                direction = dir,
                stage = Stage.DAILY,
                nextReviewDay = null,
                lastReviewedDay = today
            )
            states += LearningStateEntity(
                id = "ls_personal_null_${dir.name}",
                conceptId = "c_personal_null_stage",
                direction = dir,
                stage = Stage.DAILY,
                nextReviewDay = null,
                lastReviewedDay = null
            )
            states += LearningStateEntity(
                id = "ls_global_null_${dir.name}",
                conceptId = "c_global_null_stage_high",
                direction = dir,
                stage = Stage.DAILY,
                nextReviewDay = null,
                lastReviewedDay = null
            )
            states += LearningStateEntity(
                id = "ls_inactive_${dir.name}",
                conceptId = "c_inactive",
                direction = dir,
                stage = Stage.DAILY,
                nextReviewDay = null,
                lastReviewedDay = null
            )

            for (c in concepts) {
                val diff = if (c.id == "c_weekly_due") VocabularyDifficulty.HARD else VocabularyDifficulty.EASY
                diffs += DifficultyStateEntity(
                    id = "ds_${c.id}_${dir.name}",
                    conceptId = c.id,
                    direction = dir,
                    current = diff
                )
            }
        }
        learningDao.insertLearningStates(states)
        learningDao.insertDifficultyStates(diffs)
        focusDao.upsertFocusConcept(FocusConceptEntity(conceptId = "c_daily_due", isFocused = true))
    }

    @Test
    fun `countCandidates and createFilteredSession match real SQLite across all ReviewTypes and directions`() = runBlocking {
        seedRichVocabulary()

        val expectedByType = mapOf(
            ReviewType.DAILY to setOf("c_daily_due", "c_personal_null_stage", "c_global_null_stage_high"),
            ReviewType.WEEKLY to setOf("c_weekly_due"),
            ReviewType.MONTHLY to setOf("c_monthly_due"),
            ReviewType.LEARNED to setOf("c_learned_unscheduled", "c_learned_sm2_due"),
            ReviewType.RANDOM to setOf("c_daily_due", "c_weekly_due", "c_monthly_due", "c_personal_null_stage", "c_global_null_stage_high"),
            ReviewType.SM2 to setOf("c_daily_due", "c_weekly_due", "c_monthly_due", "c_learned_sm2_due", "c_personal_null_stage", "c_global_null_stage_high"),
            ReviewType.FSRS to setOf("c_daily_due", "c_weekly_due", "c_monthly_due", "c_learned_sm2_due", "c_personal_null_stage", "c_global_null_stage_high")
        )

        for (direction in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
            for ((reviewType, expectedIds) in expectedByType) {
                val filters = ReviewFilters(
                    reviewType = reviewType,
                    mode = ReviewMode.FLASHCARD,
                    direction = direction,
                    maxCards = 50,
                    relatedReview = false
                )
                val count = repo.countCandidates(filters, isFullAccess = true)
                assertEquals("Count mismatch for $reviewType/$direction", expectedIds.size, count)

                val session = repo.createFilteredSession(filters, isFullAccess = true)
                val actualIds = db.reviewSessionDao().getItemsForSession(session.id).map { it.conceptId }.toSet()
                assertEquals("IDs mismatch for $reviewType/$direction", expectedIds, actualIds)
            }
        }
    }

    @Test
    fun `real SQLite filters match count and session IDs for category, entryType, grammarRole, negatives, focus, and practiceFilter`() = runBlocking {
        seedRichVocabulary()

        val cases = listOf(
            ReviewFilters(reviewType = ReviewType.RANDOM, categoryIds = setOf("cat_travel"), maxCards = 50) to
                setOf("c_weekly_due", "c_monthly_due", "c_global_null_stage_high"),
            ReviewFilters(reviewType = ReviewType.RANDOM, entryTypes = setOf(EntryType.PHRASE), maxCards = 50) to
                setOf("c_monthly_due"),
            ReviewFilters(reviewType = ReviewType.RANDOM, grammarRoles = setOf(GrammarRole.VERB), maxCards = 50) to
                setOf("c_weekly_due"),
            ReviewFilters(reviewType = ReviewType.RANDOM, onlyNegatives = true, maxCards = 50) to
                setOf("c_weekly_due"),
            ReviewFilters(reviewType = ReviewType.RANDOM, difficulties = setOf(VocabularyDifficulty.HARD), maxCards = 50) to
                setOf("c_weekly_due"),
            ReviewFilters(reviewType = ReviewType.RANDOM, onlyFocused = true, maxCards = 50) to
                setOf("c_daily_due"),
            ReviewFilters(reviewType = ReviewType.SM2, practiceFilter = SmartPracticeFilter.PRACTICED, maxCards = 50) to
                setOf("c_weekly_due", "c_monthly_due", "c_learned_sm2_due"),
            ReviewFilters(reviewType = ReviewType.FSRS, practiceFilter = SmartPracticeFilter.UNPRACTICED, maxCards = 50) to
                setOf("c_daily_due", "c_personal_null_stage", "c_global_null_stage_high"),
            ReviewFilters(reviewType = ReviewType.DAILY, freePracticeFocus = true, maxCards = 50) to
                setOf("c_daily_due")
        )

        for ((filters, expectedIds) in cases) {
            val count = repo.countCandidates(filters, isFullAccess = true)
            assertEquals("Filter count mismatch for $filters", expectedIds.size, count)
            val session = repo.createFilteredSession(filters, isFullAccess = true)
            val actualIds = db.reviewSessionDao().getItemsForSession(session.id).map { it.conceptId }.toSet()
            assertEquals("Filter IDs mismatch for $filters", expectedIds, actualIds)
        }
    }

    @Test
    fun `real SQLite enforces Basic subscription entitlement separately from preEntitlement count`() = runBlocking {
        seedRichVocabulary()

        val filters = ReviewFilters(
            reviewType = ReviewType.RANDOM,
            mode = ReviewMode.FLASHCARD,
            direction = CardDirection.NORMAL,
            maxCards = 50,
            relatedReview = false
        )
        val availability = repo.evaluateCandidateAvailability(
            filters = filters,
            isFullAccess = false,
            maxNewPublicStage = 3
        )
        // pre-entitlement: c_daily_due(1), c_weekly_due(2), c_monthly_due(10), c_personal_null_stage(personal), c_global_null_stage_high(dyn 18)
        assertEquals(5, availability.preEntitlementCount)
        // Basic excludes unseen public stage > 3: c_monthly_due(10) is practiced (lastReviewedDay = yesterday), so entitled;
        // c_global_null_stage_high is unseen + dynamic stage 18, so locked on Basic.
        assertEquals(4, availability.entitledCount)

        val session = repo.createFilteredSession(
            filters = filters,
            isFullAccess = false,
            maxNewPublicStage = 3
        )
        val actualIds = db.reviewSessionDao().getItemsForSession(session.id).map { it.conceptId }.toSet()
        assertEquals(
            setOf("c_daily_due", "c_weekly_due", "c_monthly_due", "c_personal_null_stage"),
            actualIds
        )
    }

    @Test
    fun `quiz generation handles option shortage gracefully on real SQLite`() = runBlocking {
        val conceptDao = db.conceptDao()
        val learningDao = db.learningDao()

        val c1 = ConceptEntity(id = "q1", scope = "personal", languageCode = "es", fullText = "uno")
        val c2 = ConceptEntity(id = "q2", scope = "personal", languageCode = "es", fullText = "dos")
        conceptDao.insertConcepts(listOf(c1, c2))
        conceptDao.insertContents(
            listOf(
                ContentEntity("q1_es", "q1", "es", "uno", "uno"),
                ContentEntity("q1_fa", "q1", "fa", "یک", "یک"),
                ContentEntity("q2_es", "q2", "es", "dos", "dos"),
                ContentEntity("q2_fa", "q2", "fa", "دو", "دو")
            )
        )
        learningDao.insertLearningStates(
            listOf(
                LearningStateEntity("ls_q1", "q1", CardDirection.NORMAL, Stage.DAILY),
                LearningStateEntity("ls_q2", "q2", CardDirection.NORMAL, Stage.DAILY)
            )
        )

        val session = repo.createFilteredSession(
            filters = ReviewFilters(
                reviewType = ReviewType.DAILY,
                mode = ReviewMode.QUIZ,
                direction = CardDirection.NORMAL,
                maxCards = 10
            ),
            isFullAccess = true
        )
        assertEquals(2, session.totalItems)

        val questions = repo.generateQuizQuestions(session.id)
        assertEquals(2, questions.size)
        for (q in questions) {
            assertTrue("Expected at least 2 options when only 2 concepts exist", q.options.size in 2..4)
            assertTrue("Correct option must be present", q.options.any { it.isCorrect })
        }
    }
}
