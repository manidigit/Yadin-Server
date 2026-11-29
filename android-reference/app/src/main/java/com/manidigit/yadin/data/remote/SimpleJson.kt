package com.manidigit.yadin.data.remote

/**
 * پارسر و سریالایزر سبک و خالص Kotlin برای JSON بدون هیچ وابستگی به Android SDK یا کتابخانه خارجی.
 *
 * این پیاده‌سازی هم در محیط اجرایی اندروید و هم در تست‌های واحد JVM (JUnit 4) به شکل کاملاً
 * یکسان و قطعی عمل می‌کند و از آبجکت‌های تودرتو، آرایه‌ها، کاراکترهای یونیکد فارسی/اسپانیایی
 * و تمامی انواع استاندارد JSON پشتیبانی می‌کند.
 */
object SimpleJson {

    fun parse(src: String): Any? {
        val parser = Parser(src)
        val value = parser.parseValue()
        parser.skipWs()
        if (!parser.isEnd()) {
            throw IllegalArgumentException("Trailing characters in JSON at index ${parser.pos}")
        }
        return value
    }

    @Suppress("UNCHECKED_CAST")
    fun parseObject(src: String): Map<String, Any?> {
        val parsed = parse(src)
        return parsed as? Map<String, Any?>
            ?: throw IllegalArgumentException("Expected JSON object")
    }

    @Suppress("UNCHECKED_CAST")
    fun parseArray(src: String): List<Any?> {
        val parsed = parse(src)
        return parsed as? List<Any?>
            ?: throw IllegalArgumentException("Expected JSON array")
    }

    fun stringify(value: Any?): String {
        val sb = StringBuilder(128)
        appendValue(sb, value)
        return sb.toString()
    }

    private fun appendValue(sb: StringBuilder, value: Any?) {
        when (value) {
            null -> sb.append("null")
            is Boolean -> sb.append(if (value) "true" else "false")
            is Int, is Long, is Short, is Byte -> sb.append(value.toString())
            is Double -> {
                if (value.isNaN() || value.isInfinite()) sb.append("null")
                else sb.append(value.toString())
            }
            is Float -> {
                if (value.isNaN() || value.isInfinite()) sb.append("null")
                else sb.append(value.toString())
            }
            is Number -> sb.append(value.toString())
            is String -> appendEscapedString(sb, value)
            is Map<*, *> -> {
                sb.append('{')
                var first = true
                for ((k, v) in value) {
                    if (k == null) continue
                    if (!first) sb.append(',')
                    first = false
                    appendEscapedString(sb, k.toString())
                    sb.append(':')
                    appendValue(sb, v)
                }
                sb.append('}')
            }
            is Iterable<*> -> {
                sb.append('[')
                var first = true
                for (item in value) {
                    if (!first) sb.append(',')
                    first = false
                    appendValue(sb, item)
                }
                sb.append(']')
            }
            is Array<*> -> {
                sb.append('[')
                value.forEachIndexed { idx, item ->
                    if (idx > 0) sb.append(',')
                    appendValue(sb, item)
                }
                sb.append(']')
            }
            else -> appendEscapedString(sb, value.toString())
        }
    }

