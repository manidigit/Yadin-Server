package com.manidigit.yadin.ui.screens

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import com.manidigit.yadin.ui.theme.icons.IconCloudDone
import com.manidigit.yadin.ui.theme.icons.IconCloudOff
import com.manidigit.yadin.ui.theme.icons.IconCloudSync
import com.manidigit.yadin.ui.theme.icons.IconLogin
import com.manidigit.yadin.ui.theme.icons.IconLogout
import com.manidigit.yadin.ui.theme.icons.IconVisibility
import com.manidigit.yadin.ui.theme.icons.IconVisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import com.manidigit.yadin.R
import com.manidigit.yadin.data.remote.CloudAccountSession
import com.manidigit.yadin.data.remote.CloudSyncState
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits
import kotlinx.coroutines.launch
import java.io.IOException
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

/**
 * کارت مدیریت حساب کاربری و همگام‌سازی ابری دوطرفه (آفلاین‌محور) در صفحه تنظیمات.
 */
@Composable
fun CloudSyncSection(
    cloudAccount: CloudAccountSession?,
    cloudSyncState: CloudSyncState,
    pendingSyncCount: Int,
    lastSyncedAt: String?,
    googleClientId: String? = null,
    onLoadGoogleAuthConfig: () -> Unit = {},
    onResolveGoogleClientId: suspend () -> Result<String?> = { Result.success(googleClientId) },
    onLogin: (identifier: String, password: String) -> Unit,
    onLoginWithGoogle: (idToken: String) -> Unit = {},
    onGoogleAuthError: (String) -> Unit = {},
    onSyncNow: () -> Unit,
    onLogout: () -> Unit,
    onDismissSyncState: () -> Unit,
    embedded: Boolean = false
) {
    val colors = LocalYadinColors.current
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()
    var showLoginDialog by remember { mutableStateOf(false) }
    var showLogoutConfirmDialog by remember { mutableStateOf(false) }
    var googleLaunching by remember { mutableStateOf(false) }

    // بستن خودکار دیالوگ ورود بلافاصله پس از احراز هویت موفق
    LaunchedEffect(cloudAccount) {
        if (cloudAccount != null && showLoginDialog) {
            showLoginDialog = false
        }
        if (cloudAccount == null) {
            onLoadGoogleAuthConfig()
        }
    }

    val isBusy = cloudSyncState is CloudSyncState.Authenticating || cloudSyncState is CloudSyncState.Syncing
    val effectiveBusy = isBusy || googleLaunching

    val launchGoogleSignIn: () -> Unit = {
        if (!effectiveBusy) {
            onDismissSyncState()
            val activity = context.findActivity()
            if (activity == null) {
                onGoogleAuthError(context.getString(R.string.cloud_google_err_generic))
            } else {
                coroutineScope.launch {
                    googleLaunching = true
                    try {
                        val resolvedClientId = if (!googleClientId.isNullOrBlank()) {
                            googleClientId
                        } else {
                            val res = onResolveGoogleClientId()
                            res.getOrElse { err ->
                                val msg = when (err) {
                                    is UnknownHostException,
                                    is SocketTimeoutException,
                                    is SocketException,
                                    is IOException -> context.getString(R.string.cloud_sync_err_offline)
                                    else -> context.getString(R.string.cloud_google_err_generic)
                                }
                                onGoogleAuthError(msg)
                                return@launch
                            }
                        }

                        if (resolvedClientId.isNullOrBlank()) {
                            onGoogleAuthError(context.getString(R.string.cloud_google_err_disabled))
                            return@launch
                        }

                        val credentialManager = CredentialManager.create(activity)
                        val googleIdOption = GetSignInWithGoogleOption.Builder(resolvedClientId).build()
                        val request = GetCredentialRequest.Builder()
                            .addCredentialOption(googleIdOption)
                            .build()
                        val result = credentialManager.getCredential(
                            context = activity,
                            request = request
                        )
                        val cred = result.credential
                        if (cred is CustomCredential &&
                            cred.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                        ) {
                            val googleCred = GoogleIdTokenCredential.createFrom(cred.data)
                            onLoginWithGoogle(googleCred.idToken)
                        } else {
                            onGoogleAuthError(context.getString(R.string.cloud_google_err_generic))
                        }
                    } catch (_: GetCredentialCancellationException) {
                        // کاربر خودش پنجره انتخاب جیمیل را بست
                    } catch (_: NoCredentialException) {
                        onGoogleAuthError(context.getString(R.string.cloud_google_err_no_account))
                    } catch (_: GetCredentialException) {
                        onGoogleAuthError(context.getString(R.string.cloud_google_err_generic))
                    } catch (_: GoogleIdTokenParsingException) {
                        onGoogleAuthError(context.getString(R.string.cloud_google_err_generic))
                    } finally {
                        googleLaunching = false
                    }
                }
            }
        }
    }

    val bodyContent: @Composable () -> Unit = {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(if (embedded) 4.dp else 14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_cloud_title),
                subtitle = stringResource(R.string.settings_cloud_subtitle),
                icon = if (cloudAccount != null) IconCloudDone else IconCloudSync,
                iconTint = if (cloudAccount != null) colors.success else colors.primary
            )

            if (cloudAccount == null) {
                // حالت مهمان / آفلاین (ورود اختیاری)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.surfaceVariant)
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = IconCloudOff,
                        contentDescription = null,
                        tint = colors.onSurfaceVariant,
                        modifier = Modifier.size(20.dp)
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.settings_cloud_guest_title),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Bold,
                            color = colors.onSurface
                        )
                        Text(
                            text = if (pendingSyncCount > 0) {
                                stringResource(
                                    R.string.settings_cloud_guest_pending_fmt,
                                    pendingSyncCount.formatDigits()
                                )
                            } else {
                                stringResource(R.string.settings_cloud_guest_desc)
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurfaceVariant
                        )
                    }
                }

                Text(
                    text = stringResource(R.string.settings_cloud_google_signup_hint),
                    style = MaterialTheme.typography.labelSmall,
                    color = colors.primary,
                    fontWeight = FontWeight.SemiBold
                )

                Button(
                    onClick = launchGoogleSignIn,
                    enabled = !effectiveBusy,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .testTag("settings_cloud_google_login_btn"),
                    colors = ButtonDefaults.buttonColors(containerColor = colors.primary)
                ) {
                    if (googleLaunching || cloudSyncState is CloudSyncState.Authenticating) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = colors.onPrimary
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Default.AccountCircle,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = stringResource(R.string.settings_cloud_google_login_btn),
                        fontWeight = FontWeight.Bold
                    )
                }

                OutlinedButton(
                    onClick = {
                        onDismissSyncState()
                        showLoginDialog = true
                    },
                    enabled = !effectiveBusy,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .testTag("settings_cloud_login_btn")
                ) {
                    Icon(
                        imageVector = IconLogin,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = stringResource(R.string.settings_cloud_login_btn),
                        fontWeight = FontWeight.Bold
                    )
                }
            } else {
                // حالت متصل به حساب کاربری یادین
                val user = cloudAccount.user
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(colors.surfaceVariant)
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(colors.primary.copy(alpha = 0.16f)),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Default.AccountCircle,
                            contentDescription = null,
                            tint = colors.primary,
                            modifier = Modifier.size(26.dp)
                        )
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = user.displayName.ifBlank { user.username },
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Bold,
                            color = colors.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        val handleText = buildString {
                            append("@")
                            append(user.username)
                            if (!user.email.isNullOrBlank()) {
                                append(" • ")
                                append(user.email)
                            }
                        }
                        Text(
                            text = handleText,
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                // نشان وضعیت صف همگام‌سازی و زمان آخرین سینک
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    val queueText = if (pendingSyncCount > 0) {
                        stringResource(
                            R.string.settings_cloud_pending_count_fmt,
                            pendingSyncCount.formatDigits()
                        )
                    } else {
                        stringResource(R.string.settings_cloud_all_synced)
                    }
                    Text(
                        text = queueText,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = if (pendingSyncCount > 0) colors.warning else colors.success,
                        modifier = Modifier.testTag("settings_cloud_queue_status")
                    )

                    if (!lastSyncedAt.isNullOrBlank()) {
                        Text(
                            text = stringResource(
                                R.string.settings_cloud_last_sync_fmt,
                                formatSyncTimestamp(lastSyncedAt).formatDigits()
                            ),
                            style = MaterialTheme.typography.labelSmall,
                            color = colors.onSurfaceVariant,
                            fontSize = 10.sp
                        )
                    }
                }

                // دکمه‌های همگام‌سازی و خروج
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = onSyncNow,
                        enabled = !isBusy,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .testTag("settings_cloud_sync_now_btn"),
                        colors = ButtonDefaults.buttonColors(containerColor = colors.primary)
                    ) {
                        if (isBusy) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = colors.onPrimary
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = stringResource(R.string.settings_cloud_syncing),
                                fontWeight = FontWeight.Bold
                            )
                        } else {
                            Icon(
                                imageVector = YadinIcons.refresh,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = stringResource(R.string.settings_cloud_sync_now_btn),
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }

                    OutlinedButton(
                        onClick = { showLogoutConfirmDialog = true },
                        enabled = !isBusy,
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .testTag("settings_cloud_logout_btn"),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = colors.error)
                    ) {
                        Icon(
                            imageVector = IconLogout,
                            contentDescription = stringResource(R.string.settings_cloud_logout_btn),
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = stringResource(R.string.settings_cloud_logout_btn),
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            // بنر نتیجه عملیات همگام‌سازی
            when (cloudSyncState) {
                is CloudSyncState.Success -> {
                    val hasRemaining = cloudSyncState.remainingPendingCount > 0
                    val bannerColor = if (hasRemaining) colors.warning else colors.success
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(bannerColor.copy(alpha = 0.14f))
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = if (hasRemaining) YadinIcons.refresh else YadinIcons.statusSuccess,
                            contentDescription = null,
                            tint = bannerColor,
                            modifier = Modifier.size(18.dp)
                        )
                        val fullMsg = if (hasRemaining) {
                            stringResource(
                                R.string.settings_cloud_sync_partial_fmt,
                                cloudSyncState.pushedCount.formatDigits(),
                                cloudSyncState.pulledCount.formatDigits(),
                                cloudSyncState.remainingPendingCount.formatDigits()
                            )
                        } else {
                            stringResource(
                                R.string.settings_cloud_sync_success_fmt,
                                cloudSyncState.pushedCount.formatDigits(),
                                cloudSyncState.pulledCount.formatDigits()
                            )
                        }
                        Text(
                            text = fullMsg,
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurface
                        )
                    }
                }

                is CloudSyncState.Error -> {
                    if (!showLoginDialog) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(colors.error.copy(alpha = 0.12f))
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                imageVector = YadinIcons.statusError,
                                contentDescription = null,
                                tint = colors.error,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = cloudSyncState.message,
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.onSurface
                            )
                        }
                    }
                }

                else -> Unit
            }
        }
    }

    if (embedded) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .testTag("settings_cloud_account_card")
        ) {
            bodyContent()
        }
    } else {
        YadinCard(
            modifier = Modifier
                .fillMaxWidth()
                .testTag("settings_cloud_account_card"),
            backgroundColor = colors.surface
        ) {
            bodyContent()
        }
    }

    if (showLoginDialog) {
        CloudLoginDialog(
            isLoading = effectiveBusy,
            errorMessage = (cloudSyncState as? CloudSyncState.Error)?.message,
            onGoogleLogin = launchGoogleSignIn,
            onDismiss = {
                if (!effectiveBusy) {
                    showLoginDialog = false
                    onDismissSyncState()
                }
            },
            onSubmit = { identifier, password ->
                onLogin(identifier, password)
            }
        )
    }

    if (showLogoutConfirmDialog) {
        AlertDialog(
            onDismissRequest = { showLogoutConfirmDialog = false },
            containerColor = colors.surface,
            title = {
                Text(
                    text = stringResource(R.string.settings_cloud_logout_confirm_title),
                    fontWeight = FontWeight.Bold,
                    color = colors.onSurface
                )
            },
            text = {
                Text(
                    text = stringResource(R.string.settings_cloud_logout_confirm_msg),
                    color = colors.onSurfaceVariant
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        showLogoutConfirmDialog = false
                        onLogout()
                    },
                    modifier = Modifier.testTag("settings_cloud_logout_confirm_btn"),
                    colors = ButtonDefaults.buttonColors(containerColor = colors.error)
                ) {
                    Text(
                        text = stringResource(R.string.settings_cloud_logout_btn),
                        fontWeight = FontWeight.Bold
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { showLogoutConfirmDialog = false }) {
                    Text(
                        text = stringResource(R.string.action_cancel),
                        color = colors.onSurfaceVariant
                    )
                }
            }
        )
    }
}

