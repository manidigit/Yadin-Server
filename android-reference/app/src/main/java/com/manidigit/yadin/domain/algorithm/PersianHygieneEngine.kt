package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.domain.model.EntryType
import java.text.Normalizer

/**
 * Unified Persian (`fa`) hygiene, orthographic normalization, and AI-supervised semantic ZWNJ engine.
 * Contract source of truth: `tests/fixtures/unified_library_audit_contract.json`
 * (mirrored identically in `web/js/domain/persianHygiene.js`).
 *
 * Design principles (3-tier pipeline):
 * 1. Deterministic cleanup & normalization (Arabic ی/ک/ه, ZWNJ collapse, safe usage-tag extraction).
 * 2. AI-supervised semantic verdicts for ambiguous ZWNJ/orthography pairs (curated homograph vs synonym
 *    rules + unambiguous Persian affix spacing + shared-target equivalence check).
 * 3. Only truly broken noise or unresolved non-overlapping ZWNJ / massive unparenthesized WORD blobs
 *    enter the manual review queue — never normal sentences, phrases, acronyms, or dictionary glosses.
 */
object PersianHygieneEngine {

    private const val ZWNJ = '\u200C'
    private const val ZWSP = "\u200B"

    enum class Status {
        CLEAN,
        AMBIGUOUS_COMPOUND_HOLD,
        REJECTED_NOISE
    }

    enum class RejectionReason {
        EMPTY_OR_PUNCT_ONLY,
        SQL_FRAGMENT,
        SPANISH_PROSE_OR_LATIN,
        GRAMMAR_META_EXPLANATION
    }

    enum class ZwnjVerdict {
        AUTO_MERGE,
        KEEP_SEPARATE,
        MANUAL_REVIEW
    }

    data class ZwnjDecision(
        val verdict: ZwnjVerdict,
        val canonicalForm: String? = null,
        val reason: String = ""
    )

    data class CuratedZwnjRule(
        val zwnjCollapsedKey: String,
        val verdict: ZwnjVerdict,
        val canonicalForm: String? = null,
        val rationale: String
    )

    data class PreprocessedPersian(
        val rawText: String,
        val cleanedText: String,
        val headword: String,
        val extractedNote: String?,
        val normalizedKey: String,
        val zwnjCollapsedKey: String,
        val status: Status,
        val rejectionReason: RejectionReason?,
        val hasCompoundDelimiter: Boolean,
        val isModified: Boolean
    )

    private val COMPOUND_DELIMITERS = charArrayOf('،', ',', '/', '؛', ';')

    private val SQL_NOISE_PATTERNS = listOf(
        Regex("\\b(SELECT|INSERT|UPDATE|DELETE|WHERE|FROM|JOIN|VALUES|INTO|COALESCE|HEX|CAST|BINARY)\\b", RegexOption.IGNORE_CASE),
        Regex("[`]|/\\*|\\*/|:=|<>"),
        Regex("^[\\s«»\"'()\\[\\]—–\\-.,،؛:/؟?!]+$"),
        Regex("^[»«]\\s*\\S{0,8}\\s*[«»]?$"),
        Regex("^\\S{1,6}\\s+[«»]$"),
        Regex("^[«»]\\s+\\S{1,6}$"),
        Regex("^»\\s*\\S{1,12}\\s*«$")
    )

    // Real leaked editorial / prompt noise observed in catalog audits
    private val EDITORIAL_NOISE_SUBSTRINGS = listOf(
        "در ادامه، معانی فارسی هر یک از خطوط اسپانیایی",
        "معانی فارسی هر یک از خطوط اسپانیایی",
        "به صورت خط‌به‌خط آورده شده است"
    )

    private val STRICT_META_MARKERS = listOf(
        "فرم جمع:", "شکل جمع:", "توضیح:", "نکته:", "مثال:",
        "معنی اول:", "معنی دوم:"
    )

    private val SAFE_NOTE_KEYWORDS = setOf(
        "مذکر", "مؤنث", "مونث", "جمع", "مفرد", "رسمی", "محاوره", "محاوره‌ای",
        "عامیانه", "ادبی", "مؤدبانه", "مودبانه", "صمیمی", "قدیمی", "اسپانیا", "آمریکای لاتین",
        "پزشکی", "حقوقی", "رانندگی", "فنی", "ورزشی", "مجازاً", "مثال", "اسم", "فعل", "صفت", "قید"
    )

