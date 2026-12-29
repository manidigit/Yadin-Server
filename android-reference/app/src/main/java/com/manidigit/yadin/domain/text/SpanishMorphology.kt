package com.manidigit.yadin.domain.text

import java.text.Normalizer
import java.util.Locale

/**
 * Spanish morphology, headword analysis, plural/gender pairing, and preferred
 * headword selection extracted from TextUtilities.kt for 1-to-1 structural parity
 * with web/js/domain/spanishMorphology.js.
 */
object SpanishMorphology {

    private val WHITESPACE_REGEX = Regex("\\s+")
    private val DIACRITICS_REGEX = Regex("\\p{InCombiningDiacriticalMarks}+")
    private val PERSIAN_WORD_TOKEN_SPLIT_REGEX = Regex("""[\u200F\u200E\s\-_،,.;؛:!؟?()\[\]«»"'/\\]+""")
    private val PARENTHETICAL_BLOCK_REGEX = Regex("""\([^)]*\)""")

    enum class SpanishArticleGender {
        NONE,
        MASCULINE,
        FEMININE,
        BOTH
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
    )

    private val SURROUNDING_SPANISH_PUNCT_REGEX = Regex("""^[¿¡"'\s«»]+|[?!."'\s«»…]+$""")
    private val INLINE_PUNCT_FOR_KEY_REGEX = Regex("""[¿?¡!.,;:()"'«»…]+""")
    private val TRAILING_PAREN_EXTRACT_REGEX = Regex("""^(.*?)\s*[\(\[（]([^\)\]）]+)[\)\]）]\s*$""")
    private val DUAL_ARTICLE_PREFIX_REGEX = Regex(
        """^(el\s*/\s*la|la\s*/\s*el|los\s*/\s*las|las\s*/\s*los|un\s*/\s*una|una\s*/\s*un)\s+(.+)$""",
        RegexOption.IGNORE_CASE
    )
    private val MASC_DEF_PREFIX_REGEX = Regex("""^(el|los)\s+(.+)$""", RegexOption.IGNORE_CASE)
    private val FEM_DEF_PREFIX_REGEX = Regex("""^(la|las)\s+(.+)$""", RegexOption.IGNORE_CASE)
    private val MASC_INDEF_PREFIX_REGEX = Regex("""^(un|unos)\s+(.+)$""", RegexOption.IGNORE_CASE)
    private val FEM_INDEF_PREFIX_REGEX = Regex("""^(una|unas)\s+(.+)$""", RegexOption.IGNORE_CASE)

    private val NON_NOUN_FOLLOWERS = setOf(
        "que", "qué", "cual", "cuál", "cuales", "cuáles", "de", "del", "mismo", "misma", "otro", "otra"
    )
    private val INDEFINITE_FIXED_FOLLOWERS = setOf(
        "poco", "poquito", "vez", "día", "dia", "rato", "momento", "par", "millón", "millon", "ciento", "tanto", "todo", "nada",
        "gusto", "placer"
    )
    private val SPANISH_ACCENT_CHARS = setOf('á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ', 'Á', 'É', 'Í', 'Ó', 'Ú', 'Ü', 'Ñ')

    private fun extractArticleAndCore(workingText: String): Triple<String?, SpanishArticleGender, Pair<Boolean, String>> {
        fun canStripArticle(remainder: String, isIndefinite: Boolean): Boolean {
            val words = remainder.split(WHITESPACE_REGEX).filter { it.isNotBlank() }
            if (words.isEmpty() || words.size > 4) return false
            val firstFollower = words.first().lowercase(Locale.ROOT).trim('.', ',', '?', '!', '¿', '¡')
            if (firstFollower in NON_NOUN_FOLLOWERS) return false
            if (isIndefinite && firstFollower in INDEFINITE_FIXED_FOLLOWERS) return false
            return true
        }

        val dualMatch = DUAL_ARTICLE_PREFIX_REGEX.find(workingText)
        val mascDefMatch = if (dualMatch == null) MASC_DEF_PREFIX_REGEX.find(workingText) else null
        val femDefMatch = if (dualMatch == null && mascDefMatch == null) FEM_DEF_PREFIX_REGEX.find(workingText) else null
        val mascIndefMatch = if (dualMatch == null && mascDefMatch == null && femDefMatch == null) MASC_INDEF_PREFIX_REGEX.find(workingText) else null
        val femIndefMatch = if (dualMatch == null && mascDefMatch == null && femDefMatch == null && mascIndefMatch == null) FEM_INDEF_PREFIX_REGEX.find(workingText) else null

        return when {
            dualMatch != null && canStripArticle(dualMatch.groupValues[2], dualMatch.groupValues[1].startsWith("un", ignoreCase = true)) -> {
                val rawArt = dualMatch.groupValues[1].lowercase(Locale.ROOT).replace(" ", "")
                val prefix = when {
                    rawArt.startsWith("los") || rawArt.startsWith("las") -> "Los/Las"
                    rawArt.startsWith("un") -> "Un/Una"
                    else -> "El/La"
                }
                Triple(prefix, SpanishArticleGender.BOTH, Pair(!rawArt.startsWith("un"), dualMatch.groupValues[2].trim()))
            }
            mascDefMatch != null && canStripArticle(mascDefMatch.groupValues[2], isIndefinite = false) -> {
                val prefix = mascDefMatch.groupValues[1].lowercase(Locale.ROOT).replaceFirstChar { it.titlecase(Locale.ROOT) }
                Triple(prefix, SpanishArticleGender.MASCULINE, Pair(true, mascDefMatch.groupValues[2].trim()))
            }
            femDefMatch != null && canStripArticle(femDefMatch.groupValues[2], isIndefinite = false) -> {
                val prefix = femDefMatch.groupValues[1].lowercase(Locale.ROOT).replaceFirstChar { it.titlecase(Locale.ROOT) }
                Triple(prefix, SpanishArticleGender.FEMININE, Pair(true, femDefMatch.groupValues[2].trim()))
            }
            mascIndefMatch != null && canStripArticle(mascIndefMatch.groupValues[2], isIndefinite = true) -> {
                val prefix = mascIndefMatch.groupValues[1].lowercase(Locale.ROOT).replaceFirstChar { it.titlecase(Locale.ROOT) }
                Triple(prefix, SpanishArticleGender.MASCULINE, Pair(false, mascIndefMatch.groupValues[2].trim()))
            }
            femIndefMatch != null && canStripArticle(femIndefMatch.groupValues[2], isIndefinite = true) -> {
                val prefix = femIndefMatch.groupValues[1].lowercase(Locale.ROOT).replaceFirstChar { it.titlecase(Locale.ROOT) }
                Triple(prefix, SpanishArticleGender.FEMININE, Pair(false, femIndefMatch.groupValues[2].trim()))
            }
            else -> Triple(null, SpanishArticleGender.NONE, Pair(false, workingText))
        }
    }

