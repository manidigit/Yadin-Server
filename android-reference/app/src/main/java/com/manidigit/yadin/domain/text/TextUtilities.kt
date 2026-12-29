package com.manidigit.yadin.domain.text

import java.text.Normalizer
import java.util.Locale

object TextUtilities {

    private val WHITESPACE_REGEX = Regex("\\s+")
    private val TRANSLATION_DELIMITERS = Regex("[/،,;]")
    private val DIACRITICS_REGEX = Regex("\\p{InCombiningDiacriticalMarks}+")
    private val ARABIC_PERSIAN_DIACRITICS_REGEX = Regex("[\u064B-\u065F\u0670]")
    private val PRIMARY_SEGMENTS_REGEX = Regex("[،,;\n]")
    private val SLASH_SURROUNDED_BY_SPACE = Regex("""\s+/\s*|\s*/\s+""")
    private val TRAILING_INVERTED_QUESTION_REGEX = Regex("""[;,؛،\s]+¿\s*$""")
    private val TRAILING_INVERTED_EXCLAMATION_REGEX = Regex("""[;,؛،\s]+¡\s*$""")
    private val SPACE_BEFORE_QUESTION_REGEX = Regex("""\s+\?$""")
    private val TRAILING_SEMI_OR_COMMA_REGEX = Regex("""[;,؛،\s]+$""")
    private val SPANISH_QUESTION_STARTER_SPLIT_REGEX = Regex("""\s+""")
    private val TRAILING_DANGLING_DELIMITERS_REGEX = Regex("""(?:\s*[;,؛،:\-—/])+\s*$""")
    private val URL_OR_PATH_REGEX = Regex("""^(?:https?://|/\S+/\S+)""", RegexOption.IGNORE_CASE)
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

    private val EZAFE_HEH_YEH_REGEX = Regex("""ه[\u200C\s]*ی(?:\s|$)""")
    private val PERSIAN_NON_ALNUM_REGEX = Regex("""[\u200C\u200F\u200E\s\-_،,.;؛:!؟?()\[\]«»"'/\\]+""")
    private val PARENTHETICAL_BLOCK_REGEX = Regex("""\([^)]*\)""")
    private val GENDER_PAREN_ONLY_REGEX = Regex("""\(\s*(?:(?:در\s+معنای\s+|به\s+عنوان\s+|در\s+بافت\s+|در\s+حالت\s+|بافت\s+|حالت\s+)?(?:صفت|اسم|فعل|قید|فرم)(?:\s+(?:مذکر|مؤنث|مونث|مفرد|جمع))?|(?:مذکر|مؤنث|مونث|مرد|زن|آقا|خانم|پسر|دختر|مفرد|جمع|مؤنث\s+جمع|مونث\s+جمع|مذکر\s+جمع|از\s+زبان\s+آقا|از\s+زبان\s+خانم))(?:\s*[/،,و\-]\s*(?:صفت|اسم|مذکر|مؤنث|مونث|مرد|زن|آقا|خانم|پسر|دختر|مفرد|جمع))*\s*\)""")
    private val TRAILING_GENDER_WORD_REGEX = Regex("""\s+(مرد|زن|مذکر|مؤنث)\s*$""")
    private val PERSIAN_COMPOUND_SPLIT_REGEX = Regex("""\s+(?:و|یا)\s+""")

    /**
     * Splits text by delimiters ONLY when outside parentheses (...), brackets [...], or guillemets «...».
     */
    private fun splitOutsideParens(input: String, delimiters: Set<Char>): List<String> {
        val result = mutableListOf<String>()
        val sb = StringBuilder()
        var parenDepth = 0
        for (ch in input) {
            when (ch) {
                '(', '[', '«' -> {
                    parenDepth++
                    sb.append(ch)
                }
                ')', ']', '»' -> {
                    if (parenDepth > 0) parenDepth--
                    sb.append(ch)
                }
                in delimiters -> {
                    if (parenDepth == 0) {
                        result.add(sb.toString())
                        sb.clear()
                    } else {
                        sb.append(ch)
                    }
                }
                else -> sb.append(ch)
            }
        }
        if (sb.isNotEmpty()) {
            result.add(sb.toString())
        }
        return result
    }

    /**
     * Normalized Persian comparison key for detecting duplicate Persian translations
     * (ignores ZWNJ vs space, Arabic/Persian Yeh/Kaf/Alef, Ezafe ه‌ی vs ه, and punctuation).
     */
    fun persianDedupeKey(text: String?): String {
        if (text.isNullOrBlank()) return ""
        var s = cleanText(text).lowercase(Locale.ROOT)
            .replace('ة', 'ه')
            .replace('ؤ', 'و')
            .replace('إ', 'ا')
            .replace('أ', 'ا')
            .replace('آ', 'ا')
            .replace("هٔ", "ه")
            .replace("الآن", "الان")
        s = EZAFE_HEH_YEH_REGEX.replace(s, "ه")
        s = ARABIC_PERSIAN_DIACRITICS_REGEX.replace(s, "")
        return PERSIAN_NON_ALNUM_REGEX.replace(s, "")
    }

