package com.manidigit.yadin.domain.language

import com.manidigit.yadin.domain.model.CardDirection
import java.text.Normalizer

/**
 * Language-agnostic and direction-agnostic strategy contract for Yadin.
 *
 * Core algorithms (review, quiz scoring, difficulty, word edit/merge, audit)
 * operate on [LanguageProfile] and [DirectionPair] instead of hardcoding `es`/`fa`
 * branches throughout the codebase. Adding a new language only requires registering
 * a profile in [LanguageRegistry].
 */
data class LanguageProfile(
    val code: String,
    val script: String,
    val rtl: Boolean,
    val stopWords: Set<String> = emptySet(),
    val grammarClarifiers: List<String> = emptyList(),
    val pronounAliases: Map<String, String> = emptyMap(),
    val normalizeLowerTrimmed: (String) -> String = LanguageNormalizers::normalizeGenericLowerTrimmed,
    val foldForComparison: (String) -> String = LanguageNormalizers::stripDiacriticsGeneric,
    val normalizeQuiz: (String) -> String = LanguageNormalizers::stripDiacriticsGeneric,
    val stemToken: (String) -> String = { it.trim() }
)

data class DirectionPair(
    val mode: CardDirection,
    val promptLang: String,
    val answerLang: String
)

data class ConceptContentDraft(
    val languageCode: String,
    val text: String,
    val note: String? = null,
    val translationIndex: Int = 0
)

object LanguageNormalizers {
    private val whitespaceRegex = Regex("\\s+")
    private val combiningMarksRegex = Regex("[\\u0300-\\u036f]+")
    private val persianDiacriticsRegex = Regex("[\\u064B-\\u065F\\u0670]+")
    private val persianNounSuffixes = listOf(
        "هایمان", "هایتان", "هایشان", "هایم", "هایت", "هایش", "های", "ها",
        "ترین", "تر", "ایی", "ای", "ات", "ان", "ی"
    )

    fun normalizeGenericLowerTrimmed(text: String): String =
        text.trim().lowercase().replace(whitespaceRegex, " ")

    fun stripDiacriticsGeneric(text: String): String {
        val decomposed = Normalizer.normalize(normalizeGenericLowerTrimmed(text), Normalizer.Form.NFD)
        return Normalizer.normalize(decomposed.replace(combiningMarksRegex, ""), Normalizer.Form.NFC)
    }

    fun normalizePersianChars(text: String, foldAlefMadda: Boolean = false): String {
        var out = text
            .replace(persianDiacriticsRegex, "")
            .trim()
            .lowercase()
            .replace('ي', 'ی')
            .replace('ك', 'ک')
            .replace('ة', 'ه')
            .replace('ۀ', 'ه')
            .replace('ؤ', 'و')
            .replace('إ', 'ا')
            .replace('أ', 'ا')
            .replace('ئ', 'ی')
            .replace(whitespaceRegex, " ")
        if (foldAlefMadda) {
            out = out.replace('آ', 'ا')
        }
        return out
    }

    fun foldPersianForComparison(text: String): String =
        normalizePersianChars(text, foldAlefMadda = true)
            .replace('\u200c', ' ')
            .replace(whitespaceRegex, " ")
            .trim()

    fun stemPersianToken(word: String): String {
        var w = word.replace("\u200c", "").trim()
        if (w.length <= 3) return w
        var changed = true
        while (changed && w.length > 3) {
            changed = false
            for (suffix in persianNounSuffixes) {
                if (w.length > suffix.length + 2 && w.endsWith(suffix)) {
                    w = w.substring(0, w.length - suffix.length)
                    changed = true
                    break
                }
            }
        }
        return w
    }
}

object LanguageRegistry {

    private val defaultFallback = LanguageProfile(
        code = "generic",
        script = "LATIN",
        rtl = false
    )

    private val spanishProfile = LanguageProfile(
        code = "es",
        script = "LATIN",
        rtl = false,
        stopWords = setOf(
            "el", "la", "los", "las", "un", "una",
            "de", "del", "y", "o", "en", "a", "por", "para", "con"
        )
    )

