package com.manidigit.yadin.domain.algorithm

import java.util.concurrent.ConcurrentHashMap

/**
 * Spanish-first 20-stage pedagogical classifier for runtime fallback on global concepts
 * not yet in the static catalog (mirror of `scripts/classify_20_stages.py`).
 */
internal object StageClassifier {

    private val RE_MARKDOWN = Regex("[*_~`]+")
    private val RE_WHITESPACE = Regex("\\s+")
    private val RE_LEADING_ARTICLE = Regex(
        "^(?:el\\s*/\\s*la|la\\s*/\\s*el|los\\s*/\\s*las|las\\s*/\\s*los|un\\s*/\\s*una|el|la|los|las|un|una|unos|unas)\\s+",
        RegexOption.IGNORE_CASE
    )

    private val RE_PRON_VERB = Regex("^(yo|tú|él|ella|usted|nosotros|nosotras|vosotros|vosotras|ellos|ellas|ustedes)\\s+([a-záéíóúüñ]+)$")
    private val RE_FUTURE_SUFFIX = Regex("(?:aré|arás|ará|aremos|aréis|arán|eré|erás|erá|eremos|eréis|erán|iré|irás|irá|iremos|iréis|irán|dré|drás|drá|dremos|dréis|drán)$")
    private val RE_FUTURE_REG_SUFFIX = Regex("(?:aré|arás|ará|aremos|aréis|arán|eré|erás|erá|eremos|eréis|erán|iré|irás|irá|iremos|iréis|irán)$")
    private val RE_COND_SUFFIX = Regex("(?:aría|arías|aríamos|aríais|arían|ería|erías|eríamos|eríais|erían|iría|irías|iríamos|iríais|irían|dría|drías|dríamos|dríais|drían)$")
    private val RE_COND_REG_SUFFIX = Regex("(?:aría|arías|aríamos|arían|ería|erías|eríamos|erían|iría|irías|iríamos|irían)$")
    private val RE_IMPERF_SUBJ_ALL = Regex("(?:ara|aras|áramos|arais|aran|iera|ieras|iéramos|ierais|ieran|ase|ases|ásemos|aseis|asen|iese|ieses|iésemos|ieseis|iesen)$")
    private val RE_IMPERF_SUBJ_PL = Regex("(?:áramos|iéramos|ásemos|iésemos|arais|ierais)$")
    private val RE_IMPERF_SUBJ_STEM = Regex("(?:iera|ieran|iese|iesen|ara|aran|ase|asen)$")
    private val RE_IMPERF_ABA = Regex("(?:aba|abas|ábamos|abais|aban)$")
    private val RE_IMPERF_IA = Regex("(?:ía|ías|íamos|íais|ían)$")
    private val RE_IMPERF_IND = Regex("(?:aba|abas|ábamos|abais|aban|ía|ías|íamos|íais|ían)$")
    private val RE_PRET_STRONG = Regex("(?:aste|asteis|aron|iste|isteis|ieron)$")
    private val RE_PRET_O = Regex("(?:ó|ió)$")
    private val RE_VOSOTROS_IMP = Regex("(?:ad|ed|id)$")
    private val RE_GERUND = Regex("(?:ando|iendo|yendo)$")
    private val RE_CLITIC_INF = Regex("(?:ar|er|ir)(?:me|te|se|lo|la|los|las|nos|os)$")