    /**
     * Rejoins broken parentheses, strips redundant gender-only tags, splits combined non-sentence
     * translations whose subparts duplicate existing items, and removes duplicate Persian translations.
     */
    fun deduplicatePersianTranslations(translations: List<String>): List<String> {
        if (translations.isEmpty()) return emptyList()

        // 1. Clean and rejoin adjacent items with unbalanced parentheses e.g. ["بیمار (مذکر", "مؤنث)"]
        val rawCleaned = translations.map { cleanText(it) }.filter { it.isNotBlank() }
        if (rawCleaned.isEmpty()) return emptyList()

        val parenMerged = mutableListOf<String>()
        var i = 0
        while (i < rawCleaned.size) {
            var cur = rawCleaned[i]
            while (cur.count { it == '(' } > cur.count { it == ')' } && i + 1 < rawCleaned.size) {
                i++
                cur = "$cur، ${rawCleaned[i]}"
            }
            // Strip redundant gender-only parentheticals e.g. "(مذکر، مؤنث)" or "(مذکر / مؤنث)"
            val strippedGenderParen = cleanText(GENDER_PAREN_ONLY_REGEX.replace(cur, ""))
            if (strippedGenderParen.isNotBlank()) {
                parenMerged.add(strippedGenderParen)
            } else {
                parenMerged.add(cur)
            }
            i++
        }

        // 2. If both "X مرد" and "X زن" exist in the same concept, collapse them to "X"
        val strippedGenderMap = parenMerged.map { item ->
            val match = TRAILING_GENDER_WORD_REGEX.find(item)
            if (match != null) {
                val base = cleanText(item.substring(0, match.range.first))
                val gender = cleanText(match.groupValues[1])
                Triple(item, base, gender)
            } else {
                Triple(item, item, "")
            }
        }
        val baseToGenders = strippedGenderMap.filter { it.third.isNotEmpty() }
            .groupBy({ persianDedupeKey(it.second) }, { it.third })
        val genderCollapsed = strippedGenderMap.map { (orig, base, gender) ->
            val gendersForBase = baseToGenders[persianDedupeKey(base)]?.toSet().orEmpty()
            if (gender.isNotEmpty() && base.isNotBlank() &&
                (("مرد" in gendersForBase && "زن" in gendersForBase) ||
                 ("مذکر" in gendersForBase && "مؤنث" in gendersForBase) ||
                 strippedGenderMap.any { it.third.isEmpty() && persianDedupeKey(it.first) == persianDedupeKey(base) })
            ) {
                base
            } else {
                orig
            }
        }

        // 3. Expand combined items ("A / B" or "A، B" or "A؛ B") when they are word/phrase lists or overlap with other translations
        val atomicCandidates = mutableListOf<String>()
        val allIndividualKeys = genderCollapsed.map { persianDedupeKey(it) }.toSet()
        for (item in genderCollapsed) {
            val hasSpacedSlash = SLASH_SURROUNDED_BY_SPACE.containsMatchIn(item)
            val delimiters = if (hasSpacedSlash) setOf('،', ',', ';', '؛', '/') else setOf('،', ',', ';', '؛')
            val subParts = splitOutsideParens(item, delimiters)
                .map { cleanText(it) }
                .filter { it.isNotBlank() }
            if (subParts.size > 1) {
                val isSentence = item.endsWith(".") || item.endsWith("؟") || item.endsWith("?") || item.endsWith("!") ||
                    item.split(WHITESPACE_REGEX).size >= 6
                val anySubPartAlreadyExists = subParts.any { persianDedupeKey(it) in allIndividualKeys }
                if (!isSentence || anySubPartAlreadyExists) {
                    atomicCandidates.addAll(subParts)
                } else {
                    atomicCandidates.add(item)
                }
            } else {
                atomicCandidates.add(item)
            }
        }

        // 4. Deduplicate by normalized Persian key (preferring proper ZWNJ and standard spelling)
        fun qualityScore(s: String): Int {
            var score = 0
            if (s.contains('\u200C')) score += 5
            if (Regex("""ه\s+ی(?:\s|$)""").containsMatchIn(s)) score -= 5
            if (s.contains("الآن")) score -= 2
            return score
        }

        fun colloquialNormalizedKey(s: String): String {
            val unified = s
                .replace("مگه", "مگر")
                .replace("دیگه", "دیگر")
                .replace("می‌خواد", "می‌خواهد")
                .replace("میخواد", "می‌خواهد")
            return persianDedupeKey(unified)
        }

        val deduped = mutableListOf<String>()
        val keyToIndex = mutableMapOf<String, Int>()
        for (candidate in atomicCandidates) {
            val key = colloquialNormalizedKey(candidate)
            if (key.isEmpty()) continue
            val existingIdx = keyToIndex[key]
            if (existingIdx == null) {
                keyToIndex[key] = deduped.size
                deduped.add(candidate)
            } else if (qualityScore(candidate) > qualityScore(deduped[existingIdx])) {
                deduped[existingIdx] = candidate
            }
        }

        // 5. Collapse duplicate base headwords before parentheses (e.g., "X" + "X (توضیح)" or multiple "X (توضیح ۱)" + "X (توضیح ۲)")
        val baseCollapsed = mutableListOf<String>()
        val seenBaseKeys = mutableSetOf<String>()
        val bareKeys = deduped.filter { !it.contains('(') }.map { persianDedupeKey(it) }.toSet()
        for (item in deduped) {
            val baseText = PARENTHETICAL_BLOCK_REGEX.replace(item, "").trim()
            val baseKey = persianDedupeKey(baseText)
            if (baseKey.isEmpty()) {
                baseCollapsed.add(item)
                continue
            }
            if (item.contains('(') && baseKey in bareKeys) {
                continue
            }
            if (baseKey in seenBaseKeys) {
                continue
            }
            seenBaseKeys.add(baseKey)
            baseCollapsed.add(item)
        }
        val afterBaseCollapse = if (baseCollapsed.isNotEmpty()) baseCollapsed else deduped

        // 6. Remove redundant compound translations ("A و B" or "A یا B") when A or B already exists as a standalone translation
        if (afterBaseCollapse.size > 1) {
            val standaloneKeys = afterBaseCollapse
                .map { persianDedupeKey(PARENTHETICAL_BLOCK_REGEX.replace(it, "")) }
                .filter { it.isNotEmpty() }
                .toSet()
            val usedCompoundParts = mutableSetOf<String>()
            val prunedCompounds = mutableListOf<String>()
            for ((idx, item) in afterBaseCollapse.withIndex()) {
                val base = PARENTHETICAL_BLOCK_REGEX.replace(item, "").trim()
                val baseKey = persianDedupeKey(base)
                val wordCount = base.split(WHITESPACE_REGEX).count { it.isNotBlank() }
                if ((base.contains(" و ") || base.contains(" یا ")) && wordCount <= 5) {
                    val parts = base.split(PERSIAN_COMPOUND_SPLIT_REGEX).map { it.trim() }.filter { it.isNotEmpty() }
                    if (parts.size >= 2) {
                        val partKeys = parts.map { persianDedupeKey(it) }.filter { it.isNotEmpty() }
                        val matchesStandalone = partKeys.any { it in standaloneKeys && it != baseKey }
                        val matchesPreviousCompound = partKeys.any { it.length >= 3 && it in usedCompoundParts }
                        val allPartsStandalone = partKeys.all { it in standaloneKeys && it != baseKey }
                        val remainingCount = prunedCompounds.size + (afterBaseCollapse.size - idx - 1)
                        if (allPartsStandalone && remainingCount >= 1) {
                            continue
                        }
                        if ((matchesStandalone || matchesPreviousCompound) && remainingCount >= 2) {
                            continue
                        }
                        partKeys.filter { it.length >= 3 }.forEach { usedCompoundParts.add(it) }
                    }
                }
                prunedCompounds.add(item)
            }
            if (prunedCompounds.isNotEmpty()) {
                return prunedCompounds
            }
        }

        return afterBaseCollapse
    }

