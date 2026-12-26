package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PersianDifficultyClassifierTest {

    @Test
    fun `basic everyday Persian words classify as EASY in early priority stages`() {
        val salam = PersianDifficultyClassifier.classify("سلام", EntryType.WORD)
        val madar = PersianDifficultyClassifier.classify("مادر", EntryType.WORD)

        assertEquals(VocabularyDifficulty.EASY, salam.defaultDifficulty)
        assertEquals(VocabularyDifficulty.EASY, madar.defaultDifficulty)
        assertTrue(salam.isClassified)
        assertNotNull(salam.priorityStage)
        assertTrue((salam.priorityStage ?: 99) <= 2)
    }

    @Test
    fun `intermediate Persian words and compound verbs classify as MEDIUM`() {
        val building = PersianDifficultyClassifier.classify("ساختمان", EntryType.WORD)
        val planning = PersianDifficultyClassifier.classify("برنامه‌ریزی کردن", EntryType.PHRASE)
        val futureLesson = PersianDifficultyClassifier.classify("تو درس خواهی داد", EntryType.PHRASE)

        assertEquals(VocabularyDifficulty.MEDIUM, building.defaultDifficulty)
        assertEquals(VocabularyDifficulty.MEDIUM, planning.defaultDifficulty)
        assertEquals(VocabularyDifficulty.MEDIUM, futureLesson.defaultDifficulty)
        assertTrue((building.priorityStage ?: 0) in 6..12)
        assertTrue((futureLesson.priorityStage ?: 99) <= 6)
    }

    @Test
    fun `homographs and specialized medical terms classify as HARD`() {
        val homograph = PersianDifficultyClassifier.classify("شیر", EntryType.WORD)
        val surgery = PersianDifficultyClassifier.classify("جراحی", EntryType.WORD)
        val formal = PersianDifficultyClassifier.classify("علی‌رغم", EntryType.WORD)

        assertTrue(homograph.isHomograph)
        assertEquals(VocabularyDifficulty.HARD, homograph.defaultDifficulty)
        assertEquals(VocabularyDifficulty.HARD, surgery.defaultDifficulty)
        assertEquals(VocabularyDifficulty.HARD, formal.defaultDifficulty)
        assertEquals(17, formal.priorityStage)
    }

    @Test
    fun `abstract morphology, compound specialized verbs, and idioms classify accurately`() {
        val abstractNoun = PersianDifficultyClassifier.classify("معرفت‌شناسی", EntryType.WORD)
        val idiom = PersianDifficultyClassifier.classify("دست به دست دادن", EntryType.PHRASE)
        val prescribe = PersianDifficultyClassifier.classify("تجویز کردن", EntryType.PHRASE)

        assertEquals(VocabularyDifficulty.MEDIUM, abstractNoun.defaultDifficulty)
        assertEquals(19, abstractNoun.priorityStage)
        assertEquals(VocabularyDifficulty.VERY_HARD, idiom.defaultDifficulty)
        assertEquals(VocabularyDifficulty.VERY_HARD, prescribe.defaultDifficulty)
        assertTrue((idiom.priorityStage ?: 0) >= 16)
    }

    @Test
    fun `normalization and wire fallback never collapse uncalibrated entries to EASY`() {
        assertEquals("کتاب", PersianDifficultyClassifier.normalizePersian("  كِتَاب  "))
        assertEquals("می روم", PersianDifficultyClassifier.matchKey("می‌روم!"))

        val explicitHard = PersianDifficultyClassifier.difficultyFromWireOrClassify(
            rawDifficulty = "HARD",
            persianText = "سلام"
        )
        assertEquals(VocabularyDifficulty.HARD, explicitHard)

        val blankWireOnIdiom = PersianDifficultyClassifier.difficultyFromWireOrClassify(
            rawDifficulty = null,
            persianText = "دست به دست دادن"
        )
        assertEquals(VocabularyDifficulty.VERY_HARD, blankWireOnIdiom)
        assertFalse(PersianDifficultyClassifier.tokenizePersian("برنامه‌ریزی و اجرا").isEmpty())
    }
}