    private val RE_NEG_IMP = boundaryRegex("no\\s+(?:te\\s+|me\\s+|le\\s+|se\\s+)?(?:preocupes|gires|fumes|vayas|hagas|digas|pongas|salgas|tengas|olvides|toques|corras|bebas|comas|hables|entres|abras|cierres)")
    private val RE_PERIFRASIS = listOf(
        boundaryRegex("(?:acabo|acabas|acaba|acabamos|acaban|acabé|acabó)\\s+de\\s+[a-záéíóúüñ]+(?:ar|er|ir)"),
        boundaryRegex("(?:vuelvo|vuelves|vuelve|volvemos|vuelven|volví|volvió)\\s+a\\s+[a-záéíóúüñ]+(?:ar|er|ir)"),
        boundaryRegex("(?:dejo|dejas|deja|dejamos|dejan|dejé|dejó|dejar)\\s+de\\s+[a-záéíóúüñ]+(?:ar|er|ir)"),
        boundaryRegex("(?:llevo|llevas|lleva|llevamos|llevan)\\s+(?:\\d+|mucho|poco|varios|dos|tres|años|meses|días|horas).*?[a-záéíóúüñ]+(?:ando|iendo|yendo)"),
        boundaryRegex("(?:ponerse|se puso|me puse)\\s+a\\s+[a-záéíóúüñ]+(?:ar|er|ir)")
    )
    private val RE_PRET_PERF = boundaryRegex("(?:he|has|ha|hemos|habéis|han)\\s+(?:[a-záéíóúüñ]+(?:ado|ido)|hecho|visto|abierto|cerrado|puesto|vuelto|escrito|dicho|muerto|roto|resuelto|descubierto|cubierto)")
    private val RE_ESTAR_GER = boundaryRegex("(?:estoy|estás|está|estamos|estáis|están|estar|estaba|estuve)\\s+[a-záéíóúüñ]+(?:ando|iendo|yendo)")
    private val RE_IR_A_INF = boundaryRegex("(?:voy|vas|va|vamos|vais|van)\\s+a\\s+[a-záéíóúüñ]+(?:ar|er|ir|arse|erse|irse)")
    private val RE_TENER_QUE_INF = boundaryRegex("(?:tengo|tienes|tiene|tenemos|tienen|tener)\\s+que\\s+[a-záéíóúüñ]+(?:ar|er|ir|arse|erse|irse)")
    private val RE_MODAL_INF = boundaryRegex("(?:puedo|puedes|puede|podemos|pueden|quiero|quieres|quiere|queremos|quieren|debo|debes|debe|debemos|deben)\\s+[a-záéíóúüñ]+(?:ar|er|ir|arse|erse|irse)")
    private val RE_PASSIVE = boundaryRegex("(?:es|son|fue|fueron|ha sido|han sido|será|serán|debe ser|deben ser)\\s+[a-záéíóúüñ]+(?:ado|ada|ados|adas|ido|ida|idos|idas|to|ta|tos|tas|cho|cha)")
    private val RE_ANGULO_MUERTO = boundaryRegex("ángulos?\\s+muertos?")
    private val RE_TECH_LAW = boundaryRegex("se\\s+(?:debe|prohíbe|considera|denomina|define|utiliza)")
    private val RE_CHORE_START = Regex("^(?:añadir|poner|cortar|mezclar|freír|hervir|lavar|limpiar|apagar|encender|alquilar|cambiar|actualizar|apoyar)(?:$|[^a-záéíóúüñ0-9])")

    private val SURVIVAL_WORDS = listOf(
        "dolor", "duele", "alergia", "gripe", "tos", "fiebre", "hambre", "sed",
        "frío", "calor", "miedo", "sueño", "cansado", "cansada", "solo", "sola", "resfriado"
    )
    private val CHORE_CATS = setOf("غذا", "وسایل خانه", "خانواده", "افعال پایه")
    private val HOME_CATS = setOf("غذا", "وسایل خانه", "خانواده", "مکالمه روزمره")
    private val EASY_FAMILY_CATS = setOf("مکالمه روزمره", "اعداد و تاریخ", "غذا", "خانواده")
    private val SURVIVAL_LOCAL_CATS = setOf("حمل و نقل", "بدن و پزشکی", "وسایل خانه")
    private val MEDIUM_HOME_CATS = setOf("غذا", "خانواده", "وسایل خانه")
    private val WORK_SPORT_CATS = setOf("سفر و ورزش", "کار و شغل")
    private val HARD_COMMON_CATS = setOf("عمومی", "بدون دسته", "اعداد و تاریخ", "افعال پایه")
    private val HARD_WORK_MED_CATS = setOf("کار و شغل", "سفر و ورزش", "بدن و پزشکی")

