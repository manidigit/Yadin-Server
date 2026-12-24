package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.VocabularyDifficulty

object QuizDistractorScorer {

    private val QUIZ_TOKEN_SPLIT = Regex("[\\s,/،؛;\\-]+")
    private val SEGMENT_SPLIT_REGEX = Regex("[,،/;؛|\\n]+")
    private val PARENTHESIS_REGEX = Regex("\\s*\\([^)]*\\)|\\s*\\[[^]]*\\]|\\s*\\{[^}]*\\}")
    private val WHITESPACE_REGEX = Regex("\\s+")
    private val PUNCTUATION_REGEX = Regex("[!؟?¡¿.:;؛'\"«»’“”\\-_~*]")
    private val REGEX_PREFIX_MI = Regex("(^|\\s)می[\\s\u200c]+")
    private val REGEX_PREFIX_NEMI = Regex("(^|\\s)نمی[\\s\u200c]+")
    private val REGEX_SUFFIX_EI = Regex("[\\s\u200c]+ای(?=$|[\\s,،.!?])")
    private val REGEX_ZWNJ = Regex("\u200c")

    private val GRAMMAR_CLARIFIERS = listOf(
        "برای مونث", "برای مؤنث", "برای مذکر",
        "غیررسمی", "غیر رسمی", "رسمی",
        "حالت امری", "زمان گذشته", "زمان حال", "زمان اینده", "زمان آینده",
        "مونث", "مؤنث", "مذکر",
        "جمع", "مفرد",
        "محترمانه", "عامیانه",
        "صفت", "اسم", "فعل", "قید", "اصطلاح"
    )

    private val GRAMMAR_CLARIFIER_REGEX = Regex(
        "(^|[\\s\u200c,،/()\\[\\]{}:;؛\\-_!؟?¡¿.\"'«»])(" +
            GRAMMAR_CLARIFIERS.joinToString("|") { Regex.escape(it) } +
            ")(?=$|[\\s\u200c,،/()\\[\\]{}:;؛\\-_!؟?¡¿.\"'«»])"
    )

    private val PERSIAN_STOP_WORDS = setOf(
        "و", "یا", "به", "در", "از", "با", "برای", "تا", "که", "را", "یک", "این", "آن", "است", "هست", "شد", "بود",
        "من", "تو", "او", "ما", "شما", "آنها", "اینها", "ایشان", "وی", "خود", "چه", "کدام", "کی", "کجا", "چرا", "چگونه", "چطور"
    )

    private val PERSIAN_NOUN_SUFFIXES = listOf(
        "هایمان", "هایتان", "هایشان", "هایم", "هایت", "هایش", "های", "ها",
        "ترین", "تر", "ایی", "ای", "ات", "ان", "ی"
    )

    /**
     * Precomputed semantic representation of a text string for high-speed collision checking.
     * Computing this once per pool entry speeds up quiz generation by over 100x.
     */
    data class PrecomputedSemantic(
        val rawText: String,
        val normalized: String,
        val core: String,
        val compact: String,
        val compactSegments: Set<String>,
        val segmentTokenSets: List<Set<String>>,
        val contentTokens: Set<String>,
        val quizTokens: Set<String> = emptySet()
    )

    fun normalizeQuiz(text: String): String {
        return text.trim().lowercase()
            .replace('ي', 'ی')
            .replace('ك', 'ک')
            .replace('ة', 'ه')
            .replace('ۀ', 'ه')
            .replace('ؤ', 'و')
            .replace('إ', 'ا')
            .replace('أ', 'ا')
            .replace('آ', 'ا')
            .replace('ئ', 'ی')
    }

    /**
     * Stems common Persian noun/adjective indefinite and plural suffixes
     * while preserving verb tenses and personal conjugations.
     */
    fun stemPersian(word: String): String {
        var w = word.replace("\u200c", "").trim()
        if (w.length <= 3) return w
        var changed = true
        while (changed && w.length > 3) {
            changed = false
            for (s in PERSIAN_NOUN_SUFFIXES) {
                if (w.length > s.length + 2 && w.endsWith(s)) {
                    w = w.substring(0, w.length - s.length)
                    changed = true
                    break
                }
            }
        }
        return w
    }

