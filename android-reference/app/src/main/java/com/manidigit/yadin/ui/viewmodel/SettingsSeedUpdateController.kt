package com.manidigit.yadin.ui.viewmodel

import android.app.Application
import android.content.Context
import com.manidigit.yadin.R
import com.manidigit.yadin.data.repository.RemoteSeedUpdateRepository
import com.manidigit.yadin.data.repository.SeedImporter
import com.manidigit.yadin.data.repository.SeedUpdateState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.net.SocketTimeoutException
import java.net.UnknownHostException

internal class SettingsSeedUpdateController(
    private val application: Application,
    private val scopeProvider: () -> CoroutineScope,
    private val seedImporter: SeedImporter?,
    private val remoteSeedUpdateRepo: RemoteSeedUpdateRepository?,
    private val onAfterUpdateSuccess: () -> Unit
) {
    private val _installedSeedVersion = MutableStateFlow(SeedImporter.CURRENT_SEED_VERSION)
    val installedSeedVersion: StateFlow<String> = _installedSeedVersion.asStateFlow()

    private val _installedSeedRevision = MutableStateFlow(SeedImporter.CURRENT_BUNDLED_SEED_REVISION)
    val installedSeedRevision: StateFlow<Int> = _installedSeedRevision.asStateFlow()

    private val _seedUpdateState = MutableStateFlow<SeedUpdateState>(SeedUpdateState.Idle)
    val seedUpdateState: StateFlow<SeedUpdateState> = _seedUpdateState.asStateFlow()

    fun refreshInstalledSeedInfo() {
        val importer = seedImporter ?: return
        scopeProvider().launch {
            try {
                val (version, revision) = importer.getInstalledSeedInfo()
                _installedSeedVersion.value = version
                _installedSeedRevision.value = revision
            } catch (_: Exception) {
            }
        }
    }

    fun checkForSeedUpdate() {
        val repo = remoteSeedUpdateRepo ?: return
        val importer = seedImporter ?: return
        val currentState = _seedUpdateState.value
        if (currentState is SeedUpdateState.Checking ||
            currentState is SeedUpdateState.Downloading ||
            currentState is SeedUpdateState.Applying
        ) {
            return
        }
        scopeProvider().launch {
            _seedUpdateState.value = SeedUpdateState.Checking
            try {
                val (localVersion, localRevision) = importer.getInstalledSeedInfo()
                _installedSeedVersion.value = localVersion
                _installedSeedRevision.value = localRevision

                val result = repo.checkForUpdate(localRevision)
                result.fold(
                    onSuccess = { manifest ->
                        if (manifest != null) {
                            _seedUpdateState.value = SeedUpdateState.Available(manifest)
                        } else {
                            _seedUpdateState.value = SeedUpdateState.UpToDate(localVersion, localRevision)
                        }
                    },
                    onFailure = { error ->
                        _seedUpdateState.value = SeedUpdateState.Error(mapSeedUpdateError(application, error))
                    }
                )
            } catch (e: Exception) {
                _seedUpdateState.value = SeedUpdateState.Error(mapSeedUpdateError(application, e))
            }
        }
    }

    fun applyAvailableSeedUpdate(onUpdateCompleted: (() -> Unit)? = null) {
        val repo = remoteSeedUpdateRepo ?: return
        val available = _seedUpdateState.value as? SeedUpdateState.Available ?: return
        val manifest = available.manifest

        scopeProvider().launch {
            _seedUpdateState.value = SeedUpdateState.Downloading(
                progress = 0.02f,
                message = application.getString(R.string.seed_update_downloading)
            )
            try {
                val result = repo.downloadAndApplyUpdate(
                    manifest = manifest,
                    localRevision = _installedSeedRevision.value,
                    onDownloading = { p, msg ->
                        _seedUpdateState.value = SeedUpdateState.Downloading(p, msg)
                    },
                    onApplying = { p, msg ->
                        _seedUpdateState.value = SeedUpdateState.Applying(p, msg)
                    }
                )
                result.fold(
                    onSuccess = { syncedCount ->
                        _installedSeedVersion.value = manifest.seedVersion
                        _installedSeedRevision.value = manifest.seedRevision
                        _seedUpdateState.value = SeedUpdateState.Success(
                            newVersion = manifest.seedVersion,
                            newRevision = manifest.seedRevision,
                            conceptCount = syncedCount
                        )
                        onAfterUpdateSuccess()
                        onUpdateCompleted?.invoke()
                    },
                    onFailure = { error ->
                        _seedUpdateState.value = SeedUpdateState.Error(mapSeedUpdateError(application, error))
                    }
                )
            } catch (e: Exception) {
                _seedUpdateState.value = SeedUpdateState.Error(mapSeedUpdateError(application, e))
            }
        }
    }

    fun dismissSeedUpdateState() {
        val current = _seedUpdateState.value
        if (current !is SeedUpdateState.Downloading && current !is SeedUpdateState.Applying) {
            _seedUpdateState.value = SeedUpdateState.Idle
        }
    }

    private fun mapSeedUpdateError(context: Context, error: Throwable): String {
        return when (error) {
            is UnknownHostException, is SocketTimeoutException ->
                context.getString(R.string.seed_update_err_offline)
            is SecurityException ->
                error.message ?: context.getString(R.string.seed_update_err_checksum)
            else ->
                context.getString(R.string.seed_update_err_network_fmt, error.message ?: "Unknown")
        }
    }
}
