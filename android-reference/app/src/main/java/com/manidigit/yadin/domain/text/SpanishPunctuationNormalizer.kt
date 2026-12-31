package com.manidigit.yadin.domain.text

internal object SpanishPunctuationNormalizer {

    private val TRAILING_INVERTED_QUESTION_REGEX = Regex("""[;,؛،\s]+¿\s*$""")
    private val TRAILING_INVERTED_EXCLAMATION_REGEX = Regex("""[;,؛،\s]+¡\s*$""")
    private val SPACE_BEFORE_QUESTION_REGEX = Regex("""\s+\?$""")
    private val SPACE_BEFORE_EXCLAMATION_REGEX = Regex("""\s+!$""")
    private val TRAILING_SEMI_OR_COMMA_REGEX = Regex("""[;,؛،\s]+$""")
    private val TRAILING_DANGLING_DELIMITERS_REGEX = Regex("""(?:\s*[;,؛،:\-—/])+\s*$""")
    private val URL_OR_PATH_REGEX = Regex("""^(?:https?://|/\S+/\S+)""", RegexOption.IGNORE_CASE)

    fun cleanFieldEdges(value: String, modifications: MutableList<String>): String {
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
        val isLatin = !TextUtilities.isRtlText(text) && text.any { it in 'A'..'Z' || it in 'a'..'z' || it in '\u00C0'..'\u00FF' }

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
}