    private fun cleanNormalizedSegment(normalizedText: String): String {
        var t = normalizedText
        t = t.replace(PARENTHESIS_REGEX, " ")
        // Apply twice to handle adjacent standalone clarifiers (e.g. "اسم جمع")
        t = t.replace(GRAMMAR_CLARIFIER_REGEX, "$1 ")
        t = t.replace(GRAMMAR_CLARIFIER_REGEX, "$1 ")
        t = t.replace(PUNCTUATION_REGEX, " ")

        // Unify verb prefixes "می‌" and "نمی‌" to "می" and "نمی" attached (using Unicode whitespace boundaries)
        t = t.replace(REGEX_PREFIX_MI, "$1می")
        t = t.replace(REGEX_PREFIX_NEMI, "$1نمی")

        // Strip indefinite suffix "‌ای" / " ای"
        t = t.replace(REGEX_SUFFIX_EI, " ")
        t = t.replace(REGEX_ZWNJ, " ")

        val tokens = t.split(WHITESPACE_REGEX)
        if (tokens.isEmpty()) return ""
        val sb = StringBuilder(t.length)
        for (rawToken in tokens) {
            if (rawToken.isBlank()) continue
            val mapped = when (rawToken) {
                "شماها", "شمایان" -> "شما"
                "آنها", "آن‌ها", "اونها", "ایشان", "ایشون" -> "آنها"
                "اینها", "این‌ها", "اینا" -> "اینها"
                "ماها" -> "ما"
                "توها" -> "تو"
                else -> stemPersian(rawToken)
            }
            if (mapped.isNotEmpty()) {
                if (sb.isNotEmpty()) sb.append(' ')
                sb.append(mapped)
            }
        }
        return sb.toString().trim()
    }

    /**
     * Cleans an individual phrase/segment by removing parentheses, grammar clarifiers,
     * punctuation, and normalizing colloquial pronoun variations.
     */
    fun cleanSegment(text: String): String {
        return cleanNormalizedSegment(normalizeQuiz(text))
    }

    /**
     * Compacts a string by removing whitespace and half-spaces for fuzzy comparison.
     */
    fun compactString(text: String): String {
        return cleanSegment(text)
            .replace("\u200c", "")
            .replace(" ", "")
    }

    /**
     * Normalizes text for core semantic comparison.
     */
    fun normalizeCore(text: String): String {
        return cleanSegment(text)
    }

    /**
     * Extracts individual synonym segments separated by commas, slashes, semicolons, etc.
     */
    fun extractSegments(text: String): List<String> {
        val parts = text.split(SEGMENT_SPLIT_REGEX)
        if (parts.size <= 1) {
            val single = cleanSegment(text)
            return if (single.isNotBlank()) listOf(single) else emptyList()
        }
        val result = ArrayList<String>(parts.size + 1)
        for (part in parts) {
            val cleaned = cleanSegment(part)
            if (cleaned.isNotBlank() && !result.contains(cleaned)) {
                result.add(cleaned)
            }
        }
        val fullCleaned = cleanSegment(text)
        if (fullCleaned.isNotBlank() && !result.contains(fullCleaned)) {
            result.add(fullCleaned)
        }
        return result
    }

    /**
     * Extracts content tokens (excluding stop-words and applying Persian stemming).
     */
    fun extractContentTokens(text: String): Set<String> {
        val cleaned = cleanSegment(text)
        return cleaned.split(WHITESPACE_REGEX)
            .filter { it.isNotBlank() && it !in PERSIAN_STOP_WORDS }
            .toSet()
    }

