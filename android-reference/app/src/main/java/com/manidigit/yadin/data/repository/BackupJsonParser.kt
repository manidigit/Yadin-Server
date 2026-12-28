package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.domain.algorithm.PriorityPilot
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

internal data class ParsedBackupPayload(
    val categoriesList: List<CategoryEntity>,
    val incomingConcepts: List<ConceptEntity>,
    val incomingContents: List<ContentEntity>,
    val incomingFaConcepts: List<ConceptEntity>,
    val incomingTranslations: List<TranslationEntity>,
    val incomingConceptCategories: List<ConceptCategoryEntity>,
    val incomingLearningStates: List<LearningStateEntity>,
    val incomingDifficultyStates: List<DifficultyStateEntity>,
    val incomingUserCardStates: List<UserCardStateEntity>,
    val incomingHistoryList: List<ReviewHistoryEntity>,
    val incomingSessionsList: List<ReviewSessionEntity>,
    val incomingSessionItemsList: List<ReviewSessionItemEntity>,
    val incomingAchievementsList: List<Pair<String, Pair<Long?, Int>>>,
    val incomingSettingsList: List<SettingEntity>,
    val incomingRelationsList: List<ConceptRelationEntity>,
    val incomingFocusList: List<FocusConceptEntity>,
    val hasVocabInData: Boolean,
    val hasProgressInData: Boolean,
    val incomingRelatedReviewPrefs: Map<String, Boolean> = emptyMap()
)

internal object BackupJsonParser {

    fun parseIsoDay(isoOrDay: String?): String? {
        if (isoOrDay.isNullOrBlank()) return null
        if (isoOrDay.length >= 10 && isoOrDay.contains("-")) {
            return isoOrDay.take(10)
        }
        return null
    }

    fun parse(
        jsonString: String,
        maxSupportedSchemaVersion: Int,
        tr: (String, String) -> String,
        onProgress: (Float, String) -> Unit
    ): Result<ParsedBackupPayload> {
        onProgress(0.06f, tr("در حال بررسی و اعتبارسنجی ساختار فایل پشتیبان...", "Validating backup file structure..."))
        val root = JSONObject(jsonString)

        val format = root.optString("format", "")
        val isFlashLearn = root.has("payloads") || root.has("payload") ||
            root.optString("app", "").equals("FlashLearn", ignoreCase = true)
        val isYadinWeb = root.optString("source", "").equals("yadin-web", ignoreCase = true) ||
            root.has("backupVersion")

        if (format != "yadin-backup" && !isFlashLearn && !isYadinWeb) {
            return Result.failure(
                IllegalArgumentException(
                    tr("فایل پشتیبان نامعتبر است (فرمت شناخته‌شده نیست)", "Invalid backup file (unrecognized format)")
                )
            )
        }

        val schemaVersion = root.optInt("schemaVersion", 1)
        if (format == "yadin-backup" && schemaVersion > maxSupportedSchemaVersion) {
            return Result.failure(
                IllegalArgumentException(
                    tr(
                        "نسخه فایل پشتیبان ($schemaVersion) بالاتر از نسخه پشتیبانی‌شده برنامه ($maxSupportedSchemaVersion) است. لطفاً برنامه را بروزرسانی کنید.",
                        "Backup file version ($schemaVersion) is newer than supported app version ($maxSupportedSchemaVersion). Please update the app."
                    )
                )
            )
        }

        // یکپارچه‌سازی محتوای داده از فرمت استاندارد یادین ("data")، بسته‌ای فلش‌لرن ("payloads"/"payload") یا بکاپ وب ("yadin-web")
        val data = JSONObject()

        root.optJSONObject("data")?.let { direct ->
            val keys = direct.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                data.put(k, direct.get(k))
            }
        }

