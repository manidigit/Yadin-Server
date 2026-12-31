package com.manidigit.yadin.domain.text

import java.text.Normalizer
import java.util.Locale

object TextUtilities {

    private val WHITESPACE_REGEX = Regex("\\s+")
    private val DIACRITICS_REGEX = Regex("\\p{InCombiningDiacriticalMarks}+")
    private val ARABIC_PERSIAN_DIACRITICS_REGEX = Regex("[\u064B-\u065F\u0670]")
    private val MULTI_ZWNJ_REGEX = Regex("\u200C+")

    /**
     * Clean input text:
     * - NFC unicode normalization
     * - Remove zero-width spaces (\u200B)
     * - Normalize Arabic Yeh (\u064A, \u0649) to Persian Yeh (\u06CC)
     * - Normalize Arabic Kaf (\u0643) to Persian Kaf (\u06A9)
     * - Collapse multiple ZWNJs (\u200C) and trim surrounding whitespace/ZWNJs
     * - Collapse multiple whitespace characters into single space
     */
    fun cleanText(text: String?): String {
        if (text.isNullOrBlank()) return ""
        val normalizedNfc = Normalizer.normalize(text, Normalizer.Form.NFC)
            .replace("\u200B", "") // Remove zero-width space
            .replace('\u064A', '\u06CC') // Arabic Yeh -> Persian Yeh
            .replace('\u0649', '\u06CC') // Alef Maksura -> Persian Yeh
            .replace('\u0643', '\u06A9') // Arabic Kaf -> Persian Kaf

        val collapsedZwnj = MULTI_ZWNJ_REGEX.replace(normalizedNfc, "\u200C")
        val trimmed = collapsedZwnj.trim { it <= ' ' || it == '\u200C' || it == '\u200B' }
        return WHITESPACE_REGEX.replace(trimmed, " ")
    }

    /**
     * Canonical key for exact duplicate matching (D18):
     * Lowercase + collapse whitespace + preserve Spanish accents (á, é, í, ó, ú, ü, ñ) and punctuation.
     */
    fun canonicalKey(text: String?): String {
        val cleaned = cleanText(text)
        return cleaned.lowercase(Locale.ROOT)
    }

    fun toCanonicalKey(text: String?): String = canonicalKey(text)

    /**
     * Search key for diacritic-insensitive search:
     * Lowercase + normalize Persian (Yeh, Kaf, Alef variants, remove ZWNJ & Harakat) +
     * remove Latin combining accents (e.g. "adiós" matches "adios", "niño" matches "nino").
     */
    fun searchKey(text: String?): String {
        if (text.isNullOrBlank()) return ""
        val cleaned = cleanText(text).lowercase(Locale.ROOT)
            .replace('\u0622', '\u0627') // Alef with madda above (آ) -> Alef (ا)
            .replace('\u0623', '\u0627') // Alef with hamza above (أ) -> Alef (ا)
            .replace('\u0625', '\u0627') // Alef with hamza below (إ) -> Alef (ا)
            .replace('\u0671', '\u0627') // Alef wasla (ٱ) -> Alef (ا)
            .replace("\u200C", "")       // Remove ZWNJ for unified matching

        val withoutArabicDiacritics = ARABIC_PERSIAN_DIACRITICS_REGEX.replace(cleaned, "")
        val nfd = Normalizer.normalize(withoutArabicDiacritics, Normalizer.Form.NFD)
        val withoutLatinDiacritics = DIACRITICS_REGEX.replace(nfd, "")
        return WHITESPACE_REGEX.replace(withoutLatinDiacritics.trim(), " ")
    }

    /**
     * Normalized Persian comparison key for detecting duplicate Persian translations
     * (ignores ZWNJ vs space, Arabic/Persian Yeh/Kaf/Alef, Ezafe ه‌ی vs ه, and punctuation).
     */
    fun persianDedupeKey(text: String?): String =
        PersianTextNormalizationHelper.persianDedupeKey(text)

    /**
     * Rejoins broken parentheses, strips redundant gender-only tags, splits combined non-sentence
     * translations whose subparts duplicate existing items, and removes duplicate Persian translations.
     */
    fun deduplicatePersianTranslations(translations: List<String>): List<String> =
        PersianTextNormalizationHelper.deduplicatePersianTranslations(translations)

    fun splitTranslations(text: String?): List<String> =
        PersianTextNormalizationHelper.splitTranslations(text)

    fun formatTranslations(translations: List<String>): String {
        return deduplicatePersianTranslations(translations.filter { it.isNotBlank() }).joinToString(" / ")
    }

    private val ALL_BRACKETED_BLOCKS_REGEX = Regex("""[\(\[（«][^\)\]）»]*[\)\]）»]""")

