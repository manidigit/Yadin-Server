package com.manidigit.yadin.domain.algorithm

/**
 * Spanish-first 20-stage pedagogical classifier for runtime fallback on global concepts
 * not yet in the static catalog (mirror of `scripts/classify_20_stages.py`).
 */
internal object StageClassifier {

    private val RE_MARKDOWN = Regex("[*_~`]+")
    private val RE_WHITESPACE = Regex("\\s+")
    private val RE_NON_WORD_EDGE = Regex("^[^a-záéíóúüñ0-9]+|[^a-záéíóúüñ0-9]+$")
    private val RE_WORDS = Regex("[a-záéíóúüñA-ZÁÉÍÓÚÜÑ]+")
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
    private val RE_IMPERF_IND = Regex("(?:aba|abas|ábamos|abais|aban|ía|ías|íamos|íais|ían)$")
    private val RE_IMPERF_ABA = Regex("(?:aba|abas|ábamos|abais|aban)$")
    private val RE_IMPERF_IA = Regex("(?:ía|ías|íamos|íais|ían)$")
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

    private fun boundaryRegex(body: String): Regex =
        Regex("(?:^|[^a-záéíóúüñ0-9])(?:$body)(?:$|[^a-záéíóúüñ0-9])")

    private fun isEsWordChar(ch: Char): Boolean =
        ch in 'a'..'z' || ch in '0'..'9' || ch in "áéíóúüñ"

    internal fun cleanSpanish(raw: String?): String =
        (raw ?: "").trim().replace(RE_MARKDOWN, "").replace(RE_WHITESPACE, " ").trim()

    internal fun normalizeToken(tok: String): String =
        tok.lowercase().replace(RE_NON_WORD_EDGE, "")

    internal fun tokenizeWords(text: String): List<String> =
        RE_WORDS.findAll(cleanSpanish(text)).map { it.value.lowercase() }.toList()

    internal fun stripLeadingArticle(text: String): String =
        cleanSpanish(text).replace(RE_LEADING_ARTICLE, "").trim()

    private fun firstSlashVariant(text: String): String {
        val s = cleanSpanish(text)
        if ('/' !in s) return s
        return s.split('/').map { it.trim() }.firstOrNull { it.isNotEmpty() } ?: s
    }

