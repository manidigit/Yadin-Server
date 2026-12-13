package com.manidigit.yadin.ui.screens

import org.junit.Assert.assertEquals
import org.junit.Test

class StudyRankTest {
    @Test fun directAndGroupRanksAgree() {
        listOf("CONTRAST", "SYNONYM", "ANTONYM", "DERIVED_FROM", "INFLECTED_FORM",
            "NEGATIVE_FORM", "USED_IN", "EXAMPLE_OF", "GRAMMAR", "RELATED_TO")
            .forEachIndexed { index, type -> assertEquals(index, studyRank(type)) }
        assertEquals(0, studyRank("ORTHOGRAPHY"))
        assertEquals(3, studyRank("ROOT_FAMILY"))
        assertEquals(9, studyRank("UNKNOWN"))
    }
}