    /**
     * Precomputes all representation components for a text string in a single pass
     * without redundant regex evaluations.
     */
    fun precomputeSemantic(text: String): PrecomputedSemantic {
        val normalized = normalizeQuiz(text)
        val core = cleanNormalizedSegment(normalized)
        val compact = core.replace("\u200c", "").replace(" ", "")

        val rawParts = text.split(SEGMENT_SPLIT_REGEX)
        val segs: List<String> = if (rawParts.size <= 1) {
            if (core.isNotBlank()) listOf(core) else emptyList()
        } else {
            val list = ArrayList<String>(rawParts.size + 1)
            for (part in rawParts) {
                val cleanedPart = cleanSegment(part)
                if (cleanedPart.isNotBlank() && !list.contains(cleanedPart)) {
                    list.add(cleanedPart)
                }
            }
            if (core.isNotBlank() && !list.contains(core)) {
                list.add(core)
            }
            list
        }

        val compactSegs = HashSet<String>(segs.size * 2)
        val segTokenSets = ArrayList<Set<String>>(segs.size)
        for (seg in segs) {
            val cs = seg.replace("\u200c", "").replace(" ", "")
            if (cs.isNotBlank()) compactSegs.add(cs)
            val tokSet = seg.split(WHITESPACE_REGEX)
                .filter { it.isNotBlank() && it !in PERSIAN_STOP_WORDS }
                .toSet()
            if (tokSet.isNotEmpty()) segTokenSets.add(tokSet)
        }

        val contentTokens = core.split(WHITESPACE_REGEX)
            .filter { it.isNotBlank() && it !in PERSIAN_STOP_WORDS }
            .toSet()

        val quizTokens = normalized.split(QUIZ_TOKEN_SPLIT)
            .filter { it.isNotBlank() }
            .toSet()

        return PrecomputedSemantic(
            rawText = text,
            normalized = normalized,
            core = core,
            compact = compact,
            compactSegments = compactSegs,
            segmentTokenSets = segTokenSets,
            contentTokens = contentTokens,
            quizTokens = quizTokens
        )
    }

    private fun hasTokenSetCollision(tokensA: Set<String>, tokensB: Set<String>): Boolean {
        if (tokensA.isEmpty() || tokensB.isEmpty()) return false
        val small = if (tokensA.size <= tokensB.size) tokensA else tokensB
        val large = if (tokensA.size <= tokensB.size) tokensB else tokensA
        var inter = 0
        for (t in small) {
            if (t in large) inter++
        }
        if (inter == small.size) return true
        if (inter >= 2) {
            val union = tokensA.size + tokensB.size - inter
            if (union > 0 && (inter.toDouble() / union.toDouble()) >= 0.6) return true
        }
        return false
    }

    /**
     * Ultra-fast semantic collision checking using precomputed representations (zero Set allocations).
     */
    fun arePrecomputedColliding(a: PrecomputedSemantic, b: PrecomputedSemantic): Boolean {
        if (a.normalized == b.normalized) return true
        if (a.core.isNotEmpty() && a.core == b.core) return true
        if (a.compact.isNotEmpty() && a.compact == b.compact) return true

        // 1. Synonym Permutation: Compare set of compacted segments
        if (a.compactSegments.isNotEmpty() && a.compactSegments == b.compactSegments) return true

        // 2. Direct segment equality / sharing of any synonym / substring containment
        for (cA in a.compactSegments) {
            for (cB in b.compactSegments) {
                if (cA == cB) return true
                val minLen = minOf(cA.length, cB.length)
                if (minLen >= 5 && (cA.contains(cB) || cB.contains(cA))) {
                    return true
                }
            }
        }

        // 3. Segment-by-segment token comparison with stemming
        for (tokensA in a.segmentTokenSets) {
            for (tokensB in b.segmentTokenSets) {
                if (hasTokenSetCollision(tokensA, tokensB)) return true
            }
        }

        // 4. Full text content tokens comparison
        if (hasTokenSetCollision(a.contentTokens, b.contentTokens)) return true

        return false
    }

