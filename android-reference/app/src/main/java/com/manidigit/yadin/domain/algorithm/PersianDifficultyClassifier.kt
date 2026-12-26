package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import java.text.Normalizer
import java.util.concurrent.ConcurrentHashMap

/**
 * Independent Persian (`fa`) pedagogical & base difficulty classifier.
 *
 * Mirror of `scripts/persian_classifier_stage2a.py` with zero Spanish dependency:
 * - Evaluates corpus frequency tier, register, unvowelled homographs, compound verbs,
 *   idioms/proverbs, domain specialization, abstract morphology, and clause depth.
 * - `defaultDifficulty` is NEVER derived from Spanish concepts or translations.
 */
object PersianDifficultyClassifier {

    private const val CONFIDENCE_THRESHOLD = 0.55
    private const val ZWNJ = PersianDifficultyLexicons.ZWNJ
    private const val MAX_CACHE_ENTRIES = 20_000

    private val DIACRITICS_REGEX = Regex("[\u064B-\u065F\u0670]")
    private val BIDI_MARK_REGEX = Regex("[\u200E\u200F]")
    private val WHITESPACE_REGEX = Regex("\\s+")
    private val PUNCT_STRIP_REGEX = Regex("[؟?!.,،؛:()«»\"'—–\\-]+")
    private val PERSIAN_TOKEN_REGEX = Regex("[\u0600-\u06FF\u200C]+")

    data class Result(
        val text: String,
        val normalizedText: String,
        val entryType: String,
        val isClassified: Boolean,
        val priorityStage: Int?,
        val defaultDifficulty: VocabularyDifficulty,
        val ruleScore: Double,
        val register: String,
        val hasCompoundDelimiter: Boolean,
        val isCompoundVerb: Boolean,
        val isHomograph: Boolean
    )

    private data class CacheKey(
        val text: String,
        val entryType: String,
        val grammarRole: String?,
        val isNegative: Boolean
    )

    private val cache = ConcurrentHashMap<CacheKey, Result>(2048)

    fun normalizePersian(text: String?): String {
        val raw = (text ?: "").trim()
        if (raw.isEmpty()) return ""
        var s = Normalizer.normalize(raw, Normalizer.Form.NFC)
            .replace('\u064A', '\u06CC')
            .replace('\u0649', '\u06CC')
            .replace('\u0643', '\u06A9')
            .replace('\u0629', '\u0647')
        s = DIACRITICS_REGEX.replace(s, "")
        s = BIDI_MARK_REGEX.replace(s, "")
        s = WHITESPACE_REGEX.replace(s, " ").trim()
        return s
    }

    fun matchKey(text: String?): String {
        var s = normalizePersian(text)
        if (s.isEmpty()) return ""
        s = s.replace(ZWNJ, ' ')
        s = PUNCT_STRIP_REGEX.replace(s, " ")
        return WHITESPACE_REGEX.replace(s, " ").trim()
    }

    fun tokenizePersian(text: String?): List<String> {
        val norm = normalizePersian(text)
        if (norm.isEmpty()) return emptyList()
        return PERSIAN_TOKEN_REGEX.findAll(norm).map { it.value }.filter { it.isNotEmpty() }.toList()
    }

    fun classify(
        text: String?,
        entryType: EntryType? = null,
        grammarRole: GrammarRole? = null,
        isNegative: Boolean = false
    ): Result = classifyByNames(
        text = text,
        entryTypeName = entryType?.name,
        grammarRoleName = grammarRole?.name,
        isNegative = isNegative
    )

    fun classifyByNames(
        text: String?,
        entryTypeName: String? = null,
        grammarRoleName: String? = null,
        isNegative: Boolean = false
    ): Result {
        val raw = text.orEmpty()
        val key = CacheKey(
            text = raw.trim(),
            entryType = entryTypeName?.uppercase().orEmpty(),
            grammarRole = grammarRoleName?.uppercase(),
            isNegative = isNegative
        )
        cache[key]?.let { return it }

        val computed = classifyUncached(raw, entryTypeName, isNegative)
        if (cache.size >= MAX_CACHE_ENTRIES) {
            cache.clear()
        }
        cache[key] = computed
        return computed
    }

