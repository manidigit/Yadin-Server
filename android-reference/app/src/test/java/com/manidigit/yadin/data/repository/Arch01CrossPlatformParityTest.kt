package com.manidigit.yadin.data.repository

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.AchievementEntity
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
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/**
 * ARCH-01: Cross-platform parity test suite consuming the shared
 * `tests/fixtures/arch01_review_parity_fixture.json` used by `tests/arch01-parity.test.mjs`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class Arch01CrossPlatformParityTest {

    private lateinit var db: YadinDatabase
    private lateinit var repo: ReviewRepository
    private lateinit var fixture: JSONObject
    private lateinit var stageById: Map<String, Int?>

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

        val fixtureFile = listOf(
            File("tests/fixtures/arch01_review_parity_fixture.json"),
            File("../tests/fixtures/arch01_review_parity_fixture.json"),
            File("../../tests/fixtures/arch01_review_parity_fixture.json")
        ).firstOrNull { it.exists() }
            ?: error("Could not locate tests/fixtures/arch01_review_parity_fixture.json")
        fixture = JSONObject(fixtureFile.readText(Charsets.UTF_8))

        runBlocking {
            seedFromFixture()
        }
    }

    @After
    fun tearDown() {
        db.close()
    }

    private suspend fun seedFromFixture() {
        db.settingsDao().setSetting(
            SettingEntity(V5CutoverConfig.KEY_REVIEW_MODE, BilingualReviewCutoverMode.LEGACY.wireValue)
        )
        val today = ClockAndDayMath.todayDayString()
        val catsJson = fixture.getJSONArray("categories")
        val categories = (0 until catsJson.length()).map { i ->
            val obj = catsJson.getJSONObject(i)
            CategoryEntity(id = obj.getString("id"), name = obj.getString("name"), sortOrder = i)
        }
        db.conceptDao().insertCategories(categories)

        val conceptsJson = fixture.getJSONArray("concepts")
        val concepts = ArrayList<ConceptEntity>(conceptsJson.length())
        val contents = ArrayList<ContentEntity>(conceptsJson.length() * 2)
        val states = ArrayList<LearningStateEntity>(conceptsJson.length() * 2)
        val diffs = ArrayList<DifficultyStateEntity>(conceptsJson.length() * 2)
        val focuses = ArrayList<FocusConceptEntity>()
        val stages = HashMap<String, Int?>()

        for (i in 0 until conceptsJson.length()) {
            val c = conceptsJson.getJSONObject(i)
            val id = c.getString("id")
            val priorityStage = if (c.isNull("priorityStage")) null else c.getInt("priorityStage")
            stages[id] = priorityStage
            val text = c.getString("text")
            val fa = c.getString("fa")

            concepts += ConceptEntity(
                id = id,
                entryType = EntryType.valueOf(c.getString("entryType")),
                categoryId = c.getString("categoryId"),
                active = c.getBoolean("active"),
                grammarRole = GrammarRole.fromString(c.getString("grammarRole"))
                    ?: error("Unsupported grammarRole in fixture: ${c.getString("grammarRole")}"),
                isNegative = c.getBoolean("isNegative"),
                scope = c.getString("scope"),
                priorityStage = priorityStage,
                languageCode = "es",
                fullText = text
            )
            contents += ContentEntity(
                id = "${id}_es",
                conceptId = id,
                languageCode = "es",
                text = text,
                canonicalKey = text.lowercase()
            )
            contents += ContentEntity(
                id = "${id}_fa",
                conceptId = id,
                languageCode = "fa",
                text = fa,
                canonicalKey = fa
            )

            if (c.optBoolean("focused", false)) {
                focuses += FocusConceptEntity(conceptId = id, isFocused = true)
            }

            val statesObj = c.getJSONObject("states")
            val difficulty = VocabularyDifficulty.valueOf(c.getString("difficulty"))
            for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
                val st = statesObj.getJSONObject(dir.name)
                val lastDay = if (st.isNull("lastReviewedDayOffset")) {
                    null
                } else {
                    ClockAndDayMath.addDays(today, st.getInt("lastReviewedDayOffset"))
                }
                val nextDay = if (st.isNull("nextReviewDayOffset")) {
                    null
                } else {
                    ClockAndDayMath.addDays(today, st.getInt("nextReviewDayOffset"))
                }
                states += LearningStateEntity(
                    id = "ls_${id}_${dir.name}",
                    conceptId = id,
                    direction = dir,
                    stage = Stage.valueOf(st.getString("stage")),
                    lastReviewedDay = lastDay,
                    nextReviewDay = nextDay,
                    sm2Repetitions = st.getInt("sm2Repetitions"),
                    fsrsReps = st.getInt("fsrsReps")
                )
                diffs += DifficultyStateEntity(
                    id = "ds_${id}_${dir.name}",
                    conceptId = id,
                    direction = dir,
                    current = difficulty
                )
            }
        }

        stageById = stages
        db.conceptDao().insertConcepts(concepts)
        db.conceptDao().insertContents(contents)
        db.learningDao().insertLearningStates(states)
        db.learningDao().insertDifficultyStates(diffs)
        if (focuses.isNotEmpty()) {
            db.focusConceptDao().upsertFocusConcepts(focuses)
        }
    }

    private fun JSONArray.toStringList(): List<String> =
        (0 until length()).map { getString(it) }

    @Test
    fun `all shared ARCH-01 fixture scenarios match between Android and Web`() = runBlocking {
        val scenarios = fixture.getJSONArray("scenarios")
        for (i in 0 until scenarios.length()) {
            val s = scenarios.getJSONObject(i)
            val name = s.getString("name")
            val userStage = s.optInt("userStage", 1)

            db.achievementDao().clearAchievements()
            val unlockedNeeded = (userStage - 1).coerceAtLeast(0)
            if (unlockedNeeded > 0) {
                db.achievementDao().insertAchievements(
                    (1..unlockedNeeded).map { idx ->
                        AchievementEntity(id = "ach_$idx", unlockedAt = 1_700_000_000_000L + idx)
                    }
                )
            }

            val categoryIds = if (s.has("categoryIds")) {
                s.getJSONArray("categoryIds").toStringList().toSet()
            } else {
                emptySet()
            }

            val filters = ReviewFilters(
                reviewType = ReviewType.valueOf(s.getString("reviewType")),
                mode = ReviewMode.FLASHCARD,
                direction = CardDirection.valueOf(s.getString("direction")),
                categoryIds = categoryIds,
                maxCards = s.getInt("limit"),
                practiceFilter = SmartPracticeFilter.valueOf(s.optString("practiceFilter", "ALL")),
                onlyFocused = s.optBoolean("onlyFocused", false),
                freePracticeFocus = s.optBoolean("freePracticeFocus", false),
                onlyNegatives = s.optBoolean("onlyNegatives", false),
                relatedReview = false
            )
            val isFullAccess = s.optBoolean("isFullAccess", true)
            val maxNewPublicStage = s.optInt("maxNewPublicStage", 3)

            val availability = repo.evaluateCandidateAvailability(
                filters = filters,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage
            )
            if (s.has("expectedPreEntitlementCount")) {
                assertEquals(
                    "[$name] preEntitlementCount mismatch",
                    s.getInt("expectedPreEntitlementCount"),
                    availability.preEntitlementCount
                )
            }
            assertEquals(
                "[$name] eligibleCount mismatch",
                s.getInt("expectedEligibleCount"),
                availability.entitledCount
            )

            val session = repo.createFilteredSession(
                filters = filters,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage
            )
            val selectedIds = db.reviewSessionDao()
                .getItemsForSession(session.id)
                .sortedBy { it.position }
                .map { it.conceptId }

            assertEquals(
                "[$name] selectedCount mismatch",
                s.getInt("expectedSelectedCount"),
                selectedIds.size
            )

            if (s.has("expectedHigherCount") && s.has("expectedPriorityCount")) {
                var higherCount = 0
                var priorityCount = 0
                for (id in selectedIds) {
                    val st = stageById[id] ?: userStage
                    if (st > userStage) higherCount++ else priorityCount++
                }
                assertEquals("[$name] higherCount mismatch", s.getInt("expectedHigherCount"), higherCount)
                assertEquals("[$name] priorityCount mismatch", s.getInt("expectedPriorityCount"), priorityCount)
            }

            if (s.has("expectedMustContainIds")) {
                for (id in s.getJSONArray("expectedMustContainIds").toStringList()) {
                    assertTrue("[$name] missing $id in $selectedIds", id in selectedIds)
                }
            }

            if (s.has("expectedExcludedIds")) {
                for (id in s.getJSONArray("expectedExcludedIds").toStringList()) {
                    assertFalse("[$name] $id should be excluded", id in selectedIds)
                }
            }

            if (s.has("expectedExactIds")) {
                assertEquals(
                    "[$name] exactIds mismatch",
                    s.getJSONArray("expectedExactIds").toStringList(),
                    selectedIds
                )
            }

            if (s.has("expectedExactIdsSet")) {
                assertEquals(
                    "[$name] exactIdsSet mismatch",
                    s.getJSONArray("expectedExactIdsSet").toStringList().toSet(),
                    selectedIds.toSet()
                )
            }
        }
    }
}
