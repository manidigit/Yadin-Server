package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.domain.model.AuditActionDetail
import com.manidigit.yadin.domain.model.AuditActionType
import com.manidigit.yadin.domain.model.AuditReviewItem
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.LibraryAuditReport
import com.manidigit.yadin.domain.model.ReviewAction
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.text.TextUtilities
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * سرویس بررسی، پالایش، پاکسازی و ادغام هوشمند کلمات کتابخانه (Library Audit & Smart Merge Service)
 *
 * قابلیت‌ها:
 * ۱. اسکن اولیه ایمن و گزارش‌گیری بدون تغییر داده (Pre-Scan / Audit Report Mode).
 * ۲. تشخیص، تفکیک و تشکیل صف بازبینی دستی برای موارد مشکوک، چندخطی یا با اطمینان زیر ۸۰٪.
 * ۳. امکان ویرایش دستی و انتقال مطمئن توضیحات به یادداشت قبل از اعمال در پایگاه داده.
 * ۴. شناسایی و ادغام (Merge) کلیه کلمات تکراری در کتابخانه (از جمله تشخیص هوشمند حروف تعریف El/La بدون حذف آن‌ها از کلمه) با حفظ فرم دارای حرف تعریف و بالاترین مرحله جعبه لایتنر کاربر.
 * ۵. استخراج پرانتزها، نقش‌های گرامری و توضیحات چسبیده به متن کلمه و انتقال منظم آن‌ها به بخش یادداشت‌ها.
 * ۶. اصلاح نشانه‌گذاری‌های آسیب‌دیده اسپانیایی (مانند ¿...;¿).
 */