    private fun isPersianOrArabicChar(code: Int): Boolean {
        return (code in 0x0600..0x06FF) ||
            (code in 0x0750..0x077F) ||
            (code in 0x08A0..0x08FF) ||
            (code in 0xFB50..0xFDFF) ||
            (code in 0xFE70..0xFEFF)
    }

    private fun isLatinAlphaChar(code: Int): Boolean {
        return (code in 0x0041..0x005A) ||
            (code in 0x0061..0x007A) ||
            (code in 0x00C0..0x024F)
    }

    /**
     * Checks whether the first alphabetic character in [text] is Persian/Arabic script.
     */
    fun startsWithPersianScript(text: String?): Boolean {
        if (text.isNullOrBlank()) return false
        for (ch in text) {
            val code = ch.code
            if (isPersianOrArabicChar(code)) return true
            if (isLatinAlphaChar(code)) return false
        }
        return false
    }

    /**
     * Determines whether text is predominantly RTL (Persian/Arabic).
     * Evaluates the primary text outside parentheses/brackets first so that long Latin
     * parenthetical clarifications like "مرکز معاینه فنی خودرو در اسپانیا (Inspección Técnica de Vehículos)"
     * are accurately recognized as RTL Persian text.
     */
    fun isRtlText(text: String?): Boolean {
        if (text.isNullOrBlank()) return false
        val outsideParens = ALL_BRACKETED_BLOCKS_REGEX.replace(text, " ").trim()
        var primaryRtl = 0
        var primaryLtr = 0
        for (ch in outsideParens) {
            val code = ch.code
            if (isPersianOrArabicChar(code)) {
                primaryRtl++
            } else if (isLatinAlphaChar(code)) {
                primaryLtr++
            }
        }
        if (primaryRtl + primaryLtr > 0) {
            if (primaryRtl != primaryLtr) return primaryRtl > primaryLtr
        }

        var rtlCount = 0
        var ltrCount = 0
        for (ch in text) {
            val code = ch.code
            if (isPersianOrArabicChar(code)) {
                rtlCount++
            } else if (isLatinAlphaChar(code)) {
                ltrCount++
            }
        }
        return rtlCount > ltrCount
    }

    /**
     * Checks and normalizes Spanish punctuation corruptions.
     */
    fun normalizeSpanishPunctuation(input: String): Pair<String, List<String>> =
        SpanishPunctuationNormalizer.normalizeSpanishPunctuation(input)

    /**
     * Normalizes Persian translation orthography and aligns punctuation with its Spanish counterpart.
     */
    fun normalizePersianTranslation(
        rawPersian: String,
        spanishSourceText: String? = null
    ): Pair<String, List<String>> =
        PersianTextNormalizationHelper.normalizePersianTranslation(rawPersian, spanishSourceText)


    // --- Delegated to SpanishMorphology (1-to-1 parity with web/js/domain/spanishMorphology.js) ---

    enum class SpanishArticleGender {
        NONE,
        MASCULINE,
        FEMININE,
        BOTH;

        internal fun toMorphology(): SpanishMorphology.SpanishArticleGender =
            SpanishMorphology.SpanishArticleGender.valueOf(name)
    }

    data class SpanishHeadwordAnalysis(
        val originalText: String,
        val articlePrefix: String?,
        val isDefiniteArticle: Boolean,
        val gender: SpanishArticleGender,
        val coreText: String,
        val dedupeKey: String,
        val accentInsensitiveKey: String,
        val trailingParenNote: String?,
        val slashVariantKeys: List<String> = emptyList(),
        val isSlashDualForm: Boolean = false,
        val hasEllipsis: Boolean = false,
        val hasExclamation: Boolean = false,
        val hasQuestion: Boolean = false
    ) {
        internal fun toMorphology(): SpanishMorphology.SpanishHeadwordAnalysis =
            SpanishMorphology.SpanishHeadwordAnalysis(
                originalText = originalText,
                articlePrefix = articlePrefix,
                isDefiniteArticle = isDefiniteArticle,
                gender = gender.toMorphology(),
                coreText = coreText,
                dedupeKey = dedupeKey,
                accentInsensitiveKey = accentInsensitiveKey,
                trailingParenNote = trailingParenNote,
                slashVariantKeys = slashVariantKeys,
                isSlashDualForm = isSlashDualForm,
                hasEllipsis = hasEllipsis,
                hasExclamation = hasExclamation,
                hasQuestion = hasQuestion
            )
    }