    private val IRREG_PRES_ALL = setOf(
        "voy", "vengo", "tengo", "digo", "hago", "sé", "puedo", "pongo", "salgo",
        "traigo", "oigo", "conozco", "veo", "doy", "estoy", "soy", "eres", "somos", "sois", "son"
    )
    private val IRREG_PRES_S2 = setOf("soy", "eres", "estoy", "tengo", "quiero", "puedo", "voy")
    private val IRREG_PRES_S3 = setOf("es", "está", "tiene", "quiere", "puede", "va")
    private val PRON_THIRD_SG = setOf("él", "ella", "usted")
    private val PRON_PLURAL = setOf("nosotros", "nosotras", "vosotros", "vosotras", "ellos", "ellas", "ustedes")
    private val TU_IMP_IRREG = setOf("ven", "di", "haz", "pon", "sal", "ten", "ve", "sé", "mira", "espera", "abre", "cierra", "pasa", "toma", "dame", "oye")
    private val TU_IMP_REG = setOf("habla", "come", "bebe", "vive", "duerme", "trabaja", "abre", "cierra", "aprende", "lee", "escribe", "compra", "paga", "busca", "entra", "sube", "baja")

    private val SUBJ_MARKERS = setOf("si", "que", "como", "ojalá", "aunque")
    private val FUTURE_EXCL = setOf("café", "allá", "quizá")
    private val PRET_STRONG_EXCL = setOf("triste", "chiste", "alpiste")
    private val TIME_STORY_MARKERS = setOf("mientras", "cuando", "repente", "finalmente")
    private val HABER_SOLO = setOf("he", "has", "ha", "hemos", "habéis", "han", "me he")
    private val GERUND_EXCL = setOf("cuando", "blando", "comando", "mando", "bando", "segundo", "mundo", "profundo", "rotundo", "oriundo")
    private val PRES_FIRST_SG_VERBS = setOf("quiero", "tengo", "puedo", "estoy", "soy", "voy", "vengo", "digo", "hago", "sé")
    private val PRES_THIRD_SG_VERBS = setOf("es", "está", "tiene", "puede", "quiere", "va", "hay")
    private val PRES_PLURAL_VERBS = setOf("son", "están", "tienen", "pueden", "quieren", "van", "estamos", "somos", "tenemos")

    private val DIFF_EASY_OR_MED = setOf("EASY", "MEDIUM")
    private val DIFF_UP_TO_HARD = setOf("EASY", "MEDIUM", "HARD")
    private val DIFF_HARD_OR_VHARD = setOf("HARD", "VERY_HARD")
    private val MED_EARLY_CATS = setOf("مکالمه روزمره", "اعداد و تاریخ")
    private val MED_TRANSPORT_MED_CATS = setOf("بدن و پزشکی", "حمل و نقل")
    private val HARD_PHRASE_HOME_CATS = setOf("غذا", "وسایل خانه", "خانواده")
    private val HARD_PHRASE_WORK_MED_CATS = setOf("کار و شغل", "بدن و پزشکی")

    private data class ClassificationCacheKey(
        val es: String,
        val etype: String,
        val diff: String,
        val catName: String,
        val grammarRole: String?
    )

    private const val MAX_CACHE_ENTRIES = 20_000
    private val classificationCache = ConcurrentHashMap<ClassificationCacheKey, Int>(4096)

    private fun boundaryRegex(body: String): Regex =
        Regex("(?:^|[^a-záéíóúüñ0-9])(?:$body)(?:$|[^a-záéíóúüñ0-9])")

    private fun isEsWordChar(ch: Char): Boolean = when (ch) {
        in 'a'..'z', in '0'..'9', 'á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ' -> true
        else -> false
    }

    private fun isEsAlphaLower(ch: Char): Boolean = when (ch) {
        in 'a'..'z', 'á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ' -> true
        else -> false
    }

    internal fun cleanSpanish(raw: String?): String =
        (raw ?: "").trim().replace(RE_MARKDOWN, "").replace(RE_WHITESPACE, " ").trim()

    internal fun normalizeToken(tok: String): String {
        val low = tok.lowercase()
        var start = 0
        var end = low.length
        while (start < end && !isEsWordChar(low[start])) start++
        while (end > start && !isEsWordChar(low[end - 1])) end--
        return if (start == 0 && end == low.length) low else low.substring(start, end)
    }

    private fun tokenizeCleanedLower(low: String): List<String> {
        val len = low.length
        if (len == 0) return emptyList()
        val out = ArrayList<String>(4)
        var i = 0
        while (i < len) {
            if (isEsAlphaLower(low[i])) {
                val start = i
                i++
                while (i < len && isEsAlphaLower(low[i])) i++
                out.add(low.substring(start, i))
            } else {
                i++
            }
        }
        return out
    }