    /**
     * Curated AI-supervised semantic ZWNJ decisions matching
     * `tests/fixtures/unified_library_audit_contract.json`.
     */
    private val CURATED_ZWNJ_RULES: Map<String, CuratedZwnjRule> = mapOf(
        "باقیمانده" to CuratedZwnjRule(
            zwnjCollapsedKey = "باقیمانده",
            verdict = ZwnjVerdict.AUTO_MERGE,
            canonicalForm = "باقی‌مانده",
            rationale = "هم‌معنا (remainder / residue: el resto, el residuo) — استاندارد نیم‌فاصله"
        ),
        "روبهرو" to CuratedZwnjRule(
            zwnjCollapsedKey = "روبهرو",
            verdict = ZwnjVerdict.AUTO_MERGE,
            canonicalForm = "روبه‌رو",
            rationale = "یک کلمه یکسان (delante, frente, opuesto, frontero) — اختلاف فقط در نیم‌فاصله"
        ),
        "صاحبخانه" to CuratedZwnjRule(
            zwnjCollapsedKey = "صاحبخانه",
            verdict = ZwnjVerdict.AUTO_MERGE,
            canonicalForm = "صاحب‌خانه",
            rationale = "هم‌معنا (landlord / homeowner: dueño, casero, propietario) — استاندارد نیم‌فاصله"
        ),
        "گواهینامهرانندگی" to CuratedZwnjRule(
            zwnjCollapsedKey = "گواهینامهرانندگی",
            verdict = ZwnjVerdict.AUTO_MERGE,
            canonicalForm = "گواهی‌نامه رانندگی",
            rationale = "هم‌معنا (driver's license: carnet, permiso de conducir) — استاندارد نیم‌فاصله"
        ),
        "پاسخگو" to CuratedZwnjRule(
            zwnjCollapsedKey = "پاسخگو",
            verdict = ZwnjVerdict.KEEP_SEPARATE,
            canonicalForm = null,
            rationale = "تفاوت معنایی واقعی: پاسخگو (شخص مسئول / el responsable) در برابر پاسخ‌گو (تلفن پیام‌گیر / el contestador)"
        )
    )

    private val SAFE_LATIN_ACRONYMS = setOf(
        "gps", "usb", "abs", "dgt", "tv", "esp", "led", "pin", "vip", "pdf",
        "sms", "wi-fi", "wifi", "bluetooth", "covid", "itv", "vmp", "gap", "ivtm",
        "mma", "a1", "a2", "b1", "b2", "c1", "c2", "co2", "km", "km/h", "euro",
        "n1", "m1", "m2", "m3", "dna", "rna", "pc", "dvd", "cd", "mp3", "hdmi",
        "sim", "atm", "vat", "iva", "dni", "nie", "iban", "url", "http", "https",
        "ok", "am", "pm", "cm", "mm", "kg", "mg", "ml", "db", "kw", "rpm", "hz",
        "uv", "ir", "iq", "eq", "hd", "4k", "3d", "2d", "ai", "app", "email", "e-mail",
        "ph", "b", "d"
    )

    private val TRAILING_PAREN_REGEX = Regex("^(.+?)\\s*\\(([^()]{1,120})\\)\\s*$")
    private val PAREN_BLOCK_REGEX = Regex("\\([^()]*\\)")
    private val LATIN_TOKEN_REGEX = Regex("[A-Za-z\u00C0-\u00FF][A-Za-z0-9\u00C0-\u00FF/\\-]*")
    private val LATIN_RUN_REGEX = Regex("(?:[A-Za-z\u00C0-\u00FF]{2,}\\s+){2,}[A-Za-z\u00C0-\u00FF]{2,}")
    private val PERSIAN_CHAR_REGEX = Regex("[\u0600-\u06FF]")
    private val DIACRITICS_REGEX = Regex("[\u064B-\u065F\u0670]")
    private val MULTI_ZWNJ_REGEX = Regex("$ZWNJ+")
    private val WHITESPACE_REGEX = Regex("\\s+")
    private val AFFIX_MI_REGEX = Regex("(^|\\s)(ن?می)[\u200C\\s]?([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,})")
    private val AFFIX_SUFFIX_REGEX = Regex("([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,})[\u200C\\s]?(های|ها|ترین|تر)(?=\\s|$)")
    private val INVISIBLE_CTRL_REGEX = Regex("[\u200B\u200E\u200F\uFEFF]")
    private val MULTI_ZWNJ_OR_EDGE_ZWNJ_REGEX = Regex("(^$ZWNJ|$ZWNJ$|$ZWNJ{2,})")
    private val EXTRA_SPACE_REGEX = Regex("(\\s{2,}|[\\r\\n\\t]|^\\s+|\\s+$)")
    private val ARABIC_LETTER_REGEX = Regex("[\u064A\u0649\u0643\u0629]")