    fun splitTranslations(text: String?): List<String> {
        if (text.isNullOrBlank()) return emptyList()
        val lines = text.split('\n').map { cleanText(it) }.filter { it.isNotBlank() }
        val rawResult = mutableListOf<String>()

        for (line in lines) {
            val looksLikeSentence = line.endsWith(".") || line.endsWith("؟") || line.endsWith("?") || line.endsWith("!") ||
                line.split(WHITESPACE_REGEX).size >= 6
            val primarySegments = if (looksLikeSentence) {
                splitOutsideParens(line, setOf(';', '؛')).map { cleanText(it) }.filter { it.isNotBlank() }
            } else {
                splitOutsideParens(line, setOf('،', ',', ';', '؛')).map { cleanText(it) }.filter { it.isNotBlank() }
            }

            for (seg in primarySegments) {
                val slashParts = splitOutsideParens(seg, setOf('/')).map { cleanText(it) }.filter { it.isNotBlank() }
                if (slashParts.size > 1) {
                    if (SLASH_SURROUNDED_BY_SPACE.containsMatchIn(seg)) {
                        // Only split on " / " if it is not breaking a sentence at an inline word pair
                        val segIsSentence = seg.endsWith(".") || seg.endsWith("؟") || seg.endsWith("?") || seg.endsWith("!")
                        val firstHasEndPunct = slashParts.first().let { it.endsWith(".") || it.endsWith("؟") || it.endsWith("?") || it.endsWith("!") }
                        if (segIsSentence && !firstHasEndPunct && slashParts.any { it.split(WHITESPACE_REGEX).size <= 2 }) {
                            rawResult.add(seg)
                        } else {
                            rawResult.addAll(slashParts)
                        }
                    } else {
                        val tokens = seg.split(WHITESPACE_REGEX).filter { it.isNotBlank() }
                        if (tokens.size > 2) {
                            rawResult.add(seg)
                        } else {
                            rawResult.addAll(slashParts)
                        }
                    }
                } else {
                    rawResult.add(seg)
                }
            }
        }

        return deduplicatePersianTranslations(rawResult)
    }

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

    private val SPACE_BEFORE_EXCLAMATION_REGEX = Regex("""\s+!$""")