    internal fun tokenizeWords(text: String): List<String> =
        tokenizeCleanedLower(cleanSpanish(text).lowercase())

    private fun stripLeadingArticleCleaned(low: String): String =
        low.replace(RE_LEADING_ARTICLE, "").trim()

    internal fun stripLeadingArticle(text: String): String =
        cleanSpanish(text).replace(RE_LEADING_ARTICLE, "").trim()

    private fun firstSlashVariantCleaned(s: String): String {
        val slashIdx = s.indexOf('/')
        if (slashIdx < 0) return s
        var start = 0
        val n = s.length
        while (start <= n) {
            val nextSlash = s.indexOf('/', start).let { if (it < 0) n else it }
            var a = start
            var b = nextSlash
            while (a < b && s[a].isWhitespace()) a++
            while (b > a && s[b - 1].isWhitespace()) b--
            if (b > a) return s.substring(a, b)
            start = nextSlash + 1
        }
        return s
    }

    private fun containsWholePhrase(low: String, phrase: String): Boolean {
        if (low.isEmpty() || phrase.isEmpty() || phrase.length > low.length) return false
        var fromIndex = 0
        val maxStart = low.length - phrase.length
        while (fromIndex <= maxStart) {
            val idx = low.indexOf(phrase, fromIndex)
            if (idx < 0) return false
            val beforeOk = idx == 0 || !isEsWordChar(low[idx - 1])
            val endIdx = idx + phrase.length
            val afterOk = endIdx >= low.length || !isEsWordChar(low[endIdx])
            if (beforeOk && afterOk) return true
            fromIndex = idx + 1
        }
        return false
    }

    private fun containsPrefixPhrase(low: String, prefix: String): Boolean {
        if (low.isEmpty() || prefix.isEmpty() || prefix.length > low.length) return false
        var fromIndex = 0
        val maxStart = low.length - prefix.length
        while (fromIndex <= maxStart) {
            val idx = low.indexOf(prefix, fromIndex)
            if (idx < 0) return false
            if (idx == 0 || !isEsWordChar(low[idx - 1])) return true
            fromIndex = idx + 1
        }
        return false
    }

    private fun containsAnyIndexedWholePhrase(
        low: String,
        tokens: List<String>,
        index: StageClassifierLexicons.IndexedPhraseList
    ): Boolean {
        val byAnchor = index.byAnchorToken
        for (i in tokens.indices) {
            val phrases = byAnchor[tokens[i]] ?: continue
            for (j in phrases.indices) {
                if (containsWholePhrase(low, phrases[j])) return true
            }
        }
        val fallback = index.fallbackPhrases
        for (j in fallback.indices) {
            if (containsWholePhrase(low, fallback[j])) return true
        }
        return false
    }

    private fun containsAnyIndexedSubstring(
        low: String,
        tokens: List<String>,
        index: StageClassifierLexicons.IndexedPhraseList
    ): Boolean {
        val byAnchor = index.byAnchorToken
        for (i in tokens.indices) {
            val phrases = byAnchor[tokens[i]] ?: continue
            for (j in phrases.indices) {
                if (phrases[j] in low) return true
            }
        }
        val fallback = index.fallbackPhrases
        for (j in fallback.indices) {
            if (fallback[j] in low) return true
        }
        return false
    }

    private fun analyzePronounVerbPair(pron: String, verb: String): Int {
        val p = pron.lowercase()
        val v = verb.lowercase()
        if (v in StageClassifierLexicons.IRREG_FUTURE || RE_FUTURE_SUFFIX.containsMatchIn(v)) return 13
        if (v in StageClassifierLexicons.IRREG_CONDITIONAL || RE_COND_SUFFIX.containsMatchIn(v)) return 14
        if (v in StageClassifierLexicons.IMPERFECT_SUBJ_WORDS || RE_IMPERF_SUBJ_ALL.containsMatchIn(v)) return 18
        if (v in StageClassifierLexicons.IRREG_IMPERFECT || RE_IMPERF_IND.containsMatchIn(v)) return 11
        if (v in StageClassifierLexicons.IRREG_PRETERITE || RE_PRET_STRONG.containsMatchIn(v)) return 10
        if (p == "yo" && (v.endsWith("é") || v.endsWith("í"))) return 10
        if (p == "usted" && (v.endsWith("ó") || v.endsWith("ió"))) return 10
        if ((p == "vosotros" || p == "vosotras") && RE_VOSOTROS_IMP.containsMatchIn(v)) return 14
        if (v in StageClassifierLexicons.SUBJ_PRESENT_IRREG) return 15

        if (v in IRREG_PRES_ALL) {
            if (v in IRREG_PRES_S2 && (p == "yo" || p == "tú")) return 2
            if (v in IRREG_PRES_S3 && p in PRON_THIRD_SG) return 3
            if (p in PRON_PLURAL) return 4
            return 5
        }
        if (p == "tú") {
            if (v in TU_IMP_IRREG) return 4
            if (!v.endsWith("s")) {
                return if (v in TU_IMP_REG) 4 else 14
            }
            return 2
        }
        if (p == "yo") return if (v.endsWith("o") || v.endsWith("oy")) 2 else 15
        if (p in PRON_THIRD_SG) return 3
        if (p in PRON_PLURAL) return 4
        return 5
    }