@Composable
private fun CloudLoginDialog(
    isLoading: Boolean,
    errorMessage: String?,
    onGoogleLogin: () -> Unit,
    onDismiss: () -> Unit,
    onSubmit: (identifier: String, password: String) -> Unit
) {
    val colors = LocalYadinColors.current
    var identifier by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }

    val canSubmit = !isLoading && identifier.isNotBlank() && password.isNotEmpty()

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = colors.surface,
        title = {
            Text(
                text = stringResource(R.string.settings_cloud_login_dialog_title),
                fontWeight = FontWeight.Bold,
                color = colors.onSurface
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = stringResource(R.string.settings_cloud_login_dialog_desc),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.onSurfaceVariant
                )

                Button(
                    onClick = onGoogleLogin,
                    enabled = !isLoading,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .testTag("cloud_login_google_btn"),
                    colors = ButtonDefaults.buttonColors(containerColor = colors.primary)
                ) {
                    Icon(
                        imageVector = Icons.Default.AccountCircle,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = stringResource(R.string.settings_cloud_google_login_btn),
                        fontWeight = FontWeight.Bold
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    HorizontalDivider(modifier = Modifier.weight(1f), color = colors.outline.copy(alpha = 0.4f))
                    Text(
                        text = stringResource(R.string.settings_cloud_or_divider),
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.onSurfaceVariant
                    )
                    HorizontalDivider(modifier = Modifier.weight(1f), color = colors.outline.copy(alpha = 0.4f))
                }

                OutlinedTextField(
                    value = identifier,
                    onValueChange = { identifier = it },
                    label = { Text(stringResource(R.string.settings_cloud_identifier_label)) },
                    singleLine = true,
                    enabled = !isLoading,
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Email,
                        imeAction = ImeAction.Next
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("cloud_login_identifier_input")
                )

                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text(stringResource(R.string.settings_cloud_password_label)) },
                    singleLine = true,
                    enabled = !isLoading,
                    visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Password,
                        imeAction = ImeAction.Done
                    ),
                    keyboardActions = KeyboardActions(
                        onDone = {
                            if (canSubmit) onSubmit(identifier.trim(), password)
                        }
                    ),
                    trailingIcon = {
                        IconButton(onClick = { passwordVisible = !passwordVisible }) {
                            Icon(
                                imageVector = if (passwordVisible) IconVisibilityOff else IconVisibility,
                                contentDescription = stringResource(R.string.settings_cloud_toggle_password)
                            )
                        }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("cloud_login_password_input")
                )

                if (!errorMessage.isNullOrBlank()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.error.copy(alpha = 0.12f))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = YadinIcons.statusError,
                            contentDescription = null,
                            tint = colors.error,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = errorMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurface
                        )
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { onSubmit(identifier.trim(), password) },
                enabled = canSubmit,
                modifier = Modifier
                    .heightIn(min = 44.dp)
                    .testTag("cloud_login_submit_btn"),
                colors = ButtonDefaults.buttonColors(containerColor = colors.primary)
            ) {
                if (isLoading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(16.dp),
                        strokeWidth = 2.dp,
                        color = colors.onPrimary
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = stringResource(R.string.settings_cloud_logging_in),
                        fontWeight = FontWeight.Bold
                    )
                } else {
                    Text(
                        text = stringResource(R.string.settings_cloud_login_submit_btn),
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                enabled = !isLoading
            ) {
                Text(
                    text = stringResource(R.string.action_cancel),
                    color = colors.onSurfaceVariant
                )
            }
        }
    )
}

private fun formatSyncTimestamp(isoOrDate: String): String {
    val trimmed = isoOrDate.trim()
    // تبدیل 2026-11-29T18:30:12Z به فرمت خواناتر 2026-11-29 18:30
    return if (trimmed.length >= 16 && trimmed.contains('T')) {
        trimmed.substring(0, 16).replace('T', ' ')
    } else {
        trimmed.take(19)
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