    fun difficultyFromWireOrClassify(
        rawDifficulty: String?,
        persianText: String?,
        entryType: EntryType? = null,
        grammarRole: GrammarRole? = null,
        isNegative: Boolean = false
    ): VocabularyDifficulty {
        val parsed = rawDifficulty?.trim()?.uppercase()?.let { wire ->
            VocabularyDifficulty.entries.firstOrNull { it.name == wire }
        }
        return parsed ?: classify(
            text = persianText,
            entryType = entryType,
            grammarRole = grammarRole,
            isNegative = isNegative
        ).defaultDifficulty
    }

    private fun classifyUncached(
        text: String,
        entryTypeName: String?,
        isNegative: Boolean
    ): Result {
        val norm = normalizePersian(text)
        val mkey = matchKey(text)
        val tokens = tokenizePersian(text)
        val tokCount = tokens.size
        val cleanTokens = tokens.map { matchKey(it) }.filter { it.isNotEmpty() }
        val inferredType = (entryTypeName?.takeIf { it.isNotBlank() }
            ?: when {
                tokCount >= 6 -> "SENTENCE"
                tokCount >= 2 -> "PHRASE"
                else -> "WORD"
            }).uppercase()

        val hasDelim = norm.any { it in PersianDifficultyLexicons.COMPOUND_DELIMITERS }

        // 1. Register
        val spokenHits = PersianDifficultyLexicons.SPOKEN_EVERYDAY_KEYS.count { it in mkey }
        var formalHits = PersianDifficultyLexicons.WRITTEN_FORMAL_KEYS.count { it in mkey }
        val nfcRaw = Normalizer.normalize(text, Normalizer.Form.NFC)
        val rawWords = PERSIAN_TOKEN_REGEX.findAll(nfcRaw).map { it.value }.toList()
        if (rawWords.any { rw -> ('\u064B' in rw || rw.endsWith("اً")) && matchKey(rw) !in PersianDifficultyLexicons.CONVERSATIONAL_TANWIN_KEYS }) {
            formalHits += 1
        }
        var register = when {
            spokenHits > 0 && formalHits == 0 -> "SPOKEN_EVERYDAY"
            formalHits > 0 -> "WRITTEN_FORMAL"
            else -> "NEUTRAL"
        }

        // 2. Morphology & abstractness
        val hasMiPrefix = tokens.any { it.startsWith("می$ZWNJ") || it.startsWith("نمی$ZWNJ") }
        val hasFutureAux = tokens.any { it in PersianDifficultyLexicons.FUTURE_MODAL_AUX_TOKENS } ||
            cleanTokens.any { it in PersianDifficultyLexicons.FUTURE_MODAL_AUX_TOKENS }
        val hasHaPlural = tokens.any { it.endsWith("${ZWNJ}ها") }
        val hasComparative = tokens.any {
            (it.endsWith("تر") || it.endsWith("ترین") || it.endsWith("${ZWNJ}تر") || it.endsWith("${ZWNJ}ترین")) && it.length > 4
        }
        val abstractHits = tokens.filter { tok ->
            PersianDifficultyLexicons.ABSTRACT_SUFFIXES.any { sfx -> tok.endsWith(sfx) && tok.length > sfx.length + 2 }
        }

        // 3. Compound verbs (handles subject pronouns + future/modal auxiliaries like "تو درس خواهی داد")
        var isCompoundVerb = false
        var compoundVerbKind: String? = null
        if (tokCount >= 2) {
            val tail = cleanTokens.takeLast(2)
            val endsWithLight = tail.any { t ->
                PersianDifficultyLexicons.LIGHT_VERBS.any { lv -> t == lv || t.endsWith(lv) }
            }
            if (endsWithLight) {
                isCompoundVerb = true
                val lvOffsetFromEnd = if (PersianDifficultyLexicons.LIGHT_VERBS.any { lv -> cleanTokens.last() == lv || cleanTokens.last().endsWith(lv) }) 1 else 2
                val prefixBeforeLv = cleanTokens.dropLast(lvOffsetFromEnd)
                val nonAuxPrefix = prefixBeforeLv.filter {
                    it !in PersianDifficultyLexicons.FUTURE_MODAL_AUX_TOKENS &&
                        it !in PersianDifficultyLexicons.SUBJECT_PRONOUN_TOKENS
                }
                val corePreverb = nonAuxPrefix.lastOrNull()
                val firstPreverb = cleanTokens.firstOrNull()
                val isTransparent = (firstPreverb in PersianDifficultyLexicons.TRANSPARENT_LIGHT_PREVERBS) ||
                    (corePreverb != null && corePreverb in PersianDifficultyLexicons.TRANSPARENT_LIGHT_PREVERBS)
                compoundVerbKind = when {
                    isTransparent -> "TRANSPARENT_EVERYDAY"
                    PersianDifficultyLexicons.IDIOM_PATTERN_MARKERS.any { it in mkey } ||
                        mkey in PersianDifficultyLexicons.STAGE_18_IDIOM_KEYS ->
                        "IDIOMATIC_FIGURATIVE"
                    else -> "SEMI_OPAQUE"
                }
            }
        }

        val isFiniteVerbClause = isCompoundVerb || hasMiPrefix || hasFutureAux
        val ezafeEstimate = if (tokCount >= 3 && !hasDelim && !isFiniteVerbClause) maxOf(0, tokCount - 1) else 0

        // 4. Grammatical complexity
        val hasSubjCond = PersianDifficultyLexicons.SUBJUNCTIVE_CONDITIONAL_MARKERS.any { it in mkey }
        val hasPassive = PersianDifficultyLexicons.PASSIVE_MARKERS.any { it in mkey }
        val hasNeg = isNegative || cleanTokens.any { it in PersianDifficultyLexicons.NEGATION_TOKENS || it.startsWith("نمی") }

        // 5. Idioms, proverbs & domain specialization
        val isIdiom = inferredType == "IDIOM" ||
            mkey in PersianDifficultyLexicons.STAGE_18_IDIOM_KEYS ||
            PersianDifficultyLexicons.IDIOM_PATTERN_MARKERS.any { it in mkey }
        val isProverb = mkey in PersianDifficultyLexicons.STAGE_20_KEYS && tokCount >= 5
        if (isProverb) {
            register = "LITERARY_ARCHAIC"
        }

        var matchedDomainStage: Int? = null
        for ((dStage, markers) in PersianDifficultyLexicons.SPECIALIZED_MARKERS) {
            if (markers.any { it in mkey }) {
                matchedDomainStage = dStage
                break
            }
        }

        // 6. Unvowelled homographs (readability/meaning ambiguity independent of frequency)
        val homographTokens = cleanTokens.filter { it in PersianDifficultyLexicons.PERSIAN_HOMOGRAPHS }
        val isHomograph = tokCount <= 2 && homographTokens.isNotEmpty() && !hasDelim

        // 7. Corpus stage lookup & score
        val wordToStage = PersianDifficultyLexicons.WORD_TO_CORPUS_STAGE
        val exactStage = wordToStage[mkey]
        val tokenStages = cleanTokens.mapNotNull { wordToStage[it] }
        val knownRatio = if (tokCount > 0) tokenStages.size.toDouble() / tokCount.toDouble() else 0.0

        var stage: Int? = null
        var confidence = 0.0

        when {
            tokens.isEmpty() -> {
                stage = null
                confidence = 0.0
            }
            exactStage != null -> {
                stage = exactStage
                confidence = 0.94
            }
            isProverb -> {
                stage = 20
                confidence = 0.90
            }
            isIdiom -> {
                stage = 18
                confidence = 0.88
            }
            matchedDomainStage != null && (knownRatio >= 0.34 || tokCount <= 4) -> {
                stage = matchedDomainStage
                confidence = 0.84
            }
            formalHits >= 1 || (abstractHits.isNotEmpty() && (formalHits > 0 || tokCount <= 3)) -> {
                if (abstractHits.any { it.endsWith("شناسی") || it.endsWith("گرایی") || it.endsWith("یت") } && knownRatio >= 0.25) {
                    stage = if (abstractHits.any { it.endsWith("شناسی") || it.endsWith("گرایی") }) 19 else 17
                    confidence = 0.78
                } else if (formalHits >= 1) {
                    stage = 17
                    confidence = 0.80
                }
            }
            isCompoundVerb && (knownRatio >= 0.45 || compoundVerbKind == "TRANSPARENT_EVERYDAY") -> {
                if (compoundVerbKind == "TRANSPARENT_EVERYDAY") {
                    val baseS = maxOf(4, tokenStages.maxOrNull() ?: 4)
                    stage = minOf(8, baseS + if (hasNeg) 1 else 0)
                    confidence = 0.82
                } else {
                    val maxTs = tokenStages.maxOrNull() ?: 9
                    stage = maxOf(9, minOf(16, maxTs + 2))
                    confidence = 0.74
                }
            }
            knownRatio >= 0.65 && tokenStages.isNotEmpty() -> {
                val ceiling = tokenStages.max()
                var grammarFloor = 1
                if (hasMiPrefix || hasHaPlural || hasNeg) grammarFloor = maxOf(grammarFloor, 2)
                if (hasComparative || tokCount >= 4) grammarFloor = maxOf(grammarFloor, 5)
                if (hasSubjCond) grammarFloor = maxOf(grammarFloor, 10)
                if (hasPassive || tokCount >= 7) grammarFloor = maxOf(grammarFloor, 13)
                stage = minOf(20, maxOf(ceiling, grammarFloor))
                confidence = 0.62 + 0.25 * knownRatio
            }
            else -> {
                stage = null
                confidence = minOf(0.49, 0.18 + 0.28 * knownRatio + if (isCompoundVerb) 0.06 else 0.0)
            }
        }

        if (stage != null && confidence < CONFIDENCE_THRESHOLD) {
            stage = null
        }

        // 8. Independent Persian base difficulty
        var diffScore = 0.0
        when (register) {
            "WRITTEN_FORMAL", "LITERARY_ARCHAIC" -> diffScore += 2.2
            "SPOKEN_EVERYDAY" -> diffScore += 0.3
        }
        if (isHomograph) diffScore += 2.1
        if (isIdiom || isProverb) diffScore += 3.1
        if (matchedDomainStage in setOf(13, 14, 15, 19, 20)) diffScore += 2.0
        when (compoundVerbKind) {
            "TRANSPARENT_EVERYDAY" -> diffScore += 0.9
            "SEMI_OPAQUE" -> diffScore += 1.9
            "IDIOMATIC_FIGURATIVE" -> diffScore += 2.8
        }
        if (hasSubjCond || hasPassive) diffScore += 1.2
        if (ezafeEstimate >= 3) diffScore += 0.9
        if (abstractHits.isNotEmpty()) diffScore += 1.2
        when {
            tokCount >= 7 -> diffScore += 1.3
            tokCount >= 4 -> diffScore += 0.6
        }
        if (hasDelim) diffScore += 0.8

        val difficulty = when {
            (stage == 1 || stage == 2) && diffScore < 1.2 && !isHomograph -> VocabularyDifficulty.EASY
            diffScore >= 3.2 -> VocabularyDifficulty.VERY_HARD
            diffScore >= 2.0 -> VocabularyDifficulty.HARD
            diffScore >= 0.85 || tokCount >= 2 || (stage != null && stage >= 6 && register != "SPOKEN_EVERYDAY") ->
                VocabularyDifficulty.MEDIUM
            else -> VocabularyDifficulty.EASY
        }

        return Result(
            text = text,
            normalizedText = norm,
            entryType = inferredType,
            isClassified = stage != null,
            priorityStage = stage,
            defaultDifficulty = difficulty,
            ruleScore = confidence,
            register = register,
            hasCompoundDelimiter = hasDelim,
            isCompoundVerb = isCompoundVerb,
            isHomograph = isHomograph
        )
    }
}