    /**
     * Checks and normalizes Spanish punctuation corruptions:
     * 1. Replaces leading regular "!" or "?" with Spanish inverted "¡" or "¿" (e.g., "!No respira!" -> "¡No respira!")
     * 2. Fixes mismatched opening/closing marks (e.g., "¿qué nervios!" -> "¡qué nervios!", "¡Cómo estás?" -> "¿Cómo estás?")
     * 3. Replaces corrupted trailing "¿" or ";¿" with correct closing "?" and trailing "¡" or ";¡" with "!"
     * 4. Trims space after opening "¿" or "¡" and before closing "?" or "!"
     * 5. Ensures Spanish sentences starting with "¿" end with "?" and starting with "¡" end with "!"
     * 6. Prepends missing opening "¿" or "¡" for Spanish sentences ending with "?" or "!" (e.g., "Hasta mañana!" -> "¡Hasta mañana!")
     * 7. Strips trailing stray delimiters like stray semicolons or colons
     */
    private fun cleanFieldEdges(value: String, modifications: MutableList<String>): String {
        if (URL_OR_PATH_REGEX.containsMatchIn(value)) return value
        val cleaned = value.replace(Regex("""^(?:[•-]\s+|[/*]+\s*|_{2,}\s*)+"""), "")
            .replace(Regex("""[/\s*]+$|_{2,}$"""), "").trim()
        if (cleaned == value || cleaned.none { it.isLetterOrDigit() }) return value
        modifications.add("حذف نشانهٔ اضافی ابتدا یا انتهای متن")
        return cleaned
    }

    fun normalizeSpanishPunctuation(input: String): Pair<String, List<String>> {
        var text = input.trim()
        val modifications = mutableListOf<String>()
        text = cleanFieldEdges(text, modifications)
        val isLatin = !isRtlText(text) && text.any { it in 'A'..'Z' || it in 'a'..'z' || it in '\u00C0'..'\u00FF' }

        // 1. Convert leading regular "!" or "?" on Spanish/Latin text to inverted "¡" or "¿"
        if (isLatin && text.startsWith("!") && text.length > 1) {
            text = "¡" + text.substring(1).trimStart()
            modifications.add("تبدیل علامت تعجب آغازین (!) به علامت تعجب معکوس اسپانیایی (¡)")
        } else if (isLatin && text.startsWith("?") && text.length > 1) {
            text = "¿" + text.substring(1).trimStart()
            modifications.add("تبدیل علامت سؤال آغازین (?) به علامت سؤال معکوس اسپانیایی (¿)")
        }

        // 2. Remove space after opening inverted punctuation
        if (text.startsWith("¿ ") || text.startsWith("¡ ")) {
            val mark = text[0]
            text = mark + text.substring(1).trimStart()
            modifications.add("حذف فاصله بعد از علامت آغازین اسپانیایی ($mark)")
        }

        // 3. Fix corrupted trailing inverted question mark: ";¿" or ",¿" or " ¿" or "¿" at end
        if (TRAILING_INVERTED_QUESTION_REGEX.containsMatchIn(text)) {
            text = TRAILING_INVERTED_QUESTION_REGEX.replace(text, "?").trim()
            modifications.add("اصلاح علامت سؤال اسپانیایی و تبدیل ;¿ پایانی به ?")
        } else if (text.endsWith("¿") && text.length > 1) {
            text = text.substring(0, text.length - 1).trimEnd() + "?"
            modifications.add("اصلاح علامت سؤال معکوس پایانی به ?")
        }

        // 4. Fix corrupted trailing inverted exclamation mark: ";¡" or ",¡" or " ¡" or "¡" at end
        if (TRAILING_INVERTED_EXCLAMATION_REGEX.containsMatchIn(text)) {
            text = TRAILING_INVERTED_EXCLAMATION_REGEX.replace(text, "!").trim()
            modifications.add("اصلاح علامت تعجب اسپانیایی و تبدیل ;¡ پایانی به !")
        } else if (text.endsWith("¡") && text.length > 1) {
            text = text.substring(0, text.length - 1).trimEnd() + "!"
            modifications.add("اصلاح علامت تعجب معکوس پایانی به !")
        }

        // 5. Fix mismatched opening and closing marks (e.g., "¿qué nervios!" -> "¡qué nervios!" or "¡Dónde estás?" -> "¿Dónde estás?")
        if (text.startsWith("¿") && text.endsWith("!") && !text.contains("?")) {
            text = "¡" + text.substring(1)
            modifications.add("اصلاح عدم تطابق علامت آغازین و پایانی (تبدیل ¿ به ¡)")
        } else if (text.startsWith("¡") && text.endsWith("?") && !text.contains("!")) {
            text = "¿" + text.substring(1)
            modifications.add("اصلاح عدم تطابق علامت آغازین و پایانی (تبدیل ¡ به ¿)")
        }

        // 5b. Fix duplicate opening inverted mark before a comma clause (e.g., "¿Por favor, ¿puedes...?" -> "Por favor, ¿puedes...?")
        if (text.startsWith("¿") && text.indexOf('¿', 1) != -1 && text.count { it == '?' } <= 1) {
            text = text.substring(1).trimStart()
            modifications.add("حذف علامت سؤال معکوس تکراری در ابتدای عبارت")
        } else if (text.startsWith("¡") && text.indexOf('¡', 1) != -1 && text.count { it == '!' } <= 1) {
            text = text.substring(1).trimStart()
            modifications.add("حذف علامت تعجب معکوس تکراری در ابتدای عبارت")
        }

        // 6. Handle Spanish questions ("¿...?")
        if (text.startsWith("¿")) {
            if (SPACE_BEFORE_QUESTION_REGEX.containsMatchIn(text)) {
                text = SPACE_BEFORE_QUESTION_REGEX.replace(text, "?")
            }
            if (TRAILING_SEMI_OR_COMMA_REGEX.containsMatchIn(text) && !text.endsWith("?")) {
                text = TRAILING_SEMI_OR_COMMA_REGEX.replace(text, "?").trim()
                modifications.add("اصلاح علامت سؤال در انتهای جمله سؤالی اسپانیایی")
            } else if (!text.endsWith("?") && !text.endsWith(".") && !text.endsWith("!")) {
                text = "$text?"
                modifications.add("افزودن علامت سؤال پایانی برای پرسش اسپانیایی")
            }
        } else if (text.endsWith("?") && isLatin && !text.contains("¿")) {
            if (SPACE_BEFORE_QUESTION_REGEX.containsMatchIn(text)) {
                text = SPACE_BEFORE_QUESTION_REGEX.replace(text, "?")
            }
            val dotIdx = text.lastIndexOf(". ")
            text = if (dotIdx != -1 && dotIdx + 2 < text.length) {
                text.substring(0, dotIdx + 2) + "¿" + text.substring(dotIdx + 2).trimStart()
            } else {
                "¿$text"
            }
            modifications.add("افزودن علامت سؤال معکوس آغازین (¿) برای جمله سؤالی اسپانیایی")
        }

        // 7. Handle Spanish exclamations ("¡...!")
        if (text.startsWith("¡")) {
            if (SPACE_BEFORE_EXCLAMATION_REGEX.containsMatchIn(text)) {
                text = SPACE_BEFORE_EXCLAMATION_REGEX.replace(text, "!")
            }
            if (TRAILING_SEMI_OR_COMMA_REGEX.containsMatchIn(text) && !text.endsWith("!")) {
                text = TRAILING_SEMI_OR_COMMA_REGEX.replace(text, "!").trim()
                modifications.add("اصلاح علامت تعجب در انتهای جمله تعجبی اسپانیایی")
            } else if (!text.endsWith("!") && !text.endsWith("?") && !text.endsWith(".")) {
                text = "$text!"
                modifications.add("افزودن علامت تعجب پایانی (!) برای عبارت تعجبی اسپانیایی")
            }
        } else if (text.endsWith("!") && isLatin && !text.contains("¡")) {
            if (SPACE_BEFORE_EXCLAMATION_REGEX.containsMatchIn(text)) {
                text = SPACE_BEFORE_EXCLAMATION_REGEX.replace(text, "!")
            }
            val dotIdx = text.lastIndexOf(". ")
            text = if (dotIdx != -1 && dotIdx + 2 < text.length) {
                text.substring(0, dotIdx + 2) + "¡" + text.substring(dotIdx + 2).trimStart()
            } else {
                "¡$text"
            }
            modifications.add("افزودن علامت تعجب معکوس آغازین (¡) برای عبارت تعجبی اسپانیایی")
        }

        // 8. Strip trailing stray delimiters like ";" or "؛" or ":" or stray comma/hyphen/slash
        if (!URL_OR_PATH_REGEX.containsMatchIn(text) && TRAILING_DANGLING_DELIMITERS_REGEX.containsMatchIn(text)) {
            val cleaned = TRAILING_DANGLING_DELIMITERS_REGEX.replace(text, "").trim()
            if (cleaned.any { it.isLetterOrDigit() }) {
                text = cleaned
                modifications.add("حذف علامت یا جداکننده زائد از انتهای متن")
            }
        }

        return Pair(text, modifications)
    }

