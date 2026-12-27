package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Router
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.OverviewUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OverviewScreen(
    account: Account,
    state: OverviewUiState,
    draftState: DraftStateSummary,
    onRefresh: () -> Unit,
    onToggleGroup: (Group, Boolean) -> Unit,
    onOpenDevices: (String) -> Unit,
    onAddDevice: () -> Unit = { onOpenDevices("ALL") },
    onOpenRouter: () -> Unit = {},
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val cs = MaterialTheme.colorScheme
    val admin = Rbac.isAdmin(account)

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        if (state.loading && state.data == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(strokeWidth = 2.5.dp, color = cs.primary)
            }
            return@PullToRefreshBox
        }

        val data = state.data
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = s.xl),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            if (!state.error.isNullOrBlank()) {
                item(key = "error") { ErrorBanner(state.error) }
            }

            if (draftState.allowAllMode) {
                item(key = "allow_all_warn") {
                    val text = if (!draftState.allowAllUntil.isNullOrBlank()) {
                        "Allow All Mode is active until ${Formatters.dateTime12h(draftState.allowAllUntil)}."
                    } else {
                        "Allow All Mode is active — all devices can connect."
                    }
                    WarningBanner(text)
                }
            }

            if (data != null) {
                val canAddDevice = admin || data.groups.any { Rbac.canManageGroup(account, it.id) }

                // M3 Expressive Access Control Card
                item(key = "access_control") {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(28.dp),
                        color = cs.surfaceContainer,
                        tonalElevation = 0.dp,
                    ) {
                        Column(
                            modifier = Modifier.padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "ACCESS CONTROL",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    color = cs.onSurfaceVariant,
                                )
                                Text(
                                    text = "${data.stats.totalDevices} total",
                                    style = StitchMonoText.sm,
                                    color = cs.primary,
                                )
                            }

                            // Allowed & Blocked tonal sub-cards
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                AccessStatSubCard(
                                    label = "Allowed",
                                    value = data.stats.allowedDevices.toString(),
                                    icon = Icons.Outlined.CheckCircle,
                                    badgeContainerColor = cs.tertiaryContainer,
                                    badgeContentColor = cs.onTertiaryContainer,
                                    modifier = Modifier.weight(1f),
                                )
                                AccessStatSubCard(
                                    label = "Blocked",
                                    value = data.stats.blockedDevices.toString(),
                                    icon = Icons.Outlined.Block,
                                    badgeContainerColor = cs.errorContainer,
                                    badgeContentColor = cs.error,
                                    modifier = Modifier.weight(1f),
                                )
                            }

                            // Groups & Ungrouped row
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 4.dp),
                                horizontalArrangement = Arrangement.spacedBy(16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Row(
                                    modifier = Modifier.weight(1f),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = "Groups",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = cs.onSurfaceVariant,
                                    )
                                    Text(
                                        text = "${data.stats.activeGroups} / ${data.stats.totalGroups}",
                                        style = StitchMonoText.md,
                                        color = cs.onSurface,
                                    )
                                }
                                if (admin) {
                                    Row(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(CircleShape)
                                            .clickable { onOpenDevices("UNGROUPED") }
                                            .padding(horizontal = 4.dp, vertical = 2.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = "Ungrouped",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant,
                                        )
                                        Text(
                                            text = data.stats.ungroupedCount.toString(),
                                            style = StitchMonoText.md,
                                            color = if (data.stats.ungroupedCount > 0) c.warning else cs.onSurface,
                                        )
                                    }
                                }
                            }

                            // Pill Action Buttons
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                if (canAddDevice) {
                                    Button(
                                        onClick = onAddDevice,
                                        shape = CircleShape,
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = cs.primaryContainer,
                                            contentColor = cs.onPrimaryContainer,
                                        ),
                                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 0.dp),
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(46.dp),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Add,
                                            contentDescription = null,
                                            modifier = Modifier.size(18.dp),
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Text(
                                            text = "Add Device",
                                            style = MaterialTheme.typography.labelLarge,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                                Button(
                                    onClick = { onOpenDevices("ALL") },
                                    shape = CircleShape,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = cs.surfaceContainerHighest,
                                        contentColor = cs.onSurface,
                                    ),
                                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 0.dp),
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(46.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.Tune,
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Spacer(Modifier.width(6.dp))
                                    Text(
                                        text = "Manage",
                                        style = MaterialTheme.typography.labelLarge,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }
                    }
                }

                // M3 Expressive Router Health Card
                item(key = "router_health") {
                    val hb = data.heartbeat
                    val totalDenom = data.stats.totalDevices.coerceAtLeast(1)
                    val isOutOfSync = hb != null && hb.configVersion < draftState.latestPublishedVersion

                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(24.dp),
                        color = cs.surfaceContainer,
                        tonalElevation = 0.dp,
                    ) {
                        Column(
                            modifier = Modifier.padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Top,
                            ) {
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(end = 12.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Text(
                                            text = "Router Health",
                                            style = MaterialTheme.typography.titleLarge,
                                            color = cs.onSurface,
                                        )
                                        Box(
                                            modifier = Modifier
                                                .size(8.dp)
                                                .clip(CircleShape)
                                                .background(
                                                    if (draftState.routerOnline) cs.tertiaryContainer else cs.error
                                                ),
                                        )
                                    }
                                    val sub = if (hb != null) {
                                        val versionPart = hb.openwrtVersion.ifBlank { "unknown" }
                                        val syncSuffix = if (isOutOfSync) {
                                            " · v${hb.configVersion}/v${draftState.latestPublishedVersion}"
                                        } else {
                                            ""
                                        }
                                        "OpenWrt $versionPart · ${Formatters.uptime(hb.uptime)} up$syncSuffix"
                                    } else {
                                        "No heartbeat yet"
                                    }
                                    Text(
                                        text = sub,
                                        style = StitchMonoText.sm,
                                        color = if (isOutOfSync) c.warning else cs.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                if (admin) {
                                    Row(
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .clickable(onClick = onOpenRouter)
                                            .padding(horizontal = 8.dp, vertical = 4.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Text(
                                            text = "Details",
                                            style = MaterialTheme.typography.labelLarge,
                                            color = cs.onSurface,
                                        )
                                        Icon(
                                            imageVector = Icons.AutoMirrored.Outlined.ArrowForward,
                                            contentDescription = "Router details",
                                            tint = cs.onSurface,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                            }

                            if (hb != null) {
                                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                    OverviewProgressBarRow(
                                        label = "CPU Load",
                                        valueText = "${hb.cpuUsage.toInt()}%",
                                        fraction = (hb.cpuUsage.toFloat() / 100f).coerceIn(0f, 1f),
                                    )
                                    OverviewProgressBarRow(
                                        label = "Memory",
                                        valueText = "${hb.memoryUsage.toInt()}%",
                                        fraction = (hb.memoryUsage.toFloat() / 100f).coerceIn(0f, 1f),
                                    )
                                    OverviewProgressBarRow(
                                        label = "Active Leases",
                                        valueText = "${hb.clientCount} / ${data.stats.totalDevices}",
                                        fraction = (hb.clientCount.toFloat() / totalDenom.toFloat()).coerceIn(0f, 1f),
                                    )
                                }
                            }
                        }
                    }
                }

                // Device Groups Card List with per-group StitchSwitch quick toggle PRESERVED
                item(key = "groups_section") {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "DEVICE GROUPS",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = cs.onSurfaceVariant,
                            )
                            Text(
                                text = "View all",
                                style = MaterialTheme.typography.labelLarge,
                                color = cs.primary,
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .clickable { onOpenDevices("ALL") }
                                    .padding(horizontal = 8.dp, vertical = 2.dp),
                            )
                        }

                        if (data.groups.isEmpty()) {
                            EmptyStateCard(
                                title = "No groups available",
                                subtitle = if (admin) "Create a group in the Devices tab." else "Ask an Admin to assign a group.",
                            )
                        } else {
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(24.dp),
                                color = cs.surfaceContainer,
                                tonalElevation = 0.dp,
                            ) {
                                Column {
                                    data.groups.forEachIndexed { idx, group ->
                                        val canToggle = Rbac.canEditGroup(account, group.id)
                                        val sched = Formatters.scheduleSummary(group)
                                        val statusLabel = if (group.enabled) "Active" else "Paused"
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable { onOpenDevices(group.id) }
                                                .padding(horizontal = 16.dp, vertical = 14.dp),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Row(
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .padding(end = 12.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(44.dp)
                                                        .clip(CircleShape)
                                                        .background(
                                                            if (group.enabled) cs.primaryContainer else cs.surfaceContainerHighest
                                                        ),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Icon(
                                                        imageVector = if (group.name.contains("router", ignoreCase = true)) {
                                                            Icons.Outlined.Router
                                                        } else {
                                                            Icons.Outlined.Folder
                                                        },
                                                        contentDescription = null,
                                                        tint = if (group.enabled) cs.onPrimaryContainer else cs.onSurfaceVariant,
                                                        modifier = Modifier.size(20.dp),
                                                    )
                                                }
                                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                    Row(
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    ) {
                                                        Text(
                                                            text = group.name,
                                                            style = MaterialTheme.typography.titleMedium,
                                                            color = cs.onSurface,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                            modifier = Modifier.weight(1f, fill = false),
                                                        )
                                                        Text(
                                                            text = "${group.allowedCount}/${group.deviceCount}",
                                                            style = StitchMonoText.xs,
                                                            color = cs.onSurfaceVariant,
                                                        )
                                                    }
                                                    Text(
                                                        text = sched ?: "${group.deviceCount} devices · $statusLabel",
                                                        style = MaterialTheme.typography.bodySmall,
                                                        color = cs.onSurfaceVariant,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                            }
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                StitchSwitch(
                                                    checked = group.enabled,
                                                    enabled = canToggle,
                                                    onCheckedChange = { onToggleGroup(group, it) },
                                                )
                                                Icon(
                                                    imageVector = Icons.Outlined.ChevronRight,
                                                    contentDescription = null,
                                                    tint = cs.onSurfaceVariant,
                                                    modifier = Modifier.size(18.dp),
                                                )
                                            }
                                        }
                                        if (idx < data.groups.lastIndex) {
                                            HorizontalDivider(
                                                color = cs.outlineVariant.copy(alpha = 0.5f),
                                                thickness = 1.dp,
                                                modifier = Modifier.padding(horizontal = 16.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Recent Activity (ADMIN only, tonal M3 Expressive feed)
                if (admin && data.recentActivity.isNotEmpty()) {
                    item(key = "recent_activity") {
                        val entries = data.recentActivity.take(6)
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(
                                text = "RECENT ACTIVITY",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = cs.onSurfaceVariant,
                                modifier = Modifier.padding(horizontal = 4.dp),
                            )
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(24.dp),
                                color = cs.surfaceContainer,
                                tonalElevation = 0.dp,
                            ) {
                                Column {
                                    entries.forEachIndexed { idx, log ->
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 16.dp, vertical = 14.dp),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Row(
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .padding(end = 12.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(36.dp)
                                                        .clip(RoundedCornerShape(12.dp))
                                                        .background(cs.surfaceContainerHigh),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Icon(
                                                        imageVector = Icons.Outlined.History,
                                                        contentDescription = null,
                                                        tint = cs.primary,
                                                        modifier = Modifier.size(18.dp),
                                                    )
                                                }
                                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                    Text(
                                                        text = log.action,
                                                        style = StitchMonoText.sm,
                                                        color = cs.onSurface,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    Text(
                                                        text = log.actorName ?: log.actorLabel ?: "System",
                                                        style = MaterialTheme.typography.bodySmall,
                                                        color = cs.onSurfaceVariant,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                            }
                                            Surface(
                                                shape = CircleShape,
                                                color = cs.surfaceContainerHigh,
                                            ) {
                                                Text(
                                                    text = Formatters.relativeTime(log.createdAt),
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = cs.onSurfaceVariant,
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                                )
                                            }
                                        }
                                        if (idx < entries.lastIndex) {
                                            HorizontalDivider(
                                                color = cs.outlineVariant.copy(alpha = 0.5f),
                                                thickness = 1.dp,
                                                modifier = Modifier.padding(horizontal = 16.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AccessStatSubCard(
    label: String,
    value: String,
    icon: ImageVector,
    badgeContainerColor: Color,
    badgeContentColor: Color,
    modifier: Modifier = Modifier,
) {
    val cs = MaterialTheme.colorScheme
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(20.dp),
        color = cs.surfaceContainerHigh,
        tonalElevation = 0.dp,
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium,
                    color = cs.onSurfaceVariant,
                )
                Box(
                    modifier = Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .background(badgeContainerColor),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = badgeContentColor,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
            Text(
                text = value,
                style = MaterialTheme.typography.headlineLarge,
                fontWeight = FontWeight.Bold,
                color = cs.onSurface,
            )
        }
    }
}

@Composable
private fun OverviewProgressBarRow(
    label: String,
    valueText: String,
    fraction: Float,
) {
    val cs = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = cs.onSurfaceVariant,
            )
            Text(
                text = valueText,
                style = StitchMonoText.xs,
                color = cs.onSurface,
            )
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .clip(CircleShape)
                .background(cs.surfaceContainerHighest),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction.coerceIn(0f, 1f))
                    .fillMaxHeight()
                    .clip(CircleShape)
                    .background(cs.primary),
            )
        }
    }
}