    fun normalizePersianDisplay(text: String?): String {
        val raw = text ?: ""
        var s = Normalizer.normalize(raw, Normalizer.Form.NFC)
            .replace(ZWSP, "")
            .replace("\u200E", "")
            .replace("\u200F", "")
            .replace("\uFEFF", "")
            .replace('\r', ' ')
            .replace('\n', ' ')
            .replace('\t', ' ')
            .replace('\u064A', '\u06CC')
            .replace('\u0649', '\u06CC')
            .replace('\u0643', '\u06A9')
            .replace('\u0629', '\u0647')
        s = MULTI_ZWNJ_REGEX.replace(s, ZWNJ.toString())
        s = WHITESPACE_REGEX.replace(s, " ").trim { it <= ' ' || it == ZWNJ }
        return s
    }

    fun buildNormalizedKey(text: String?): String {
        val display = normalizePersianDisplay(text)
        val noDiacritics = DIACRITICS_REGEX.replace(display, "")
        return WHITESPACE_REGEX.replace(noDiacritics, " ").trim()
    }

    /**
     * Collapses ONLY whitespace and ZWNJ after Persian char/diacritic/invisible-char normalization.
     * Preserves parentheses `()` and meaningful punctuation so parenthetical glosses like
     * `تراشیدن (چوب یا سنگ)` never collide falsely with `تراشیدن چوب یا سنگ`.
     */
    fun buildZwnjCollapsedKey(text: String?): String {
        val normalized = buildNormalizedKey(text)
        return normalized.replace(ZWNJ.toString(), "").replace(" ", "")
    }

    /**
     * Builds an affix-canonical key (inserting ZWNJ on unambiguous `می‌`/`نمی‌` and `ها`/`های`/`تر`/`ترین` boundaries)
     * strictly for detecting zero-ambiguity morphological spacing duplicates.
     */
    private fun buildAffixCanonicalForm(text: String): String {
        var s = buildNormalizedKey(text)
        s = AFFIX_MI_REGEX.replace(s) { m -> "${m.groupValues[1]}${m.groupValues[2]}$ZWNJ${m.groupValues[3]}" }
        s = AFFIX_SUFFIX_REGEX.replace(s) { m -> "${m.groupValues[1]}$ZWNJ${m.groupValues[2]}" }
        return s
    }

    private fun looksLikeSafeUsageNote(note: String): Boolean {
        if (note.any { it in COMPOUND_DELIMITERS }) return false
        val cleaned = buildNormalizedKey(note)
        if (SAFE_NOTE_KEYWORDS.any { k -> cleaned == k || cleaned.startsWith("$k ") }) {
            return true
        }
        val words = cleaned.split(' ').filter { it.isNotEmpty() }
        return "یا" !in words && words.size <= 2 && words.isNotEmpty() && words.all { it in SAFE_NOTE_KEYWORDS }
    }

    private fun hasDisallowedLatinProse(outsideParens: String): Boolean {
        if (outsideParens.isBlank()) return false
        val tokens = LATIN_TOKEN_REGEX.findAll(outsideParens).map { it.value }.toList()
        if (tokens.isEmpty()) return false
        val nonAcronymTokens = tokens.filter { tok -> tok.lowercase() !in SAFE_LATIN_ACRONYMS }
        if (nonAcronymTokens.isEmpty()) return false
        if (LATIN_RUN_REGEX.containsMatchIn(outsideParens)) return true
        val latinChars = nonAcronymTokens.sumOf { t -> t.count { it.isLetter() } }
        val persianChars = outsideParens.count { it in '\u0600'..'\u06FF' }
        return latinChars > 0 && persianChars > 0 && latinChars > persianChars
    }