    private val LATIN_COMMA_IN_PERSIAN_REGEX = Regex("""([\u0600-\u06FF])\s*,\s*""")
    private val PERSIAN_MI_SPACE_REGEX = Regex("""(^|[\s(«،])(ن?می)\s+(?=[\u0621-\u06CC]{2,})""")
    private val PERSIAN_MI_ATTACHED_VERB_REGEX = Regex(
        """(^|[\s(«،])(ن?می)(شود|شوند|شوم|شوی|شویم|شوید|کنم|کنی|کند|کنیم|کنید|کنند|دهم|دهی|دهد|دهیم|دهید|دهند|روم|روی|رود|رویم|روید|روند|آیم|آیی|آید|آییم|آیید|آیند|گویم|گویی|گوید|گوییم|گویید|گویند|گیرم|گیری|گیرد|گیریم|گیرید|گیرند|توانم|توانی|تواند|توانیم|توانید|توانند|خواهم|خواهی|خواهد|خواهیم|خواهید|خواهند|خواد|خوان|دانم|دانی|داند|دانیم|دانید|دانند|بینم|بینی|بیند|بینیم|بینید|بینند|گذارم|گذاری|گذارد|گذاریم|گذارید|گذارند|رسد|رسند|زند|زنند|خورم|خوری|خورد|خوریم|خورید|خورند|برم|بری|برد|بریم|برید|برند|دارم|داری|دارد|داریم|دارید|دارند)(?=$|[\s)»!؟.،؛])"""
    )
    private val PERSIAN_HA_SPACE_REGEX = Regex("""(^|[\s(«،])([\u0621-\u06CC]{2,})\s+(ها(?:ی(?:ی|م|ت|ش|مان|تان|شان)?)?)(?=$|[\s)»!؟.،؛])""")
    private val PERSIAN_TAR_SPACE_REGEX = Regex("""(^|[\s(«،])([\u0621-\u06CC]{2,})\s+(تر(?:ین)?)(?=$|[\s)»!؟.،؛])""")
    private val PERSIAN_STOPWORDS_BEFORE_SUFFIX = setOf(
        "از", "به", "در", "با", "تا", "که", "بر", "بی", "هر", "چه", "نه", "آن", "این", "هم", "یا"
    )
    private val TRAILING_PAREN_IN_PERSIAN_REGEX = Regex("""^(.*?)\s*(\([^\(\)]+\))\s*$""")

