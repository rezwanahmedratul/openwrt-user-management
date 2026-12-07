package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.OverviewUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.EmptyStateCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.HairlineCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StatusDotLabel
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalOpenWrtColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.MonoFontFamily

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
    val c = LocalOpenWrtColors.current
    val admin = Rbac.isAdmin(account)

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        if (state.loading && state.data == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(strokeWidth = 2.dp)
            }
            return@PullToRefreshBox
        }

        val data = state.data
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (!state.error.isNullOrBlank()) {
                item(key = "error") { ErrorBanner(state.error) }
            }

            if (draftState.allowAllMode) {
                item(key = "allow_all_warn") {
                    HairlineCard {
                        StatusDotLabel(
                            label = "Allow All Mode is ON — all LAN devices have WAN access",
                            dotColor = c.statusWarn,
                        )
                    }
                }
            }

            if (data != null) {
                item(key = "stats") {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            StatTile(
                                label = "Allowed",
                                value = data.stats.allowedDevices.toString(),
                                valueColor = c.statusOk,
                                modifier = Modifier.weight(1f),
                            )
                            StatTile(
                                label = "Blocked",
                                value = data.stats.blockedDevices.toString(),
                                valueColor = c.ink,
                                modifier = Modifier.weight(1f),
                            )
                            if (!admin) {
                                StatTile(
                                    label = "Groups",
                                    value = "${data.stats.activeGroups}/${data.stats.totalGroups}",
                                    valueColor = c.ink,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                        if (admin) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                StatTile(
                                    label = "Groups",
                                    value = "${data.stats.activeGroups}/${data.stats.totalGroups}",
                                    valueColor = c.ink,
                                    modifier = Modifier.weight(1f),
                                )
                                StatTile(
                                    label = "Ungrouped",
                                    value = data.stats.ungroupedCount.toString(),
                                    valueColor = if (data.stats.ungroupedCount > 0) c.statusWarn else c.ink,
                                    modifier = Modifier
                                        .weight(1f)
                                        .clickable { onOpenDevices("UNGROUPED") },
                                )
                            }
                        }
                    }
                }

                // Router Heartbeat visible to ADMIN, MANAGER, and MEMBER (ADR-0006)
                item(key = "heartbeat") {
                    val hb = data.heartbeat
                    HairlineCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Router Heartbeat", style = MaterialTheme.typography.titleMedium, color = c.ink)
                            StatusDotLabel(
                                label = if (draftState.routerOnline) "Online" else "Offline",
                                dotColor = if (draftState.routerOnline) c.statusOk else c.statusErr,
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                        if (hb == null) {
                            Text(
                                "No heartbeat reported by the OpenWrt router yet.",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.inkMuted,
                            )
                        } else {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = "Applied v${hb.configVersion} / Published v${draftState.latestPublishedVersion}",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = MonoFontFamily,
                                    color = c.ink,
                                )
                                Text(
                                    text = Formatters.relativeTime(hb.createdAt),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = c.inkMuted,
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = "WAN ${hb.wanStatus} · Up ${Formatters.uptime(hb.uptime)} · ${hb.clientCount} leases",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.inkMuted,
                            )
                        }
                    }
                }

                item(key = "groups_header") {
                    Text(
                        text = "Groups",
                        style = MaterialTheme.typography.titleMedium,
                        color = c.ink,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }

                if (data.groups.isEmpty()) {
                    item(key = "no_groups") {
                        EmptyStateCard(
                            title = "No groups available",
                            subtitle = if (admin) "Create a group in the Devices tab." else "Ask an Admin to assign a group.",
                        )
                    }
                } else {
                    items(data.groups, key = { it.id }) { group ->
                        val canToggle = Rbac.canEditGroup(account, group.id)
                        val sched = Formatters.scheduleSummary(group)
                        HairlineCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(group.name, style = MaterialTheme.typography.titleMedium, color = c.ink)
                                    Text(
                                        text = "${group.allowedCount}/${group.deviceCount} allowed",
                                        style = MaterialTheme.typography.bodySmall,
                                        fontFamily = MonoFontFamily,
                                        color = c.inkMuted,
                                    )
                                    if (sched != null) {
                                        Text(
                                            text = sched,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = c.inkSubtle,
                                        )
                                    }
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    TextButton(onClick = { onOpenDevices(group.id) }) {
                                        Text("View", color = c.inkMuted)
                                    }
                                    Switch(
                                        checked = group.enabled,
                                        enabled = canToggle,
                                        onCheckedChange = { onToggleGroup(group, it) },
                                    )
                                }
                            }
                        }
                    }
                }

                if (admin && data.recentActivity.isNotEmpty()) {
                    item(key = "activity_header") {
                        Text(
                            text = "Recent Activity",
                            style = MaterialTheme.typography.titleMedium,
                            color = c.ink,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                    items(data.recentActivity.take(6), key = { it.id }) { log ->
                        HairlineCard(contentPadding = PaddingValues(12.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = log.action,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = MonoFontFamily,
                                    color = c.ink,
                                )
                                Text(
                                    text = Formatters.relativeTime(log.createdAt),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.inkSubtle,
                                )
                            }
                            Text(
                                text = "${log.actorName ?: log.actorLabel ?: "System"} · ${log.targetType}",
                                style = MaterialTheme.typography.labelSmall,
                                color = c.inkMuted,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatTile(
    label: String,
    value: String,
    valueColor: androidx.compose.ui.graphics.Color,
    modifier: Modifier = Modifier,
) {
    val c = LocalOpenWrtColors.current
    HairlineCard(modifier = modifier, contentPadding = PaddingValues(14.dp)) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = c.inkMuted)
        Spacer(Modifier.height(4.dp))
        Text(
            text = value,
            style = MaterialTheme.typography.headlineSmall,
            fontFamily = MonoFontFamily,
            fontWeight = FontWeight.SemiBold,
            color = valueColor,
        )
    }
}