    fun preprocess(rawText: String, entryType: EntryType = EntryType.WORD): PreprocessedPersian {
        val cleaned = normalizePersianDisplay(rawText)
        var normKey = buildNormalizedKey(cleaned)
        var zwnjKey = buildZwnjCollapsedKey(cleaned)

        if (cleaned.isEmpty() || !PERSIAN_CHAR_REGEX.containsMatchIn(cleaned)) {
            return PreprocessedPersian(
                rawText = rawText,
                cleanedText = cleaned,
                headword = "",
                extractedNote = null,
                normalizedKey = normKey,
                zwnjCollapsedKey = zwnjKey,
                status = Status.REJECTED_NOISE,
                rejectionReason = RejectionReason.EMPTY_OR_PUNCT_ONLY,
                hasCompoundDelimiter = false,
                isModified = cleaned != rawText
            )
        }

        val openGuillemets = cleaned.count { it == '«' }
        val closeGuillemets = cleaned.count { it == '»' }
        val outsideParens = PAREN_BLOCK_REGEX.replace(cleaned, " ")
        val isWholeStringParenthetical = outsideParens.isBlank()

        if (isWholeStringParenthetical) {
            val innerLatinNonAcronyms = LATIN_TOKEN_REGEX.findAll(cleaned)
                .map { it.value }
                .filter { it.lowercase() !in SAFE_LATIN_ACRONYMS }
                .toList()
            val reason = if (innerLatinNonAcronyms.isNotEmpty()) {
                RejectionReason.SPANISH_PROSE_OR_LATIN
            } else {
                RejectionReason.GRAMMAR_META_EXPLANATION
            }
            return PreprocessedPersian(
                rawText = rawText,
                cleanedText = cleaned,
                headword = "",
                extractedNote = null,
                normalizedKey = normKey,
                zwnjCollapsedKey = zwnjKey,
                status = Status.REJECTED_NOISE,
                rejectionReason = reason,
                hasCompoundDelimiter = false,
                isModified = cleaned != rawText
            )
        }

        if (SQL_NOISE_PATTERNS.any { it.containsMatchIn(outsideParens) } || openGuillemets != closeGuillemets) {
            return PreprocessedPersian(
                rawText = rawText,
                cleanedText = cleaned,
                headword = "",
                extractedNote = null,
                normalizedKey = normKey,
                zwnjCollapsedKey = zwnjKey,
                status = Status.REJECTED_NOISE,
                rejectionReason = RejectionReason.SQL_FRAGMENT,
                hasCompoundDelimiter = false,
                isModified = cleaned != rawText
            )
        }

        if (EDITORIAL_NOISE_SUBSTRINGS.any { it in cleaned }) {
            return PreprocessedPersian(
                rawText = rawText,
                cleanedText = cleaned,
                headword = "",
                extractedNote = null,
                normalizedKey = normKey,
                zwnjCollapsedKey = zwnjKey,
                status = Status.REJECTED_NOISE,
                rejectionReason = RejectionReason.GRAMMAR_META_EXPLANATION,
                hasCompoundDelimiter = false,
                isModified = cleaned != rawText
            )
        }

        if (hasDisallowedLatinProse(outsideParens)) {
            return PreprocessedPersian(
                rawText = rawText,
                cleanedText = cleaned,
                headword = "",
                extractedNote = null,
                normalizedKey = normKey,
                zwnjCollapsedKey = zwnjKey,
                status = Status.REJECTED_NOISE,
                rejectionReason = RejectionReason.SPANISH_PROSE_OR_LATIN,
                hasCompoundDelimiter = false,
                isModified = cleaned != rawText
            )
        }

        if (STRICT_META_MARKERS.any { cleaned.startsWith(it) || " $it" in cleaned }) {
            return PreprocessedPersian(
                rawText = rawText,
                cleanedText = cleaned,
                headword = "",
                extractedNote = null,
                normalizedKey = normKey,
                zwnjCollapsedKey = zwnjKey,
                status = Status.REJECTED_NOISE,
                rejectionReason = RejectionReason.GRAMMAR_META_EXPLANATION,
                hasCompoundDelimiter = false,
                isModified = cleaned != rawText
            )
        }

        var headword = cleaned
        var extractedNote: String? = null
        val parenMatch = TRAILING_PAREN_REGEX.matchEntire(cleaned)
        if (parenMatch != null) {
            val candHead = parenMatch.groupValues[1].trim()
            val candNote = parenMatch.groupValues[2].trim()
            if (candHead.isNotEmpty() && looksLikeSafeUsageNote(candNote)) {
                headword = candHead
                extractedNote = candNote
                normKey = buildNormalizedKey(headword)
                zwnjKey = buildZwnjCollapsedKey(headword)
            }
            // Descriptive / disambiguation parens (e.g. "زبانه (کفش، قفل یا آتش)") remain intact and CLEAN!
        }

        val headwordOutsideParens = PAREN_BLOCK_REGEX.replace(headword, " ")
        val hasDelimOutside = headwordOutsideParens.any { it in COMPOUND_DELIMITERS }

        // Only hold genuinely overloaded WORD blobs (4+ distinct unparenthesized segments or >= 95 chars with delimiter).
        // Normal SENTENCEs, PHRASEs, parenthetical glosses, and compact 2-3 synonym WORD entries stay CLEAN.
        val isOverloadedWordBlob = entryType == EntryType.WORD && hasDelimOutside && run {
            val parts = headwordOutsideParens
                .split('،', ',', '؛', ';')
                .map { it.trim() }
                .filter { it.isNotEmpty() }
            parts.size >= 4 || headwordOutsideParens.length >= 95
        }

        val status = if (isOverloadedWordBlob) Status.AMBIGUOUS_COMPOUND_HOLD else Status.CLEAN
        val modified = headword != rawText || extractedNote != null

        return PreprocessedPersian(
            rawText = rawText,
            cleanedText = cleaned,
            headword = headword,
            extractedNote = extractedNote,
            normalizedKey = normKey,
            zwnjCollapsedKey = zwnjKey,
            status = status,
            rejectionReason = null,
            hasCompoundDelimiter = hasDelimOutside,
            isModified = modified
        )
    }

