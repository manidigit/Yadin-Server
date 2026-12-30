package com.manidigit.yadin.ui.screens

import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.displaySpecificityRank
import com.manidigit.yadin.domain.model.relationDisplayRank
import org.junit.Assert.assertEquals
import org.junit.Test

class StudyRankTest {
    @Test fun directAndGroupRanksAgree() {
        listOf("CONTRAST", "SYNONYM", "ANTONYM", "DERIVED_FROM", "INFLECTED_FORM",
            "NEGATIVE_FORM", "USED_IN", "EXAMPLE_OF", "GRAMMAR", "RELATED_TO")
            .forEachIndexed { index, type ->
                assertEquals(index, studyRank(type))
                assertEquals(index, relationDisplayRank(type))
            }
        assertEquals(0, studyRank("ORTHOGRAPHY"))
        assertEquals(3, studyRank("ROOT_FAMILY"))
        assertEquals(9, studyRank("UNKNOWN"))
        RelationType.entries.forEach { relType ->
            assertEquals(relType.displaySpecificityRank(), studyRank(relType.name))
        }
    }
}