    private fun containsWholePhrase(low: String, phrase: String): Boolean {
        if (low.isEmpty() || phrase.isEmpty()) return false
        var fromIndex = 0
        while (fromIndex <= low.length - phrase.length) {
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
        if (low.isEmpty() || prefix.isEmpty()) return false
        var fromIndex = 0
        while (fromIndex <= low.length - prefix.length) {
            val idx = low.indexOf(prefix, fromIndex)
            if (idx < 0) return false
            if (idx == 0 || !isEsWordChar(low[idx - 1])) return true
            fromIndex = idx + 1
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

        val irregPres = setOf(
            "voy", "vengo", "tengo", "digo", "hago", "sé", "puedo", "pongo", "salgo",
            "traigo", "oigo", "conozco", "veo", "doy", "estoy", "soy", "eres", "somos", "sois", "son"
        )
        if (v in irregPres) {
            if (v in setOf("soy", "eres", "estoy", "tengo", "quiero", "puedo", "voy") && (p == "yo" || p == "tú")) return 2
            if (v in setOf("es", "está", "tiene", "quiere", "puede", "va") && p in setOf("él", "ella", "usted")) return 3
            if (p in setOf("nosotros", "nosotras", "vosotros", "vosotras", "ellos", "ellas", "ustedes")) return 4
            return 5
        }
        if (p == "tú") {
            if (v in setOf("ven", "di", "haz", "pon", "sal", "ten", "ve", "sé", "mira", "espera", "abre", "cierra", "pasa", "toma", "dame", "oye")) return 4
            if (!v.endsWith("s")) {
                return if (v in setOf("habla", "come", "bebe", "vive", "duerme", "trabaja", "abre", "cierra", "aprende", "lee", "escribe", "compra", "paga", "busca", "entra", "sube", "baja")) 4 else 14
            }
            return 2
        }
        if (p == "yo") return if (v.endsWith("o") || v.endsWith("oy")) 2 else 15
        if (p in setOf("él", "ella", "usted")) return 3
        if (p in setOf("nosotros", "nosotras", "vosotros", "vosotras", "ellos", "ellas", "ustedes")) return 4
        return 5
    }

    private fun detectGrammarStage(text: String, roleHint: String?): Int {
        val s = cleanSpanish(text)
        val low = s.lowercase()
        val tokens = tokenizeWords(s)
        if (tokens.isEmpty()) return 0

        RE_PRON_VERB.matchEntire(low)?.let { m ->
            return analyzePronounVerbPair(m.groupValues[1], m.groupValues[2])
        }

        var maxG = 0
        if (tokens.any { it in StageClassifierLexicons.IMPERFECT_SUBJ_WORDS }) {
            maxG = maxOf(maxG, 18)
        } else if (tokens.size >= 3 && tokens.any { it in setOf("si", "que", "como", "ojalá", "aunque") }) {
            for (t in tokens) {
                if (RE_IMPERF_SUBJ_PL.containsMatchIn(t) ||
                    (RE_IMPERF_SUBJ_STEM.containsMatchIn(t) && t !in StageClassifierLexicons.IMPERF_SUBJ_NOUN_EXCL)) {
                    maxG = maxOf(maxG, 18)
                    break
                }
            }
        }

        if (StageClassifierLexicons.SUBJ_TRIGGERS.any { containsWholePhrase(low, it) } ||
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
            } else if (t.length >= 5 && RE_FUTURE_REG_SUFFIX.containsMatchIn(t) && t !in setOf("café", "allá", "quizá")) {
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
            } else if (RE_PRET_STRONG.containsMatchIn(t) && t !in setOf("triste", "chiste", "alpiste")) {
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
            maxG = maxOf(maxG, if (tokens.size >= 7 && tokens.any { it in setOf("mientras", "cuando", "repente", "finalmente") }) 12 else 10)
        }

        if (RE_PRET_PERF.containsMatchIn(low) || low in setOf("he", "has", "ha", "hemos", "habéis", "han", "me he")) {
            maxG = maxOf(maxG, 9)
        }
        if (RE_ESTAR_GER.containsMatchIn(low) || tokens.any { RE_GERUND.containsMatchIn(it) && it !in setOf("cuando", "blando", "comando", "mando", "bando", "segundo", "mundo", "profundo", "rotundo", "oriundo") }) {
            maxG = maxOf(maxG, 8)
        }
        if (RE_IR_A_INF.containsMatchIn(low)) maxG = maxOf(maxG, 7)
        if (RE_TENER_QUE_INF.containsMatchIn(low) || RE_MODAL_INF.containsMatchIn(low)) maxG = maxOf(maxG, 5)

        if (maxG == 0) {
            if (tokens.any { it in setOf("quiero", "tengo", "puedo", "estoy", "soy", "voy", "vengo", "digo", "hago", "sé") }) {
                maxG = if (tokens.any { it == "tengo" || it == "estoy" } && SURVIVAL_WORDS.any { it in low }) 3 else 5
            } else if (tokens.any { it in setOf("es", "está", "tiene", "puede", "quiere", "va", "hay") }) {
                maxG = 3
            } else if (tokens.any { it in setOf("son", "están", "tienen", "pueden", "quieren", "van", "estamos", "somos", "tenemos") }) {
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
        val candidates = buildList {
            if (tok.endsWith("ces") && tok.length > 4) add(tok.dropLast(3) + "z")
            if (tok.endsWith("es") && tok.length > 4) add(tok.dropLast(2))
            if (tok.endsWith("s") && tok.length > 3) add(tok.dropLast(1))
            if (tok.endsWith("a") && tok.length > 3) add(tok.dropLast(1) + "o")
            if (tok.endsWith("as") && tok.length > 4) add(tok.dropLast(2) + "o")
            if (tok.endsWith("os") && tok.length > 4) add(tok.dropLast(2) + "o")
        }
        for (c in candidates) lex[c]?.let { return it }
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
        val low = es.lowercase()
        val coreNoArt = stripLeadingArticle(low)
        val firstVar = stripLeadingArticle(firstSlashVariant(coreNoArt))
        val tokens = tokenizeWords(es)
        val coreTokens = tokenizeWords(coreNoArt)
        val nTok = tokens.size
        if (nTok == 0) return null

        val diff = defaultDifficulty?.takeIf { it.isNotBlank() } ?: "MEDIUM"
        val etype = entryType?.takeIf { it.isNotBlank() } ?: "WORD"
        val catName = categoryName?.takeIf { it.isNotBlank() } ?: "بدون دسته"

        val isTechDriving = StageClassifierLexicons.TECH_DRIVING_WORDS.any { containsWholePhrase(low, it) } ||
            RE_ANGULO_MUERTO.containsMatchIn(low)
        val isTechMedical = StageClassifierLexicons.TECH_MEDICAL_WORDS.any { containsWholePhrase(low, it) } ||
            containsPrefixPhrase(low, "bronquio") ||
            containsPrefixPhrase(low, "hemorragia")
        val isProverb = StageClassifierLexicons.PROVERBS_REFRANES.any { it in low }
        val isSlangIdiom = (catName == "اصطلاح" && !isProverb && nTok <= 7) ||
            StageClassifierLexicons.IDIOMS_SLANG_STAGE17.any { containsWholePhrase(low, it) }
        val isColloc16 = StageClassifierLexicons.COLLOCATIONS_STAGE16.any { containsWholePhrase(low, it) }

        if (isProverb) return 19

        for (cand in listOf(low, coreNoArt, firstVar)) {
            if (cand in StageClassifierLexicons.STAGE1_CORE) return 1
            if (cand in StageClassifierLexicons.STAGE2_LEXICON) return 2
            if (cand in StageClassifierLexicons.STAGE3_LEXICON) return 3
            if (cand in StageClassifierLexicons.STAGE4_LEXICON) return 4
            if (cand in StageClassifierLexicons.STAGE5_LEXICON) return 5
            if (cand in StageClassifierLexicons.STAGE6_LEXICON) return 6
            if (cand in StageClassifierLexicons.STAGE7_LEXICON) return 7
            if (cand in StageClassifierLexicons.STAGE8_LEXICON) return 8
        }

        val gStage = detectGrammarStage(es, grammarRole)

        if (nTok == 1 && StageClassifierLexicons.isSpanishInfinitive(coreNoArt)) {
            StageClassifierLexicons.CORE_INFINITIVE_STAGES[coreNoArt]?.let { return it }
            if (isTechDriving || isTechMedical) return 20
            return when (diff) {
                "EASY" -> 2
                "MEDIUM" -> if (catName == "افعال پایه") 5 else 6
                "HARD" -> 11
                else -> 18
            }
        }

        if ('/' in low) {
            val parts = low.split('/').map { it.trim() }.filter { it.isNotEmpty() }
            if (parts.isNotEmpty() && parts.all { StageClassifierLexicons.isSpanishInfinitive(it) }) {
                return when (diff) {
                    "EASY" -> 3
                    "MEDIUM" -> 5
                    "HARD" -> 11
                    else -> 18
                }
            }
        }

        if (isTechDriving || isTechMedical) {
            if (gStage >= 15) return if (diff == "VERY_HARD") maxOf(gStage, 20) else 15
            if (nTok <= 4 || diff == "VERY_HARD" || RE_TECH_LAW.containsMatchIn(low)) return 20
            return if (nTok >= 3) 15 else 14
        }

        if (isSlangIdiom) return 17
        if (isColloc16) return if (gStage < 17) maxOf(16, gStage) else gStage

        if (etype == "WORD" || (nTok <= 2 && gStage == 0)) {
            if (gStage >= 7) return gStage
            if (nTok == 1 && tokens[0] in StageClassifierLexicons.FORMAL_IMPERATIVE_WORDS) return 14
            if (grammarRole == "VERB" && !StageClassifierLexicons.isSpanishInfinitive(firstVar)) {
                val base = if (RE_CLITIC_INF.containsMatchIn(firstVar)) 6 else 5
                return if (diff in setOf("EASY", "MEDIUM")) base else 12
            }
            return when (diff) {
                "VERY_HARD" -> when (catName) {
                    in HOME_CATS -> 17
                    in setOf("حمل و نقل", "بدن و پزشکی") -> 20
                    else -> 18
                }
                "EASY" -> when (catName) {
                    in EASY_FAMILY_CATS -> 2
                    in SURVIVAL_LOCAL_CATS -> 3
                    else -> 4
                }
                "MEDIUM" -> when (catName) {
                    in setOf("مکالمه روزمره", "اعداد و تاریخ") -> 4
                    in MEDIUM_HOME_CATS -> 6
                    in WORK_SPORT_CATS -> 7
                    in setOf("بدن و پزشکی", "حمل و نقل") -> 5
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

        if (RE_CHORE_START.containsMatchIn(low) && nTok <= 4 && diff in setOf("EASY", "MEDIUM", "HARD")) {
            if (diff in setOf("EASY", "MEDIUM") || catName == "افعال پایه") {
                return maxOf(6, gStage, hardestWordStage)
            }
        }

        if ((low.startsWith("buenos días") || low.startsWith("buenas tardes") || low.startsWith("buenas noches")) &&
            nTok <= 6 && gStage <= 5) {
            return if (nTok <= 4) 2 else 3
        }

        val hasComplexRel = StageClassifierLexicons.COMPLEX_REL_MARKERS.any { containsWholePhrase(low, it) }
        val baseStage = when {
            gStage >= 13 -> gStage
            gStage in 7..12 -> gStage
            gStage in 2..5 && unknownContentWords == 0 && hardestWordStage > 0 && nTok <= 8 && diff != "VERY_HARD" ->
                maxOf(gStage, hardestWordStage)
            catName == "حمل و نقل" && diff in setOf("HARD", "VERY_HARD") ->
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
                catName in setOf("کار و شغل", "بدن و پزشکی") && nTok >= 3 && hardestWordStage >= 11 -> 15
                gStage >= 2 && hardestWordStage > 0 && unknownContentWords <= 1 && nTok <= 7 ->
                    maxOf(gStage, hardestWordStage, if (nTok >= 5) 8 else 6)
                nTok <= 4 -> if (catName in setOf("غذا", "وسایل خانه", "خانواده")) 10 else if (catName in HARD_WORK_MED_CATS) 12 else 13
                nTok <= 9 -> 13
                else -> 16
            }
            else -> when (catName) {
                "اصطلاح" -> if (nTok >= 8) 19 else 17
                in setOf("حمل و نقل", "بدن و پزشکی") -> 20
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