    /**
     * Analyzes a Spanish headword without altering its stored text:
     * - Identifies leading grammatical articles (El, La, Los, Las, El/La, Un, Una) or trailing parenthetical articles
     * - Identifies slash-separated dual forms (e.g., "Claro / clara", "el sobrino / la sobrina", "el paciente / la paciente")
     * - Extracts core Spanish word/phrase for duplicate detection (ignoring articles, punctuation, and trailing parentheticals)
     * - Computes both accent-preserving `dedupeKey` and `accentInsensitiveKey`
     */
    fun analyzeSpanishHeadword(rawText: String?): SpanishHeadwordAnalysis {
        val cleaned = TextUtilities.cleanText(rawText)
        if (cleaned.isEmpty()) {
            return SpanishHeadwordAnalysis(
                originalText = "",
                articlePrefix = null,
                isDefiniteArticle = false,
                gender = SpanishArticleGender.NONE,
                coreText = "",
                dedupeKey = "",
                accentInsensitiveKey = "",
                trailingParenNote = null
            )
        }

        val hasEllipsis = cleaned.contains("...") || cleaned.contains("…")
        val hasExclamation = cleaned.startsWith("¡") || cleaned.endsWith("!")
        val hasQuestion = cleaned.startsWith("¿") || cleaned.endsWith("?")

        val punctStripped = SURROUNDING_SPANISH_PUNCT_REGEX.replace(cleaned, "").trim()
            .ifEmpty { cleaned }

        var workingText = punctStripped
        var trailingParenNote: String? = null
        var parenArticlePrefix: String? = null
        var parenArticleGender = SpanishArticleGender.NONE
        var parenArticleDefinite = false

        val parenMatch = TRAILING_PAREN_EXTRACT_REGEX.find(workingText)
        if (parenMatch != null) {
            val beforeParen = parenMatch.groupValues[1].trim()
            val insideParen = parenMatch.groupValues[2].trim()
            if (beforeParen.isNotBlank() && insideParen.isNotBlank()) {
                val insideLower = insideParen.lowercase(Locale.ROOT)
                when {
                    insideLower == "el" || insideLower == "los" -> {
                        workingText = beforeParen
                        parenArticlePrefix = insideLower.replaceFirstChar { it.titlecase(Locale.ROOT) }
                        parenArticleGender = SpanishArticleGender.MASCULINE
                        parenArticleDefinite = true
                    }
                    insideLower == "la" || insideLower == "las" -> {
                        workingText = beforeParen
                        parenArticlePrefix = insideLower.replaceFirstChar { it.titlecase(Locale.ROOT) }
                        parenArticleGender = SpanishArticleGender.FEMININE
                        parenArticleDefinite = true
                    }
                    insideLower == "el/la" || insideLower == "el / la" || insideLower == "la/el" -> {
                        workingText = beforeParen
                        parenArticlePrefix = "El/La"
                        parenArticleGender = SpanishArticleGender.BOTH
                        parenArticleDefinite = true
                    }
                    else -> {
                        workingText = beforeParen
                        trailingParenNote = insideParen
                    }
                }
            }
        }

        var articlePrefix: String? = parenArticlePrefix
        var gender: SpanishArticleGender = parenArticleGender
        var isDefinite = parenArticleDefinite
        var coreText = workingText
        var slashVariantKeys = emptyList<String>()
        var isSlashDualForm = false

        val extracted = extractArticleAndCore(workingText)
        if (extracted.first != null) {
            articlePrefix = extracted.first
            gender = extracted.second
            isDefinite = extracted.third.first
            coreText = extracted.third.second
        }

        // Check for slash-separated dual forms such as "Claro / clara", "el sobrino / la sobrina", "doscientos/as", "magnífico/a"
        if (workingText.contains('/')) {
            val slashParts = workingText.split('/')
                .map { SURROUNDING_SPANISH_PUNCT_REGEX.replace(it.trim(), "").trim() }
                .filter { it.isNotBlank() }
            if (slashParts.size == 2) {
                val firstPart = slashParts[0]
                val secondPartRaw = slashParts[1]
                val expandedSecondPart = when {
                    secondPartRaw.equals("a", ignoreCase = true) && firstPart.endsWith("o", ignoreCase = true) ->
                        firstPart.dropLast(1) + "a"
                    secondPartRaw.equals("as", ignoreCase = true) && firstPart.endsWith("os", ignoreCase = true) ->
                        firstPart.dropLast(2) + "as"
                    secondPartRaw.equals("o", ignoreCase = true) && firstPart.endsWith("a", ignoreCase = true) ->
                        firstPart.dropLast(1) + "o"
                    secondPartRaw.equals("os", ignoreCase = true) && firstPart.endsWith("as", ignoreCase = true) ->
                        firstPart.dropLast(2) + "os"
                    else -> secondPartRaw
                }
                val partAnalyses = listOf(firstPart, expandedSecondPart).map { extractArticleAndCore(it) }
                val variantCores = partAnalyses.map { it.third.second }
                val variantKeys = variantCores.map { c ->
                    val raw = INLINE_PUNCT_FOR_KEY_REGEX.replace(c.lowercase(Locale.ROOT), " ")
                    WHITESPACE_REGEX.replace(raw, " ").trim()
                }.filter { it.isNotBlank() }.distinct()

                if (variantKeys.size == 1 && partAnalyses.any { it.first != null }) {
                    // Same core noun with both masculine and feminine articles: e.g. "el paciente / la paciente"
                    coreText = variantCores.first()
                    articlePrefix = "El/La"
                    gender = SpanishArticleGender.BOTH
                    isDefinite = true
                    isSlashDualForm = true
                    slashVariantKeys = variantKeys
                } else if (variantKeys.size == 2) {
                    val isAbbrevExpanded = secondPartRaw.lowercase(Locale.ROOT) in setOf("a", "as", "o", "os")
                    val bothHaveArticles = partAnalyses.all { it.first != null }
                    val bothSingleWord = variantKeys.all { " " !in it }
                    if (isAbbrevExpanded || bothHaveArticles || bothSingleWord) {
                        isSlashDualForm = true
                        slashVariantKeys = variantKeys
                        if (bothHaveArticles) {
                            gender = SpanishArticleGender.BOTH
                            isDefinite = partAnalyses.any { it.third.first }
                        }
                    }
                }
            }
        }

        val rawDedupe = INLINE_PUNCT_FOR_KEY_REGEX.replace(coreText.lowercase(Locale.ROOT), " ")
        val dedupeKey = WHITESPACE_REGEX.replace(rawDedupe, " ").trim()
            .ifEmpty { TextUtilities.toCanonicalKey(cleaned) }

        val nfd = Normalizer.normalize(dedupeKey, Normalizer.Form.NFD)
        val accentInsensitiveKey = WHITESPACE_REGEX.replace(DIACRITICS_REGEX.replace(nfd, ""), " ").trim()

        return SpanishHeadwordAnalysis(
            originalText = cleaned,
            articlePrefix = articlePrefix,
            isDefiniteArticle = isDefinite,
            gender = gender,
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

    /**
     * Produces the Spanish duplicate comparison key (ignoring leading articles El/La/Los/Las/Un/Una,
     * surrounding punctuation, and trailing parenthetical notes without altering the actual word text).
     */
    fun spanishDedupeKey(text: String?): String = analyzeSpanishHeadword(text).dedupeKey

    /**
     * Computes Levenshtein edit distance between two strings.
     */
    fun levenshteinDistance(a: String, b: String): Int {
        if (a == b) return 0
        if (a.isEmpty()) return b.length
        if (b.isEmpty()) return a.length
        val prev = IntArray(b.length + 1) { it }
        val curr = IntArray(b.length + 1)
        for (i in a.indices) {
            curr[0] = i + 1
            for (j in b.indices) {
                val cost = if (a[i] == b[j]) 0 else 1
                curr[j + 1] = minOf(
                    curr[j] + 1,
                    prev[j + 1] + 1,
                    prev[j] + cost
                )
            }
            System.arraycopy(curr, 0, prev, 0, prev.size)
        }
        return prev[b.length]
    }

    private val SPANISH_DISTINCT_NEAR_SPELLING_PAIRS = setOf(
        "factura" to "factor",
        "material" to "materia",
        "luz de freno" to "luz de frenado",
        "disculpa" to "disculpe",
        "senal" to "sena",
        "alli" to "alla",
        "bueno" to "buen",
        "diferencial" to "diferencia",
        "empuje" to "empujon",
        "imperio" to "imperial",
        "portal" to "portada",
        "egoista" to "egoismo",
        "cabello" to "cabellera",
        "isla" to "isleta",
        "pasaje" to "paso",
        "anda" to "andale",
        "suponemos" to "supongo",
        "perdon" to "perdone",
        "cruce" to "crucero",
        "compania" to "companero",
        "cuanto" to "cuan",
        "comision" to "comite",
        "bolso" to "bolsa",
        "parada" to "paradero",
        "excepcion" to "excepto",
        "que malo" to "que mal",
        "distinta" to "distintivo",
        "escalera" to "escalon",
        "inocente" to "inocencia",
        "nave" to "navio",
        "montana" to "monte",
        "carro" to "carreta",
        "coro" to "coral",
        "celestial" to "celeste",
        "prado" to "pradera"
    )

    /**
     * Checks whether two Spanish normalized keys (already stripped of articles/accents) are near-spelling
     * variants (e.g., singular/plural "claro" vs "claros", masculine/feminine "tranquilo" vs "tranquila",
     * or 1-2 character typos/conjugation differences like "tienes" vs "tienen").
     */
    fun areSpanishNearSpellingVariants(keyA: String, keyB: String): Boolean {
        val a = keyA.trim().lowercase(Locale.ROOT)
        val b = keyB.trim().lowercase(Locale.ROOT)
        if (a.isEmpty() || b.isEmpty() || a == b) return false
        if (a.length < 4 || b.length < 4) return false
        if (kotlin.math.abs(a.length - b.length) > 2) return false
        if (isFalseSpanishGenderPair(a, b) || isFalseSpanishPluralPair(a, b)) return false
        if ((a to b) in SPANISH_DISTINCT_NEAR_SPELLING_PAIRS || (b to a) in SPANISH_DISTINCT_NEAR_SPELLING_PAIRS) return false
        if (a == "${b}se" || b == "${a}se") return false

        val wordsA = a.split(WHITESPACE_REGEX)
        val wordsB = b.split(WHITESPACE_REGEX)
        if (wordsA.size != wordsB.size) return false

        // Must share the same starting character (avoids unrelated short rhymes like "casa" vs "masa" or "pato" vs "gato")
        if (a.first() != b.first()) return false

        val minLen = minOf(a.length, b.length)
        val commonPrefix = a.commonPrefixWith(b).length
        val minPrefix = if (minLen <= 5) minLen - 1 else minLen - 2
        if (commonPrefix < minPrefix) return false

        val dist = levenshteinDistance(a, b)
        val maxAllowed = if (minLen <= 5) 1 else 2
        return dist in 1..maxAllowed
    }

    private val PERSIAN_STOPWORDS = setOf(
        "در", "به", "از", "با", "تا", "را", "که", "این", "آن", "ان", "یک", "هم", "بر",
        "بی", "هر", "یا", "اما", "اگر", "برای", "چون", "است", "بود", "شد", "شود", "کند",
        "کنم", "کنی", "کنند", "دارد", "دارم", "داری", "خود", "من", "تو", "او", "ما", "شما", "آنها", "انها"
    )

    /**
     * Checks whether two lists of Persian translations share at least one normalized meaning or core token.
     */
    fun hasPersianTranslationOverlap(transA: List<String>, transB: List<String>): Boolean {
        val atomicA = TextUtilities.splitTranslations(transA.joinToString("، "))
        val atomicB = TextUtilities.splitTranslations(transB.joinToString("، "))
        if (atomicA.isEmpty() || atomicB.isEmpty()) return false

        val keysA = atomicA.map { TextUtilities.persianDedupeKey(PARENTHETICAL_BLOCK_REGEX.replace(it, "")) }.filter { it.isNotEmpty() }.toSet()
        val keysB = atomicB.map { TextUtilities.persianDedupeKey(PARENTHETICAL_BLOCK_REGEX.replace(it, "")) }.filter { it.isNotEmpty() }.toSet()

        if (keysA.intersect(keysB).isNotEmpty()) return true

        val derivationalSuffixes = listOf("دان", "ستان", "گر", "بان", "چی", "کار", "مند", "ور")
        for (a in keysA) {
            if (a.length < 4) continue
            for (b in keysB) {
                if (b.length < 4) continue
                val (shorter, longer) = if (a.length <= b.length) a to b else b to a
                if (longer.length >= 6 && longer.startsWith(shorter)) {
                    val remainder = longer.removePrefix(shorter)
                    if (remainder == "ی" || remainder in derivationalSuffixes) continue
                    if (remainder in listOf("ها", "های", "ات", "ان")) return true
                }
            }
        }

        // Token-level overlap preserving ZWNJ compounds and concise single-vs-two-token meanings
        val tokensA = atomicA
            .flatMap { PARENTHETICAL_BLOCK_REGEX.replace(it, "").split(PERSIAN_WORD_TOKEN_SPLIT_REGEX) }
            .map { TextUtilities.persianDedupeKey(it) }
            .filter { it.length >= 3 && it !in PERSIAN_STOPWORDS }
            .toSet()
        val tokensB = atomicB
            .flatMap { PARENTHETICAL_BLOCK_REGEX.replace(it, "").split(PERSIAN_WORD_TOKEN_SPLIT_REGEX) }
            .map { TextUtilities.persianDedupeKey(it) }
            .filter { it.length >= 3 && it !in PERSIAN_STOPWORDS }
            .toSet()

        if (tokensA.isNotEmpty() && tokensB.isNotEmpty()) {
            val sharedCount = tokensA.intersect(tokensB).size
            val minTokens = minOf(tokensA.size, tokensB.size)
            val maxTokens = maxOf(tokensA.size, tokensB.size)
            if ((tokensA.size >= 2 && tokensB.size >= 2 && (sharedCount >= 2 || sharedCount.toDouble() / minTokens >= 0.5)) ||
                (sharedCount >= 1 && maxTokens <= 2)
            ) {
                return true
            }
        }
        return false
    }

    private val SPANISH_SUBJECT_PRONOUNS = setOf(
        "yo", "tu", "el", "ella", "usted",
        "nosotros", "nosotras", "vosotros", "vosotras",
        "ellos", "ellas", "ustedes"
    )

    private fun stripSpanishAccents(text: String): String =
        DIACRITICS_REGEX.replace(Normalizer.normalize(text, Normalizer.Form.NFD), "")

    private val SPANISH_FALSE_PLURAL_PAIRS = setOf(
        "ante" to "antes",
        "gracia" to "gracias",
        "bien" to "bienes",
        "afuera" to "afueras",
        "coma" to "comas",
        "manual" to "manuales",
        "amarillo" to "amarillas",
        "amarilla" to "amarillas",
        "matematica" to "matematicas",
        "matematico" to "matematicas"
    )

    fun isFalseSpanishPluralPair(wordA: String, wordB: String): Boolean {
        val a = stripSpanishAccents(wordA.trim().lowercase(Locale.ROOT))
        val b = stripSpanishAccents(wordB.trim().lowercase(Locale.ROOT))
        return (a to b) in SPANISH_FALSE_PLURAL_PAIRS || (b to a) in SPANISH_FALSE_PLURAL_PAIRS
    }

    /**
     * Checks whether [pluralToken] is the regular Spanish plural form of [singularToken]
     * (after accent-stripping and lowercase normalization).
     * Covers:
     * - Words ending in 'z' -> '-ces' (e.g., luz -> luces, vez -> veces, voz -> voces)
     * - Words ending in a vowel (a, e, i, o, u) -> '-s' (e.g., testigo -> testigos, silla -> sillas)
     * - Words ending in a consonant (r, l, n, d, j, s, x, y) -> '-es' (e.g., señal -> señales, consumidor -> consumidores)
     */
    fun isSpanishWordPluralOf(pluralToken: String, singularToken: String): Boolean {
        val p = stripSpanishAccents(pluralToken.trim().lowercase(Locale.ROOT))
        val s = stripSpanishAccents(singularToken.trim().lowercase(Locale.ROOT))
        if (s.length < 3 || p.length < 4 || p == s) return false
        if ((s to p) in SPANISH_FALSE_PLURAL_PAIRS) return false
        return when {
            s.endsWith("z") -> p == s.dropLast(1) + "ces"
            s.last() in "aeiou" -> p == s + "s"
            s.last() in "rlndjsxy" -> p == s + "es"
            else -> false
        }
    }

    /**
     * Checks whether [pluralAnalysis] is the plural noun or noun-phrase form of [singularAnalysis].
     * Safely excludes sentences, questions, exclamations, slash-dual forms, pronoun-prefixed verb conjugations,
     * and 2nd-person singular ('tú') verb forms whose Persian translations include 'تو'.
     */
    fun isSpanishPhrasePluralOf(
        pluralAnalysis: SpanishHeadwordAnalysis,
        singularAnalysis: SpanishHeadwordAnalysis,
        pluralPersianTranslations: List<String> = emptyList()
    ): Boolean {
        if (pluralAnalysis.hasExclamation || pluralAnalysis.hasQuestion || pluralAnalysis.hasEllipsis) return false
        if (singularAnalysis.hasExclamation || singularAnalysis.hasQuestion || singularAnalysis.hasEllipsis) return false
        if (pluralAnalysis.isSlashDualForm) return false
        if (pluralAnalysis.coreText.any { it in ".?!¿¡" } || singularAnalysis.coreText.any { it in ".?!¿¡" }) return false

        val pWords = pluralAnalysis.accentInsensitiveKey.split(WHITESPACE_REGEX).filter { it.isNotBlank() }
        if (pWords.size !in 1..5 || pWords.first() in SPANISH_SUBJECT_PRONOUNS) return false

        if (pWords.size == 1 && pluralPersianTranslations.isNotEmpty()) {
            val hasSecondPersonPronoun = pluralPersianTranslations.any { tr ->
                val cleanedTr = TextUtilities.cleanText(tr)
                cleanedTr.startsWith("تو ") || cleanedTr.contains(" تو ")
            }
            if (hasSecondPersonPronoun) return false
        }

        if (singularAnalysis.isSlashDualForm) {
            if (pWords.size != 1) return false
            return singularAnalysis.slashVariantKeys.any { variantKey ->
                val vClean = stripSpanishAccents(variantKey.trim())
                " " !in vClean && isSpanishWordPluralOf(pWords[0], vClean)
            }
        }

        val sWords = singularAnalysis.accentInsensitiveKey.split(WHITESPACE_REGEX).filter { it.isNotBlank() }
        if (pWords.size != sWords.size || sWords.first() in SPANISH_SUBJECT_PRONOUNS) return false

        if (!isSpanishWordPluralOf(pWords[0], sWords[0])) return false
        for (i in 1 until pWords.size) {
            val pw = pWords[i]
            val sw = sWords[i]
            if (pw != sw && !isSpanishWordPluralOf(pw, sw)) return false
        }
        return true
    }

    private fun singularCandidatesForWord(word: String): List<String> {
        val w = stripSpanishAccents(word.trim().lowercase(Locale.ROOT))
        if (w.length < 4) return emptyList()
        val result = mutableListOf<String>()
        if (w.length >= 5 && w.endsWith("ces")) {
            result.add(w.dropLast(3) + "z")
        }
        if (w.length >= 5 && w.endsWith("es") && w[w.length - 3] in "rlndjsxy") {
            result.add(w.dropLast(2))
        }
        if (w.length >= 4 && w.endsWith("s") && w[w.length - 2] in "aeiou") {
            result.add(w.dropLast(1))
        }
        return result.distinct()
    }

    /**
     * Generates candidate singular [SpanishHeadwordAnalysis.accentInsensitiveKey] values for a potentially
     * plural Spanish word or noun phrase so singular/plural pairs can be matched in O(1) bucket lookups.
     */
    fun spanishSingularCandidateKeys(analysis: SpanishHeadwordAnalysis): Set<String> {
        if (analysis.hasExclamation || analysis.hasQuestion || analysis.hasEllipsis || analysis.isSlashDualForm) {
            return emptySet()
        }
        if (analysis.coreText.any { it in ".?!¿¡" }) return emptySet()
        val words = analysis.accentInsensitiveKey.split(WHITESPACE_REGEX).filter { it.isNotBlank() }
        if (words.size !in 1..5 || words.first() in SPANISH_SUBJECT_PRONOUNS) return emptySet()

        val firstSingulars = singularCandidatesForWord(words[0])
        if (firstSingulars.isEmpty()) return emptySet()
        if (words.size == 1) return firstSingulars.toSet()

        var partialPhrases = firstSingulars
        for (i in 1 until words.size) {
            val w = words[i]
            val options = (listOf(w) + singularCandidatesForWord(w)).distinct()
            val nextPhrases = mutableListOf<String>()
            for (prefix in partialPhrases) {
                for (opt in options) {
                    nextPhrases.add("$prefix $opt")
                }
            }
            partialPhrases = nextPhrases
        }
        return partialPhrases.toSet()
    }

    /**
     * Converts a plural Spanish article prefix ("Los", "Las", "Los/Las", "Unos", "Unas")
     * to its corresponding singular article prefix ("El", "La", "El/La", "Un", "Una").
     */
    fun toSingularSpanishArticle(articlePrefix: String?): String? = when (articlePrefix) {
        "Los" -> "El"
        "Las" -> "La"
        "Los/Las" -> "El/La"
        "Unos" -> "Un"
        "Unas" -> "Una"
        else -> articlePrefix
    }

    /**
     * Formats a plural Spanish form (and its Persian translations, if any) into a structured note line
     * to attach to the singular concept.
     */
    fun formatPluralFormNote(
        pluralSourceText: String,
        pluralTranslations: List<String> = emptyList()
    ): String {
        val cleanPlural = TextUtilities.cleanText(pluralSourceText)
        val cleanTrans = pluralTranslations.map { TextUtilities.cleanText(it) }.filter { it.isNotBlank() }.distinct()
        return if (cleanTrans.isNotEmpty()) {
            "فرم جمع: $cleanPlural (${cleanTrans.joinToString("، ")})"
        } else {
            "فرم جمع: $cleanPlural"
        }
    }

    /**
     * Appends [newNote] to [existingNote] without duplicating lines or repeating the same plural form note.
     */
    fun mergeNotesWithPluralSupport(existingNote: String?, newNote: String?): String? {
        val lines = mutableListOf<String>()
        existingNote?.split("\n")?.map { it.trim() }?.filter { it.isNotBlank() }?.let { lines.addAll(it) }
        newNote?.split("\n")?.map { it.trim() }?.filter { it.isNotBlank() }?.forEach { candidate ->
            val pluralMatch = Regex("""^(?:فرم جمع|Plural form):\s*([^(（\n]+)""", RegexOption.IGNORE_CASE).find(candidate)
            if (pluralMatch != null) {
                val pluralHead = TextUtilities.cleanText(pluralMatch.groupValues[1]).lowercase(Locale.ROOT)
                val alreadyHasThisPlural = lines.any { line ->
                    val m = Regex("""^(?:فرم جمع|Plural form):\s*([^(（\n]+)""", RegexOption.IGNORE_CASE).find(line)
                    m != null && TextUtilities.cleanText(m.groupValues[1]).lowercase(Locale.ROOT) == pluralHead
                }
                if (!alreadyHasThisPlural) {
                    lines.add(candidate)
                }
            } else if (lines.none { it.equals(candidate, ignoreCase = true) }) {
                lines.add(candidate)
            }
        }
        return lines.joinToString("\n").ifBlank { null }
    }

    private val SPANISH_FALSE_GENDER_PAIRS = setOf(
        "libro" to "libra",
        "plazo" to "plaza",
        "puerto" to "puerta",
        "punto" to "punta",
        "modo" to "moda",
        "caso" to "casa",
        "piso" to "pisa",
        "peso" to "pesa",
        "paso" to "pasa",
        "velo" to "vela",
        "suelo" to "suela",
        "ramo" to "rama",
        "bolso" to "bolsa",
        "banco" to "banca",
        "barco" to "barca",
        "cesto" to "cesta",
        "cuadro" to "cuadra",
        "charco" to "charca",
        "fruto" to "fruta",
        "gorro" to "gorra",
        "huerto" to "huerta",
        "jarro" to "jarra",
        "leno" to "lena",
        "manzano" to "manzana",
        "naranjo" to "naranja",
        "cerezo" to "cereza",
        "almendro" to "almendra",
        "olivo" to "oliva",
        "caballo" to "caballa",
        "foco" to "foca",
        "pato" to "pata",
        "rato" to "rata",
        "resto" to "resta",
        "cargo" to "carga",
        "pago" to "paga",
        "politico" to "politica",
        "fisico" to "fisica",
        "quimico" to "quimica",
        "musico" to "musica",
        "tecnico" to "tecnica",
        "critico" to "critica",
        "practico" to "practica",
        "logico" to "logica",
        "etico" to "etica",
        "estetico" to "estetica",
        "informatico" to "informatica",
        "matematico" to "matematica",
        "estadistico" to "estadistica",
        "mecanico" to "mecanica",
        "botanico" to "botanica",
        "gramatico" to "gramatica",
        "derecho" to "derecha",
        "izquierdo" to "izquierda",
        "puesto" to "puesta",
        "presupuesto" to "presupuesta",
        "impuesto" to "impuesta",
        "cuento" to "cuenta",
        "vuelto" to "vuelta",
        "partido" to "partida",
        "herido" to "herida",
        "perdono" to "perdona",
        "recuerdo" to "recuerda",
        "estudio" to "estudia",
        "pino" to "pina",
        "bando" to "banda",
        "dicho" to "dicha",
        "pasado" to "pasada",
        "busco" to "busca",
        "odio" to "odia",
        "uso" to "usa",
        "trato" to "trata",
        "tomo" to "toma",
        "desmayo" to "desmaya",
        "descuido" to "descuida",
        "helado" to "helada",
        "acero" to "acera",
        "trono" to "trona",
        "llanto" to "llanta",
        "tormento" to "tormenta",
        "manto" to "manta",
        "pasto" to "pasta",
        "conducto" to "conducta",
        "calzado" to "calzada",
        "tramo" to "trama",
        "rodillo" to "rodilla",
        "mango" to "manga",
        "haciendo" to "hacienda",
        "lanzo" to "lanza",
        "plato" to "plata",
        "correo" to "correa",
        "capo" to "capa",
        "riendo" to "rienda",
        "rayo" to "raya",
        "oro" to "ora",
        "flor" to "flora",
        "palo" to "pala",
        "reino" to "reina",
        "arco" to "arca",
        "marco" to "marca",
        "bolo" to "bola",
        "bombo" to "bomba",
        "seno" to "sena",
        "cubo" to "cuba",
        "barro" to "barra",
        "indio" to "india",
        "judio" to "judia",
        "moro" to "mora",
        "cuerdo" to "cuerda",
        "parejo" to "pareja",
        "visto" to "vista",
        "carretero" to "carretera",
        "parado" to "parada",
        "entrado" to "entrada",
        "llegado" to "llegada",
        "despedido" to "despedida",
        "llamado" to "llamada",
        "retirado" to "retirada",
        "bajo" to "baja",
        "junto" to "junta",
        "caro" to "cara",
        "comodo" to "comoda",
        "minimo" to "minima",
        "recto" to "recta",
        "muneco" to "muneca",
        "chino" to "china",
        "negativo" to "negativa",
        "castano" to "castana",
        "mediano" to "mediana",
        "fiero" to "fiera",
        "perdon" to "perdona"
    )

    fun isFalseSpanishGenderPair(wordA: String, wordB: String): Boolean {
        val a = stripSpanishAccents(wordA.trim().lowercase(Locale.ROOT))
        val b = stripSpanishAccents(wordB.trim().lowercase(Locale.ROOT))
        return (a to b) in SPANISH_FALSE_GENDER_PAIRS || (b to a) in SPANISH_FALSE_GENDER_PAIRS
    }

    private val PERSIAN_GENDER_REPLACEMENTS = listOf(
        "پدربزرگ" to "مادربزرگ",
        "ناپدری" to "نامادری",
        "پدرزن" to "مادرزن",
        "پدرشوهر" to "مادرشوهر",
        "برادرزن" to "خواهرزن",
        "برادرشوهر" to "خواهرشوهر",
        "پسرعمو" to "دخترعمو",
        "پسرعمه" to "دخترعمه",
        "پسردایی" to "دختردایی",
        "پسرخاله" to "دخترخاله",
        "دوست‌پسر" to "دوست‌دختر",
        "دوست پسر" to "دوست دختر",
        "پسر" to "دختر",
        "مرد" to "زن",
        "برادر" to "خواهر",
        "عمو" to "عمه",
        "دایی" to "خاله",
        "پدر" to "مادر",
        "شوهر" to "همسر",
        "داماد" to "عروس",
        "مذکر" to "مؤنث",
        "مونث" to "مؤنث"
    )

    private val PERSIAN_GENDER_QUALIFIER_WORDS_REGEX =
        Regex("""(?:^|\s+)(?:خانم|آقا|مؤنث|مونث|مذکر)(?=\s+|$)""")

    private fun neutralizePersianGenderTerms(text: String): String {
        var normalized = TextUtilities.cleanText(text)
        val withoutQualifiers = PERSIAN_GENDER_QUALIFIER_WORDS_REGEX.replace(normalized, " ").trim()
        if (withoutQualifiers.isNotBlank()) {
            normalized = withoutQualifiers
        }
        for ((mascTerm, femTerm) in PERSIAN_GENDER_REPLACEMENTS) {
            normalized = normalized.replace(femTerm, mascTerm)
        }
        return normalized
    }

    private fun isLikelyConjugatedPersianVerbOrImperative(translations: List<String>): Boolean {
        if (translations.isEmpty()) return false
        val verbMarkers = listOf("می‌کند", "می کند", "می‌آورد", "می آورد", "می‌خواهم", "می خواهم", "ببخشید", "بیاور")
        return translations.any { tr ->
            val cleaned = TextUtilities.cleanText(tr)
            verbMarkers.any { marker -> cleaned.contains(marker) }
        }
    }

    /**
     * Checks whether [mascToken] and [femToken] are regular Spanish masculine and feminine word counterparts
     * (in that order: masculine first, feminine second), excluding false cognates/homographs.
     */
    fun isSpanishWordMasculineOfFeminine(mascToken: String, femToken: String): Boolean {
        val m = stripSpanishAccents(mascToken.trim().lowercase(Locale.ROOT))
        val f = stripSpanishAccents(femToken.trim().lowercase(Locale.ROOT))
        if (m.length < 3 || f.length < 3 || m == f) return false
        if (" " in m || " " in f || "/" in m || "/" in f) return false
        if ((m to f) in SPANISH_FALSE_GENDER_PAIRS) return false

        return when {
            m.endsWith("o") -> f == m.dropLast(1) + "a"
            m.endsWith("or") -> f == m + "a"
            m.length >= 4 && (m.endsWith("on") || m.endsWith("es") || m.endsWith("an") || m.endsWith("in")) -> f == m + "a"
            else -> false
        }
    }

    private fun isOrderedSpanishMascFemAnalysisPair(
        mascAnalysis: SpanishHeadwordAnalysis,
        femAnalysis: SpanishHeadwordAnalysis,
        mascTranslations: List<String> = emptyList(),
        femTranslations: List<String> = emptyList()
    ): Boolean {
        if (mascAnalysis.hasExclamation || mascAnalysis.hasQuestion || mascAnalysis.hasEllipsis) return false
        if (femAnalysis.hasExclamation || femAnalysis.hasQuestion || femAnalysis.hasEllipsis) return false
        if (mascAnalysis.isSlashDualForm || femAnalysis.isSlashDualForm) return false
        if (mascAnalysis.coreText.any { it in ".?!¿¡" } || femAnalysis.coreText.any { it in ".?!¿¡" }) return false

        if (mascAnalysis.gender == SpanishArticleGender.FEMININE) return false
        if (femAnalysis.gender == SpanishArticleGender.MASCULINE) return false

        val mWords = mascAnalysis.accentInsensitiveKey.split(WHITESPACE_REGEX).filter { it.isNotBlank() }
        val fWords = femAnalysis.accentInsensitiveKey.split(WHITESPACE_REGEX).filter { it.isNotBlank() }
        if (mWords.size != 1 || fWords.size != 1) return false
        if (!isSpanishWordMasculineOfFeminine(mWords[0], fWords[0])) return false

        if (mascTranslations.isNotEmpty() && femTranslations.isNotEmpty()) {
            val mascHasVerb = isLikelyConjugatedPersianVerbOrImperative(mascTranslations)
            val femHasVerb = isLikelyConjugatedPersianVerbOrImperative(femTranslations)
            if (mascHasVerb != femHasVerb) return false

            if (hasPersianTranslationOverlap(mascTranslations, femTranslations)) return true
            val neutralizedMasc = mascTranslations.map { neutralizePersianGenderTerms(it) }
            val neutralizedFem = femTranslations.map { neutralizePersianGenderTerms(it) }
            return hasPersianTranslationOverlap(neutralizedMasc, neutralizedFem)
        }
        return true
    }

    /**
     * Checks whether [firstAnalysis] and [secondAnalysis] (in either order) form a valid Spanish
     * masculine/feminine word pair that should be unified with a slash headword.
     */
    fun isSpanishMasculineFemininePair(
        firstAnalysis: SpanishHeadwordAnalysis,
        secondAnalysis: SpanishHeadwordAnalysis,
        firstTranslations: List<String> = emptyList(),
        secondTranslations: List<String> = emptyList()
    ): Boolean {
        return isOrderedSpanishMascFemAnalysisPair(firstAnalysis, secondAnalysis, firstTranslations, secondTranslations) ||
            isOrderedSpanishMascFemAnalysisPair(secondAnalysis, firstAnalysis, secondTranslations, firstTranslations)
    }

    /**
     * Generates candidate partner [SpanishHeadwordAnalysis.accentInsensitiveKey] values for a single-word
     * Spanish masculine or feminine headword so gender pairs can be matched in O(1) bucket lookups.
     */
    fun spanishGenderPartnerCandidateKeys(analysis: SpanishHeadwordAnalysis): Set<String> {
        if (analysis.hasExclamation || analysis.hasQuestion || analysis.hasEllipsis || analysis.isSlashDualForm) {
            return emptySet()
        }
        if (analysis.coreText.any { it in ".?!¿¡" }) return emptySet()
        val words = analysis.accentInsensitiveKey.split(WHITESPACE_REGEX).filter { it.isNotBlank() }
        if (words.size != 1) return emptySet()
        val w = words[0]
        if (w.length < 3 || w in SPANISH_SUBJECT_PRONOUNS) return emptySet()

        val result = mutableSetOf<String>()
        if (w.endsWith("o")) {
            val fem = w.dropLast(1) + "a"
            if ((w to fem) !in SPANISH_FALSE_GENDER_PAIRS) result.add(fem)
        }
        if (w.endsWith("or") || (w.length >= 4 && (w.endsWith("on") || w.endsWith("es") || w.endsWith("an") || w.endsWith("in")))) {
            val fem = w + "a"
            if ((w to fem) !in SPANISH_FALSE_GENDER_PAIRS) result.add(fem)
        }
        if (w.endsWith("a") && w.length >= 3) {
            val stem = w.dropLast(1)
            val mascO = stem + "o"
            if ((mascO to w) !in SPANISH_FALSE_GENDER_PAIRS) result.add(mascO)
            if (stem.endsWith("or") || (stem.length >= 4 && (stem.endsWith("on") || stem.endsWith("es") || stem.endsWith("an") || stem.endsWith("in")))) {
                if ((stem to w) !in SPANISH_FALSE_GENDER_PAIRS) result.add(stem)
            }
        }
        return result
    }

    /**
     * Expands abbreviated Spanish masculine/feminine slash forms to full spaced forms
     * (e.g., "robado/a" -> "robado / robada", "El/La conserje" -> "El conserje / la conserje").
     */
    fun expandAbbreviatedGenderSlash(text: String): String {
        val trimmed = text.trim()
        if (trimmed == "Internet (el / la internet)") return "Internet (el internet / la internet)"
        Regex("^([Ee]l)\\s*/\\s*([Ll]a)\\s+(.+)$").matchEntire(trimmed)?.let { m ->
            val rest = m.groupValues[3].trim()
            return "${m.groupValues[1]} $rest / la $rest"
        }
        Regex("^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)o/a$").matchEntire(trimmed)?.let { m ->
            val stem = m.groupValues[1]
            return "${stem}o / ${stem.lowercase(Locale.ROOT)}a"
        }
        Regex("^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)os/as$").matchEntire(trimmed)?.let { m ->
            val stem = m.groupValues[1]
            return "${stem}os / ${stem.lowercase(Locale.ROOT)}as"
        }
        Regex("^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)és/a$").matchEntire(trimmed)?.let { m ->
            val stem = m.groupValues[1]
            return "${stem}és / ${stem.lowercase(Locale.ROOT)}esa"
        }
        Regex("^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)or/a$").matchEntire(trimmed)?.let { m ->
            val stem = m.groupValues[1]
            return "${stem}or / ${stem.lowercase(Locale.ROOT)}ora"
        }
        return trimmed
    }

    /**
     * Formats a Spanish masculine and feminine pair using a slash ("/"):
     * - With definite articles: "El director / la directora", "El niño / la niña"
     * - With indefinite articles: "Un niño / una niña"
     * - Without articles: "Rojo / roja", "Hijo / hija"
     */
    fun formatMasculineFeminineSlashHeadword(firstText: String, secondText: String): String {
        val a1 = analyzeSpanishHeadword(firstText)
        val a2 = analyzeSpanishHeadword(secondText)
        val (masc, fem) = if (isOrderedSpanishMascFemAnalysisPair(a1, a2)) {
            a1 to a2
        } else {
            a2 to a1
        }
        val mascCore = masc.coreText.trim().lowercase(Locale.ROOT)
        val femCore = fem.coreText.trim().lowercase(Locale.ROOT)
        val hasDefinite = (masc.articlePrefix != null && masc.isDefiniteArticle) ||
            (fem.articlePrefix != null && fem.isDefiniteArticle)
        val hasIndefinite = !hasDefinite && (masc.articlePrefix != null || fem.articlePrefix != null)

        return when {
            hasDefinite -> "El $mascCore / la $femCore"
            hasIndefinite -> "Un $mascCore / una $femCore"
            else -> {
                val mascCap = if (mascCore.isNotEmpty()) {
                    mascCore.first().titlecase(Locale.ROOT) + mascCore.substring(1)
                } else {
                    mascCore
                }
                "$mascCap / $femCore"
            }
        }
    }

    /**
     * Selects the preferred Spanish display headword when merging duplicate entries:
     * - Prioritizes dual slash forms (e.g., "Claro / clara" or "el sobrino / la sobrina") when merging with a single variant.
     * - Synthesizes a dual slash form (e.g., "Rojo / roja" or "El director / la directora") when merging a masculine/feminine pair.
     * - Prioritizes singular forms over plural forms (e.g., "Testigo" over "Testigos", "La luz de emergencia" over "Luces de emergencia"),
     *   converting plural articles ("Los"/"Las") to singular ("El"/"La") when only the plural entry carried an article.
     * - Prioritizes forms that include the Spanish grammatical article (e.g., "El trampolín" over "Trampolín")
     *   so the learner learns the noun's gender.
     * - Prioritizes properly accented Spanish forms (e.g., "trampolín" over "trampolin").
     * - Combines the best article with the best accented core when one entry has the article and the other has the accent.
     */
    fun selectPreferredSpanishHeadword(candidates: List<String>): String {
        val cleanedCandidates = candidates.map { TextUtilities.cleanText(it) }.filter { it.isNotBlank() }
        if (cleanedCandidates.isEmpty()) return ""
        if (cleanedCandidates.size == 1) return cleanedCandidates.first()

        val analyses = cleanedCandidates.map { analyzeSpanishHeadword(it) }

        // If one of the candidates is a dual slash form with 2 distinct variants (e.g., "Claro / clara" or "el sobrino / la sobrina"),
        // prefer the dual slash form so both grammatical forms are preserved.
        val bestSlashDual = analyses
            .filter { it.isSlashDualForm && it.slashVariantKeys.size >= 2 }
            .maxByOrNull { analysis ->
                var score = 100
                if (analysis.originalText.contains("el ", ignoreCase = true) || analysis.originalText.contains("la ", ignoreCase = true)) score += 40
                score += analysis.originalText.count { ch -> ch in SPANISH_ACCENT_CHARS } * 15
                score
            }
        if (bestSlashDual != null) {
            val rawSlash = expandAbbreviatedGenderSlash(bestSlashDual.originalText)
            return if (rawSlash.isNotEmpty() && rawSlash.first().isLowerCase()) {
                rawSlash.first().titlecase(Locale.ROOT) + rawSlash.substring(1)
            } else {
                rawSlash
            }
        }

        // Prefer singular forms over plural forms when both exist in the group
        val nonPluralAnalyses = analyses.filter { candidate ->
            analyses.none { other ->
                other !== candidate && isSpanishPhrasePluralOf(candidate, other)
            }
        }.ifEmpty { analyses }
        val hasSingularPluralMix = nonPluralAnalyses.size < analyses.size

        // Check if non-plural candidates contain a masculine/feminine pair (e.g., "Rojo" and "Roja" or "El director" and "la directora")
        for (i in nonPluralAnalyses.indices) {
            for (j in i + 1 until nonPluralAnalyses.size) {
                val first = nonPluralAnalyses[i]
                val second = nonPluralAnalyses[j]
                if (isSpanishMasculineFemininePair(first, second)) {
                    return formatMasculineFeminineSlashHeadword(first.originalText, second.originalText)
                }
            }
        }

        val hasBothMascAndFem = (analyses.any { it.gender == SpanishArticleGender.MASCULINE } &&
            analyses.any { it.gender == SpanishArticleGender.FEMININE }) ||
            analyses.any { it.gender == SpanishArticleGender.BOTH }

        val bestArticleAnalysis = analyses
            .filter { it.articlePrefix != null }
            .maxByOrNull { analysis ->
                var score = 0
                if (analysis.isDefiniteArticle) score += 100 else score += 60
                if (analysis in nonPluralAnalyses) score += 20
                if (hasBothMascAndFem && analysis.gender == SpanishArticleGender.BOTH) score += 30
                if (analysis.coreText.any { ch -> ch in SPANISH_ACCENT_CHARS }) score += 25
                if (analysis.trailingParenNote == null) score += 10
                if (analysis.originalText.firstOrNull()?.isUpperCase() == true) score += 5
                score
            }

        val bestCoreAnalysis = nonPluralAnalyses.maxByOrNull { analysis ->
            var score = 0
            score += analysis.coreText.count { ch -> ch in SPANISH_ACCENT_CHARS } * 30
            if (analysis.trailingParenNote == null) score += 10
            if ((analysis.originalText.startsWith("¡") && analysis.originalText.endsWith("!")) ||
                (analysis.originalText.startsWith("¿") && analysis.originalText.endsWith("?"))
            ) {
                score += 8
            }
            if (!analysis.hasEllipsis) score += 4
            val firstLetter = analysis.originalText.firstOrNull { it.isLetter() }
            if (firstLetter?.isUpperCase() == true) score += 5
            if (analysis.articlePrefix != null && analysis.isDefiniteArticle) score += 5
            score
        } ?: nonPluralAnalyses.first()

        if (bestArticleAnalysis != null) {
            val rawPrefix = if (hasBothMascAndFem && bestArticleAnalysis.gender != SpanishArticleGender.BOTH) {
                "El/La"
            } else {
                bestArticleAnalysis.articlePrefix!!
            }
            val chosenPrefix = if (hasSingularPluralMix || bestCoreAnalysis in nonPluralAnalyses) {
                toSingularSpanishArticle(rawPrefix) ?: rawPrefix
            } else {
                rawPrefix
            }

            val bestCore = bestCoreAnalysis.coreText
            val loweredCoreFirst = if (bestCore.isNotEmpty() && bestCore.first().isUpperCase()) {
                bestCore.first().lowercase(Locale.ROOT) + bestCore.substring(1)
            } else {
                bestCore
            }
            if (chosenPrefix == "El/La" && loweredCoreFirst.isNotEmpty()) {
                return "El $loweredCoreFirst / la $loweredCoreFirst"
            }
            return "$chosenPrefix $loweredCoreFirst".trim()
        }

        val winningText = bestCoreAnalysis.originalText
        if (winningText.startsWith("¡") || winningText.startsWith("¿")) {
            return if (winningText.length >= 2 && winningText[1].isLowerCase()) {
                winningText[0] + winningText[1].titlecase(Locale.ROOT) + winningText.substring(2)
            } else {
                winningText
            }
        }
        return if (winningText.isNotEmpty() && winningText.first().isLowerCase()) {
            winningText.first().titlecase(Locale.ROOT) + winningText.substring(1)
        } else {
            winningText
        }
    }
}