    private val persianProfile = LanguageProfile(
        code = "fa",
        script = "PERSIAN",
        rtl = true,
        stopWords = setOf(
            "و", "یا", "به", "در", "از", "با", "برای", "تا", "که", "را", "یک", "این", "آن",
            "است", "هست", "شد", "بود", "من", "تو", "او", "ما", "شما", "آنها", "اینها",
            "ایشان", "وی", "خود", "چه", "کدام", "کی", "کجا", "چرا", "چگونه", "چطور"
        ),
        grammarClarifiers = listOf(
            "برای مونث", "برای مؤنث", "برای مذکر",
            "غیررسمی", "غیر رسمی", "رسمی",
            "حالت امری", "زمان گذشته", "زمان حال", "زمان اینده", "زمان آینده",
            "مونث", "مؤنث", "مذکر", "جمع", "مفرد",
            "محترمانه", "عامیانه", "صفت", "اسم", "فعل", "قید", "اصطلاح"
        ),
        pronounAliases = mapOf(
            "شماها" to "شما",
            "شمایان" to "شما",
            "آنها" to "آنها",
            "آن‌ها" to "آنها",
            "اونها" to "آنها",
            "ایشان" to "آنها",
            "ایشون" to "آنها",
            "اینها" to "اینها",
            "این‌ها" to "اینها",
            "اینا" to "اینها",
            "ماها" to "ما",
            "توها" to "تو"
        ),
        normalizeLowerTrimmed = { LanguageNormalizers.normalizePersianChars(it, foldAlefMadda = false) },
        foldForComparison = LanguageNormalizers::foldPersianForComparison,
        normalizeQuiz = { LanguageNormalizers.normalizePersianChars(it, foldAlefMadda = true) },
        stemToken = LanguageNormalizers::stemPersianToken
    )

    private val profiles = linkedMapOf(
        "es" to spanishProfile,
        "fa" to persianProfile
    )

    @Synchronized
    fun register(profile: LanguageProfile) {
        val code = profile.code.trim().lowercase()
        require(code.isNotEmpty()) { "LanguageProfile code must not be blank" }
        profiles[code] = profile.copy(code = code)
    }

    @Synchronized
    fun get(languageCode: String?): LanguageProfile {
        val normalized = languageCode
            ?.trim()
            ?.lowercase()
            ?.split('-', '_')
            ?.firstOrNull()
            .orEmpty()
        if (normalized.isEmpty()) return defaultFallback
        return profiles[normalized] ?: defaultFallback.copy(code = normalized)
    }

    fun resolveDirectionPair(
        mode: CardDirection,
        primaryLang: String = "es",
        secondaryLang: String = "fa"
    ): DirectionPair {
        val primary = primaryLang.trim().lowercase()
        val secondary = secondaryLang.trim().lowercase()
        return if (mode == CardDirection.REVERSE) {
            DirectionPair(mode = CardDirection.REVERSE, promptLang = secondary, answerLang = primary)
        } else {
            DirectionPair(mode = CardDirection.NORMAL, promptLang = primary, answerLang = secondary)
        }
    }

    /**
     * Generic, language-agnostic content merge used when editing/updating a concept.
     * Preserves contents belonging to untouched languages and retains an existing note
     * when the incoming replacement leaves its note blank.
     */
    fun mergeConceptContents(
        existingContents: List<ConceptContentDraft>,
        incomingContents: List<ConceptContentDraft>
    ): List<ConceptContentDraft> {
        val byKey = LinkedHashMap<String, ConceptContentDraft>()
        fun keyOf(row: ConceptContentDraft): String =
            "${row.languageCode.trim().lowercase()}:${row.translationIndex}"

        for (row in existingContents) {
            if (row.languageCode.isBlank()) continue
            byKey[keyOf(row)] = row
        }
        for (row in incomingContents) {
            if (row.languageCode.isBlank()) continue
            val key = keyOf(row)
            val prev = byKey[key]
            if (prev == null) {
                byKey[key] = row
                continue
            }
            val incomingNote = row.note?.trim().orEmpty()
            val prevNote = prev.note?.trim().orEmpty()
            byKey[key] = row.copy(
                note = when {
                    incomingNote.isNotEmpty() -> incomingNote
                    prevNote.isNotEmpty() -> prevNote
                    else -> null
                }
            )
        }
        return byKey.values.toList()
    }
}