    private fun detectGrammarStage(low: String, tokens: List<String>, roleHint: String?): Int {
        if (tokens.isEmpty()) return 0

        if (tokens.size == 2) {
            RE_PRON_VERB.matchEntire(low)?.let { m ->
                return analyzePronounVerbPair(m.groupValues[1], m.groupValues[2])
            }
        }

        var maxG = 0
        if (tokens.any { it in StageClassifierLexicons.IMPERFECT_SUBJ_WORDS }) {
            maxG = maxOf(maxG, 18)
        } else if (tokens.size >= 3 && tokens.any { it in SUBJ_MARKERS }) {
            for (t in tokens) {
                if (RE_IMPERF_SUBJ_PL.containsMatchIn(t) ||
                    (RE_IMPERF_SUBJ_STEM.containsMatchIn(t) && t !in StageClassifierLexicons.IMPERF_SUBJ_NOUN_EXCL)) {
                    maxG = maxOf(maxG, 18)
                    break
                }
            }
        }

        if (containsAnyIndexedWholePhrase(low, tokens, StageClassifierLexicons.SUBJ_TRIGGERS_INDEX) ||
            tokens.any { it in StageClassifierLexicons.SUBJ_PRESENT_IRREG }) {
            maxG = maxOf(maxG, 15)
        }

        if (RE_NEG_IMP.containsMatchIn(low) || tokens[0] in StageClassifierLexicons.FORMAL_IMPERATIVE_WORDS) {
            maxG = maxOf(maxG, 14)
        }

        for (t in tokens) {
            if (t in StageClassifierLexicons.IRREG_CONDITIONAL) {
                maxG = maxOf(maxG, 14)
            } else if (RE_COND_REG_SUFFIX.containsMatchIn(t) && t !in StageClassifierLexicons.RIA_NOUNS) {
                maxG = maxOf(maxG, 14)
            }
        }

        for (t in tokens) {
            if (t in StageClassifierLexicons.IRREG_FUTURE) {
                maxG = maxOf(maxG, 13)
            } else if (t.length >= 5 && RE_FUTURE_REG_SUFFIX.containsMatchIn(t) && t !in FUTURE_EXCL) {
                maxG = maxOf(maxG, 13)
            }
        }

        if (RE_PERIFRASIS.any { it.containsMatchIn(low) }) {
            maxG = maxOf(maxG, 16)
        }

        var hasIndef = false
        var hasImperf = false
        for (t in tokens) {
            if (t in StageClassifierLexicons.IRREG_PRETERITE) {
                hasIndef = true
            } else if (RE_PRET_STRONG.containsMatchIn(t) && t !in PRET_STRONG_EXCL) {
                hasIndef = true
            } else if (t.length >= 5 && RE_PRET_O.containsMatchIn(t) && t !in StageClassifierLexicons.PRETERITE_O_NOUNS) {
                if (tokens.size >= 2 || roleHint == "VERB") hasIndef = true
            }

            if (t in StageClassifierLexicons.IRREG_IMPERFECT) {
                hasImperf = true
            } else if (t.length >= 5 && RE_IMPERF_ABA.containsMatchIn(t) && t !in StageClassifierLexicons.NON_PAST_IMPERF_WORDS) {
                hasImperf = true
            } else if ((tokens.size >= 2 || roleHint == "VERB") && t.length >= 5 && RE_IMPERF_IA.containsMatchIn(t) &&
                t !in StageClassifierLexicons.RIA_NOUNS && t !in StageClassifierLexicons.NON_PAST_IMPERF_WORDS) {
                hasImperf = true
            }
        }

        if (hasIndef && hasImperf) {
            maxG = maxOf(maxG, 12)
        } else if (hasImperf) {
            maxG = maxOf(maxG, 11)
        } else if (hasIndef) {
            maxG = maxOf(maxG, if (tokens.size >= 7 && tokens.any { it in TIME_STORY_MARKERS }) 12 else 10)
        }

        if (RE_PRET_PERF.containsMatchIn(low) || low in HABER_SOLO) {
            maxG = maxOf(maxG, 9)
        }
        if (RE_ESTAR_GER.containsMatchIn(low) || tokens.any { RE_GERUND.containsMatchIn(it) && it !in GERUND_EXCL }) {
            maxG = maxOf(maxG, 8)
        }
        if (RE_IR_A_INF.containsMatchIn(low)) maxG = maxOf(maxG, 7)
        if (RE_TENER_QUE_INF.containsMatchIn(low) || RE_MODAL_INF.containsMatchIn(low)) maxG = maxOf(maxG, 5)

        if (maxG == 0) {
            if (tokens.any { it in PRES_FIRST_SG_VERBS }) {
                maxG = if (tokens.any { it == "tengo" || it == "estoy" } && SURVIVAL_WORDS.any { it in low }) 3 else 5
            } else if (tokens.any { it in PRES_THIRD_SG_VERBS }) {
                maxG = 3
            } else if (tokens.any { it in PRES_PLURAL_VERBS }) {
                maxG = 4
            }
        }

        if (RE_PASSIVE.containsMatchIn(low)) maxG = maxOf(maxG, 16)
        return maxG
    }

