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
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.domain.config.BilingualReviewCutoverMode
import com.manidigit.yadin.domain.config.V5CutoverConfig
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SmartPracticeFilter
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
        // Tests legacy ES-prompt SQLite predicates across both directions explicitly.
        db.settingsDao().setSetting(
            SettingEntity(V5CutoverConfig.KEY_REVIEW_MODE, BilingualReviewCutoverMode.LEGACY.wireValue)
        )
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
                grammarRole = GrammarRole.EXPRESSION,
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
            // 9. Global card with null priorityStage -> local classifier ("tuviera" in IMPERFECT_SUBJ_WORDS -> stage 18, locked on Basic)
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
                fullText = "tuviera"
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
    fun `quiz generation enforces strict 4-option fallback on real SQLite`() = runBlocking {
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

        val shortSession = repo.createFilteredSession(
            filters = ReviewFilters(
                reviewType = ReviewType.DAILY,
                mode = ReviewMode.QUIZ,
                direction = CardDirection.NORMAL,
                maxCards = 10
            ),
            isFullAccess = true
        )
        assertEquals(2, shortSession.totalItems)

        // Spec 6.6 step 5 / Decision D0.2: fewer than 3 distractors strictly omits quiz questions
        val shortQuestions = repo.generateQuizQuestions(shortSession.id)
        assertTrue("Expected empty quiz list when fewer than 4 distinct concepts exist", shortQuestions.isEmpty())

        // With 4 distinct concepts, every question must have 4 distinct options and a valid correctIndex
        val c3 = ConceptEntity(id = "q3", scope = "personal", languageCode = "es", fullText = "tres")
        val c4 = ConceptEntity(id = "q4", scope = "personal", languageCode = "es", fullText = "cuatro")
        conceptDao.insertConcepts(listOf(c3, c4))
        conceptDao.insertContents(
            listOf(
                ContentEntity("q3_es", "q3", "es", "tres", "tres"),
                ContentEntity("q3_fa", "q3", "fa", "سه", "سه"),
                ContentEntity("q4_es", "q4", "es", "cuatro", "cuatro"),
                ContentEntity("q4_fa", "q4", "fa", "چهار", "چهار")
            )
        )
        learningDao.insertLearningStates(
            listOf(
                LearningStateEntity("ls_q3", "q3", CardDirection.NORMAL, Stage.DAILY),
                LearningStateEntity("ls_q4", "q4", CardDirection.NORMAL, Stage.DAILY)
            )
        )

        val fullSession = repo.createFilteredSession(
            filters = ReviewFilters(
                reviewType = ReviewType.DAILY,
                mode = ReviewMode.QUIZ,
                direction = CardDirection.NORMAL,
                maxCards = 10
            ),
            isFullAccess = true
        )
        assertEquals(4, fullSession.totalItems)

        val questions = repo.generateQuizQuestions(fullSession.id)
        assertEquals(4, questions.size)
        for (q in questions) {
            assertEquals("Expected exactly 4 options when 4 distinct concepts exist", 4, q.options.size)
            assertTrue("correctIndex must be in bounds", q.correctIndex in q.options.indices)
            assertEquals(
                "Correct option at correctIndex must match question conceptId",
                q.conceptId,
                q.options[q.correctIndex].conceptId
            )
        }
    }

    @Test
    fun `repairBilingualCatalogIfNeeded enables reverse queue, persian library, and independent statistics when reviewMode is unset`() = runBlocking {
        // Simulate an upgraded device with legacy ES concepts + FA contents, and NO translations or settings rows.
        val c1 = ConceptEntity(id = "es-casa", scope = "global", priorityStage = 1, languageCode = "es", fullText = null)
        val c2 = ConceptEntity(id = "es-hogar", scope = "global", priorityStage = 1, languageCode = "es", fullText = "hogar")
        val c3 = ConceptEntity(id = "es-libro", scope = "global", priorityStage = 1, languageCode = "es", fullText = "libro")
        db.conceptDao().insertConcepts(listOf(c1, c2, c3))
        db.conceptDao().insertContents(
            listOf(
                ContentEntity("es-casa_es", "es-casa", "es", "casa", "casa"),
                ContentEntity("es-casa_fa", "es-casa", "fa", "خانه", "خانه"),
                ContentEntity("es-hogar_es", "es-hogar", "es", "hogar", "hogar"),
                ContentEntity("es-hogar_fa", "es-hogar", "fa", "خانه", "خانه"),
                ContentEntity("es-libro_es", "es-libro", "es", "libro", "libro"),
                ContentEntity("es-libro_fa", "es-libro", "fa", "کتاب", "کتاب")
            )
        )
        // Normal direction has practiced progress; reverse direction has zero progress.
        db.learningDao().insertLearningStates(
            listOf(
                LearningStateEntity("ls_n1", "es-casa", CardDirection.NORMAL, Stage.LEARNED, lastReviewedDay = yesterday),
                LearningStateEntity("ls_n2", "es-hogar", CardDirection.NORMAL, Stage.WEEKLY, lastReviewedDay = yesterday)
            )
        )

        val importer = SeedImporter(
            context = ApplicationProvider.getApplicationContext(),
            database = db,
            conceptDao = db.conceptDao(),
            learningDao = db.learningDao(),
            achievementDao = db.achievementDao()
        )
        val repairedCount = importer.repairBilingualCatalogIfNeeded()
        assertEquals(3, repairedCount)
        assertEquals("casa", db.conceptDao().getConceptById("es-casa")?.fullText)

        // With KEY_REVIEW_MODE completely unset, BILINGUAL must be active by default.
        assertEquals(2, db.translationDao().getActiveFaPromptCount())
        val reverseCount = repo.countCandidates(
            ReviewFilters(reviewType = ReviewType.DAILY, direction = CardDirection.REVERSE, maxCards = 20),
            isFullAccess = true
        )
        assertEquals(2, reverseCount)

        val vocabRepo = VocabularyRepository(
            database = db,
            conceptDao = db.conceptDao(),
            learningDao = db.learningDao(),
            reviewSessionDao = db.reviewSessionDao()
        )
        val (reverseLibrary, _) = vocabRepo.searchFilteredPaged(direction = CardDirection.REVERSE, limit = 20)
        assertEquals(2, reverseLibrary.size)
        assertEquals(setOf("خانه", "کتاب"), reverseLibrary.map { it.sourceContent.text }.toSet())

        val normalStats = vocabRepo.getStatisticsSummary(CardDirection.NORMAL).first()
        val reverseStats = vocabRepo.getStatisticsSummary(CardDirection.REVERSE).first()
        val normalProgress = vocabRepo.getProgressScoreFlow(CardDirection.NORMAL).first()
        val reverseProgress = vocabRepo.getProgressScoreFlow(CardDirection.REVERSE).first()
        assertEquals(3, normalStats.totalWords)
        assertEquals(2, reverseStats.totalWords)
        assertEquals(0, reverseStats.learnedStageCount)
        assertEquals(2, reverseStats.dailyStageCount)
        assertTrue(normalProgress > 0.0)
        assertEquals(0.0, reverseProgress, 0.001)
    }

    @Test
    fun `bilingual REVERSE availability, flashcard session, and quiz generation load all equivalents accurately`() = runBlocking {
        val es1 = ConceptEntity(id = "es-casa", scope = "global", priorityStage = 1, languageCode = "es", fullText = "casa")
        val es2 = ConceptEntity(id = "es-hogar", scope = "global", priorityStage = 1, languageCode = "es", fullText = "hogar")
        val es3 = ConceptEntity(id = "es-libro", scope = "global", priorityStage = 1, languageCode = "es", fullText = "libro")
        val es4 = ConceptEntity(id = "es-mesa", scope = "global", priorityStage = 1, languageCode = "es", fullText = "mesa")
        val es5 = ConceptEntity(id = "es-silla", scope = "global", priorityStage = 1, languageCode = "es", fullText = "silla")
        val fa1 = ConceptEntity(id = "fa-khane", scope = "global", priorityStage = 1, languageCode = "fa", fullText = "خانه")
        val fa2 = ConceptEntity(id = "fa-ketab", scope = "global", priorityStage = 1, languageCode = "fa", fullText = "کتاب")
        db.conceptDao().insertConcepts(listOf(es1, es2, es3, es4, es5, fa1, fa2))
        db.conceptDao().insertContents(
            listOf(
                ContentEntity("c_casa", "es-casa", "es", "casa", "casa"),
                ContentEntity("c_hogar", "es-hogar", "es", "hogar", "hogar"),
                ContentEntity("c_libro", "es-libro", "es", "libro", "libro"),
                ContentEntity("c_mesa", "es-mesa", "es", "mesa", "mesa"),
                ContentEntity("c_silla", "es-silla", "es", "silla", "silla")
            )
        )
        db.translationDao().upsertTranslations(
            listOf(
                com.manidigit.yadin.data.local.entity.TranslationEntity("tr1", "es-casa", "fa-khane", esOrder = 0, faOrder = 0, scope = "global"),
                com.manidigit.yadin.data.local.entity.TranslationEntity("tr2", "es-hogar", "fa-khane", esOrder = 0, faOrder = 1, scope = "global"),
                com.manidigit.yadin.data.local.entity.TranslationEntity("tr3", "es-libro", "fa-ketab", esOrder = 0, faOrder = 0, scope = "global"),
                com.manidigit.yadin.data.local.entity.TranslationEntity("tr4", "es-mesa", "fa-ketab", esOrder = 0, faOrder = 1, scope = "global"),
                com.manidigit.yadin.data.local.entity.TranslationEntity("tr5", "es-silla", "fa-ketab", esOrder = 0, faOrder = 2, scope = "global")
            )
        )

        val flashcardFilters = ReviewFilters(
            reviewType = ReviewType.FSRS,
            mode = ReviewMode.FLASHCARD,
            direction = CardDirection.REVERSE,
            maxCards = 10
        )
        val availability = repo.evaluateCandidateAvailability(flashcardFilters, isFullAccess = true)
        assertEquals(2, availability.entitledCount)

        val flashSession = repo.createFilteredSession(flashcardFilters, isFullAccess = true)
        assertEquals(2, flashSession.totalItems)
        val cards = repo.fetchCardsForSession(flashSession.id)
        assertEquals(2, cards.size)
        val khaneCard = cards.first { it.conceptId == "fa-khane" }
        assertEquals("خانه", khaneCard.sourceText)
        assertEquals(listOf("casa", "hogar"), khaneCard.targetTranslations)

        // With only 5 ES words where fa-ketab links to 3 of them, fa-khane has 3 non-colliding ES distractors (libro, mesa, silla)
        val quizSession = repo.createFilteredSession(
            flashcardFilters.copy(mode = ReviewMode.QUIZ),
            isFullAccess = true
        )
        assertEquals(2, quizSession.totalItems)
        val questions = repo.generateQuizQuestions(quizSession.id)
        assertEquals(1, questions.size)
        val qKhane = questions.single()
        assertEquals("fa-khane", qKhane.conceptId)
        assertEquals(4, qKhane.options.size)
        assertEquals("casa، hogar", qKhane.correctAnswer)
        assertEquals("casa، hogar", qKhane.options[qKhane.correctIndex].text)
        assertFalse(qKhane.options.any { it.conceptId == "es-hogar" })
    }

    @Test
    fun `bilingual REVERSE enforces same-day lock, exact stage matching, future due exclusion, and null-due guards`() = runBlocking {
        val es1 = ConceptEntity(id = "es-1", scope = "global", priorityStage = 1, languageCode = "es", fullText = "uno")
        val faFresh = ConceptEntity(id = "fa-fresh", scope = "global", priorityStage = 1, languageCode = "fa", fullText = "تازه")
        val faDueWeekly = ConceptEntity(id = "fa-due-weekly", scope = "global", priorityStage = 1, languageCode = "fa", fullText = "هفتگی")
        val faFutureMonthly = ConceptEntity(id = "fa-future-monthly", scope = "global", priorityStage = 1, languageCode = "fa", fullText = "ماهانه")
        val faReviewedToday = ConceptEntity(id = "fa-today", scope = "global", priorityStage = 1, languageCode = "fa", fullText = "امروز")
        val faPracticedNull = ConceptEntity(id = "fa-null-practiced", scope = "global", priorityStage = 1, languageCode = "fa", fullText = "بی‌موعد")
        val faLearnedRepsNull = ConceptEntity(id = "fa-learned-reps-null", scope = "global", priorityStage = 1, languageCode = "fa", fullText = "آموخته")
        val faLearnedLegacy = ConceptEntity(id = "fa-learned-legacy", scope = "global", priorityStage = 1, languageCode = "fa", fullText = "قدیمی")
        val allFa = listOf(faFresh, faDueWeekly, faFutureMonthly, faReviewedToday, faPracticedNull, faLearnedRepsNull, faLearnedLegacy)

        db.conceptDao().insertConcepts(listOf(es1) + allFa)
        db.conceptDao().insertContents(listOf(ContentEntity("c_es1", "es-1", "es", "uno", "uno")))
        db.translationDao().upsertTranslations(
            allFa.mapIndexed { idx, fa ->
                com.manidigit.yadin.data.local.entity.TranslationEntity(
                    id = "tr_lock_$idx",
                    esId = "es-1",
                    faId = fa.id,
                    esOrder = idx,
                    faOrder = 0,
                    scope = "global"
                )
            }
        )
        db.learningDao().insertLearningStates(
            listOf(
                LearningStateEntity("ls_w", faDueWeekly.id, CardDirection.REVERSE, Stage.WEEKLY, nextReviewDay = today, lastReviewedDay = yesterday, fsrsReps = 1),
                LearningStateEntity("ls_m", faFutureMonthly.id, CardDirection.REVERSE, Stage.MONTHLY, nextReviewDay = tomorrow, lastReviewedDay = yesterday, fsrsReps = 1),
                LearningStateEntity("ls_t", faReviewedToday.id, CardDirection.REVERSE, Stage.DAILY, nextReviewDay = yesterday, lastReviewedDay = today, fsrsReps = 1),
                LearningStateEntity("ls_np", faPracticedNull.id, CardDirection.REVERSE, Stage.DAILY, nextReviewDay = null, lastReviewedDay = yesterday, fsrsReps = 1),
                LearningStateEntity("ls_lr", faLearnedRepsNull.id, CardDirection.REVERSE, Stage.LEARNED, nextReviewDay = null, lastReviewedDay = yesterday, sm2Repetitions = 2),
                LearningStateEntity("ls_ll", faLearnedLegacy.id, CardDirection.REVERSE, Stage.LEARNED, nextReviewDay = null, lastReviewedDay = yesterday, sm2Repetitions = 0, fsrsReps = 0)
            )
        )

        val expected = mapOf(
            ReviewType.FSRS to setOf(faFresh.id, faDueWeekly.id),
            ReviewType.SM2 to setOf(faFresh.id, faDueWeekly.id),
            ReviewType.DAILY to setOf(faFresh.id),
            ReviewType.WEEKLY to setOf(faDueWeekly.id),
            ReviewType.MONTHLY to emptySet(),
            ReviewType.RANDOM to setOf(faFresh.id, faDueWeekly.id),
            ReviewType.LEARNED to setOf(faLearnedLegacy.id)
        )
        for ((type, expectedIds) in expected) {
            val filters = ReviewFilters(reviewType = type, mode = ReviewMode.FLASHCARD, direction = CardDirection.REVERSE, maxCards = 50)
            val avail = repo.evaluateCandidateAvailability(filters, isFullAccess = true)
            assertEquals("REVERSE count mismatch for $type", expectedIds.size, avail.entitledCount)
            val session = repo.createFilteredSession(filters, isFullAccess = true)
            val actualIds = db.reviewSessionDao().getItemsForSession(session.id).map { it.conceptId }.toSet()
            assertEquals("REVERSE IDs mismatch for $type", expectedIds, actualIds)
        }
    }
}