        root.optJSONObject("payloads")?.let { payloads ->
            val pKeys = payloads.keys()
            while (pKeys.hasNext()) {
                val pKey = pKeys.next()
                payloads.optJSONObject(pKey)?.let { pObj ->
                    val keys = pObj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        data.put(k, pObj.get(k))
                    }
                }
            }
        }

        if (data.length() == 0 && root.has("payload")) {
            val payloadArr = root.optJSONArray("payload")
            val pType = root.optString("type", "")
            if (payloadArr != null) {
                if (pType.equals("PROGRESS", ignoreCase = true)) {
                    data.put("learningStates", payloadArr)
                } else if (pType.equals("VOCABULARY", ignoreCase = true)) {
                    data.put("concepts", payloadArr)
                }
            }
        }

        if (data.length() == 0 && isYadinWeb) {
            adaptYadinWebRootToData(root, data)
        }

        if (data.length() == 0) {
            return Result.failure(
                IllegalArgumentException(tr("فایل پشتیبان نامعتبر است (داده‌ای یافت نشد)", "Invalid backup file (no data found)"))
            )
        }

        val categoriesList = parseCategories(data, tr, onProgress)
        val incomingConcepts = parseConcepts(data, tr, onProgress)
        val incomingContents = parseContents(data, tr, onProgress)
        val incomingFaConcepts = parsePersianConcepts(data)
        val incomingTranslations = parseTranslations(data)
        val incomingConceptCategories = parseConceptCategories(data, incomingConcepts)
        val incomingLearningStates = parseLearningStates(data, tr, onProgress)
        val incomingDifficultyStates = parseDifficultyStates(data, tr, onProgress)
        val incomingUserCardStates = parseUserCardStates(data)
        val incomingHistoryList = parseReviewHistory(data, tr, onProgress)
        val incomingSessionsList = parseReviewSessions(data)
        val incomingSessionItemsList = parseReviewSessionItems(data)
        val incomingAchievementsList = parseAchievements(data)
        val incomingSettingsList = parseSettings(data)
        val incomingRelationsList = parseRelations(data)
        val incomingFocusList = parseFocusConcepts(data)
        val incomingRelatedReviewPrefs = parseRelatedReviewPrefs(data)

        // بررسی ماهیت محتوای فایل پشتیبان (focusConcepts به‌تنهایی پیشرفت محسوب نمی‌شود تا بکاپ کلمات پیشرفت کاربر را پاک نکند)
        val hasVocabInData = incomingConcepts.isNotEmpty() || incomingFaConcepts.isNotEmpty() || incomingTranslations.isNotEmpty()
        val hasProgressInData = incomingLearningStates.isNotEmpty() ||
            incomingDifficultyStates.isNotEmpty() ||
            incomingUserCardStates.isNotEmpty() ||
            incomingHistoryList.isNotEmpty() ||
            incomingSessionsList.isNotEmpty()

        return Result.success(
            ParsedBackupPayload(
                categoriesList = categoriesList,
                incomingConcepts = incomingConcepts,
                incomingContents = incomingContents,
                incomingFaConcepts = incomingFaConcepts,
                incomingTranslations = incomingTranslations,
                incomingConceptCategories = incomingConceptCategories,
                incomingLearningStates = incomingLearningStates,
                incomingDifficultyStates = incomingDifficultyStates,
                incomingUserCardStates = incomingUserCardStates,
                incomingHistoryList = incomingHistoryList,
                incomingSessionsList = incomingSessionsList,
                incomingSessionItemsList = incomingSessionItemsList,
                incomingAchievementsList = incomingAchievementsList,
                incomingSettingsList = incomingSettingsList,
                incomingRelationsList = incomingRelationsList,
                incomingFocusList = incomingFocusList,
                hasVocabInData = hasVocabInData,
                hasProgressInData = hasProgressInData,
                incomingRelatedReviewPrefs = incomingRelatedReviewPrefs
            )
        )
    }

    private fun adaptYadinWebRootToData(root: JSONObject, data: JSONObject) {
        val directKeys = listOf(
            "focusConcepts",
            "learningStates",
            "difficultyStates",
            "userCardStates",
            "reviewSessions",
            "reviewSessionItems",
            "reviewHistory",
            "achievements",
            "settings",
            "localPreferences"
        )
        for (k in directKeys) {
            if (root.has(k) && !root.isNull(k)) {
                data.put(k, root.get(k))
            }
        }
        val categories = root.optJSONArray("categories") ?: root.optJSONArray("personalCategories")
        if (categories != null) {
            data.put("categories", categories)
        }
        val relations = root.optJSONArray("conceptRelations") ?: root.optJSONArray("personalRelations")
        if (relations != null) {
            data.put("conceptRelations", relations)
        }
        if (root.has("concepts") && !root.isNull("concepts")) {
            data.put("concepts", root.get("concepts"))
            root.optJSONArray("contents")?.let { data.put("contents", it) }
            root.optJSONArray("persianConcepts")?.let { data.put("persianConcepts", it) }
            root.optJSONArray("translations")?.let { data.put("translations", it) }
            root.optJSONArray("conceptCategories")?.let { data.put("conceptCategories", it) }
            return
        }
        val personalConcepts = root.optJSONArray("personalConcepts") ?: return
        val conceptsArr = JSONArray()
        val contentsArr = JSONArray()
        val conceptCatsArr = JSONArray()
        val now = System.currentTimeMillis()
        for (i in 0 until personalConcepts.length()) {
            val pc = personalConcepts.optJSONObject(i) ?: continue
            val cid = pc.optString("id", "").trim()
            if (cid.isEmpty()) continue
            val catId = if (pc.has("categoryId") && !pc.isNull("categoryId")) pc.optString("categoryId", "") else ""
            val conceptObj = JSONObject().apply {
                put("id", cid)
                put("entryType", pc.optString("entryType", "WORD"))
                if (catId.isNotEmpty()) put("categoryId", catId)
                put("active", pc.optBoolean("active", true))
                if (pc.has("grammarRole") && !pc.isNull("grammarRole")) put("grammarRole", pc.optString("grammarRole"))
                put("isNegative", pc.optBoolean("isNegative", false))
                put("scope", "personal")
                put("createdAt", pc.optLong("createdAt", pc.optLong("clientCreatedAt", now)))
                put("updatedAt", pc.optLong("updatedAt", pc.optLong("clientUpdatedAt", now)))
            }
            conceptsArr.put(conceptObj)

            val catIds = pc.optJSONArray("categoryIds")
            if (catIds != null && catIds.length() > 0) {
                for (j in 0 until catIds.length()) {
                    val cId = catIds.optString(j, "").trim()
                    if (cId.isNotEmpty()) {
                        conceptCatsArr.put(JSONObject().put("conceptId", cid).put("categoryId", cId))
                    }
                }
            } else if (catId.isNotEmpty()) {
                conceptCatsArr.put(JSONObject().put("conceptId", cid).put("categoryId", catId))
            }

            val ctArr = pc.optJSONArray("contents") ?: continue
            for (j in 0 until ctArr.length()) {
                val ct = ctArr.optJSONObject(j) ?: continue
                val text = ct.optString("text", "").trim()
                if (text.isEmpty()) continue
                val lang = ct.optString("languageCode", "es").ifBlank { "es" }
                contentsArr.put(JSONObject().apply {
                    put("id", ct.optString("id", UUID.randomUUID().toString()).ifBlank { UUID.randomUUID().toString() })
                    put("conceptId", cid)
                    put("languageCode", lang)
                    put("text", text)
                    put("canonicalKey", ct.optString("canonicalKey", TextUtilities.toCanonicalKey(text)))
                    val noteVal = ct.optString("note", "").trim()
                    if (noteVal.isNotEmpty()) put("note", noteVal)
                    put("translationIndex", ct.optInt("translationIndex", j))
                })
            }
        }
        data.put("concepts", conceptsArr)
        data.put("contents", contentsArr)
        data.put("conceptCategories", conceptCatsArr)
    }

    private fun parseCategories(
        data: JSONObject,
        tr: (String, String) -> String,
        onProgress: (Float, String) -> Unit
    ): List<CategoryEntity> {
        val categoriesJson = data.optJSONArray("categories") ?: return emptyList()
        onProgress(0.12f, tr("پردازش دسته‌بندی‌ها...", "Processing categories..."))
        return buildList(categoriesJson.length()) {
            for (i in 0 until categoriesJson.length()) {
                val co = categoriesJson.getJSONObject(i)
                add(
                    CategoryEntity(
                        id = co.getString("id"),
                        name = co.getString("name"),
                        sortOrder = co.optInt("sortOrder", 0),
                        isDefault = co.optBoolean("isDefault", false)
                    )
                )
            }
        }
    }

    private fun parseConcepts(
        data: JSONObject,
        tr: (String, String) -> String,
        onProgress: (Float, String) -> Unit
    ): List<ConceptEntity> {
        val conceptsJson = data.optJSONArray("concepts") ?: return emptyList()
        onProgress(0.20f, tr("پردازش مفاهیم و کلمات...", "Processing concepts and words..."))
        return buildList(conceptsJson.length()) {
            for (i in 0 until conceptsJson.length()) {
                val co = conceptsJson.getJSONObject(i)
                val cid = co.getString("id")
                val entryTypeStr = co.optString("entryType", "WORD")
                val entryType = runCatching { EntryType.valueOf(entryTypeStr) }.getOrDefault(EntryType.WORD)
                val grammarRoleStr = if (co.has("grammarRole") && !co.isNull("grammarRole")) co.optString("grammarRole", "") else ""
                val grammarRole = GrammarRole.fromString(grammarRoleStr)
                val scope = co.optString("scope", "")
                    .takeIf { it == "global" || it == "personal" }
                    ?: if (cid in PriorityPilot.historicalGlobalIds) "global" else "personal"
                val priorityStage = if (scope == "personal") {
                    null
                } else if (co.has("priorityStage") && !co.isNull("priorityStage")) {
                    co.optInt("priorityStage", 0).takeIf { it in 1..20 }
                } else {
                    null
                }
                add(
                    ConceptEntity(
                        id = cid,
                        entryType = entryType,
                        categoryId = co.optString("categoryId", "").ifEmpty { null },
                        active = co.optBoolean("active", true),
                        createdAt = co.optLong("createdAt", System.currentTimeMillis()),
                        updatedAt = co.optLong("updatedAt", System.currentTimeMillis()),
                        grammarRole = grammarRole,
                        isNegative = co.optBoolean("isNegative", false),
                        scope = scope,
                        priorityStage = priorityStage
                    )
                )
            }
        }
    }

    private fun parseContents(
        data: JSONObject,
        tr: (String, String) -> String,
        onProgress: (Float, String) -> Unit
    ): List<ContentEntity> {
        val contentsJson = data.optJSONArray("contents") ?: return emptyList()
        onProgress(0.30f, tr("پردازش ترجمه‌ها و معانی...", "Processing translations and meanings..."))
        return buildList(contentsJson.length()) {
            for (i in 0 until contentsJson.length()) {
                val cto = contentsJson.getJSONObject(i)
                add(
                    ContentEntity(
                        id = cto.optString("id", UUID.randomUUID().toString()),
                        conceptId = cto.getString("conceptId"),
                        languageCode = cto.optString("languageCode", "es"),
                        text = cto.getString("text"),
                        canonicalKey = cto.optString("canonicalKey", cto.getString("text").lowercase()),
                        note = cto.optString("note", "").ifEmpty { cto.optString("notes", "").ifEmpty { null } },
                        translationIndex = cto.optInt("translationIndex", 0)
                    )
                )
            }
        }
    }

    private fun parsePersianConcepts(data: JSONObject): List<ConceptEntity> {
        val persianConceptsJson = data.optJSONArray("persianConcepts") ?: return emptyList()
        return buildList {
            for (i in 0 until persianConceptsJson.length()) {
                val fo = persianConceptsJson.optJSONObject(i) ?: continue
                val fid = fo.optString("id", "").trim()
                val rawFullText = if (fo.has("fullText") && !fo.isNull("fullText")) fo.optString("fullText", "") else ""
                val cleanedFullText = TextUtilities.cleanText(rawFullText).take(1024)
                if (fid.isBlank() || cleanedFullText.isEmpty()) continue
                val entryTypeStr = fo.optString("entryType", "WORD")
                val entryType = runCatching { EntryType.valueOf(entryTypeStr) }.getOrDefault(EntryType.WORD)
                val grammarRoleStr = if (fo.has("grammarRole") && !fo.isNull("grammarRole")) fo.optString("grammarRole", "") else ""
                val grammarRole = GrammarRole.fromString(grammarRoleStr)
                val scope = fo.optString("scope", "").takeIf { it == "global" || it == "personal" } ?: "personal"
                val priorityStage = if (scope == "personal") {
                    null
                } else if (fo.has("priorityStage") && !fo.isNull("priorityStage")) {
                    fo.optInt("priorityStage", 0).takeIf { it in 1..20 }
                } else {
                    null
                }
                add(
                    ConceptEntity(
                        id = fid,
                        entryType = entryType,
                        categoryId = if (fo.has("categoryId") && !fo.isNull("categoryId")) fo.optString("categoryId", "").ifEmpty { null } else null,
                        active = fo.optBoolean("active", true),
                        createdAt = fo.optLong("createdAt", System.currentTimeMillis()),
                        updatedAt = fo.optLong("updatedAt", System.currentTimeMillis()),
                        grammarRole = grammarRole,
                        isNegative = fo.optBoolean("isNegative", false),
                        scope = scope,
                        priorityStage = priorityStage,
                        languageCode = "fa",
                        fullText = cleanedFullText
                    )
                )
            }
        }
    }

    private fun parseTranslations(data: JSONObject): List<TranslationEntity> {
        val translationsJson = data.optJSONArray("translations") ?: return emptyList()
        return buildList {
            for (i in 0 until translationsJson.length()) {
                val to = translationsJson.optJSONObject(i) ?: continue
                val esId = to.optString("esId", "").trim()
                val faId = to.optString("faId", "").trim()
                if (esId.isBlank() || faId.isBlank()) continue
                val now = System.currentTimeMillis()
                val scope = to.optString("scope", "").takeIf { it == "global" || it == "personal" } ?: "personal"
                val note = if (to.has("note") && !to.isNull("note")) to.optString("note", "").trim().ifEmpty { null } else null
                val example = if (to.has("example") && !to.isNull("example")) to.optString("example", "").trim().ifEmpty { null } else null
                val deletedAt = if (to.has("deletedAt") && !to.isNull("deletedAt")) to.optLong("deletedAt") else null
                add(
                    TranslationEntity(
                        id = to.optString("id", UUID.randomUUID().toString()).ifBlank { UUID.randomUUID().toString() },
                        esId = esId,
                        faId = faId,
                        esOrder = to.optInt("esOrder", 0),
                        faOrder = to.optInt("faOrder", 0),
                        note = note,
                        example = example,
                        source = to.optString("source", if (scope == "global") "SEED" else "USER")
                            .ifBlank { if (scope == "global") "SEED" else "USER" },
                        scope = scope,
                        createdAt = to.optLong("createdAt", now),
                        updatedAt = to.optLong("updatedAt", now),
                        deletedAt = deletedAt
                    )
                )
            }
        }
    }

    private fun parseConceptCategories(
        data: JSONObject,
        incomingConcepts: List<ConceptEntity>
    ): List<ConceptCategoryEntity> {
        val ccJson = data.optJSONArray("conceptCategories")
        val list = mutableListOf<ConceptCategoryEntity>()
        if (ccJson != null) {
            for (i in 0 until ccJson.length()) {
                val cco = ccJson.getJSONObject(i)
                val cid = cco.optString("conceptId", "")
                val catId = cco.optString("categoryId", "")
                if (cid.isNotEmpty() && catId.isNotEmpty()) {
                    list.add(ConceptCategoryEntity(conceptId = cid, categoryId = catId))
                }
            }
        } else {
            for (c in incomingConcepts) {
                val catId = c.categoryId
                if (!catId.isNullOrEmpty()) {
                    list.add(ConceptCategoryEntity(conceptId = c.id, categoryId = catId))
                }
            }
        }
        return list
    }

    private fun parseLearningStates(
        data: JSONObject,
        tr: (String, String) -> String,
        onProgress: (Float, String) -> Unit
    ): List<LearningStateEntity> {
        val lsJson = data.optJSONArray("learningStates") ?: return emptyList()
        onProgress(0.40f, tr("پردازش مراحل یادگیری لایتنر...", "Processing Leitner learning states..."))
        return buildList(lsJson.length()) {
            for (i in 0 until lsJson.length()) {
                val o = lsJson.getJSONObject(i)
                val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }
                    .getOrDefault(CardDirection.NORMAL)
                val stage = runCatching { Stage.valueOf(o.optString("stage", "DAILY")) }
                    .getOrDefault(Stage.DAILY)
                val nextDay = parseIsoDay(o.optString("nextReviewDay", "").ifEmpty { o.optString("nextReviewAt", "") })
                val lastDay = parseIsoDay(o.optString("lastReviewedDay", "").ifEmpty { o.optString("lastReviewedAt", "") })
                val now = System.currentTimeMillis()
                add(
                    LearningStateEntity(
                        id = o.optString("id", UUID.randomUUID().toString()),
                        conceptId = o.getString("conceptId"),
                        direction = dir,
                        stage = stage,
                        nextReviewDay = nextDay,
                        lastReviewedDay = lastDay,
                        createdAt = o.optLong("createdAt", o.optLong("clientCreatedAt", now)),
                        updatedAt = o.optLong("updatedAt", o.optLong("clientUpdatedAt", now)),
                        sm2Repetitions = o.optInt("sm2Repetitions", 0),
                        sm2EasinessFactor = o.optDouble("sm2EasinessFactor", 2.5).let { if (it.isNaN() || it < 1.3) 2.5 else it },
                        sm2IntervalDays = o.optInt("sm2IntervalDays", 0),
                        fsrsStability = o.optDouble("fsrsStability", 0.0).let { if (it.isNaN() || it < 0.0) 0.0 else it },
                        fsrsDifficulty = o.optDouble("fsrsDifficulty", 5.0).let { if (it.isNaN() || it < 1.0 || it > 10.0) 5.0 else it },
                        fsrsReps = o.optInt("fsrsReps", 0),
                        fsrsLapses = o.optInt("fsrsLapses", 0),
                        fsrsState = o.optInt("fsrsState", 0)
                    )
                )
            }
        }
    }

    private fun parseDifficultyStates(
        data: JSONObject,
        tr: (String, String) -> String,
        onProgress: (Float, String) -> Unit
    ): List<DifficultyStateEntity> {
        val dsJson = data.optJSONArray("difficultyStates") ?: return emptyList()
        onProgress(0.50f, tr("پردازش سطوح دشواری کارت‌ها...", "Processing card difficulty states..."))
        return buildList(dsJson.length()) {
            for (i in 0 until dsJson.length()) {
                val o = dsJson.getJSONObject(i)
                val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }
                    .getOrDefault(CardDirection.NORMAL)
                val currentRaw = o.optString("current", "").ifBlank {
                    o.optString("currentDifficulty", "EASY")
                }
                val current = runCatching { VocabularyDifficulty.valueOf(currentRaw) }
                    .getOrDefault(VocabularyDifficulty.EASY)
                add(
                    DifficultyStateEntity(
                        id = o.optString("id", UUID.randomUUID().toString()),
                        conceptId = o.getString("conceptId"),
                        direction = dir,
                        current = current,
                        consecutiveCorrect = o.optInt("consecutiveCorrect", 0),
                        consecutiveWrong = o.optInt("consecutiveWrong", 0),
                        hasReachedVeryHard = o.optBoolean("hasReachedVeryHard", false),
                        updatedAt = o.optLong("updatedAt", o.optLong("clientUpdatedAt", 0L))
                    )
                )
            }
        }
    }

    private fun parseUserCardStates(data: JSONObject): List<UserCardStateEntity> {
        val ucsJson = data.optJSONArray("userCardStates") ?: return emptyList()
        return buildList {
            for (i in 0 until ucsJson.length()) {
                val o = ucsJson.optJSONObject(i) ?: continue
                val cid = o.optString("conceptId", "")
                if (cid.isBlank()) continue
                val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }
                    .getOrDefault(CardDirection.NORMAL)
                val targetLang = o.optString("targetLanguage", if (dir == CardDirection.REVERSE) "es" else "fa")
                    .ifBlank { if (dir == CardDirection.REVERSE) "es" else "fa" }
                val stage = runCatching { Stage.valueOf(o.optString("stage", "DAILY")) }
                    .getOrDefault(Stage.DAILY)
                val difficulty = runCatching { VocabularyDifficulty.valueOf(o.optString("difficulty", "EASY")) }
                    .getOrDefault(VocabularyDifficulty.EASY)
                val now = System.currentTimeMillis()
                val deletedAt = if (o.has("deletedAt") && !o.isNull("deletedAt")) {
                    o.optLong("deletedAt", 0L).takeIf { it > 0L }
                } else {
                    null
                }
                add(
                    UserCardStateEntity(
                        id = o.optString("id", UUID.randomUUID().toString()).ifBlank { UUID.randomUUID().toString() },
                        conceptId = cid,
                        direction = dir,
                        targetLanguage = targetLang,
                        stage = stage,
                        nextReviewDay = parseIsoDay(o.optString("nextReviewDay", "")),
                        lastReviewedDay = parseIsoDay(o.optString("lastReviewedDay", "")),
                        sm2Repetitions = o.optInt("sm2Repetitions", 0),
                        sm2EasinessFactor = o.optDouble("sm2EasinessFactor", 2.5).let { if (it.isNaN() || it < 1.3) 2.5 else it },
                        sm2IntervalDays = o.optInt("sm2IntervalDays", 0),
                        fsrsStability = o.optDouble("fsrsStability", 0.0).let { if (it.isNaN() || it < 0.0) 0.0 else it },
                        fsrsDifficulty = o.optDouble("fsrsDifficulty", 5.0).let { if (it.isNaN() || it < 1.0 || it > 10.0) 5.0 else it },
                        fsrsReps = o.optInt("fsrsReps", 0),
                        fsrsLapses = o.optInt("fsrsLapses", 0),
                        fsrsState = o.optInt("fsrsState", 0),
                        difficulty = difficulty,
                        difficultyConsecutiveCorrect = o.optInt("difficultyConsecutiveCorrect", 0),
                        difficultyConsecutiveWrong = o.optInt("difficultyConsecutiveWrong", 0),
                        hasReachedVeryHard = o.optBoolean("hasReachedVeryHard", false) || difficulty == VocabularyDifficulty.VERY_HARD,
                        totalReviews = o.optInt("totalReviews", 0),
                        totalCorrect = o.optInt("totalCorrect", 0),
                        lapses = o.optInt("lapses", 0),
                        lastAttemptAt = o.optLong("lastAttemptAt", 0L),
                        lastDeviceId = o.optString("lastDeviceId", ""),
                        rev = o.optLong("rev", 1L).coerceAtLeast(1L),
                        clientUpdatedAt = o.optLong("clientUpdatedAt", 0L),
                        createdAt = o.optLong("createdAt", now),
                        updatedAt = o.optLong("updatedAt", now),
                        deletedAt = deletedAt
                    )
                )
            }
        }
    }

    private fun parseReviewHistory(
        data: JSONObject,
        tr: (String, String) -> String,
        onProgress: (Float, String) -> Unit
    ): List<ReviewHistoryEntity> {
        val histJson = data.optJSONArray("reviewHistory") ?: return emptyList()
        onProgress(0.60f, tr("پردازش تاریخچه مرورها و آزمون‌ها...", "Processing review and quiz history..."))
        val dayFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        return buildList(histJson.length()) {
            for (i in 0 until histJson.length()) {
                val o = histJson.getJSONObject(i)
                val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }
                    .getOrDefault(CardDirection.NORMAL)
                val rt = runCatching { ReviewType.valueOf(o.optString("reviewType", "DAILY")) }
                    .getOrDefault(ReviewType.DAILY)
                val m = runCatching { ReviewMode.valueOf(o.optString("mode", "FLASHCARD")) }
                    .getOrDefault(ReviewMode.FLASHCARD)
                val sb = runCatching { Stage.valueOf(o.optString("stageBefore", "DAILY")) }
                    .getOrDefault(Stage.DAILY)
                val qlStr = o.optString("quizLevel", "")
                val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null

                val revAt = o.optLong("reviewedAt", System.currentTimeMillis())
                val revDay = parseIsoDay(o.optString("reviewedDay", "")) ?: dayFmt.format(Date(revAt))
                val optJson = if (o.has("optionsJson") && !o.isNull("optionsJson")) o.optString("optionsJson") else null
                val revAttemptId = o.optString("reviewAttemptId", "").ifEmpty { UUID.randomUUID().toString() }

                add(
                    ReviewHistoryEntity(
                        id = o.optString("id", UUID.randomUUID().toString()),
                        sessionId = o.optString("sessionId", UUID.randomUUID().toString()),
                        reviewAttemptId = revAttemptId,
                        conceptId = o.getString("conceptId"),
                        direction = dir,
                        reviewedAt = revAt,
                        reviewedDay = revDay,
                        isCorrect = o.optBoolean("isCorrect", true),
                        reviewType = rt,
                        mode = m,
                        stageBefore = sb,
                        quizLevel = ql,
                        optionsJson = optJson,
                        selectedIndex = if (o.has("selectedIndex") && !o.isNull("selectedIndex")) o.optInt("selectedIndex") else null,
                        correctIndex = if (o.has("correctIndex") && !o.isNull("correctIndex")) o.optInt("correctIndex") else null,
                        quotaDay = if (o.has("quotaDay") && !o.isNull("quotaDay")) {
                            o.optString("quotaDay", "").takeIf { it.isNotBlank() }
                        } else null,
                        entitlementTier = if (o.has("entitlementTier") && !o.isNull("entitlementTier")) {
                            o.optString("entitlementTier", "").takeIf { it.isNotBlank() }
                        } else null
                    )
                )
            }
        }
    }

    private fun parseReviewSessions(data: JSONObject): List<ReviewSessionEntity> {
        val sessJson = data.optJSONArray("reviewSessions") ?: return emptyList()
        return buildList(sessJson.length()) {
            for (i in 0 until sessJson.length()) {
                val o = sessJson.getJSONObject(i)
                val rt = runCatching { ReviewType.valueOf(o.optString("reviewType", "DAILY")) }
                    .getOrDefault(ReviewType.DAILY)
                val m = runCatching { ReviewMode.valueOf(o.optString("mode", "FLASHCARD")) }
                    .getOrDefault(ReviewMode.FLASHCARD)
                val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }
                    .getOrDefault(CardDirection.NORMAL)
                val st = runCatching { SessionStatus.valueOf(o.optString("status", "COMPLETED")) }
                    .getOrDefault(SessionStatus.COMPLETED)
                val qlStr = o.optString("quizLevel", "")
                val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null
                add(
                    ReviewSessionEntity(
                        id = o.getString("id"),
                        startedAt = o.optLong("startedAt", System.currentTimeMillis()),
                        endedAt = if (o.has("endedAt") && !o.isNull("endedAt")) o.optLong("endedAt") else null,
                        reviewType = rt,
                        mode = m,
                        direction = dir,
                        quizLevel = ql,
                        status = st,
                        currentPosition = o.optInt("currentPosition", 0),
                        totalItems = o.optInt("totalItems", 0)
                    )
                )
            }
        }
    }

    private fun parseReviewSessionItems(data: JSONObject): List<ReviewSessionItemEntity> {
        val itemsJson = data.optJSONArray("reviewSessionItems") ?: return emptyList()
        return buildList(itemsJson.length()) {
            for (i in 0 until itemsJson.length()) {
                val o = itemsJson.getJSONObject(i)
                val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }
                    .getOrDefault(CardDirection.NORMAL)
                val state = runCatching { SessionItemState.valueOf(o.optString("state", "PENDING")) }
                    .getOrDefault(SessionItemState.PENDING)
                add(
                    ReviewSessionItemEntity(
                        id = o.optString("id", UUID.randomUUID().toString()).ifBlank { UUID.randomUUID().toString() },
                        sessionId = o.getString("sessionId"),
                        conceptId = o.getString("conceptId"),
                        direction = dir,
                        position = o.optInt("position", i),
                        state = state
                    )
                )
            }
        }
    }

    private fun parseAchievements(data: JSONObject): List<Pair<String, Pair<Long?, Int>>> {
        val achJson = data.optJSONArray("achievements") ?: return emptyList()
        return buildList(achJson.length()) {
            for (i in 0 until achJson.length()) {
                val o = achJson.optJSONObject(i) ?: continue
                val id = o.optString("id", "").ifBlank { o.optString("achievementId", "") }.trim()
                if (id.isEmpty()) continue
                val unlockedAt = if (o.has("unlockedAt") && !o.isNull("unlockedAt")) o.optLong("unlockedAt") else null
                val progress = o.optInt("progress", 0)
                add(id to Pair(unlockedAt, progress))
            }
        }
    }

    private fun parseSettings(data: JSONObject): List<SettingEntity> {
        val setJson = data.optJSONArray("settings") ?: return emptyList()
        return buildList(setJson.length()) {
            for (i in 0 until setJson.length()) {
                val o = setJson.optJSONObject(i) ?: continue
                val key = o.optString("key", "").trim()
                if (key.isEmpty()) continue
                val rawValue = o.opt("value")
                if (rawValue != null && rawValue !== JSONObject.NULL) {
                    add(SettingEntity(key, rawValue.toString()))
                }
            }
        }
    }

    private fun parseRelations(data: JSONObject): List<ConceptRelationEntity> {
        val relJson = data.optJSONArray("conceptRelations") ?: return emptyList()
        return buildList {
            for (i in 0 until relJson.length()) {
                val o = relJson.optJSONObject(i) ?: continue
                val srcId = o.optString("sourceConceptId", "")
                val tgtId = o.optString("targetConceptId", "")
                val relType = RelationType.fromString(o.optString("relationType", "")) ?: continue
                if (srcId.isBlank() || tgtId.isBlank()) continue
                val now = System.currentTimeMillis()
                add(
                    ConceptRelationEntity(
                        id = o.optString("id", UUID.randomUUID().toString()).ifBlank { UUID.randomUUID().toString() },
                        sourceConceptId = srcId,
                        targetConceptId = tgtId,
                        relationType = relType,
                        isBidirectional = o.optBoolean("isBidirectional", false),
                        confidence = o.optDouble("confidence", 1.0).let { if (it.isNaN()) 1.0 else it.coerceIn(0.0, 1.0) },
                        source = o.optString("source", "USER").ifBlank { "USER" },
                        note = if (o.has("note") && !o.isNull("note")) o.optString("note", "").ifBlank { null } else null,
                        createdAt = o.optLong("createdAt", o.optLong("clientCreatedAt", now)),
                        updatedAt = o.optLong("updatedAt", o.optLong("clientUpdatedAt", now))
                    )
                )
            }
        }
    }

    private fun parseFocusConcepts(data: JSONObject): List<FocusConceptEntity> {
        val focusJson = data.optJSONArray("focusConcepts") ?: return emptyList()
        return buildList {
            for (i in 0 until focusJson.length()) {
                val o = focusJson.optJSONObject(i) ?: continue
                val cid = o.optString("conceptId", "")
                if (cid.isBlank()) continue
                val now = System.currentTimeMillis()
                add(
                    FocusConceptEntity(
                        conceptId = cid,
                        isFocused = o.optBoolean("isFocused", true),
                        priority = o.optInt("priority", 1).coerceIn(1, 3),
                        note = if (o.has("note") && !o.isNull("note")) o.optString("note", "").ifBlank { null } else null,
                        createdAt = o.optLong("createdAt", o.optLong("clientCreatedAt", now)),
                        updatedAt = o.optLong("updatedAt", o.optLong("clientUpdatedAt", now))
                    )
                )
            }
        }
    }

    private fun parseRelatedReviewPrefs(data: JSONObject): Map<String, Boolean> {
        val localPrefs = data.optJSONObject("localPreferences") ?: return emptyMap()
        val relatedObj = localPrefs.optJSONObject("relatedReview") ?: return emptyMap()
        return buildMap {
            val keys = relatedObj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val raw = relatedObj.opt(k)
                if (raw is Boolean) {
                    put(k, raw)
                }
            }
        }
    }
}