    private fun lookupWordStage(tok: String): Int {
        if (tok in StageClassifierLexicons.FUNCTION_WORDS_S1 || tok.length <= 2) return 1
        val lex = StageClassifierLexicons.WORD_STAGE_LEXICON
        lex[tok]?.let { return it }
        val len = tok.length
        if (len > 4 && tok.endsWith("ces")) {
            lex[tok.substring(0, len - 3) + "z"]?.let { return it }
        }
        if (len > 4 && tok.endsWith("es")) {
            lex[tok.substring(0, len - 2)]?.let { return it }
        }
        if (len > 3 && tok.endsWith("s")) {
            lex[tok.substring(0, len - 1)]?.let { return it }
        }
        if (len > 3 && tok.endsWith("a")) {
            lex[tok.substring(0, len - 1) + "o"]?.let { return it }
        }
        if (len > 4 && tok.endsWith("as")) {
            lex[tok.substring(0, len - 2) + "o"]?.let { return it }
        }
        if (len > 4 && tok.endsWith("os")) {
            lex[tok.substring(0, len - 2) + "o"]?.let { return it }
        }
        return 0
    }

    private fun lookupCoreStage(cand: String): Int {
        if (cand in StageClassifierLexicons.STAGE1_CORE) return 1
        if (cand in StageClassifierLexicons.STAGE2_LEXICON) return 2
        if (cand in StageClassifierLexicons.STAGE3_LEXICON) return 3
        if (cand in StageClassifierLexicons.STAGE4_LEXICON) return 4
        if (cand in StageClassifierLexicons.STAGE5_LEXICON) return 5
        if (cand in StageClassifierLexicons.STAGE6_LEXICON) return 6
        if (cand in StageClassifierLexicons.STAGE7_LEXICON) return 7
        if (cand in StageClassifierLexicons.STAGE8_LEXICON) return 8
        return 0
    }