    private fun SpanishMorphology.SpanishHeadwordAnalysis.toLegacy(): SpanishHeadwordAnalysis =
        SpanishHeadwordAnalysis(
            originalText = originalText,
            articlePrefix = articlePrefix,
            isDefiniteArticle = isDefiniteArticle,
            gender = SpanishArticleGender.valueOf(gender.name),
            coreText = coreText,
            dedupeKey = dedupeKey,
            accentInsensitiveKey = accentInsensitiveKey,
            trailingParenNote = trailingParenNote,
            slashVariantKeys = slashVariantKeys,
            isSlashDualForm = isSlashDualForm,
            hasEllipsis = hasEllipsis,
            hasExclamation = hasExclamation,
            hasQuestion = hasQuestion
        )

    fun analyzeSpanishHeadword(rawText: String?): SpanishHeadwordAnalysis =
        SpanishMorphology.analyzeSpanishHeadword(rawText).toLegacy()

    fun spanishDedupeKey(text: String?): String =
        SpanishMorphology.spanishDedupeKey(text)

    fun levenshteinDistance(a: String, b: String): Int =
        SpanishMorphology.levenshteinDistance(a, b)

    fun areSpanishNearSpellingVariants(keyA: String, keyB: String): Boolean =
        SpanishMorphology.areSpanishNearSpellingVariants(keyA, keyB)

    fun hasPersianTranslationOverlap(transA: List<String>, transB: List<String>): Boolean =
        SpanishMorphology.hasPersianTranslationOverlap(transA, transB)

    fun isSpanishWordPluralOf(pluralToken: String, singularToken: String): Boolean =
        SpanishMorphology.isSpanishWordPluralOf(pluralToken, singularToken)

    fun isSpanishPhrasePluralOf(
        pluralAnalysis: SpanishHeadwordAnalysis,
        singularAnalysis: SpanishHeadwordAnalysis,
        pluralPersianTranslations: List<String> = emptyList()
    ): Boolean = SpanishMorphology.isSpanishPhrasePluralOf(
        pluralAnalysis = pluralAnalysis.toMorphology(),
        singularAnalysis = singularAnalysis.toMorphology(),
        pluralPersianTranslations = pluralPersianTranslations
    )

    fun spanishSingularCandidateKeys(analysis: SpanishHeadwordAnalysis): Set<String> =
        SpanishMorphology.spanishSingularCandidateKeys(analysis.toMorphology())

    fun toSingularSpanishArticle(articlePrefix: String?): String? =
        SpanishMorphology.toSingularSpanishArticle(articlePrefix)

    fun formatPluralFormNote(
        pluralSourceText: String,
        pluralTranslations: List<String> = emptyList()
    ): String = SpanishMorphology.formatPluralFormNote(pluralSourceText, pluralTranslations)

    fun mergeNotesWithPluralSupport(existingNote: String?, newNote: String?): String? =
        SpanishMorphology.mergeNotesWithPluralSupport(existingNote, newNote)

    fun isFalseSpanishGenderPair(wordA: String, wordB: String): Boolean =
        SpanishMorphology.isFalseSpanishGenderPair(wordA, wordB)

    fun isFalseSpanishPluralPair(wordA: String, wordB: String): Boolean =
        SpanishMorphology.isFalseSpanishPluralPair(wordA, wordB)

    fun isSpanishWordMasculineOfFeminine(mascToken: String, femToken: String): Boolean =
        SpanishMorphology.isSpanishWordMasculineOfFeminine(mascToken, femToken)

    fun isSpanishMasculineFemininePair(
        firstAnalysis: SpanishHeadwordAnalysis,
        secondAnalysis: SpanishHeadwordAnalysis,
        firstTranslations: List<String> = emptyList(),
        secondTranslations: List<String> = emptyList()
    ): Boolean = SpanishMorphology.isSpanishMasculineFemininePair(
        firstAnalysis = firstAnalysis.toMorphology(),
        secondAnalysis = secondAnalysis.toMorphology(),
        firstTranslations = firstTranslations,
        secondTranslations = secondTranslations
    )

    fun spanishGenderPartnerCandidateKeys(analysis: SpanishHeadwordAnalysis): Set<String> =
        SpanishMorphology.spanishGenderPartnerCandidateKeys(analysis.toMorphology())

    fun expandAbbreviatedGenderSlash(text: String): String =
        SpanishMorphology.expandAbbreviatedGenderSlash(text)

    fun formatMasculineFeminineSlashHeadword(firstText: String, secondText: String): String =
        SpanishMorphology.formatMasculineFeminineSlashHeadword(firstText, secondText)

    fun selectPreferredSpanishHeadword(candidates: List<String>): String =
        SpanishMorphology.selectPreferredSpanishHeadword(candidates)
}