    // Stems ending in silent 'ه' where stripped ZWNJ turns 'ه‌ای' into 'های' (e.g. 'رایانهای' -> 'رایانه‌ای', 'حرفهای' -> 'حرفه‌ای')
    private val PERSIAN_SILENT_HEH_EI_REGEX = Regex(
        """(^|[\s(«،])(رایانه|جاده|حرفه|بیمه|سابقه|ویژه|روزمره|فاصله|مجموعه|منطقه|ثانیه|دقیقه|وسیله|جریمه|نقره|قهوه|شیشه|هفته|حاشیه|زاویه|لایه|پایه|رشته|صفحه|صحنه|نقطه|حلقه|قطعه|طبقه|درجه|رتبه|مرحله|مسابقه|مقایسه|معامله|محاسبه|مصاحبه|مشاهده|مطالعه|مراجعه|ملاحظه|معاینه|مشاوره|مذاکره|مکاتبه|مبادله|مداخله|مقابله|مواجهه|محاکمه|پروانه|کارخانه|زباله|مجله|مقاله|رساله|حواله|اداره|ستاره|شماره|اجاره|اشاره|قاره|چاره|سواره|پیاده|شبکه|برنامه|سامانه|کارنامه|بودجه|نتیجه|وظیفه|هزینه|زمینه|نمونه|گزینه|کمیته|حادثه|فاجعه|ضایعه|واسطه|رابطه|ضابطه|قاعده|فایده|پدیده|عقیده|نماینده|راننده|خواننده|نویسنده|فروشنده|گیرنده|فرستنده|سازنده|تازه|ساده|آماده|اراده|ماده|[آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,}نده|[آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,}انه)ای(?=$|[\s)»!؟.،؛])"""
    )

    // Attached plural suffix 'ها' / 'های' without ZWNJ after a dual-joining Persian letter on stems >= 3 chars (e.g. 'فرکانسها' -> 'فرکانس‌ها')
    private val PERSIAN_ATTACHED_PLURAL_HA_REGEX = Regex(
        """(^|[\s(«،])([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی\u200C]{2,}[بپتثجچحخسشصضطظعغفقکگلمنهی])(ها(?:یی|یم|یت|یش|یمان|یتان|یشان)?)(?=$|[\s)»!؟.،؛])"""
    )
    private val PERSIAN_NON_PLURAL_HA_WORDS = setOf(
        "تنها", "آنها", "اینها", "منتها", "انتها", "اشتها", "بی\u200Cانتها", "بیانتها", "ناانتها",
        "بها", "گران\u200Cبها", "گرانبها", "اجاره\u200Cبها", "اجارهبها", "کم\u200Cبها", "پربها", "بی\u200Cبها",
        "نهایت", "بی\u200Cنهایت", "بینهایت"
    )

    // Attached passive participle suffix 'شده' / 'نشده' without ZWNJ after a joining letter (e.g. 'سیستمیشده' -> 'سیستمی‌شده', 'تاییدشده' -> 'تاییدشده')
    private val PERSIAN_ATTACHED_SHODEH_REGEX = Regex(
        """(^|[\s(«،])([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی\u200C]*[بپتثجچحخسشصضطظعغفقکگلمنهی])(ن?شده)(?=$|[\s)»!؟.،؛])"""
    )

    // Attached compound second elements after a dual-joining letter where ZWNJ was stripped during copy-paste
    private val PERSIAN_ATTACHED_COMPOUND_SUFFIX_REGEX = Regex(
        """(^|[\s(«،])([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی\u200C]*[بپتثجچحخسشصضطظعغفقکگلمنهی])(گذاری|گذار|شناختی|شناسی|کشی)(?=$|[\s)»!؟.،؛])"""
    )

