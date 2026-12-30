package com.manidigit.yadin.ui.viewmodel

import android.app.Application
import android.content.Context
import android.content.Intent
import com.manidigit.yadin.BuildConfig
import com.manidigit.yadin.R
import com.manidigit.yadin.data.repository.AppUpdateCheckOutcome
import com.manidigit.yadin.data.repository.AppUpdateState
import com.manidigit.yadin.data.repository.AppVersionParser
import com.manidigit.yadin.data.repository.RemoteAppUpdateRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

internal class SettingsAppUpdateController(
    private val application: Application,
    private val scopeProvider: () -> CoroutineScope,
    private val remoteAppUpdateRepo: RemoteAppUpdateRepository?
) {
    private val _appUpdateState = MutableStateFlow<AppUpdateState>(AppUpdateState.Idle)
    val appUpdateState: StateFlow<AppUpdateState> = _appUpdateState.asStateFlow()

    private val _showAppUpdateSheet = MutableStateFlow(false)
    val showAppUpdateSheet: StateFlow<Boolean> = _showAppUpdateSheet.asStateFlow()

    private var appDownloadJob: Job? = null

    fun checkForAppUpdate(silent: Boolean = false) {
        val repo = remoteAppUpdateRepo ?: return
        val current = _appUpdateState.value
        if (current is AppUpdateState.Downloading || current is AppUpdateState.Verifying) {
            if (!silent) _showAppUpdateSheet.value = true
            return
        }
        if (current is AppUpdateState.Checking) return

        scopeProvider().launch {
            if (!silent) {
                _appUpdateState.value = AppUpdateState.Checking
            }
            val result = repo.checkForUpdateDetailed(BuildConfig.VERSION_CODE, BuildConfig.VERSION_NAME)
            result.fold(
                onSuccess = { outcome ->
                    when (outcome) {
                        AppUpdateCheckOutcome.UpToDate -> {
                            if (!silent) {
                                _appUpdateState.value = AppUpdateState.UpToDate(
                                    currentVersionName = BuildConfig.VERSION_NAME,
                                    currentVersionCode = BuildConfig.VERSION_CODE
                                )
                            }
                        }
                        is AppUpdateCheckOutcome.VersionCodeMismatch -> {
                            if (!silent) {
                                _appUpdateState.value = AppUpdateState.VersionCodeMismatch(
                                    info = outcome.info,
                                    currentVersionName = BuildConfig.VERSION_NAME,
                                    currentVersionCode = BuildConfig.VERSION_CODE
                                )
                                _showAppUpdateSheet.value = true
                            }
                        }
                        is AppUpdateCheckOutcome.Available -> {
                            val info = outcome.info
                            val cachedApk = repo.getCachedApkIfValid(info)
                            val isMandatory = AppVersionParser.isMandatoryUpdate(info, BuildConfig.VERSION_CODE)
                            _appUpdateState.value = if (cachedApk != null) {
                                AppUpdateState.ReadyToInstall(info, cachedApk)
                            } else {
                                AppUpdateState.Available(info, isMandatory)
                            }
                            if (!silent || isMandatory || !repo.hasDismissedVersion(info.versionCode)) {
                                _showAppUpdateSheet.value = true
                            }
                        }
                    }
                },
                onFailure = { error ->
                    if (!silent) {
                        _appUpdateState.value = AppUpdateState.Error(mapAppUpdateError(application, error))
                    }
                }
            )
        }
    }

    fun openAppUpdateSheet() {
        when (val current = _appUpdateState.value) {
            is AppUpdateState.Available,
            is AppUpdateState.Downloading,
            is AppUpdateState.Verifying,
            is AppUpdateState.ReadyToInstall,
            is AppUpdateState.PermissionRequired,
            is AppUpdateState.VersionCodeMismatch -> {
                _showAppUpdateSheet.value = true
            }
            is AppUpdateState.Error -> {
                if (current.info != null) {
                    _showAppUpdateSheet.value = true
                } else {
                    checkForAppUpdate(silent = false)
                }
            }
            else -> checkForAppUpdate(silent = false)
        }
    }

    fun dismissAppUpdateSheet() {
        val current = _appUpdateState.value
        val info = when (current) {
            is AppUpdateState.Available -> current.info
            is AppUpdateState.Downloading -> current.info
            is AppUpdateState.Verifying -> current.info
            is AppUpdateState.ReadyToInstall -> current.info
            is AppUpdateState.PermissionRequired -> current.info
            is AppUpdateState.Error -> current.info
            else -> null
        }
        val isMandatory = info != null && AppVersionParser.isMandatoryUpdate(info, BuildConfig.VERSION_CODE)
        if (isMandatory) return
        if (info != null && current is AppUpdateState.Available) {
            remoteAppUpdateRepo?.markVersionDismissed(info.versionCode)
        }
        _showAppUpdateSheet.value = false
    }

    fun startOrInstallAppUpdate(onLaunchIntent: (Intent) -> Unit) {
        val repo = remoteAppUpdateRepo ?: return
        val current = _appUpdateState.value

        if (current is AppUpdateState.ReadyToInstall && current.apkFile.exists()) {
            if (repo.canInstallApk()) {
                onLaunchIntent(repo.buildInstallApkIntent(current.apkFile))
            } else {
                _appUpdateState.value = AppUpdateState.PermissionRequired(current.info, current.apkFile)
            }
            return
        }

        if (current is AppUpdateState.PermissionRequired) {
            if (current.apkFile.exists() && repo.canInstallApk()) {
                _appUpdateState.value = AppUpdateState.ReadyToInstall(current.info, current.apkFile)
                onLaunchIntent(repo.buildInstallApkIntent(current.apkFile))
            } else if (current.apkFile.exists()) {
                onLaunchIntent(repo.buildUnknownSourcesSettingsIntent())
            } else {
                _appUpdateState.value = AppUpdateState.Available(
                    current.info,
                    AppVersionParser.isMandatoryUpdate(current.info, BuildConfig.VERSION_CODE)
                )
            }
            return
        }

        val targetInfo = when (current) {
            is AppUpdateState.Available -> current.info
            is AppUpdateState.ReadyToInstall -> current.info
            is AppUpdateState.Error -> current.info
            else -> null
        } ?: return

        if (appDownloadJob?.isActive == true) return
        _showAppUpdateSheet.value = true

        appDownloadJob = scopeProvider().launch {
            _appUpdateState.value = AppUpdateState.Downloading(
                info = targetInfo,
                progress = 0f,
                downloadedBytes = 0L,
                totalBytes = targetInfo.sizeBytes
            )
            val result = repo.downloadAndVerifyApk(
                info = targetInfo,
                isCancelled = { !isActive },
                onProgress = { progress, downloaded, total ->
                    _appUpdateState.value = AppUpdateState.Downloading(
                        info = targetInfo,
                        progress = progress,
                        downloadedBytes = downloaded,
                        totalBytes = total
                    )
                },
                onVerifying = {
                    _appUpdateState.value = AppUpdateState.Verifying(targetInfo)
                }
            )
            result.fold(
                onSuccess = { apkFile ->
                    if (repo.canInstallApk()) {
                        _appUpdateState.value = AppUpdateState.ReadyToInstall(targetInfo, apkFile)
                        onLaunchIntent(repo.buildInstallApkIntent(apkFile))
                    } else {
                        _appUpdateState.value = AppUpdateState.PermissionRequired(targetInfo, apkFile)
                    }
                },
                onFailure = { error ->
                    if (error is CancellationException || error is InterruptedException) {
                        _appUpdateState.value = AppUpdateState.Available(
                            targetInfo,
                            AppVersionParser.isMandatoryUpdate(targetInfo, BuildConfig.VERSION_CODE)
                        )
                    } else {
                        _appUpdateState.value = AppUpdateState.Error(
                            message = mapAppUpdateError(application, error),
                            info = targetInfo
                        )
                    }
                }
            )
        }
    }

    fun cancelAppDownload() {
        val current = _appUpdateState.value
        appDownloadJob?.cancel()
        appDownloadJob = null
        if (current is AppUpdateState.Downloading) {
            _appUpdateState.value = AppUpdateState.Available(
                info = current.info,
                isMandatoryEffective = AppVersionParser.isMandatoryUpdate(current.info, BuildConfig.VERSION_CODE)
            )
        }
    }

    fun openUnknownSourcesSettings(onLaunchIntent: (Intent) -> Unit) {
        val repo = remoteAppUpdateRepo ?: return
        onLaunchIntent(repo.buildUnknownSourcesSettingsIntent())
    }

    fun onAppResumed(onLaunchIntent: (Intent) -> Unit) {
        val repo = remoteAppUpdateRepo ?: return
        val current = _appUpdateState.value
        if (current is AppUpdateState.PermissionRequired && current.apkFile.exists() && repo.canInstallApk()) {
            _appUpdateState.value = AppUpdateState.ReadyToInstall(current.info, current.apkFile)
            onLaunchIntent(repo.buildInstallApkIntent(current.apkFile))
        }
    }

    private fun mapAppUpdateError(context: Context, error: Throwable): String {
        return when (error) {
            is UnknownHostException, is SocketTimeoutException, is ConnectException ->
                context.getString(R.string.app_update_err_offline)
            is SecurityException ->
                context.getString(R.string.app_update_err_security)
            else ->
                context.getString(R.string.app_update_err_generic_fmt, error.message ?: "Unknown")
        }
    }
}
