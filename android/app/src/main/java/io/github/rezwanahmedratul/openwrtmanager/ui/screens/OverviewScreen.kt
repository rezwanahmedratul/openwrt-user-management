package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.Router
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.OverviewUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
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
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val admin = Rbac.isAdmin(account)

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        if (state.loading && state.data == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(strokeWidth = 2.dp, color = c.primary)
            }
            return@PullToRefreshBox
        }

        val data = state.data
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = s.lg, vertical = s.xl),
            verticalArrangement = Arrangement.spacedBy(s.xl),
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
                // KPI Stat Cards (2x2 Grid)
                item(key = "stats") {
                    Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(s.md),
                        ) {
                            KpiCard(
                                label = "Allowed",
                                value = data.stats.allowedDevices.toString(),
                                modifier = Modifier.weight(1f),
                            )
                            KpiCard(
                                label = "Blocked",
                                value = data.stats.blockedDevices.toString(),
                                modifier = Modifier.weight(1f),
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(s.md),
                        ) {
                            KpiCard(
                                label = "Groups",
                                value = "${data.stats.activeGroups} / ${data.stats.totalGroups}",
                                modifier = Modifier.weight(1f),
                            )
                            if (admin) {
                                StitchCard(
                                    modifier = Modifier.weight(1f),
                                    onClick = { onOpenDevices("UNGROUPED") },
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = "Ungrouped",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = c.onSurfaceSecondary,
                                        )
                                        Icon(
                                            imageVector = Icons.AutoMirrored.Outlined.ArrowForward,
                                            contentDescription = "View ungrouped devices",
                                            tint = c.onSurfaceMuted,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                    Spacer(Modifier.height(s.xs))
                                    Text(
                                        text = data.stats.ungroupedCount.toString(),
                                        style = MaterialTheme.typography.headlineLarge,
                                        color = if (data.stats.ungroupedCount > 0) c.warning else c.onSurface,
                                    )
                                }
                            } else {
                                Spacer(Modifier.weight(1f))
                            }
                        }
                    }
                }

                // Router Telemetry Card (circular rings matching Stitch Overview)
                item(key = "router_telemetry") {
                    val hb = data.heartbeat
                    val totalDevices = (data.stats.allowedDevices + data.stats.blockedDevices).coerceAtLeast(1)
                    val activeFraction = (data.stats.allowedDevices.toFloat() / totalDevices.toFloat()).coerceIn(0f, 1f)

                    StitchCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(s.sm),
                                modifier = Modifier.weight(1f),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Router,
                                    contentDescription = null,
                                    tint = c.onSurface,
                                    modifier = Modifier.size(20.dp),
                                )
                                Column {
                                    Text(
                                        text = "Router",
                                        style = MaterialTheme.typography.titleMedium,
                                        color = c.onSurface,
                                    )
                                    val sub = if (hb != null) {
                                        val syncSuffix = if (hb.configVersion < draftState.latestPublishedVersion) {
                                            " · v${hb.configVersion}/v${draftState.latestPublishedVersion}"
                                        } else {
                                            ""
                                        }
                                        "Uptime ${Formatters.uptime(hb.uptime)}$syncSuffix"
                                    } else {
                                        "No heartbeat yet"
                                    }
                                    Text(
                                        text = sub,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (hb != null && hb.configVersion < draftState.latestPublishedVersion) {
                                            c.warning
                                        } else {
                                            c.onSurfaceMuted
                                        },
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            Text(
                                text = if (draftState.routerOnline) "Connected" else "Offline",
                                style = MaterialTheme.typography.labelMedium,
                                color = if (draftState.routerOnline) c.onSurfaceSecondary else c.danger,
                            )
                        }

                        if (hb != null) {
                            Spacer(Modifier.height(s.lg))
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = s.xs),
                                horizontalArrangement = Arrangement.spacedBy(s.sm),
                            ) {
                                CircularMetricRing(
                                    progress = (hb.cpuUsage.toFloat() / 100f).coerceIn(0f, 1f),
                                    centerText = "${hb.cpuUsage.toInt()}%",
                                    label = "CPU",
                                    isMonoSm = false,
                                    modifier = Modifier.weight(1f),
                                )
                                CircularMetricRing(
                                    progress = (hb.memoryUsage.toFloat() / 100f).coerceIn(0f, 1f),
                                    centerText = "${hb.memoryUsage.toInt()}%",
                                    label = "RAM",
                                    isMonoSm = false,
                                    modifier = Modifier.weight(1f),
                                )
                                CircularMetricRing(
                                    progress = activeFraction,
                                    centerText = "${data.stats.allowedDevices}/${data.stats.allowedDevices + data.stats.blockedDevices}",
                                    label = "Devices",
                                    isMonoSm = true,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }

                // Groups Quick Controls
                item(key = "groups_section") {
                    Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                        Text(
                            text = "Groups",
                            style = MaterialTheme.typography.titleLarge,
                            color = c.onSurface,
                        )

                        if (data.groups.isEmpty()) {
                            EmptyStateCard(
                                title = "No groups available",
                                subtitle = if (admin) "Create a group in the Devices tab." else "Ask an Admin to assign a group.",
                            )
                        } else {
                            Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                                data.groups.forEach { group ->
                                    val canToggle = Rbac.canEditGroup(account, group.id)
                                    val sched = Formatters.scheduleSummary(group)
                                    StitchCard(onClick = { onOpenDevices(group.id) }) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Column(
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .padding(end = s.md),
                                                verticalArrangement = Arrangement.spacedBy(s.xs),
                                            ) {
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(s.sm),
                                                ) {
                                                    Text(
                                                        text = group.name,
                                                        style = MaterialTheme.typography.titleMedium,
                                                        color = c.onSurface,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    Text(
                                                        text = "${group.allowedCount}/${group.deviceCount}",
                                                        style = StitchMonoText.xs,
                                                        color = c.onSurfaceMuted,
                                                    )
                                                }
                                                Text(
                                                    text = sched ?: "No schedule restrictions",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = c.onSurfaceSecondary,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                            }
                                            StitchSwitch(
                                                checked = group.enabled,
                                                enabled = canToggle,
                                                onCheckedChange = { onToggleGroup(group, it) },
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Recent Activity (ADMIN only, divided card matching Stitch Overview)
                if (admin && data.recentActivity.isNotEmpty()) {
                    item(key = "recent_activity") {
                        val entries = data.recentActivity.take(6)
                        Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                            Text(
                                text = "Recent Activity",
                                style = MaterialTheme.typography.titleLarge,
                                color = c.onSurface,
                            )
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(r.lg))
                                    .background(c.surface)
                                    .border(1.dp, c.outline, RoundedCornerShape(r.lg)),
                            ) {
                                entries.forEachIndexed { idx, log ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(s.lg),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(
                                            modifier = Modifier
                                                .weight(1f)
                                                .padding(end = s.md),
                                            verticalArrangement = Arrangement.spacedBy(s.xs),
                                        ) {
                                            Text(
                                                text = log.action,
                                                style = MaterialTheme.typography.bodyMedium,
                                                color = c.onSurface,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            Text(
                                                text = log.actorName ?: log.actorLabel ?: "System",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = c.onSurfaceMuted,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        Text(
                                            text = Formatters.relativeTime(log.createdAt),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = c.onSurfaceMuted,
                                        )
                                    }
                                    if (idx < entries.lastIndex) {
                                        HorizontalDivider(color = c.outline, thickness = 1.dp)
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
private fun KpiCard(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    StitchCard(modifier = modifier) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = c.onSurfaceSecondary,
        )
        Spacer(Modifier.height(s.xs))
        Text(
            text = value,
            style = MaterialTheme.typography.headlineLarge,
            color = c.onSurface,
        )
    }
}

@Composable
private fun CircularMetricRing(
    progress: Float,
    centerText: String,
    label: String,
    isMonoSm: Boolean,
    modifier: Modifier = Modifier,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val trackColor = c.outline
    val progressColor = c.primary

    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(s.sm),
    ) {
        Box(
            modifier = Modifier.size(68.dp),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val strokeWidth = 5.dp.toPx()
                drawArc(
                    color = trackColor,
                    startAngle = 0f,
                    sweepAngle = 360f,
                    useCenter = false,
                    style = Stroke(width = strokeWidth, cap = StrokeCap.Round),
                )
                drawArc(
                    color = progressColor,
                    startAngle = -90f,
                    sweepAngle = 360f * progress,
                    useCenter = false,
                    style = Stroke(width = strokeWidth, cap = StrokeCap.Round),
                )
            }
            Text(
                text = centerText,
                style = if (isMonoSm) StitchMonoText.sm else StitchMonoText.md,
                color = c.onSurface,
            )
        }
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = c.onSurfaceSecondary,
        )
    }
}