    // Exact common compound words whose ZWNJ is frequently stripped in PDF/web copy-paste
    private val PERSIAN_ZWNJ_COMPOUND_REPLACEMENTS: List<Pair<Regex, String>> = listOf(
        Regex("""(^|[\s(«،])روان(گردان|تنی|پزشک|پزشکی|درمانی)(?=$|[\s)»!؟.،؛])""") to "$1روان\u200C$2",
        Regex("""(^|[\s(«،])(اتومبیل|موتور|کشتی|دوچرخه)(رانی)(?=$|[\s)»!؟.،؛])""") to "$1$2\u200C$3",
        Regex("""(^|[\s(«،])کم(توان|درآمد|خطر|مصرف|نور|فشار|عمق|عرض|سرعت|حجم|ارزش|اهمیت|سابقه|تجربه)(?=$|[\s)»!؟.،؛])""") to "$1کم\u200C$2",
        Regex("""(^|[\s(«،])تمام(خطر|وقت|عیار|قد|صفحه|اتوماتیک)(?=$|[\s)»!؟.،؛])""") to "$1تمام\u200C$2",
        Regex("""(^|[\s(«،])(نیمه|پاره)(وقت)(?=$|[\s)»!؟.،؛])""") to "$1$2\u200C$3",
        Regex("""(^|[\s(«،])صورت(جلسه|حساب|مجلس|وضعیت)(?=$|[\s)»!؟.،؛])""") to "$1صورت\u200C$2",
        Regex("""(^|[\s(«،])(بیمه|آیین|توافق|پرسش|پایان|وصیت|رضایت|شکایت|شهادت|وکالت|ضمانت|امانت|اساس|دعوت|تقدیر|صلح|عهد)(نامه)(?=$|[\s)»!؟.،؛])""") to "$1$2\u200C$3",
        Regex("""(^|[\s(«،])(زمین|آتش|چشم|سخت|گوشه|بهانه|نتیجه|تصمیم|اندازه|فاصله|نفس|موضع)(گیر|گیری)(?=$|[\s)»!؟.،؛])""") to "$1$2\u200C$3",
        Regex("""(^|[\s(«،])(یدک|لوله|سیم|دست|نفس|بار)(کش)(?=$|[\s)»!؟.،؛])""") to "$1$2\u200C$3",
        Regex("""(^|[\s(«،])(سواره|پیاده)(رو)(?=$|[\s)»!؟.،؛])""") to "$1$2\u200C$3",
        Regex("""(^|[\s(«،])زیست(محیطی|بوم|فناوری|کره)(?=$|[\s)»!؟.،؛])""") to "$1زیست\u200C$2",
        Regex("""(^|[\s(«،])پایه(یک|دو|سه)(?=$|[\s)»!؟.،؛])""") to "$1پایه\u200C$2",
        Regex("""(^|[\s(«،])حملونقل(?=$|[\s)»!؟.،؛])""") to "$1حمل\u200Cونقل",
        Regex("""(^|[\s(«،])ضمانتاجرا(?=$|[\s)»!؟.،؛])""") to "$1ضمانت\u200Cاجرا",
        Regex("""(^|[\s(«،])سیسی(?=$|[\s)»!؟.،؛])""") to "$1سی\u200Cسی"
    )