    /**
     * Returns true if two text options share the same meaning, are permutations of the same
     * synonyms, share overlapping translations, or differ only by trivial clarifications.
     */
    fun areSemanticallyColliding(textA: String, textB: String): Boolean {
        return arePrecomputedColliding(precomputeSemantic(textA), precomputeSemantic(textB))
    }

    fun levenshteinSimilarity(a: String, b: String): Double {
        if (a == b) return 1.0
        if (a.isEmpty() || b.isEmpty()) return 0.0
        val s1 = if (a.length >= b.length) a else b
        val s2 = if (a.length >= b.length) b else a
        val len1 = s1.length
        val len2 = s2.length
        var previous = IntArray(len2 + 1) { it }
        var current = IntArray(len2 + 1)
        for (i in 0 until len1) {
            val c1 = s1[i]
            current[0] = i + 1
            for (j in 0 until len2) {
                val sub = previous[j] + if (c1 == s2[j]) 0 else 1
                val insDel = minOf(previous[j + 1], current[j]) + 1
                current[j + 1] = if (insDel < sub) insDel else sub
            }
            val tmp = previous
            previous = current
            current = tmp
        }
        val distance = previous[len2]
        return 1.0 - (distance.toDouble() / len1.toDouble()).coerceIn(0.0, 1.0)
    }

    private fun tokenJaccard(tokensA: Set<String>, tokensB: Set<String>): Double {
        if (tokensA.isEmpty() && tokensB.isEmpty()) return 1.0
        if (tokensA.isEmpty() || tokensB.isEmpty()) return 0.0
        val small = if (tokensA.size <= tokensB.size) tokensA else tokensB
        val large = if (tokensA.size <= tokensB.size) tokensB else tokensA
        var inter = 0
        for (t in small) {
            if (t in large) inter++
        }
        val union = tokensA.size + tokensB.size - inter
        return if (union > 0) inter.toDouble() / union.toDouble() else 0.0
    }

    fun quizLexicalSimilarity(a: PrecomputedSemantic, b: PrecomputedSemantic): Double {
        if (a.normalized == b.normalized) return 1.0
        val tokensA = if (a.quizTokens.isNotEmpty()) a.quizTokens else a.normalized.split(QUIZ_TOKEN_SPLIT).filter { it.isNotBlank() }.toSet()
        val tokensB = if (b.quizTokens.isNotEmpty()) b.quizTokens else b.normalized.split(QUIZ_TOKEN_SPLIT).filter { it.isNotBlank() }.toSet()
        val tokenSim = tokenJaccard(tokensA, tokensB)
        val levSim = levenshteinSimilarity(a.normalized, b.normalized)
        return (tokenSim * 0.5 + levSim * 0.5).coerceIn(0.0, 1.0)
    }

    fun quizLexicalSimilarity(a: String, b: String): Double {
        val normA = normalizeQuiz(a)
        val normB = normalizeQuiz(b)
        if (normA == normB) return 1.0
        val tokensA = normA.split(QUIZ_TOKEN_SPLIT).filter { it.isNotBlank() }.toSet()
        val tokensB = normB.split(QUIZ_TOKEN_SPLIT).filter { it.isNotBlank() }.toSet()
        val tokenSim = tokenJaccard(tokensA, tokensB)
        val levSim = levenshteinSimilarity(normA, normB)
        return (tokenSim * 0.5 + levSim * 0.5).coerceIn(0.0, 1.0)
    }

    fun diffDistance(d1: VocabularyDifficulty, d2: VocabularyDifficulty): Int {
        return kotlin.math.abs(d1.ordinal - d2.ordinal)
    }

    fun entryTypeSimilarity(a: EntryType, b: EntryType): Double {
        if (a == b) return 1.0
        val phraseGroup = setOf(EntryType.PHRASE, EntryType.IDIOM, EntryType.COLLOCATION, EntryType.STRUCTURE)
        if (a in phraseGroup && b in phraseGroup) return 0.9
        if ((a == EntryType.WORD && b in phraseGroup) || (b == EntryType.WORD && a in phraseGroup)) return 0.35
        if ((a == EntryType.SENTENCE && b in phraseGroup) || (b == EntryType.SENTENCE && a in phraseGroup)) return 0.35
        return 0.0
    }

