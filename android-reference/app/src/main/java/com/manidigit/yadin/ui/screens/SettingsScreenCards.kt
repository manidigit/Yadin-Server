package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.subscription.SubscriptionPlan
import com.manidigit.yadin.domain.subscription.SubscriptionStatus
import com.manidigit.yadin.domain.subscription.SubscriptionUiState
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.components.YadinSelectableChip
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

@Composable
internal fun LanguageDirectionPill(
    title: String,
    subtitle: String,
    isSelected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val colors = LocalYadinColors.current
    YadinSelectableChip(
        text = title,
        subtitle = subtitle,
        isSelected = isSelected,
        accentColor = colors.primary,
        preserveAccentWhenUnselected = true,
        verticalLayout = true,
        minHeight = 46.dp,
        fontSize = 12.sp,
        modifier = modifier,
        onClick = onClick
    )
}

@Composable
fun SubscriptionStatusCard(
    subscriptionState: SubscriptionUiState,
    onRefresh: () -> Unit,
    embedded: Boolean = false
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    val planLabel = when (subscriptionState.evaluation.plan) {
        SubscriptionPlan.FREE -> stringResource(R.string.sub_plan_free)
        SubscriptionPlan.TRIAL -> stringResource(R.string.sub_plan_trial)
        SubscriptionPlan.MONTHLY_1 -> stringResource(R.string.sub_plan_one_month)
        SubscriptionPlan.MONTHLY_3 -> stringResource(R.string.sub_plan_three_months)
        SubscriptionPlan.MONTHLY_6 -> stringResource(R.string.sub_plan_six_months)
        SubscriptionPlan.MONTHLY_12 -> stringResource(R.string.sub_plan_one_year)
        SubscriptionPlan.UNLIMITED -> stringResource(R.string.sub_plan_unlimited)
    }

    val statusLabel = when (subscriptionState.evaluation.status) {
        SubscriptionStatus.ACTIVE -> stringResource(R.string.sub_status_active)
        SubscriptionStatus.EXPIRING_SOON -> stringResource(R.string.sub_status_expiring_soon)
        SubscriptionStatus.EXPIRED -> stringResource(R.string.sub_status_expired)
        SubscriptionStatus.PAUSED -> stringResource(R.string.sub_status_paused)
        SubscriptionStatus.GUEST_LOCAL -> stringResource(R.string.sub_status_guest)
        SubscriptionStatus.INVALID -> stringResource(R.string.sub_status_needs_sync)
        SubscriptionStatus.FREE -> stringResource(R.string.sub_plan_free)
        SubscriptionStatus.UNLIMITED -> stringResource(R.string.sub_status_unlimited)
    }

    val statusColor = when (subscriptionState.evaluation.status) {
        SubscriptionStatus.ACTIVE, SubscriptionStatus.UNLIMITED -> colors.success
        SubscriptionStatus.EXPIRING_SOON -> colors.warning
        SubscriptionStatus.EXPIRED -> colors.error
        SubscriptionStatus.PAUSED -> colors.info
        SubscriptionStatus.GUEST_LOCAL, SubscriptionStatus.FREE -> colors.onSurfaceVariant
        SubscriptionStatus.INVALID -> colors.error
    }

    val daysRemaining = subscriptionState.evaluation.daysRemaining
    val isExpiringSoon = subscriptionState.evaluation.status == SubscriptionStatus.EXPIRING_SOON
    val dailyQuotaLimit = subscriptionState.dailyQuotaLimit
    val remainingQuota = subscriptionState.remainingDailyQuota ?: 0
    val isBasic = !subscriptionState.isFullAccess
    val maxFreeStage = subscriptionState.maxNewPublicStage
    val isOfflineExpired = subscriptionState.isOfflineExpired
    val isOfflineGraceActive = subscriptionState.isOfflineGraceActive
    val offlineGraceDays = subscriptionState.offlineGraceDaysRemaining ?: daysRemaining

    val bodyContent: @Composable () -> Unit = {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(if (embedded) 4.dp else 14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.sub_card_title),
                icon = YadinIcons.brandSparkle,
                iconTint = if (subscriptionState.isFullAccess) colors.accentPurple else colors.primary
            )

            // Plan & Status Badges
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.primary.copy(alpha = 0.14f))
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = planLabel,
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                            color = colors.primary
                        )
                    }

                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(statusColor.copy(alpha = 0.14f))
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = statusLabel,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 12.sp,
                            color = statusColor
                        )
                    }
                }

                if (daysRemaining != null && subscriptionState.isFullAccess) {
                    Text(
                        text = stringResource(R.string.sub_days_remaining_fmt, daysRemaining.toString().formatDigits()),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        color = if (isExpiringSoon) colors.warning else colors.onSurfaceVariant
                    )
                } else if (daysRemaining != null && subscriptionState.evaluation.status == SubscriptionStatus.PAUSED) {
                    Text(
                        text = stringResource(R.string.sub_paused_fmt, daysRemaining.toString().formatDigits()),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        color = colors.info
                    )
                }
            }

            // Daily Quota Progress or Unlimited badge
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(colors.surfaceVariant.copy(alpha = 0.35f))
                    .padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = stringResource(R.string.sub_daily_quota_title),
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = colors.onSurfaceVariant
                    )
                    Text(
                        text = when {
                            !subscriptionState.evaluation.enforcementEnabled ->
                                stringResource(R.string.sub_daily_quota_enforcement_off)
                            subscriptionState.isFullAccess ->
                                stringResource(R.string.sub_daily_quota_unlimited)
                            else ->
                                stringResource(
                                    R.string.sub_daily_quota_remaining_fmt,
                                    remainingQuota.toString().formatDigits(),
                                    dailyQuotaLimit.toString().formatDigits()
                                )
                        },
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (subscriptionState.isFullAccess) colors.accentPurple else if (remainingQuota <= 0) colors.error else colors.primary
                    )
                }

                if (!subscriptionState.isFullAccess) {
                    val progress = (subscriptionState.usedDailyReviews.toFloat() / dailyQuotaLimit.coerceAtLeast(1)).coerceIn(0f, 1f)
                    LinearProgressIndicator(
                        progress = { progress },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(RoundedCornerShape(3.dp)),
                        color = if (remainingQuota <= 0) colors.error else colors.primary,
                        trackColor = colors.onSurfaceVariant.copy(alpha = 0.2f)
                    )
                }
            }

            // Stages Access info
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = stringResource(R.string.sub_stages_access_title),
                    fontSize = 11.sp,
                    color = colors.onSurfaceVariant
                )
                Text(
                    text = if (isBasic) {
                        stringResource(R.string.sub_stages_access_basic_fmt, maxFreeStage.toString().formatDigits())
                    } else {
                        stringResource(R.string.sub_stages_access_full)
                    },
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = colors.onSurface
                )
            }

            // Expiration & Time Zone summary (Web parity)
            val expiryLabel = if (subscriptionState.evaluation.isUnlimited || subscriptionState.evaluation.expiresAt.isNullOrBlank()) {
                stringResource(R.string.sub_no_expiry)
            } else {
                val parsedMs = com.manidigit.yadin.domain.subscription.SubscriptionEntitlement.parseUtcIsoMs(
                    subscriptionState.evaluation.expiresAt
                )
                if (parsedMs != null) {
                    val zone = runCatching { java.time.ZoneId.of(subscriptionState.evaluation.timeZone) }
                        .getOrDefault(java.time.ZoneOffset.UTC)
                    java.time.Instant.ofEpochMilli(parsedMs).atZone(zone).toLocalDate().toString().formatDigits()
                } else {
                    subscriptionState.evaluation.expiresAt.formatDigits()
                }
            }
            Text(
                text = stringResource(
                    R.string.sub_expires_at_tz_fmt,
                    expiryLabel,
                    subscriptionState.evaluation.timeZone
                ),
                fontSize = 10.5.sp,
                color = colors.onSurfaceVariant
            )

            // Offline lease warnings if applicable
            if (isOfflineExpired) {
                Text(
                    text = stringResource(R.string.sub_offline_expired),
                    color = colors.error,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium
                )
            } else if (isOfflineGraceActive && offlineGraceDays != null) {
                Text(
                    text = stringResource(R.string.sub_offline_grace_fmt, offlineGraceDays.toString().formatDigits()),
                    color = colors.warning,
                    fontSize = 11.sp
                )
            }

            // Refresh Button
            OutlinedButton(
                onClick = onRefresh,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("settings_subscription_refresh_btn"),
                shape = RoundedCornerShape(dimensions.cornerMedium)
            ) {
                Icon(
                    imageVector = YadinIcons.refresh,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp)
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = stringResource(R.string.sub_refresh_btn),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }

    if (embedded) {
        Box(modifier = Modifier.fillMaxWidth()) {
            bodyContent()
        }
    } else {
        YadinCard(
            modifier = Modifier.fillMaxWidth(),
            backgroundColor = colors.surface
        ) {
            bodyContent()
        }
    }
}