    /**
     * AI-supervised 3-tier resolution for two Persian entries sharing the same `zwnjCollapsedKey`
     * but differing in spacing / ZWNJ:
     * 1. Curated semantic rule (`AUTO_MERGE` or `KEEP_SEPARATE`).
     * 2. Unambiguous Persian affix spacing (`می‌`/`نمی‌`, `ها`/`های`/`تر`/`ترین`).
     * 3. Identical linked Spanish equivalent (`esSamples` intersection).
     * 4. Otherwise `MANUAL_REVIEW`.
     */
    fun resolveZwnjPairVerdict(
        textA: String,
        esLinksA: Collection<String>,
        textB: String,
        esLinksB: Collection<String>
    ): ZwnjDecision {
        val collapsedA = buildZwnjCollapsedKey(textA)
        val collapsedB = buildZwnjCollapsedKey(textB)
        if (collapsedA.isEmpty() || collapsedA != collapsedB) {
            return ZwnjDecision(ZwnjVerdict.KEEP_SEPARATE, null, "کلید یکسان نیست")
        }

        // Tier 1: Curated AI semantic rule
        val curated = CURATED_ZWNJ_RULES[collapsedA]
        if (curated != null) {
            return ZwnjDecision(curated.verdict, curated.canonicalForm, curated.rationale)
        }

        // Tier 2: Unambiguous Persian affix spacing (`می‌`/`نمی‌`, `ها`/`های`/`تر`/`ترین`)
        val affixA = buildAffixCanonicalForm(textA)
        val affixB = buildAffixCanonicalForm(textB)
        if (affixA == affixB) {
            val preferred = if (orthographyQualityScore(textA) >= orthographyQualityScore(textB)) {
                normalizePersianDisplay(textA)
            } else {
                normalizePersianDisplay(textB)
            }
            val canonical = if (ZWNJ in affixA) affixA else preferred
            return ZwnjDecision(
                ZwnjVerdict.AUTO_MERGE,
                canonical,
                "تفاوت فقط در نیم‌فاصله استاندارد پیشوند/پسوند فارسی (می‌/نمی‌/ها/تر)"
            )
        }

        // Tier 3: Shared exact Spanish translation link proves semantic equivalence
        val normEsA = esLinksA.map { it.trim().lowercase() }.filter { it.isNotEmpty() }.toSet()
        val normEsB = esLinksB.map { it.trim().lowercase() }.filter { it.isNotEmpty() }.toSet()
        if (normEsA.isNotEmpty() && normEsB.isNotEmpty() && normEsA.intersect(normEsB).isNotEmpty()) {
            val preferred = if (orthographyQualityScore(textA) >= orthographyQualityScore(textB)) {
                normalizePersianDisplay(textA)
            } else {
                normalizePersianDisplay(textB)
            }
            return ZwnjDecision(
                ZwnjVerdict.AUTO_MERGE,
                preferred,
                "هر دو شکل به معادل اسپانیایی یکسان متصل هستند"
            )
        }

        // Fallback: Truly ambiguous ZWNJ pair with distinct Spanish meanings -> Manual review
        return ZwnjDecision(
            ZwnjVerdict.MANUAL_REVIEW,
            null,
            "تفاوت نگارشی/نیم‌فاصله با معانی اسپانیایی متمایز — نیازمند بررسی دستی"
        )
    }

