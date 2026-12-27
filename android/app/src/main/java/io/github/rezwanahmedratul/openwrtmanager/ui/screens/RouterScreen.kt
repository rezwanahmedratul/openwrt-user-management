package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Router
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.Formatters
import io.github.rezwanahmedratul.openwrtmanager.domain.SyncStatus
import io.github.rezwanahmedratul.openwrtmanager.ui.RouterUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.EmptyStateCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RouterScreen(
    serverUrl: String,
    state: RouterUiState,
    onRefresh: () -> Unit,
    onNotify: (String) -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val cs = MaterialTheme.colorScheme
    val clipboard = LocalClipboardManager.current

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = s.xl),
            verticalArrangement = Arrangement.spacedBy(20.dp),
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
                        CircularProgressIndicator(strokeWidth = 2.5.dp, color = cs.primary)
                    }
                }
                return@LazyColumn
            }

            if (data != null) {
                // M3 Expressive Router Telemetry Card
                item(key = "telemetry") {
                    val hb = data.heartbeat
                    val online = hb != null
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
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(14.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(48.dp)
                                        .clip(CircleShape)
                                        .background(
                                            if (online) cs.tertiaryContainer else cs.surfaceContainerHighest
                                        ),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = if (online) {
                                            Icons.Outlined.CheckCircle
                                        } else {
                                            Icons.Outlined.Router
                                        },
                                        contentDescription = null,
                                        tint = if (online) cs.onTertiaryContainer else cs.onSurfaceVariant,
                                        modifier = Modifier.size(24.dp),
                                    )
                                }
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Text(
                                        text = if (online) "Connected" else "No Heartbeat",
                                        style = MaterialTheme.typography.titleLarge,
                                        color = cs.onSurface,
                                    )
                                    Text(
                                        text = if (hb != null) {
                                            "OpenWrt ${hb.openwrtVersion.ifBlank { "unknown" }} · v${hb.configVersion}/v${data.latestPublished?.version ?: 0}"
                                        } else {
                                            "Awaiting router heartbeat"
                                        },
                                        style = StitchMonoText.xs,
                                        color = cs.onSurfaceVariant,
                                    )
                                }
                            }

                            if (hb != null) {
                                // Tonal Uptime & Leases sub-cards
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    TelemetrySubCard(
                                        label = "Uptime",
                                        value = Formatters.uptime(hb.uptime),
                                        modifier = Modifier.weight(1f),
                                    )
                                    TelemetrySubCard(
                                        label = "Leases",
                                        value = hb.clientCount.toString(),
                                        modifier = Modifier.weight(1f),
                                    )
                                }

                                // Tonal CPU, RAM, Disk Free sub-cards with horizontal bars
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    TelemetryBarSubCard(
                                        label = "CPU",
                                        valueLabel = "${"%.0f".format(hb.cpuUsage)}%",
                                        fraction = (hb.cpuUsage.toFloat() / 100f).coerceIn(0f, 1f),
                                        modifier = Modifier.weight(1f),
                                    )
                                    TelemetryBarSubCard(
                                        label = "RAM",
                                        valueLabel = "${"%.0f".format(hb.memoryUsage)}%",
                                        fraction = (hb.memoryUsage.toFloat() / 100f).coerceIn(0f, 1f),
                                        modifier = Modifier.weight(1f),
                                    )
                                    TelemetryBarSubCard(
                                        label = "Disk Free",
                                        valueLabel = Formatters.kilobytes(hb.diskFree),
                                        fraction = if (hb.diskFree > 0) 0.68f else 0f,
                                        modifier = Modifier.weight(1f),
                                    )
                                }

                                if (!hb.lastError.isNullOrBlank()) {
                                    ErrorBanner("Last error: ${hb.lastError}")
                                }
                            }
                        }
                    }
                }

                // Setup Script Card (real /root/sync-config.sh snippet, 2-minute cron)
                item(key = "setup_script") {
                    val snippet = """
                        chmod +x /root/sync-config.sh
                        chmod 600 /root/openwrt-sync-env.sh

                        # /etc/crontabs/root
                        */2 * * * * . /root/openwrt-sync-env.sh && /root/sync-config.sh >> /tmp/sync-config.log 2>&1

                        # Optional reboot-check mode & heartbeat test ($serverUrl)
                        . /root/openwrt-sync-env.sh && /root/sync-config.sh reboot-check
                        . /root/openwrt-sync-env.sh && /root/sync-config.sh heartbeat
                    """.trimIndent()
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(
                            text = "SETUP SCRIPT",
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
                                        text = serverUrl,
                                        style = StitchMonoText.xs,
                                        color = cs.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier
                                            .weight(1f)
                                            .padding(end = 12.dp),
                                    )
                                    Box(
                                        modifier = Modifier
                                            .size(36.dp)
                                            .clip(CircleShape)
                                            .background(cs.surfaceContainerHigh)
                                            .clickable {
                                                clipboard.setText(AnnotatedString(snippet))
                                                onNotify("Copied setup script")
                                            },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.ContentCopy,
                                            contentDescription = "Copy setup script",
                                            tint = cs.onSurfaceVariant,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                }
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(16.dp))
                                        .background(cs.surfaceContainerLowest)
                                        .horizontalScroll(rememberScrollState())
                                        .padding(14.dp),
                                ) {
                                    Text(
                                        text = snippet,
                                        style = StitchMonoText.xs,
                                        color = cs.onSurface,
                                        softWrap = false,
                                    )
                                }
                            }
                        }
                    }
                }

                // Sync Logs (divided tonal card with pill status badges)
                item(key = "sync_logs") {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(
                            text = "SYNC LOGS (${data.syncTotal})",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = cs.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 4.dp),
                        )
                        if (data.syncLogs.isEmpty()) {
                            EmptyStateCard(
                                title = "No sync logs yet",
                                subtitle = "Run sync-config.sh on your router to report sync status.",
                            )
                        } else {
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(24.dp),
                                color = cs.surfaceContainer,
                                tonalElevation = 0.dp,
                            ) {
                                Column {
                                    data.syncLogs.forEachIndexed { idx, log ->
                                        val statusLabel = when (log.status) {
                                            SyncStatus.applied -> "Applied"
                                            SyncStatus.rolled_back -> "Rolled back"
                                            SyncStatus.failed -> "Failed"
                                        }
                                        val badgeBg = when (log.status) {
                                            SyncStatus.applied -> cs.tertiaryContainer
                                            SyncStatus.rolled_back -> c.warningContainer
                                            SyncStatus.failed -> cs.errorContainer
                                        }
                                        val badgeFg = when (log.status) {
                                            SyncStatus.applied -> cs.onTertiaryContainer
                                            SyncStatus.rolled_back -> c.onWarningContainer
                                            SyncStatus.failed -> cs.error
                                        }
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 16.dp, vertical = 14.dp),
                                            verticalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                                ) {
                                                    Text(
                                                        text = "v${log.version}",
                                                        style = StitchMonoText.sm,
                                                        color = cs.onSurface,
                                                    )
                                                    Surface(
                                                        shape = CircleShape,
                                                        color = badgeBg,
                                                    ) {
                                                        Text(
                                                            text = statusLabel,
                                                            style = MaterialTheme.typography.labelSmall,
                                                            color = badgeFg,
                                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp),
                                                        )
                                                    }
                                                }
                                                Text(
                                                    text = Formatters.relativeTime(log.createdAt),
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = cs.onSurfaceVariant,
                                                )
                                            }
                                            if (!log.error.isNullOrBlank()) {
                                                Text(
                                                    text = log.error,
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = cs.error,
                                                )
                                            }
                                        }
                                        if (idx < data.syncLogs.lastIndex) {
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
private fun TelemetrySubCard(
    label: String,
    value: String,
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
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = cs.onSurfaceVariant,
            )
            Text(
                text = value,
                style = MaterialTheme.typography.titleLarge,
                color = cs.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun TelemetryBarSubCard(
    label: String,
    valueLabel: String,
    fraction: Float,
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
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = cs.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = valueLabel,
                style = StitchMonoText.sm,
                color = cs.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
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
}
