package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.Formatters
import io.github.rezwanahmedratul.openwrtmanager.domain.SyncStatus
import io.github.rezwanahmedratul.openwrtmanager.ui.RouterUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.EmptyStateCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchCard
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RouterScreen(
    serverUrl: String,
    state: RouterUiState,
    onRefresh: () -> Unit,
    onSimulateSync: () -> Unit,
    onNotify: (String) -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val clipboard = LocalClipboardManager.current

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = s.lg, vertical = s.xl),
            verticalArrangement = Arrangement.spacedBy(s.xl),
        ) {
            if (!state.error.isNullOrBlank()) {
                item(key = "error") { ErrorBanner(state.error) }
            }

            val data = state.data
            if (state.loading && data == null) {
                item(key = "loading") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(s.xl),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(strokeWidth = 2.dp, color = c.primary)
                    }
                }
                return@LazyColumn
            }

            if (data != null) {
                // Router Telemetry Card (Stitch Router Telemetry with horizontal bars & pill CTA)
                item(key = "telemetry") {
                    val hb = data.heartbeat
                    val online = hb != null
                    StitchCard {
                        Column(verticalArrangement = Arrangement.spacedBy(s.lg)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Top,
                            ) {
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(end = s.md),
                                    verticalArrangement = Arrangement.spacedBy(s.xs),
                                ) {
                                    Text(
                                        text = if (online) "Connected" else "No Heartbeat",
                                        style = MaterialTheme.typography.titleLarge,
                                        color = c.onSurface,
                                    )
                                    Text(
                                        text = if (hb != null) {
                                            "OpenWrt ${hb.openwrtVersion.ifBlank { "unknown" }} · v${hb.configVersion}/v${data.latestPublished?.version ?: 0}"
                                        } else {
                                            "Awaiting router heartbeat"
                                        },
                                        style = StitchMonoText.xs,
                                        color = c.onSurfaceMuted,
                                    )
                                }
                                Button(
                                    onClick = onSimulateSync,
                                    enabled = !state.simulating,
                                    shape = CircleShape,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = c.primary,
                                        contentColor = c.onPrimary,
                                    ),
                                    contentPadding = PaddingValues(horizontal = s.lg, vertical = 0.dp),
                                    modifier = Modifier.height(36.dp),
                                ) {
                                    Text(
                                        text = if (state.simulating) "Syncing…" else "Simulate Sync",
                                        style = MaterialTheme.typography.labelMedium,
                                    )
                                }
                            }

                            if (hb != null) {
                                HorizontalDivider(color = c.outline, thickness = 1.dp)

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(s.md),
                                ) {
                                    Column(
                                        modifier = Modifier.weight(1f),
                                        verticalArrangement = Arrangement.spacedBy(s.xs),
                                    ) {
                                        Text(
                                            text = "Uptime",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = c.onSurfaceMuted,
                                        )
                                        Text(
                                            text = Formatters.uptime(hb.uptime),
                                            style = MaterialTheme.typography.titleMedium,
                                            color = c.onSurface,
                                        )
                                    }
                                    Column(
                                        modifier = Modifier.weight(1f),
                                        verticalArrangement = Arrangement.spacedBy(s.xs),
                                    ) {
                                        Text(
                                            text = "Leases",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = c.onSurfaceMuted,
                                        )
                                        Text(
                                            text = hb.clientCount.toString(),
                                            style = MaterialTheme.typography.titleMedium,
                                            color = c.onSurface,
                                        )
                                    }
                                }

                                HorizontalDivider(color = c.outline, thickness = 1.dp)

                                Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                                    ResourceBarRow(
                                        label = "CPU",
                                        valueLabel = "${"%.0f".format(hb.cpuUsage)}%",
                                        fraction = (hb.cpuUsage.toFloat() / 100f).coerceIn(0f, 1f),
                                    )
                                    ResourceBarRow(
                                        label = "RAM",
                                        valueLabel = "${"%.0f".format(hb.memoryUsage)}%",
                                        fraction = (hb.memoryUsage.toFloat() / 100f).coerceIn(0f, 1f),
                                    )
                                    ResourceBarRow(
                                        label = "Disk Free",
                                        valueLabel = Formatters.kilobytes(hb.diskFree),
                                        fraction = 0.68f,
                                    )
                                }

                                if (!hb.lastError.isNullOrBlank()) {
                                    ErrorBanner("Last error: ${hb.lastError}")
                                }
                            }
                        }
                    }
                }

                // Setup Script Card (real /root/sync-config.sh snippet)
                item(key = "setup_script") {
                    val snippet = """
                        chmod +x /root/sync-config.sh
                        chmod 600 /root/openwrt-sync-env.sh

                        # /etc/crontabs/root
                        */5 * * * * . /root/openwrt-sync-env.sh && /root/sync-config.sh >> /tmp/sync-config.log 2>&1

                        # Test heartbeat ($serverUrl)
                        . /root/openwrt-sync-env.sh && /root/sync-config.sh heartbeat
                    """.trimIndent()
                    Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                        Text(
                            text = "Setup Script",
                            style = MaterialTheme.typography.titleLarge,
                            color = c.onSurface,
                        )
                        StitchCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = serverUrl,
                                    style = StitchMonoText.xs,
                                    color = c.onSurfaceMuted,
                                    modifier = Modifier.weight(1f),
                                )
                                Box(
                                    modifier = Modifier
                                        .size(32.dp)
                                        .clip(RoundedCornerShape(r.sm))
                                        .background(c.surfaceElevated)
                                        .border(1.dp, c.outline, RoundedCornerShape(r.sm))
                                        .clickable {
                                            clipboard.setText(AnnotatedString(snippet))
                                            onNotify("Copied setup script")
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.ContentCopy,
                                        contentDescription = "Copy setup script",
                                        tint = c.onSurfaceSecondary,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            }
                            Spacer(Modifier.height(s.md))
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(r.md))
                                    .background(c.canvas)
                                    .border(1.dp, c.outline, RoundedCornerShape(r.md))
                                    .horizontalScroll(rememberScrollState())
                                    .padding(s.md),
                            ) {
                                Text(
                                    text = snippet,
                                    style = StitchMonoText.xs,
                                    color = c.onSurfaceSecondary,
                                    softWrap = false,
                                )
                            }
                        }
                    }
                }

                // Sync Logs (divided card)
                item(key = "sync_logs") {
                    Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                        Text(
                            text = "Sync Logs (${data.syncTotal})",
                            style = MaterialTheme.typography.titleLarge,
                            color = c.onSurface,
                        )
                        if (data.syncLogs.isEmpty()) {
                            EmptyStateCard(
                                title = "No sync logs yet",
                                subtitle = "Run sync-config.sh on your router or tap Simulate Sync.",
                            )
                        } else {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(r.lg))
                                    .background(c.surface)
                                    .border(1.dp, c.outline, RoundedCornerShape(r.lg)),
                            ) {
                                data.syncLogs.forEachIndexed { idx, log ->
                                    val statusLabel = when (log.status) {
                                        SyncStatus.applied -> "Applied"
                                        SyncStatus.rolled_back -> "Rolled back"
                                        SyncStatus.failed -> "Failed"
                                    }
                                    val statusColor = when (log.status) {
                                        SyncStatus.applied -> c.onSurface
                                        SyncStatus.rolled_back -> c.warning
                                        SyncStatus.failed -> c.danger
                                    }
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(s.lg),
                                        verticalArrangement = Arrangement.spacedBy(s.xs),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(s.sm),
                                            ) {
                                                Text(
                                                    text = "v${log.version}",
                                                    style = StitchMonoText.sm,
                                                    color = c.onSurface,
                                                )
                                                Text(
                                                    text = statusLabel,
                                                    style = MaterialTheme.typography.labelMedium,
                                                    color = statusColor,
                                                )
                                            }
                                            Text(
                                                text = Formatters.relativeTime(log.createdAt),
                                                style = MaterialTheme.typography.labelSmall,
                                                color = c.onSurfaceMuted,
                                            )
                                        }
                                        if (!log.error.isNullOrBlank()) {
                                            Text(
                                                text = log.error,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = c.danger,
                                            )
                                        }
                                    }
                                    if (idx < data.syncLogs.lastIndex) {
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
private fun ResourceBarRow(
    label: String,
    valueLabel: String,
    fraction: Float,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    Column(verticalArrangement = Arrangement.spacedBy(s.xs)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = c.onSurfaceSecondary,
            )
            Text(
                text = valueLabel,
                style = StitchMonoText.xs,
                color = c.onSurface,
            )
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(CircleShape)
                .background(c.surfaceElevated),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction)
                    .fillMaxHeight()
                    .clip(CircleShape)
                    .background(c.primary),
            )
        }
    }
}