    /**
     * Heuristic orthography preference score when deduplicating exact-normalized or ZWNJ variants:
     * prefers explicit ZWNJ forms (e.g. `می‌روم`, `خانه‌ها`) and Persian `ی`/`ک` over spaced/glued forms.
     */
    fun orthographyQualityScore(text: String): Int {
        var score = 0
        if (ZWNJ in text) score += 4
        if (!text.contains('\u064A') && !text.contains('\u0643') && !text.contains('\u0649')) score += 2
        if (text == normalizePersianDisplay(text)) score += 2
        return score
    }

    private fun toPersianDigits(number: Int): String {
        val faDigits = charArrayOf('۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹')
        return number.toString().map { ch ->
            if (ch in '0'..'9') faDigits[ch - '0'] else ch
        }.joinToString("")
    }

    private fun visibleCanonicalForLabel(raw: String): String {
        return INVISIBLE_CTRL_REGEX.replace(raw, "")
            .replace('\r', ' ')
            .replace('\n', ' ')
            .replace('\t', ' ')
            .replace(WHITESPACE_REGEX, " ")
            .trim { it <= ' ' || it == ZWNJ }
            .replace(MULTI_ZWNJ_REGEX, ZWNJ.toString())
            .replace('\u064A', '\u06CC')
            .replace('\u0649', '\u06CC')
            .replace('\u0643', '\u06A9')
            .replace('\u0629', '\u0647')
    }

    /**
     * Formats duplicate source labels without collapsing identical forms into `"سلام ← سلام"`
     * and annotates visually identical entries that differ only in hidden characters, extra spaces,
     * stray/double ZWNJ, or Arabic letter variants.
     */
    fun formatDuplicateGroupLabel(rawTexts: List<String>, english: Boolean = false): String {
        val counts = LinkedHashMap<String, Int>()
        for (raw in rawTexts) {
            val cleaned = raw.ifEmpty { "" }
            val key = cleaned.ifEmpty { raw }
            counts[key] = (counts[key] ?: 0) + 1
        }
        val visibleBuckets = HashMap<String, Int>()
        for (raw in counts.keys) {
            val vis = visibleCanonicalForLabel(raw)
            visibleBuckets[vis] = (visibleBuckets[vis] ?: 0) + 1
        }
        return counts.entries.joinToString(" + ") { (raw, count) ->
            val display = INVISIBLE_CTRL_REGEX.replace(raw, "")
                .replace('\r', ' ')
                .replace('\n', ' ')
                .replace('\t', ' ')
                .replace(WHITESPACE_REGEX, " ")
                .trim { it <= ' ' || it == ZWNJ }
                .let { MULTI_ZWNJ_REGEX.replace(it, ZWNJ.toString()) }
                .ifEmpty { raw }
            val vis = visibleCanonicalForLabel(raw)
            val hasVisualTwin = (visibleBuckets[vis] ?: 0) > 1
            val tags = ArrayList<String>()
            if (hasVisualTwin) {
                if (INVISIBLE_CTRL_REGEX.containsMatchIn(raw)) {
                    tags.add(if (english) "invisible char" else "کاراکتر مخفی")
                }
                if (MULTI_ZWNJ_OR_EDGE_ZWNJ_REGEX.containsMatchIn(raw.trim())) {
                    tags.add(if (english) "extra ZWNJ" else "نیم‌فاصله اضافه")
                }
                if (EXTRA_SPACE_REGEX.containsMatchIn(raw)) {
                    tags.add(if (english) "extra space" else "فاصله اضافه")
                }
                if (ARABIC_LETTER_REGEX.containsMatchIn(raw)) {
                    tags.add(if (english) "Arabic letter" else "حرف عربی")
                }
            }
            val tagSuffix = if (tags.isNotEmpty()) " (${tags.joinToString(if (english) ", " else "، ")})" else ""
            if (count <= 1) {
                "$display$tagSuffix"
            } else if (english) {
                "$display$tagSuffix (${count}x)"
            } else {
                "$display$tagSuffix (${toPersianDigits(count)} مورد)"
            }
        }
    }
}