    fun calculateConfusability(
        correctSemantic: PrecomputedSemantic,
        candidateSemantic: PrecomputedSemantic,
        correctCategory: String? = null,
        candidateCategory: String? = null,
        correctDifficulty: VocabularyDifficulty = VocabularyDifficulty.MEDIUM,
        candidateDifficulty: VocabularyDifficulty = VocabularyDifficulty.MEDIUM,
        correctEntryType: EntryType = EntryType.WORD,
        candidateEntryType: EntryType = EntryType.WORD,
        sameCategoryOverride: Boolean? = null
    ): Double {
        val lexSim = quizLexicalSimilarity(correctSemantic, candidateSemantic)
        val catMatch = when {
            sameCategoryOverride != null -> if (sameCategoryOverride) 1.0 else 0.0
            candidateCategory != null && candidateCategory == correctCategory -> 1.0
            else -> 0.0
        }
        val typeMatch = entryTypeSimilarity(correctEntryType, candidateEntryType)
        return (lexSim * 0.55 + catMatch * 0.25 + typeMatch * 0.20).coerceIn(0.0, 1.0)
    }

    fun calculateConfusability(
        correctAnswer: String,
        candidateText: String,
        correctCategory: String? = null,
        candidateCategory: String? = null,
        correctDifficulty: VocabularyDifficulty = VocabularyDifficulty.MEDIUM,
        candidateDifficulty: VocabularyDifficulty = VocabularyDifficulty.MEDIUM,
        correctEntryType: EntryType = EntryType.WORD,
        candidateEntryType: EntryType = EntryType.WORD,
        sameCategoryOverride: Boolean? = null
    ): Double {
        val lexSim = quizLexicalSimilarity(correctAnswer, candidateText)
        val catMatch = when {
            sameCategoryOverride != null -> if (sameCategoryOverride) 1.0 else 0.0
            candidateCategory != null && candidateCategory == correctCategory -> 1.0
            else -> 0.0
        }
        val typeMatch = entryTypeSimilarity(correctEntryType, candidateEntryType)

        // Spec 6.6 / D24 formula: 55% lexical similarity + 25% category share + 20% entryType match.
        // Base for same-category & same-type with 0 lexical similarity is 0.45 (< 0.52 target for NORMAL),
        // so moderate lexical similarity (0.10..0.25) moves the score toward the NORMAL sweet spot (~0.52)
        // instead of pushing it away.
        return (lexSim * 0.55 + catMatch * 0.25 + typeMatch * 0.20).coerceIn(0.0, 1.0)
    }

    data class ScoredItem(val text: String, val score: Double)

    fun <T> rankCandidatesByLevel(
        quizLevel: QuizLevel,
        candidates: List<T>,
        scoreSelector: (T) -> Double,
        repeatPenaltySelector: (T) -> Double = { 0.0 }
    ): List<T> {
        return when (quizLevel) {
            QuizLevel.BEGINNER -> {
                candidates.sortedBy { scoreSelector(it) + repeatPenaltySelector(it) }
            }
            QuizLevel.NORMAL -> {
                candidates.sortedBy { kotlin.math.abs(scoreSelector(it) - 0.52) + repeatPenaltySelector(it) }
            }
            QuizLevel.PROFESSIONAL -> {
                candidates.sortedByDescending { scoreSelector(it) - repeatPenaltySelector(it) }
            }
        }
    }

    fun selectDistractorTexts(
        quizLevel: QuizLevel,
        candidates: List<ScoredItem>,
        takeCount: Int = 3
    ): List<String> {
        return rankCandidatesByLevel(quizLevel, candidates, { it.score })
            .map { it.text }
            .take(takeCount)
    }
}