class VocabularyAuditService(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val syncOutboxRecorder: com.manidigit.yadin.data.sync.SyncOutboxRecorder? = null
) {

    data class CleanedWordResult(
        val cleanSourceText: String,
        val extractedTranslations: List<String>,
        val extractedNotes: List<String>,
        val wasModified: Boolean,
        val modifications: List<String>
    )

    fun cleanAndExtractWord(originalSource: String): CleanedWordResult =
        Companion.cleanAndExtractWord(originalSource)

    private suspend fun loadDismissedSignatures(): Set<String> =
        Companion.loadDismissedSignatures(database)

    private fun isConceptDismissed(conceptId: String, rawSourceText: String, dismissedSet: Set<String>): Boolean {
        return conceptId in dismissedSet || conceptSignature(conceptId, rawSourceText) in dismissedSet
    }

    companion object {
        const val AUDIT_DISMISSED_SETTING_KEY = "audit_dismissed_concept_ids"
        const val LOCAL_MERGED_REDIRECTS_KEY = "local_merged_concept_redirects"
        val REGEX_PAREN_BRACKET = Regex("""^(.*?)\s*[\(\[（]([^\)\]）]+)[\)\]）]\s*$""")
        val REGEX_NUM_PREFIX = Regex("""^\s*[0-9۰-۹٠-٩]+\s*(?:[.)-]|:|[-—])\s*""")
        val REGEX_BULLET_PREFIX = Regex("""^[-—*•#»«➜→\s]+""")

        fun parseMergeRedirects(raw: String?): Map<String, String> {
            if (raw.isNullOrBlank()) return emptyMap()
            return try {
                val obj = JSONObject(raw)
                val out = LinkedHashMap<String, String>(obj.length())
                val keys = obj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val v = obj.optString(k, "")
                    if (k.isNotBlank() && v.isNotBlank() && k != v) {
                        out[k] = v
                    }
                }
                out
            } catch (_: Exception) {
                emptyMap()
            }
        }

        fun resolveMergeRedirect(conceptId: String, redirectMap: Map<String, String>): String {
            if (redirectMap.isEmpty()) return conceptId
            var current = conceptId
            val visited = HashSet<String>(4)
            while (visited.add(current)) {
                val next = redirectMap[current] ?: break
                if (next.isBlank() || next == current) break
                current = next
            }
            return current
        }

        fun mergeAndSerializeRedirects(
            existingRaw: String?,
            repointPairs: List<Pair<List<String>, String>>
        ): String {
            val combined = parseMergeRedirects(existingRaw).toMutableMap()
            for ((dupIds, primaryId) in repointPairs) {
                if (primaryId.isBlank()) continue
                for (dupId in dupIds) {
                    if (dupId.isNotBlank() && dupId != primaryId) {
                        combined[dupId] = primaryId
                    }
                }
            }
            val flattened = JSONObject()
            for (dupId in combined.keys) {
                val resolved = resolveMergeRedirect(dupId, combined)
                if (resolved.isNotBlank() && resolved != dupId) {
                    flattened.put(dupId, resolved)
                }
            }
            return flattened.toString()
        }

        internal suspend fun loadDismissedSignatures(database: YadinDatabase): Set<String> {
            return try {
                val raw = database.settingsDao().getSetting(AUDIT_DISMISSED_SETTING_KEY)
                if (raw.isNullOrBlank()) emptySet()
                else raw.split(",").map { it.trim() }.filter { it.isNotEmpty() }.toSet()
            } catch (_: Exception) {
                emptySet()
            }
        }

        internal suspend fun saveDismissedSignatures(database: YadinDatabase, signatures: Set<String>) {
            try {
                database.settingsDao().setSetting(
                    SettingEntity(
                        key = AUDIT_DISMISSED_SETTING_KEY,
                        value = signatures.joinToString(",")
                    )
                )
            } catch (_: Exception) {
            }
        }

        internal fun conceptSignature(conceptId: String, rawSourceText: String): String {
            return "$conceptId:${TextUtilities.cleanText(rawSourceText).hashCode()}"
        }

        /**
         * پالایش کلمه و جداسازی کاراکترهای نامناسب، پرانتزها، جداکننده‌ها و علائم زائد
         */
        internal val isEn: Boolean
            get() = java.util.Locale.getDefault().language.startsWith("en", ignoreCase = true)

        internal fun tr(fa: String, en: String): String = if (isEn) en else fa

        fun cleanAndExtractWord(originalSource: String): CleanedWordResult {
            var text = originalSource.trim()
            val modifications = mutableListOf<String>()
            val extractedTranslations = mutableListOf<String>()
            val extractedNotes = mutableListOf<String>()

            // ۰. بررسی و تفکیک متون چندخطی چسبیده
            if (text.contains("\n") || text.contains("\r")) {
                val lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n").map { it.trim() }.filter { it.isNotBlank() }
                if (lines.size >= 2) {
                    text = lines[0]
                    for (i in 1 until lines.size) {
                        val line = lines[i]
                        if (VocabularyParser.hasPersian(line)) {
                            extractedTranslations.addAll(TextUtilities.splitTranslations(line))
                            modifications.add(tr("استخراج ترجمه فارسی از سطر بعدی ($line)", "Extracted Persian translation from next line ($line)"))
                        } else {
                            extractedNotes.add(tr("متن اضافی سطر بعدی: $line", "Extra text from next line: $line"))
                            modifications.add(tr("انتقال سطر اضافی به یادداشت ($line)", "Moved extra line to note ($line)"))
                        }
                    }
                }
            }

            // ۱. استانداردسازی فاصله و حذف نویسه‌های نامرئی
            val normalized = TextUtilities.cleanText(text)
            if (normalized != text) {
                text = normalized
                modifications.add(tr("حذف کاراکترهای نامرئی و استانداردسازی فاصله", "Removed invisible characters and normalized whitespace"))
            }

            // ۲. حذف شماره‌گذاری آغازین یا گلوله‌های نگارشی (مانند 1. یا - یا •)
            val strippedNumbering = stripNumberingAndBullets(text)
            if (strippedNumbering != text && strippedNumbering.isNotBlank()) {
                modifications.add(tr("حذف شماره‌گذاری یا علامت آغازین", "Removed leading numbering or bullet"))
                text = strippedNumbering
            }

            // ۳. حذف گیومه و نقل‌قول‌های احاطه‌کننده (مانند "word" یا «word»)
            val strippedQuotes = stripSurroundingQuotes(text)
            if (strippedQuotes != text && strippedQuotes.isNotBlank()) {
                modifications.add(tr("حذف گیومه یا نشانه‌های نقل‌قول", "Removed surrounding quotes"))
                text = strippedQuotes
            }

            // ۳.۵. اصلاح اولیه نشانه‌گذاری و علائم خراب انتهای متن (مانند ;¿ یا ;¡ قبل از بررسی جداکننده‌ها)
            val (prePunctCleaned, prePunctMods) = TextUtilities.normalizeSpanishPunctuation(text)
            if (prePunctCleaned != text) {
                text = prePunctCleaned
                modifications.addAll(prePunctMods)
            }

            // ۴. بررسی وجود جداکننده دوطرفه (مانند "casa : خانه" یا "run - دویدن")
            val pair = VocabularyParser.splitPair(text)
            if (pair != null) {
                val left = pair.first.trim()
                val right = pair.second.trim()
                if (left.isNotBlank() && right.isNotBlank()) {
                    text = left
                    if (VocabularyParser.hasPersian(right)) {
                        extractedTranslations.addAll(TextUtilities.splitTranslations(right))
                        modifications.add(tr("جداسازی ترجمه چسبیده به واژه ($right)", "Separated attached translation ($right)"))
                    } else {
                        extractedNotes.add(tr("توضیح جداشده: $right", "Separated note: $right"))
                        modifications.add(tr("انتقال متن دوم به یادداشت ($right)", "Moved secondary text to note ($right)"))
                    }
                }
            }

            // ۵. استخراج پرانتزها و کروشه‌ها (مانند "apple (n.)" یا "correr (دویدن)")
            // عبارات و کلمات معتبر مانند "El chancla (Las chanclas)" یا "Press de banca (Bench press)" حفظ می‌شوند.
            var keepExtracting = true
            var loopCount = 0
            while (keepExtracting && loopCount < 5) {
                loopCount++
                val parenMatch = REGEX_PAREN_BRACKET.find(text)
                if (parenMatch != null) {
                    val main = parenMatch.groupValues[1].trim()
                    val inside = parenMatch.groupValues[2].trim()
                    if (main.isNotBlank() && inside.isNotBlank()) {
                        if (VocabularyParser.hasPersian(inside)) {
                            text = main
                            extractedTranslations.addAll(TextUtilities.splitTranslations(inside))
                            modifications.add(tr("استخراج ترجمه فارسی داخل پرانتز ($inside)", "Extracted parenthetical Persian translation ($inside)"))
                        } else if (FieldValidationEngine.isStrictGrammarPosTag(inside)) {
                            text = main
                            extractedNotes.add(tr("نقش/توضیح: $inside", "POS/Note: $inside"))
                            modifications.add(tr("انتقال توضیحات داخل پرانتز به یادداشت ($inside)", "Moved parenthetical note ($inside)"))
                        } else {
                            keepExtracting = false
                        }
                    } else {
                        keepExtracting = false
                    }
                } else {
                    keepExtracting = false
                }
            }

            // ۶. تفکیک متون فارسی و اسپانیایی متداخل در فیلد واژه (Script Separation هوشمند)
            if (VocabularyParser.hasLatin(text) && VocabularyParser.hasPersian(text)) {
                var firstPersian = -1
                var lastPersian = -1
                for (i in text.indices) {
                    val code = text[i].code
                    if ((code in 0x0600..0x06FF) || (code in 0x0750..0x077F) || (code in 0x08A0..0x08FF)) {
                        if (firstPersian == -1) firstPersian = i
                        lastPersian = i
                    }
                }
                if (firstPersian != -1 && lastPersian != -1) {
                    var start = firstPersian
                    var end = lastPersian + 1
                    while (start > 0 && (text[start - 1] == ' ' || text[start - 1] == '-' || text[start - 1] == '(' || text[start - 1].isDigit())) {
                        start--
                    }
                    while (end < text.length && (text[end] == ' ' || text[end] == '-' || text[end] == ')' || text[end].isDigit() || text[end] == 'V' || text[end] == 'v')) {
                        end++
                    }
                    val persianPart = text.substring(start, end).trim()
                    val remainingText = (text.substring(0, start) + " " + text.substring(end)).trim().replace(Regex("""\s+"""), " ")
                    if (persianPart.isNotBlank() && remainingText.isNotBlank()) {
                        text = remainingText
                        extractedTranslations.addAll(TextUtilities.splitTranslations(persianPart))
                        modifications.add(tr("تفکیک متن فارسی متداخل ($persianPart)", "Separated mixed Persian text ($persianPart)"))
                    }
                }
            }

            // ۷. بررسی و اصلاح نشانه‌گذاری اسپانیایی و علائم آسیب‌دیده (مانند ¿...;¿ یا نشانه‌های زائد پایانی)
            val (punctCleaned, punctMods) = TextUtilities.normalizeSpanishPunctuation(text)
            if (punctCleaned != text) {
                text = punctCleaned
                modifications.addAll(punctMods)
            }

            text = TextUtilities.cleanText(text)
            val wasModified = text != originalSource.trim() || extractedTranslations.isNotEmpty() || extractedNotes.isNotEmpty()

            return CleanedWordResult(
                cleanSourceText = if (text.isNotBlank()) text else originalSource.trim(),
                extractedTranslations = extractedTranslations.distinct(),
                extractedNotes = extractedNotes.distinct(),
                wasModified = wasModified,
                modifications = modifications
            )
        }

        fun stripNumberingAndBullets(s: String): String {
            val withoutNum = REGEX_NUM_PREFIX.replaceFirst(s, "").trim()
            return REGEX_BULLET_PREFIX.replaceFirst(withoutNum, "").trim()
        }

        fun stripSurroundingQuotes(s: String): String {
            var res = s.trim()
            if ((res.startsWith("\"") && res.endsWith("\"")) ||
                (res.startsWith("'") && res.endsWith("'")) ||
                (res.startsWith("«") && res.endsWith("»")) ||
                (res.startsWith("“") && res.endsWith("”"))
            ) {
                if (res.length >= 2) {
                    res = res.substring(1, res.length - 1).trim()
                }
            }
            return res
        }

        internal fun stageRank(stage: Stage?): Int =
            VocabularyAuditPartitioner.stageRank(stage)

        internal fun isPluralInGroup(candidate: ConceptWorkingData, group: List<ConceptWorkingData>): Boolean =
            VocabularyAuditPartitioner.isPluralInGroup(candidate, group)

        internal fun selectPrimaryConcept(items: List<ConceptWorkingData>): ConceptWorkingData =
            VocabularyAuditPartitioner.selectPrimaryConcept(items)

        internal fun hasGroupTranslationOverlap(items: List<ConceptWorkingData>): Boolean =
            VocabularyAuditPartitioner.hasGroupTranslationOverlap(items)

        internal fun hasToneConflict(items: List<ConceptWorkingData>): Boolean =
            VocabularyAuditPartitioner.hasToneConflict(items)

        internal fun partitionDuplicateGroups(workingList: List<ConceptWorkingData>): DuplicatePartitionResult =
            VocabularyAuditPartitioner.partitionDuplicateGroups(workingList)
    }

    internal data class ConceptWorkingData(
        val concept: ConceptEntity,
        val sourceContent: ContentEntity?,
        val targetContents: List<ContentEntity>,
        val learningState: LearningStateEntity?,
        val allLearningStates: List<LearningStateEntity>,
        val allDifficultyStates: List<DifficultyStateEntity>,
        val categoryIds: List<String>,
        val cleanedResult: CleanedWordResult,
        val spanishAnalysis: TextUtilities.SpanishHeadwordAnalysis
    ) {
        fun allPersianTranslations(): List<String> =
            (targetContents.map { it.text } + cleanedResult.extractedTranslations).filter { it.isNotBlank() }
    }

    internal data class DuplicatePartitionResult(
        val definiteMergeGroups: List<List<ConceptWorkingData>>,
        val suspiciousGroups: List<List<ConceptWorkingData>>,
        val singleItems: List<ConceptWorkingData>
    )

    /**
     * گام ۱: اسکن، تحلیل و گزارش‌گیری امن از پایگاه‌داده کتابخانه بدون اعمال هرگونه تغییر
     * در این مرحله، داده‌های مشکوک یا نیازمند بازبینی دستی شناسایی شده و در صف بازبینی قرار می‌گیرند.
     */
    suspend fun scanLibraryForAudit(
        direction: CardDirection = CardDirection.NORMAL,
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): LibraryAuditReport = withContext(Dispatchers.Default) {
        val dismissedSet = withContext(Dispatchers.IO) { loadDismissedSignatures() }

        // Unified direction routing:
        // REVERSE -> pure Persian (`fa`) audit profile (never run ES validator on `fa` concepts)
        // NORMAL  -> pure Spanish (`es`) audit profile (exclude `fa` catalog concepts)
        if (direction == CardDirection.REVERSE) {
            val faScan = withContext(Dispatchers.IO) {
                PersianLibraryAuditHelper.scanPersianConcepts(
                    database = database,
                    conceptDao = conceptDao,
                    learningDao = learningDao,
                    dismissedSet = dismissedSet
                )
            }
            if (faScan.totalScanned > 0) {
                onProgress(faScan.totalScanned, faScan.totalScanned)
            }
            return@withContext LibraryAuditReport(
                totalScanned = faScan.totalScanned,
                mergedCount = faScan.mergedCount,
                cleanedCount = faScan.cleanedCount,
                totalRemaining = faScan.totalScanned - faScan.mergedCount,
                actions = faScan.actions,
                needsReviewCount = faScan.reviewItems.size,
                reviewItems = faScan.reviewItems
            )
        }

        val (sourceLang, _) = direction.resolveSourceAndTarget()
        val allConcepts = withContext(Dispatchers.IO) {
            conceptDao.getAllConcepts().filter { it.active && !it.languageCode.equals("fa", ignoreCase = true) }
        }
        val totalScanned = allConcepts.size

        if (totalScanned == 0) {
            return@withContext LibraryAuditReport(
                totalScanned = 0,
                mergedCount = 0,
                cleanedCount = 0,
                totalRemaining = 0,
                actions = emptyList(),
                needsReviewCount = 0,
                reviewItems = emptyList()
            )
        }

        // ۱. پیش‌فراخوانی دسته‌جمعی داده‌ها خارج از ترنزاکشن
        val allContents = withContext(Dispatchers.IO) { conceptDao.getAllContents() }
        val contentsByConcept = allContents.groupBy { it.conceptId }
        val allLearningByConcept = withContext(Dispatchers.IO) { learningDao.getAllLearningStates().groupBy { it.conceptId } }
        val allDifficultyByConcept = withContext(Dispatchers.IO) { learningDao.getAllDifficultyStates().groupBy { it.conceptId } }
        val conceptCategoriesByConcept = withContext(Dispatchers.IO) { conceptDao.getAllConceptCategories().groupBy { it.conceptId } }
        val faByIdForEsPreview = withContext(Dispatchers.IO) {
            conceptDao.getConceptsByLanguage("fa").filter { it.active }.associateBy { it.id }
        }
        val activeTrByEsId = withContext(Dispatchers.IO) {
            database.translationDao().getAllActiveTranslations().groupBy { it.esId }
        }

        val reviewItems = mutableListOf<AuditReviewItem>()
        val actions = mutableListOf<AuditActionDetail>()
        var duplicateCount = 0
        var autoCleanCount = 0

        val workingList = ArrayList<ConceptWorkingData>(totalScanned)

        // ۲. پردازش بر روی Dispatchers.Default با کنترل نرخ انتشار گزارش پیشرفت (حد اکثر ۱۰ بار در ثانیه)
        var lastReportTime = 0L
        allConcepts.forEachIndexed { idx, concept ->
            val now = System.currentTimeMillis()
            if (now - lastReportTime >= 100 || idx == totalScanned - 1) {
                lastReportTime = now
                onProgress(idx + 1, totalScanned)
            }
            val contents = contentsByConcept[concept.id] ?: emptyList()
            val source = contents.firstOrNull { it.languageCode == sourceLang }
                ?: contents.firstOrNull { it.languageCode != "fa" }
                ?: contents.firstOrNull()
            val rawTargets = contents.filter { it.id != source?.id }
            val targets = if (rawTargets.isNotEmpty()) {
                rawTargets
            } else {
                activeTrByEsId[concept.id].orEmpty().mapNotNull { tr ->
                    val faText = faByIdForEsPreview[tr.faId]?.fullText?.takeIf { it.isNotBlank() } ?: return@mapNotNull null
                    ContentEntity(
                        id = tr.id,
                        conceptId = concept.id,
                        languageCode = "fa",
                        text = faText,
                        canonicalKey = TextUtilities.toCanonicalKey(faText),
                        note = tr.note,
                        translationIndex = tr.esOrder
                    )
                }
            }
            val conceptLearningStates = allLearningByConcept[concept.id] ?: emptyList()
            val learning = conceptLearningStates.firstOrNull { it.direction == direction }
            val conceptDifficultyStates = allDifficultyByConcept[concept.id] ?: emptyList()
            val catIdsFromJoin = conceptCategoriesByConcept[concept.id]?.map { it.categoryId } ?: emptyList()
            val cats = (catIdsFromJoin + listOfNotNull(concept.categoryId)).distinct()

            val rawSourceText = source?.text ?: ""
            val rawTransTexts = targets.map { it.text }
            val existingNote = source?.note

            // ارزیابی با موتور اعتبارسنجی فیلدها
            val validation = FieldValidationEngine.validateRecord(rawSourceText, rawTransTexts, existingNote)

            val cleaned = cleanAndExtractWord(rawSourceText)
            val normalizedTargetsPreview = rawTargets.map { tr ->
                TextUtilities.normalizePersianTranslation(tr.text, cleaned.cleanSourceText).first
            }
            val persianOrthographyChanged = rawTargets.isNotEmpty() && normalizedTargetsPreview != rawTargets.map { it.text }
            if (validation.action == ReviewAction.MANUAL_REVIEW || validation.confidence < 0.98) {
                if (!isConceptDismissed(concept.id, rawSourceText, dismissedSet)) {
                    reviewItems.add(
                        AuditReviewItem(
                            conceptId = concept.id,
                            originalWord = rawSourceText,
                            originalTranslation = rawTransTexts.joinToString("، "),
                            suggestedWord = validation.suggestedWord ?: rawSourceText,
                            suggestedTranslation = validation.suggestedTranslation ?: targets.map {
                                TextUtilities.normalizePersianTranslation(it.text, cleaned.cleanSourceText).first
                            }.joinToString("، "),
                            suggestedNote = validation.suggestedNote,
                            reason = validation.reason,
                            confidence = validation.confidence
                        )
                    )
                }
            } else if (validation.action == ReviewAction.MOVE_TO_NOTE || validation.action == ReviewAction.SUGGEST_CORRECTION || persianOrthographyChanged) {
                autoCleanCount++
            }

            val spanishAnalysis = TextUtilities.analyzeSpanishHeadword(cleaned.cleanSourceText)
            workingList.add(
                ConceptWorkingData(
                    concept = concept,
                    sourceContent = source,
                    targetContents = targets,
                    learningState = learning,
                    allLearningStates = conceptLearningStates,
                    allDifficultyStates = conceptDifficultyStates,
                    categoryIds = cats,
                    cleanedResult = cleaned,
                    spanishAnalysis = spanishAnalysis
                )
            )
        }

        // ۳. بررسی موارد تکراری قطعی (ادغام خودکار) و موارد مشکوک (ارسال به لیست بازبینی)
        val partition = partitionDuplicateGroups(workingList)

        partition.definiteMergeGroups.forEach { items ->
            duplicateCount += (items.size - 1)
            val preferredWord = TextUtilities.selectPreferredSpanishHeadword(items.map { it.cleanedResult.cleanSourceText })
            val originalForms = PersianHygieneEngine.formatDuplicateGroupLabel(
                items.map { it.sourceContent?.text ?: it.cleanedResult.cleanSourceText },
                english = isEn
            )
            val hasPluralItem = items.any { isPluralInGroup(it, items) }
            actions.add(
                AuditActionDetail(
                    originalText = originalForms,
                    cleanedText = preferredWord,
                    actionType = AuditActionType.MERGED,
                    description = if (hasPluralItem) {
                        tr(
                            "ادغام فرم مفرد و جمع به «$preferredWord» و انتقال فرم جمع به یادداشت",
                            "Merge singular and plural into «$preferredWord» and move plural form to note"
                        )
                    } else {
                        tr(
                            "امکان ادغام ${items.size} کلمه هم‌ریشه با حفظ فرم «$preferredWord» و بالاترین مرحله مرور",
                            "Can merge ${items.size} duplicate words keeping «$preferredWord» and highest review stage"
                        )
                    }
                )
            )
        }

        val existingReviewIds = reviewItems.map { it.conceptId }.toMutableSet()
        partition.suspiciousGroups.forEach { items ->
            val primary = selectPrimaryConcept(items)
            val primaryWord = primary.cleanedResult.cleanSourceText
            val primaryTransPreview = primary.allPersianTranslations().take(2).joinToString("، ")
            items.filter { it.concept.id != primary.concept.id }.forEach { secondary ->
                val secWord = secondary.sourceContent?.text ?: secondary.cleanedResult.cleanSourceText
                if (secondary.concept.id !in existingReviewIds && !isConceptDismissed(secondary.concept.id, secWord, dismissedSet)) {
                    existingReviewIds.add(secondary.concept.id)
                    val secTrans = secondary.targetContents.joinToString("، ") { it.text }
                    reviewItems.add(
                        AuditReviewItem(
                            conceptId = secondary.concept.id,
                            originalWord = secWord,
                            originalTranslation = secTrans,
                            suggestedWord = secondary.cleanedResult.cleanSourceText,
                            suggestedTranslation = secTrans,
                            suggestedNote = secondary.sourceContent?.note,
                            reason = tr(
                                "تشابه مشکوک با «$primaryWord» ($primaryTransPreview) — می‌توانید با آن ادغام کنید، متن را به یادداشت بفرستید یا بدون تغییر رد کنید",
                                "Suspicious similarity with «$primaryWord» ($primaryTransPreview) — you can merge, move to note, or keep original"
                            ),
                            confidence = 0.65,
                            mergeTargetConceptId = primary.concept.id,
                            mergeTargetWord = primaryWord,
                            mergeTargetTranslation = primaryTransPreview
                        )
                    )
                }
            }
        }

        val totalRemaining = totalScanned - duplicateCount

        LibraryAuditReport(
            totalScanned = totalScanned,
            mergedCount = duplicateCount,
            cleanedCount = autoCleanCount,
            totalRemaining = totalRemaining,
            actions = actions,
            needsReviewCount = reviewItems.size,
            reviewItems = reviewItems
        )
    }

    /**
     * گام ۲: اعمال اصلاحات، ادغام تکراری‌ها و ثبت رکوردهای بازبینی‌شده در پایگاه‌داده
     */
    suspend fun applyAuditFixes(
        direction: CardDirection = CardDirection.NORMAL,
        approvedReviewItems: List<AuditReviewItem> = emptyList(),
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): LibraryAuditReport = VocabularyAuditFixApplier(
        database = database,
        conceptDao = conceptDao,
        learningDao = learningDao,
        reviewSessionDao = reviewSessionDao,
        syncOutboxRecorder = syncOutboxRecorder
    ).applyAuditFixes(
        direction = direction,
        approvedReviewItems = approvedReviewItems,
        onProgress = onProgress
    )

    /**
     * روش کمکی برای اجرای یک‌مرحله‌ای (Backward Compatibility)
     */
    suspend fun auditAndMergeLibrary(
        direction: CardDirection = CardDirection.NORMAL,
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): LibraryAuditReport {
        return applyAuditFixes(direction, emptyList(), onProgress)
    }
}