    /**
     * Normalizes Persian translation orthography and aligns punctuation with its Spanish counterpart:
     * 1. Converts Arabic Yeh/Kaf and Latin '?' or ',' in Persian text to standard Persian 'ی', 'ک', '؟', '،'
     * 2. Applies half-space (ZWNJ) to verbal prefixes ('می‌', 'نمی‌'), plural/comparative suffixes ('‌ها', '‌تر', '‌ترین'),
     *    and restores stripped ZWNJ in compound/suffixed words (e.g. 'رایانهای' -> 'رایانه‌ای', 'فرکانسها' -> 'فرکانس‌ها', 'سیستمیشده' -> 'سیستمی‌شده')
     * 3. Strips redundant trailing period '.' from single-word or short non-sentence translations (e.g., "قبوله." -> "قبوله")
     * 4. Aligns question ('؟') and exclamation ('!') marks with the Spanish source sentence
     */
    fun normalizePersianTranslation(
        rawPersian: String,
        spanishSourceText: String? = null
    ): Pair<String, List<String>> {
        var text = cleanText(rawPersian)
        if (text.isBlank()) return Pair("", emptyList())
        val modifications = mutableListOf<String>()

        text = cleanFieldEdges(text, modifications)
        if (isRtlText(text) || startsWithPersianScript(text)) {
            if (text.contains('?')) {
                text = text.replace('?', '؟')
                modifications.add("تبدیل علامت سؤال لاتین (?) به علامت سؤال فارسی (؟)")
            }
            if (LATIN_COMMA_IN_PERSIAN_REGEX.containsMatchIn(text)) {
                text = LATIN_COMMA_IN_PERSIAN_REGEX.replace(text, "$1، ")
                modifications.add("تبدیل ویرگول لاتین به ویرگول فارسی (،)")
            }

            // 1. Half-space (ZWNJ) for verbal prefix می / نمی
            val afterMiSpace = PERSIAN_MI_SPACE_REGEX.replace(text, "$1$2\u200C")
            val afterMiAttached = PERSIAN_MI_ATTACHED_VERB_REGEX.replace(afterMiSpace, "$1$2\u200C$3")
            if (afterMiAttached != text) {
                text = afterMiAttached
                modifications.add("اصلاح نیم‌فاصله پیشوند فعل (می‌ / نمی‌)")
            }

            // 2. Restore stripped ZWNJ in silent-Heh + 'ای' adjectives/nouns (e.g. 'رایانهای' -> 'رایانه‌ای', 'حرفهای' -> 'حرفه‌ای')
            val afterSilentHehEi = PERSIAN_SILENT_HEH_EI_REGEX.replace(text, "$1$2\u200Cای")
            if (afterSilentHehEi != text) {
                text = afterSilentHehEi
                modifications.add("اصلاح نیم‌فاصله پسوند یای نسبت/نکره (ه‌ای)")
            }

            // 3. Half-space (ZWNJ) for spaced or attached plural suffix ها / های
            val afterHaSpace = PERSIAN_HA_SPACE_REGEX.replace(text) { m ->
                val leading = m.groupValues[1]
                val stem = m.groupValues[2]
                val suffix = m.groupValues[3]
                if (stem in PERSIAN_STOPWORDS_BEFORE_SUFFIX) {
                    m.value
                } else {
                    "$leading$stem\u200C$suffix"
                }
            }
            val afterHaAttached = PERSIAN_ATTACHED_PLURAL_HA_REGEX.replace(afterHaSpace) { m ->
                val leading = m.groupValues[1]
                val stem = m.groupValues[2]
                val suffix = m.groupValues[3]
                val fullWord = stem + suffix
                if (fullWord in PERSIAN_NON_PLURAL_HA_WORDS ||
                    fullWord.endsWith("بها") ||
                    fullWord.endsWith("نهایت") ||
                    stem in PERSIAN_STOPWORDS_BEFORE_SUFFIX
                ) {
                    m.value
                } else {
                    "$leading$stem\u200C$suffix"
                }
            }
            if (afterHaAttached != text) {
                text = afterHaAttached
                modifications.add("اصلاح نیم‌فاصله پسوند جمع (‌ها)")
            }

            // 4. Half-space (ZWNJ) for comparative suffix تر / ترین
            val afterTar = PERSIAN_TAR_SPACE_REGEX.replace(text) { m ->
                val leading = m.groupValues[1]
                val stem = m.groupValues[2]
                val suffix = m.groupValues[3]
                if (stem in PERSIAN_STOPWORDS_BEFORE_SUFFIX) {
                    m.value
                } else {
                    "$leading$stem\u200C$suffix"
                }
            }
            if (afterTar != text) {
                text = afterTar
                modifications.add("اصلاح نیم‌فاصله پسوند صفت برتری (‌تر / ‌ترین)")
            }

            // 5. Restore stripped ZWNJ in attached passive participles ('سیستمیشده' -> 'سیستمی‌شده') and compound suffixes ('پلاکگذاری' -> 'پلاک‌گذاری')
            val afterShodeh = PERSIAN_ATTACHED_SHODEH_REGEX.replace(text) { m ->
                val leading = m.groupValues[1]
                val stem = m.groupValues[2]
                val suffix = m.groupValues[3]
                if (stem.length < 2 || stem == "نا" || stem.endsWith("\u200Cن")) {
                    m.value
                } else {
                    "$leading$stem\u200C$suffix"
                }
            }
            val afterCompoundSuffix = PERSIAN_ATTACHED_COMPOUND_SUFFIX_REGEX.replace(afterShodeh) { m ->
                val leading = m.groupValues[1]
                val stem = m.groupValues[2]
                val suffix = m.groupValues[3]
                if (stem.length < 2 || (stem == "آب" && suffix == "کشی")) {
                    m.value
                } else {
                    "$leading$stem\u200C$suffix"
                }
            }
            var afterCompounds = afterCompoundSuffix
            for ((regex, replacement) in PERSIAN_ZWNJ_COMPOUND_REPLACEMENTS) {
                afterCompounds = regex.replace(afterCompounds, replacement)
            }
            if (afterCompounds != text) {
                text = afterCompounds
                modifications.add("اصلاح نیم‌فاصله ترکیبات و پسوندهای فارسی")
            }

            // 6. Strip redundant trailing period '.' from single-word or short non-sentence translations
            val esClean = spanishSourceText?.trim() ?: ""
            val isEsQuestion = esClean.startsWith("¿") && esClean.endsWith("?")
            val isEsExclamation = esClean.startsWith("¡") && esClean.endsWith("!")
            val isEsDeclarativeWithDot = esClean.endsWith(".") && !esClean.endsWith("..") &&
                esClean.split(WHITESPACE_REGEX).count { it.isNotBlank() } >= 3

            if (text.endsWith(".") && !text.endsWith("..")) {
                val coreWithoutParens = PARENTHETICAL_BLOCK_REGEX.replace(text.removeSuffix("."), "").trim()
                val wordCount = coreWithoutParens.split(WHITESPACE_REGEX).count { it.isNotBlank() }
                if (wordCount <= 2 || (!isEsDeclarativeWithDot && wordCount <= 3 && !isEsQuestion && !isEsExclamation)) {
                    text = text.removeSuffix(".").trimEnd()
                    modifications.add("حذف نقطه زائد پایانی از ترجمه کوتاه فارسی")
                }
            }

            // 7. Align question ('؟') and exclamation ('!') marks between Spanish and Persian
            if (isEsQuestion && !text.contains("؟")) {
                val parenMatch = TRAILING_PAREN_IN_PERSIAN_REGEX.find(text)
                text = if (parenMatch != null) {
                    val mainPart = parenMatch.groupValues[1].trimEnd('.', '!', '?', '؟', ' ')
                    val parenPart = parenMatch.groupValues[2]
                    "$mainPart؟ $parenPart"
                } else {
                    val trimmedBase = text.trimEnd('.', '!', '?', ' ')
                    "$trimmedBase؟"
                }
                modifications.add("هماهنگ‌سازی علامت سؤال فارسی (؟) با جمله پرسشی اسپانیایی")
            } else if (isEsExclamation && !text.contains("!") && !text.contains("؟")) {
                val parenMatch = TRAILING_PAREN_IN_PERSIAN_REGEX.find(text)
                text = if (parenMatch != null) {
                    val mainPart = parenMatch.groupValues[1].trimEnd('.', '!', '?', '؟', ' ')
                    val parenPart = parenMatch.groupValues[2]
                    "$mainPart! $parenPart"
                } else {
                    val trimmedBase = text.trimEnd('.', '!', '?', ' ')
                    "$trimmedBase!"
                }
                modifications.add("هماهنگ‌سازی علامت تعجب (!) با عبارت تعجبی اسپانیایی")
            }
        }

        return Pair(cleanText(text), modifications.distinct())
    }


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
