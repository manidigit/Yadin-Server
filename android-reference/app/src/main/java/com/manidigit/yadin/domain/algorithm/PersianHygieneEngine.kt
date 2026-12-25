package com.manidigit.yadin.domain.algorithm

import java.text.Normalizer

/**
 * Standalone Persian (`fa`) hygiene and orthographic deduplication engine for in-app
 * library audit (ported from `scripts/persian_preprocessing_stage2a.py`).
 *
 * Strictly preserves multi-meaning compound entries (`AMBIGUOUS_COMPOUND_HOLD`) and
 * ZWNJ spacing variants for manual review instead of auto-splitting/auto-merging them.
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
        Regex("\\b(SELECT|INSERT|UPDATE|DELETE|WHERE|FROM|JOIN|VALUES|INTO|CASE|WHEN|THEN|END|COALESCE|NULL|HEX|CAST|BINARY)\\b", RegexOption.IGNORE_CASE),
        Regex("[`]|--|/\\*|\\*/|:=|<>"),
        Regex("^[\\s«»\"'()\\[\\]—–\\-.,،؛:/؟?!]+$"),
        Regex("^[»«]\\s*\\S{0,8}\\s*[«»]?$"),
        Regex("^\\S{1,6}\\s+[«»]$"),
        Regex("^[«»]\\s+\\S{1,6}$"),
        Regex("^»\\s*\\S{1,12}\\s*«$")
    )

    private val GRAMMAR_META_MARKERS = listOf(
        "فرم جمع", "شکل جمع", "جمعِ", "جمع مکسر", "فعل ماضی", "فعل مضارع",
        "مقایسه کن", "دقت کن", "ببینید", "توضیح:", "نکته:", "مثال:",
        "معنی اول", "معنی دوم", "کاربرد در جمله", "حرف تعریف", "صفت ملکی",
        "ضمیر فاعلی", "حالت رسمی", "حالت غیررسمی", "در زبان اسپانیایی",
        "به اسپانیایی", "در اسپانیایی", "ترجمه تحت‌اللفظی", "مترادف با",
        "متضاد با", "نباید با", "اشتباه نگیرید", "در عبارت", "مخفف"
    )

    private val SAFE_NOTE_KEYWORDS = setOf(
        "مذکر", "مؤنث", "مونث", "جمع", "مفرد", "رسمی", "محاوره", "محاوره‌ای",
        "عامیانه", "ادبی", "مؤدبانه", "مودبانه", "صمیمی", "قدیمی", "اسپانیا", "آمریکای لاتین",
        "پزشکی", "حقوقی", "رانندگی", "فنی", "ورزشی", "مجازاً", "مثال"
    )

    private val TRAILING_PAREN_REGEX = Regex("^(.+?)\\s*\\(([^()]{1,80})\\)\\s*$")
    private val LATIN_LETTER_REGEX = Regex("[A-Za-z\u00C0-\u00FF]")
    private val PERSIAN_CHAR_REGEX = Regex("[\u0600-\u06FF]")
    private val DIACRITICS_REGEX = Regex("[\u064B-\u065F\u0670]")
    private val MULTI_ZWNJ_REGEX = Regex("$ZWNJ+")
    private val WHITESPACE_REGEX = Regex("\\s+")
    private val COLLAPSED_PUNCT_REGEX = Regex("[؟?!.,،؛:()«»\"'—–\\-]+")

    fun normalizePersianDisplay(text: String?): String {
        val raw = text ?: ""
        var s = Normalizer.normalize(raw, Normalizer.Form.NFC)
            .replace(ZWSP, "")
            .replace("\u200E", "")
            .replace("\u200F", "")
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

    fun buildZwnjCollapsedKey(text: String?): String {
        val compact = buildNormalizedKey(text).replace(ZWNJ.toString(), "").replace(" ", "")
        return COLLAPSED_PUNCT_REGEX.replace(compact, "")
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

    fun preprocess(rawText: String): PreprocessedPersian {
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
        if (SQL_NOISE_PATTERNS.any { it.containsMatchIn(cleaned) } || openGuillemets != closeGuillemets) {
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

        if (LATIN_LETTER_REGEX.containsMatchIn(cleaned)) {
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

        if (GRAMMAR_META_MARKERS.any { it in cleaned }) {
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
        var parenAmbiguous = false
        val parenMatch = TRAILING_PAREN_REGEX.matchEntire(cleaned)
        if (parenMatch != null) {
            val candHead = parenMatch.groupValues[1].trim()
            val candNote = parenMatch.groupValues[2].trim()
            if (candHead.isNotEmpty() && looksLikeSafeUsageNote(candNote)) {
                headword = candHead
                extractedNote = candNote
                normKey = buildNormalizedKey(headword)
                zwnjKey = buildZwnjCollapsedKey(headword)
            } else {
                parenAmbiguous = true
            }
        }

        val hasDelim = headword.any { it in COMPOUND_DELIMITERS }
        val status = if (hasDelim || parenAmbiguous) Status.AMBIGUOUS_COMPOUND_HOLD else Status.CLEAN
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
            hasCompoundDelimiter = hasDelim,
            isModified = modified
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
}