    fun classify(
        spanishText: String?,
        entryType: String? = "WORD",
        defaultDifficulty: String? = "MEDIUM",
        categoryName: String? = null,
        grammarRole: String? = null
    ): Int? {
        val es = cleanSpanish(spanishText)
        if (es.isEmpty()) return null

        val diff = defaultDifficulty?.takeIf { it.isNotBlank() } ?: "MEDIUM"
        val etype = entryType?.takeIf { it.isNotBlank() } ?: "WORD"
        val catName = categoryName?.takeIf { it.isNotBlank() } ?: "بدون دسته"

        val cacheKey = ClassificationCacheKey(es, etype, diff, catName, grammarRole)
        classificationCache[cacheKey]?.let { return it }

        val low = es.lowercase()
        val tokens = tokenizeCleanedLower(low)
        val nTok = tokens.size
        if (nTok == 0) return null

        val stage = classifyUncached(
            low = low,
            tokens = tokens,
            nTok = nTok,
            etype = etype,
            diff = diff,
            catName = catName,
            grammarRole = grammarRole
        )

        if (classificationCache.size >= MAX_CACHE_ENTRIES) {
            classificationCache.clear()
        }
        classificationCache[cacheKey] = stage
        return stage
    }

    private fun classifyUncached(
        low: String,
        tokens: List<String>,
        nTok: Int,
        etype: String,
        diff: String,
        catName: String,
        grammarRole: String?
    ): Int {
        if (containsAnyIndexedSubstring(low, tokens, StageClassifierLexicons.PROVERBS_INDEX)) {
            return 19
        }

        val coreNoArt = stripLeadingArticleCleaned(low)
        val firstVar = stripLeadingArticleCleaned(firstSlashVariantCleaned(coreNoArt))

        lookupCoreStage(low).takeIf { it > 0 }?.let { return it }
        if (coreNoArt != low) {
            lookupCoreStage(coreNoArt).takeIf { it > 0 }?.let { return it }
        }
        if (firstVar != coreNoArt && firstVar != low) {
            lookupCoreStage(firstVar).takeIf { it > 0 }?.let { return it }
        }

        val gStage = detectGrammarStage(low, tokens, grammarRole)

        fun computeIsTech(): Boolean {
            val isTechDriving = containsAnyIndexedWholePhrase(low, tokens, StageClassifierLexicons.TECH_DRIVING_INDEX) ||
                RE_ANGULO_MUERTO.containsMatchIn(low)
            if (isTechDriving) return true
            return containsAnyIndexedWholePhrase(low, tokens, StageClassifierLexicons.TECH_MEDICAL_INDEX) ||
                containsPrefixPhrase(low, "bronquio") ||
                containsPrefixPhrase(low, "hemorragia")
        }

        if (nTok == 1 && StageClassifierLexicons.isSpanishInfinitive(coreNoArt)) {
            StageClassifierLexicons.CORE_INFINITIVE_STAGES[coreNoArt]?.let { return it }
            if (computeIsTech()) return 20
            return when (diff) {
                "EASY" -> 2
                "MEDIUM" -> if (catName == "افعال پایه") 5 else 6
                "HARD" -> 11
                else -> 18
            }
        }

        if ('/' in low) {
            val parts = low.split('/').mapNotNull { it.trim().takeIf(String::isNotEmpty) }
            if (parts.isNotEmpty() && parts.all { StageClassifierLexicons.isSpanishInfinitive(it) }) {
                return when (diff) {
                    "EASY" -> 3
                    "MEDIUM" -> 5
                    "HARD" -> 11
                    else -> 18
                }
            }
        }

        if (computeIsTech()) {
            if (gStage >= 15) return if (diff == "VERY_HARD") maxOf(gStage, 20) else 15
            if (nTok <= 4 || diff == "VERY_HARD" || RE_TECH_LAW.containsMatchIn(low)) return 20
            return if (nTok >= 3) 15 else 14
        }

        val isSlangIdiom = (catName == "اصطلاح" && nTok <= 7) ||
            containsAnyIndexedWholePhrase(low, tokens, StageClassifierLexicons.IDIOMS_17_INDEX)
        if (isSlangIdiom) return 17

        if (containsAnyIndexedWholePhrase(low, tokens, StageClassifierLexicons.COLLOCATIONS_16_INDEX)) {
            return if (gStage < 17) maxOf(16, gStage) else gStage
        }

        if (etype == "WORD" || (nTok <= 2 && gStage == 0)) {
            if (gStage >= 7) return gStage
            if (nTok == 1 && tokens[0] in StageClassifierLexicons.FORMAL_IMPERATIVE_WORDS) return 14
            if (grammarRole == "VERB" && !StageClassifierLexicons.isSpanishInfinitive(firstVar)) {
                val base = if (RE_CLITIC_INF.containsMatchIn(firstVar)) 6 else 5
                return if (diff in DIFF_EASY_OR_MED) base else 12
            }
            return when (diff) {
                "VERY_HARD" -> when (catName) {
                    in HOME_CATS -> 17
                    in MED_TRANSPORT_MED_CATS -> 20
                    else -> 18
                }
                "EASY" -> when (catName) {
                    in EASY_FAMILY_CATS -> 2
                    in SURVIVAL_LOCAL_CATS -> 3
                    else -> 4
                }
                "MEDIUM" -> when (catName) {
                    in MED_EARLY_CATS -> 4
                    in MEDIUM_HOME_CATS -> 6
                    in WORK_SPORT_CATS -> 7
                    in MED_TRANSPORT_MED_CATS -> 5
                    else -> if (grammarRole == "ADJECTIVE") 8 else 6
                }
                else -> when (catName) {
                    in HOME_CATS -> 10
                    in HARD_COMMON_CATS -> 11
                    in HARD_WORK_MED_CATS -> 12
                    "حمل و نقل" -> 14
                    else -> 11
                }
            }
        }

        val coreTokens = if (coreNoArt == low) tokens else tokenizeCleanedLower(coreNoArt)
        var hardestWordStage = 0
        var unknownContentWords = 0
        for (tok in coreTokens) {
            if (tok in StageClassifierLexicons.FUNCTION_WORDS_S1 || tok.length <= 2) continue
            val ws = lookupWordStage(tok)
            if (ws > 0) {
                if (ws > hardestWordStage) hardestWordStage = ws
            } else {
                unknownContentWords++
            }
        }

        if (RE_CHORE_START.containsMatchIn(low) && nTok <= 4 && diff in DIFF_UP_TO_HARD) {
            if (diff in DIFF_EASY_OR_MED || catName == "افعال پایه") {
                return maxOf(6, gStage, hardestWordStage)
            }
        }

        if ((low.startsWith("buenos días") || low.startsWith("buenas tardes") || low.startsWith("buenas noches")) &&
            nTok <= 6 && gStage <= 5) {
            return if (nTok <= 4) 2 else 3
        }

        val hasComplexRel = containsAnyIndexedWholePhrase(low, tokens, StageClassifierLexicons.COMPLEX_REL_INDEX)
        val baseStage = when {
            gStage >= 13 -> gStage
            gStage in 7..12 -> gStage
            gStage in 2..5 && unknownContentWords == 0 && hardestWordStage > 0 && nTok <= 8 && diff != "VERY_HARD" ->
                maxOf(gStage, hardestWordStage)
            catName == "حمل و نقل" && diff in DIFF_HARD_OR_VHARD ->
                if (nTok <= 4 && diff == "HARD") 14 else maxOf(gStage, 15)
            diff == "EASY" -> maxOf(gStage, if (nTok <= 4) 3 else 5)
            diff == "MEDIUM" -> when {
                nTok <= 4 -> maxOf(
                    gStage,
                    if (catName == "مکالمه روزمره") 4 else if (catName in CHORE_CATS) 6 else 7
                )
                nTok <= 7 -> maxOf(gStage, 8)
                else -> maxOf(gStage, 9)
            }
            diff == "HARD" -> when {
                catName in HARD_PHRASE_WORK_MED_CATS && nTok >= 3 && hardestWordStage >= 11 -> 15
                gStage >= 2 && hardestWordStage > 0 && unknownContentWords <= 1 && nTok <= 7 ->
                    maxOf(gStage, hardestWordStage, if (nTok >= 5) 8 else 6)
                nTok <= 4 -> if (catName in HARD_PHRASE_HOME_CATS) 10 else if (catName in HARD_WORK_MED_CATS) 12 else 13
                nTok <= 9 -> 13
                else -> 16
            }
            else -> when (catName) {
                "اصطلاح" -> if (nTok >= 8) 19 else 17
                in MED_TRANSPORT_MED_CATS -> 20
                in HOME_CATS -> 17
                else -> 18
            }
        }

        var finalStage = maxOf(baseStage, hardestWordStage)
        if (nTok >= 11 && (hasComplexRel || (gStage >= 10 && diff == "VERY_HARD") || (nTok >= 14 && gStage >= 10))) {
            finalStage = maxOf(finalStage, 19)
        }
        return finalStage.coerceIn(1, 20)
    }
}