    private fun appendEscapedString(sb: StringBuilder, text: String) {
        sb.append('"')
        for (ch in text) {
            when (ch) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> {
                    if (ch.code < 0x20) {
                        sb.append("\\u")
                        sb.append(ch.code.toString(16).padStart(4, '0'))
                    } else {
                        sb.append(ch)
                    }
                }
            }
        }
        sb.append('"')
    }

    // --- Helper extensions for typed reading ---

    fun Map<String, Any?>.str(key: String): String? = when (val v = this[key]) {
        null -> null
        is String -> v
        is Number, is Boolean -> v.toString()
        else -> null
    }

    fun Map<String, Any?>.intVal(key: String, default: Int = 0): Int = when (val v = this[key]) {
        is Number -> v.toInt()
        is String -> v.toIntOrNull() ?: default
        else -> default
    }

    fun Map<String, Any?>.intOrNull(key: String): Int? = when (val v = this[key]) {
        is Number -> v.toInt()
        is String -> v.toIntOrNull()
        else -> null
    }

    fun Map<String, Any?>.longVal(key: String, default: Long = 0L): Long = when (val v = this[key]) {
        is Number -> v.toLong()
        is String -> v.toLongOrNull() ?: default
        else -> default
    }

    fun Map<String, Any?>.longOrNull(key: String): Long? = when (val v = this[key]) {
        is Number -> v.toLong()
        is String -> v.toLongOrNull()
        else -> null
    }

    fun Map<String, Any?>.doubleVal(key: String, default: Double = 0.0): Double = when (val v = this[key]) {
        is Number -> v.toDouble()
        is String -> v.toDoubleOrNull() ?: default
        else -> default
    }

    fun Map<String, Any?>.boolVal(key: String, default: Boolean = false): Boolean = when (val v = this[key]) {
        is Boolean -> v
        is Number -> v.toInt() != 0
        is String -> v.equals("true", ignoreCase = true) || v == "1"
        else -> default
    }

    @Suppress("UNCHECKED_CAST")
    fun Map<String, Any?>.obj(key: String): Map<String, Any?>? = this[key] as? Map<String, Any?>

    @Suppress("UNCHECKED_CAST")
    fun Map<String, Any?>.arr(key: String): List<Any?> = (this[key] as? List<Any?>) ?: emptyList()

    private class Parser(private val src: String) {
        var pos: Int = 0
        private val len: Int = src.length
        private var depth: Int = 0

        fun isEnd(): Boolean = pos >= len

        fun skipWs() {
            while (pos < len) {
                val c = src[pos]
                if (c == ' ' || c == '\n' || c == '\r' || c == '\t') {
                    pos++
                } else {
                    break
                }
            }
        }

        fun parseValue(): Any? {
            skipWs()
            if (pos >= len) throw IllegalArgumentException("Unexpected end of JSON")
            return when (val c = src[pos]) {
                '{' -> parseObject()
                '[' -> parseArray()
                '"' -> parseString()
                't' -> parseLiteral("true", true)
                'f' -> parseLiteral("false", false)
                'n' -> parseLiteral("null", null)
                '-', in '0'..'9' -> parseNumber()
                else -> throw IllegalArgumentException("Unexpected character '$c' at index $pos")
            }
        }

        private fun parseObject(): Map<String, Any?> {
            if (++depth > 64) throw IllegalArgumentException("JSON nesting depth exceeded")
            pos++ // '{'
            val map = LinkedHashMap<String, Any?>()
            skipWs()
            if (pos < len && src[pos] == '}') {
                pos++
                depth--
                return map
            }
            while (pos < len) {
                skipWs()
                val key = parseString()
                skipWs()
                if (pos >= len || src[pos] != ':') {
                    throw IllegalArgumentException("Expected ':' after key '$key' at index $pos")
                }
                pos++
                val value = parseValue()
                map[key] = value
                skipWs()
                if (pos < len && src[pos] == ',') {
                    pos++
                    continue
                }
                if (pos < len && src[pos] == '}') {
                    pos++
                    depth--
                    return map
                }
                throw IllegalArgumentException("Expected ',' or '}' at index $pos")
            }
            throw IllegalArgumentException("Unterminated JSON object")
        }

        private fun parseArray(): List<Any?> {
            if (++depth > 64) throw IllegalArgumentException("JSON nesting depth exceeded")
            pos++ // '['
            val list = ArrayList<Any?>()
            skipWs()
            if (pos < len && src[pos] == ']') {
                pos++
                depth--
                return list
            }
            while (pos < len) {
                val item = parseValue()
                list.add(item)
                skipWs()
                if (pos < len && src[pos] == ',') {
                    pos++
                    continue
                }
                if (pos < len && src[pos] == ']') {
                    pos++
                    depth--
                    return list
                }
                throw IllegalArgumentException("Expected ',' or ']' at index $pos")
            }
            throw IllegalArgumentException("Unterminated JSON array")
        }

        private fun parseString(): String {
            if (pos >= len || src[pos] != '"') {
                throw IllegalArgumentException("Expected '\"' at index $pos")
            }
            pos++
            val sb = StringBuilder()
            while (pos < len) {
                val c = src[pos++]
                when (c) {
                    '"' -> return sb.toString()
                    '\\' -> {
                        if (pos >= len) throw IllegalArgumentException("Unterminated escape sequence")
                        when (val e = src[pos++]) {
                            '"' -> sb.append('"')
                            '\\' -> sb.append('\\')
                            '/' -> sb.append('/')
                            'b' -> sb.append('\b')
                            'f' -> sb.append('\u000C')
                            'n' -> sb.append('\n')
                            'r' -> sb.append('\r')
                            't' -> sb.append('\t')
                            'u' -> {
                                if (pos + 4 > len) throw IllegalArgumentException("Invalid unicode escape")
                                val hex = src.substring(pos, pos + 4)
                                sb.append(hex.toInt(16).toChar())
                                pos += 4
                            }
                            else -> sb.append(e)
                        }
                    }
                    else -> sb.append(c)
                }
            }
            throw IllegalArgumentException("Unterminated JSON string")
        }

        private fun parseLiteral(expected: String, result: Any?): Any? {
            if (!src.startsWith(expected, pos)) {
                throw IllegalArgumentException("Invalid literal at index $pos")
            }
            pos += expected.length
            return result
        }

        private fun parseNumber(): Number {
            val start = pos
            if (src[pos] == '-') pos++
            while (pos < len && src[pos] in '0'..'9') pos++
            var isFloat = false
            if (pos < len && src[pos] == '.') {
                isFloat = true
                pos++
                while (pos < len && src[pos] in '0'..'9') pos++
            }
            if (pos < len && (src[pos] == 'e' || src[pos] == 'E')) {
                isFloat = true
                pos++
                if (pos < len && (src[pos] == '+' || src[pos] == '-')) pos++
                while (pos < len && src[pos] in '0'..'9') pos++
            }
            val token = src.substring(start, pos)
            return if (isFloat) {
                token.toDouble()
            } else {
                token.toLongOrNull() ?: token.toDouble()
            }
        }
    }
}
