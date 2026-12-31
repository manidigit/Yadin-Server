package com.manidigit.yadin.ui.viewmodel

import android.app.Application
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.remote.CloudApiClient
import com.manidigit.yadin.data.remote.CloudAuthStore
import com.manidigit.yadin.data.repository.BackupRepository
import com.manidigit.yadin.data.repository.RemoteAppUpdateRepository
import com.manidigit.yadin.data.repository.RemoteSeedUpdateRepository
import com.manidigit.yadin.data.repository.ReviewRepository
import com.manidigit.yadin.data.repository.SeedImporter
import com.manidigit.yadin.data.repository.SettingsRepository
import com.manidigit.yadin.data.repository.VocabularyCorrectionRepository
import com.manidigit.yadin.data.repository.VocabularyRepository
import com.manidigit.yadin.data.sync.CloudSyncManager
import com.manidigit.yadin.data.sync.SyncOutboxRecorder
import com.manidigit.yadin.domain.config.BilingualReviewCutoverMode
import com.manidigit.yadin.domain.config.V5CutoverConfig
import com.manidigit.yadin.domain.subscription.SubscriptionCoordinator
import kotlinx.coroutines.CoroutineScope

internal class MainViewModelGraph(
    application: Application,
    viewModelScope: CoroutineScope
) {
    val db: YadinDatabase = YadinDatabase.getInstance(application)
    val cloudAuthStore = CloudAuthStore(application)
    val syncOutboxRecorder = SyncOutboxRecorder(db.syncDao()) {
        cloudAuthStore.currentSession?.user?.id.orEmpty().trim()
    }
    val cloudApiClient = CloudApiClient(cloudAuthStore)

    private val correctionBundleLoader: () -> List<String> = {
        val am = application.assets
        (am.list("corrections") ?: emptyArray()).filter { it.endsWith(".json") }.sorted().map { name ->
            am.open("corrections/$name").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }
    }
    val vocabularyCorrections = VocabularyCorrectionRepository(
        db, db.conceptDao(), db.learningDao(), syncOutboxRecorder, correctionBundleLoader
    )

    val cloudSyncManager = CloudSyncManager(
        database = db,
        authStore = cloudAuthStore,
        apiClient = cloudApiClient,
        vocabularyCorrectionRepository = vocabularyCorrections
    )

    val settingsRepo = SettingsRepository(db.settingsDao(), syncOutboxRecorder)
    val vocabularyRepo = VocabularyRepository(
        database = db,
        conceptDao = db.conceptDao(),
        learningDao = db.learningDao(),
        reviewSessionDao = db.reviewSessionDao(),
        syncOutboxRecorder = syncOutboxRecorder,
        corrections = vocabularyCorrections,
        correctionBundleLoader = correctionBundleLoader,
        cloudApiClient = cloudApiClient
    )
    val reviewRepo = ReviewRepository(
        conceptDao = db.conceptDao(),
        learningDao = db.learningDao(),
        reviewSessionDao = db.reviewSessionDao(),
        achievementDao = db.achievementDao(),
        database = db,
        settingsDao = db.settingsDao(),
        syncOutboxRecorder = syncOutboxRecorder
    )
    val seedImporter = SeedImporter(
        context = application,
        database = db,
        conceptDao = db.conceptDao(),
        learningDao = db.learningDao(),
        achievementDao = db.achievementDao(),
        syncOutboxRecorder = syncOutboxRecorder,
        vocabularyCorrectionRepository = vocabularyCorrections
    )
    val backupRepo = BackupRepository(
        application,
        db,
        db.conceptDao(),
        db.learningDao(),
        db.reviewSessionDao(),
        db.settingsDao(),
        db.achievementDao()
    )

    val remoteSeedUpdateRepo = RemoteSeedUpdateRepository(
        context = application,
        seedImporter = seedImporter,
        backupRepository = backupRepo,
        cloudApiClient = cloudApiClient,
        database = db,
        cloudSyncManager = cloudSyncManager,
        vocabularyCorrectionRepository = vocabularyCorrections
    )

    val remoteAppUpdateRepo = RemoteAppUpdateRepository(
        context = application,
        authStore = cloudAuthStore
    )

    val subscriptionCoordinator = SubscriptionCoordinator(
        context = application,
        scope = viewModelScope,
        cloudAuthStore = cloudAuthStore,
        cloudApiClient = cloudApiClient,
        reviewSessionDao = db.reviewSessionDao()
    )

    val reviewVm = ReviewViewModel(
        reviewRepo = reviewRepo,
        externalScope = viewModelScope,
        application = application,
        subscriptionProvider = { subscriptionCoordinator.currentEvaluation() }
    )
    val libraryVm = LibraryViewModel(vocabularyRepo, viewModelScope, application)
    val statisticsVm = StatisticsViewModel(vocabularyRepo, reviewRepo, viewModelScope)
    val settingsVm = SettingsViewModel(
        application = application,
        settingsRepo = settingsRepo,
        backupRepo = backupRepo,
        externalScope = viewModelScope,
        seedImporter = seedImporter,
        remoteSeedUpdateRepo = remoteSeedUpdateRepo,
        remoteAppUpdateRepo = remoteAppUpdateRepo,
        cloudAuthStore = cloudAuthStore,
        cloudApiClient = cloudApiClient,
        cloudSyncManager = cloudSyncManager,
        subscriptionCoordinator = subscriptionCoordinator
    )

    suspend fun runDatabaseInitialization(
        onSeedStarting: () -> Unit,
        onSeedProgress: (Float, String) -> Unit
    ) {
        if (seedImporter.shouldImportSeed()) {
            onSeedStarting()
            seedImporter.importSeedIfNeeded(onSeedProgress)
        }
        seedImporter.repairBilingualCatalogIfNeeded()
        val cutoverFixedKey = "v5CutoverReadyKeyFixed"
        if (db.settingsDao().getSetting(cutoverFixedKey) != "true") {
            val existingMode = db.settingsDao().getSetting(V5CutoverConfig.KEY_REVIEW_MODE)
            if (existingMode.isNullOrBlank() || existingMode.equals("legacy", ignoreCase = true)) {
                db.settingsDao().setSetting(
                    SettingEntity(
                        V5CutoverConfig.KEY_REVIEW_MODE,
                        BilingualReviewCutoverMode.BILINGUAL.wireValue
                    )
                )
            }
            db.settingsDao().setSetting(SettingEntity(cutoverFixedKey, "true"))
        }
        reviewRepo.abandonOrphanActiveSessions()
        cloudSyncManager.cleanUpOutboxQueue()
        val recoveredFromBackup = seedImporter.recoverMissingHistoryFromLocalBackupsIfNeeded()
        if (recoveredFromBackup > 0) {
            cloudSyncManager.cleanUpOutboxQueue()
        }
        try {
            val copied = vocabularyRepo.applyPendingVocabularyCorrections()
            if (copied > 0) {
                cloudSyncManager.cleanUpOutboxQueue()
            }
        } catch (_: Exception) {}
    }
}
