package com.manidigit.yadin.domain.text

import java.util.Locale

internal object PersianTextNormalizationHelper {

    private val WHITESPACE_REGEX = Regex("\\s+")
    private val ARABIC_PERSIAN_DIACRITICS_REGEX = Regex("[\u064B-\u065F\u0670]")
    private val SLASH_SURROUNDED_BY_SPACE = Regex("""\s+/\s*|\s*/\s+""")
    private val EZAFE_HEH_YEH_REGEX = Regex("""ه[\u200C\s]*ی(?:\s|$)""")
    private val PERSIAN_NON_ALNUM_REGEX = Regex("""[\u200C\u200F\u200E\s\-_،,.;؛:!؟?()\[\]«»"'/\\]+""")
    private val PARENTHETICAL_BLOCK_REGEX = Regex("""\([^)]*\)""")
    private val GENDER_PAREN_ONLY_REGEX = Regex("""\(\s*(?:(?:در\s+معنای\s+|به\s+عنوان\s+|در\s+بافت\s+|در\s+حالت\s+|بافت\s+|حالت\s+)?(?:صفت|اسم|فعل|قید|فرم)(?:\s+(?:مذکر|مؤنث|مونث|مفرد|جمع))?|(?:مذکر|مؤنث|مونث|مرد|زن|آقا|خانم|پسر|دختر|مفرد|جمع|مؤنث\s+جمع|مونث\s+جمع|مذکر\s+جمع|از\s+زبان\s+آقا|از\s+زبان\s+خانم))(?:\s*[/،,و\-]\s*(?:صفت|اسم|مذکر|مؤنث|مونث|مرد|زن|آقا|خانم|پسر|دختر|مفرد|جمع))*\s*\)""")
    private val TRAILING_GENDER_WORD_REGEX = Regex("""\s+(مرد|زن|مذکر|مؤنث)\s*$""")
    private val PERSIAN_COMPOUND_SPLIT_REGEX = Regex("""\s+(?:و|یا)\s+""")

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

    private val PERSIAN_SILENT_HEH_EI_REGEX = Regex(
        """(^|[\s(«،])(رایانه|جاده|حرفه|بیمه|سابقه|ویژه|روزمره|فاصله|مجموعه|منطقه|ثانیه|دقیقه|وسیله|جریمه|نقره|قهوه|شیشه|هفته|حاشیه|زاویه|لایه|پایه|رشته|صفحه|صحنه|نقطه|حلقه|قطعه|طبقه|درجه|رتبه|مرحله|مسابقه|مقایسه|معامله|محاسبه|مصاحبه|مشاهده|مطالعه|مراجعه|ملاحظه|معاینه|مشاوره|مذاکره|مکاتبه|مبادله|مداخله|مقابله|مواجهه|محاکمه|پروانه|کارخانه|زباله|مجله|مقاله|رساله|حواله|اداره|ستاره|شماره|اجاره|اشاره|قاره|چاره|سواره|پیاده|شبکه|برنامه|سامانه|کارنامه|بودجه|نتیجه|وظیفه|هزینه|زمینه|نمونه|گزینه|کمیته|حادثه|فاجعه|ضایعه|واسطه|رابطه|ضابطه|قاعده|فایده|پدیده|عقیده|نماینده|راننده|خواننده|نویسنده|فروشنده|گیرنده|فرستنده|سازنده|تازه|ساده|آماده|اراده|ماده|[آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,}نده|[آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,}انه)ای(?=$|[\s)»!؟.،؛])"""
    )

    private val PERSIAN_ATTACHED_PLURAL_HA_REGEX = Regex(
        """(^|[\s(«،])([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی\u200C]{2,}[بپتثجچحخسشصضطظعغفقکگلمنهی])(ها(?:یی|یم|یت|یش|یمان|یتان|یشان)?)(?=$|[\s)»!؟.،؛])"""
    )
    private val PERSIAN_NON_PLURAL_HA_WORDS = setOf(
        "تنها", "آنها", "اینها", "منتها", "انتها", "اشتها", "بی\u200Cانتها", "بیانتها", "ناانتها",
        "بها", "گران\u200Cبها", "گرانبها", "اجاره\u200Cبها", "اجارهبها", "کم\u200Cبها", "پربها", "بی\u200Cبها",
        "نهایت", "بی\u200Cنهایت", "بینهایت"
    )

    private val PERSIAN_ATTACHED_SHODEH_REGEX = Regex(
        """(^|[\s(«،])([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی\u200C]*[بپتثجچحخسشصضطظعغفقکگلمنهی])(ن?شده)(?=$|[\s)»!؟.،؛])"""
    )

    private val PERSIAN_ATTACHED_COMPOUND_SUFFIX_REGEX = Regex(
        """(^|[\s(«،])([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی\u200C]*[بپتثجچحخسشصضطظعغفقکگلمنهی])(گذاری|گذار|شناختی|شناسی|کشی)(?=$|[\s)»!؟.،؛])"""
    )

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

    private fun cleanText(text: String?): String = TextUtilities.cleanText(text)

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

    fun deduplicatePersianTranslations(translations: List<String>): List<String> {
        if (translations.isEmpty()) return emptyList()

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
            val strippedGenderParen = cleanText(GENDER_PAREN_ONLY_REGEX.replace(cur, ""))
            if (strippedGenderParen.isNotBlank()) {
                parenMerged.add(strippedGenderParen)
            } else {
                parenMerged.add(cur)
            }
            i++
        }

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

    fun normalizePersianTranslation(
        rawPersian: String,
        spanishSourceText: String? = null
    ): Pair<String, List<String>> {
        var text = cleanText(rawPersian)
        if (text.isBlank()) return Pair("", emptyList())
        val modifications = mutableListOf<String>()

        text = SpanishPunctuationNormalizer.cleanFieldEdges(text, modifications)
        if (TextUtilities.isRtlText(text) || TextUtilities.startsWithPersianScript(text)) {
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

            // 2. Restore stripped ZWNJ in silent-Heh + 'ای' adjectives/nouns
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

            // 5. Restore stripped ZWNJ in attached passive participles and compound suffixes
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
}
