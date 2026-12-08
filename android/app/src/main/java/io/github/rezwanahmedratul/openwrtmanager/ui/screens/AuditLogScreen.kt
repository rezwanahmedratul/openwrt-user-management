package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.Formatters
import io.github.rezwanahmedratul.openwrtmanager.ui.LogsUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.EmptyStateCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchTextInput
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AuditLogScreen(
    state: LogsUiState,
    onRefresh: () -> Unit,
    onFilterTarget: (String) -> Unit,
    onSearch: (String) -> Unit,
    onLoadMore: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    var searchDraft by remember(state.searchQuery) { mutableStateOf(state.searchQuery) }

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
            item(key = "search_and_filters") {
                Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(s.sm),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        StitchTextInput(
                            value = searchDraft,
                            onValueChange = { searchDraft = it },
                            placeholder = "Search actions or actors...",
                            containerColor = c.surface,
                            leadingIcon = {
                                Icon(
                                    imageVector = Icons.Outlined.Search,
                                    contentDescription = null,
                                    tint = c.onSurfaceMuted,
                                    modifier = Modifier.size(18.dp),
                                )
                            },
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(onSearch = { onSearch(searchDraft) }),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedButton(
                            onClick = { onSearch(searchDraft) },
                            shape = RoundedCornerShape(r.md),
                            border = BorderStroke(1.dp, c.outline),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = c.surface,
                                contentColor = c.onSurface,
                            ),
                            contentPadding = PaddingValues(horizontal = s.md, vertical = 0.dp),
                            modifier = Modifier.height(44.dp),
                        ) {
                            Text("Go", style = MaterialTheme.typography.labelMedium)
                        }
                    }

                    LazyRow(horizontalArrangement = Arrangement.spacedBy(s.sm)) {
                        items(listOf("ALL", "DEVICE", "GROUP", "CONFIG", "ACCOUNT", "SETTINGS", "ROUTER")) { type ->
                            val selected = state.targetType == type
                            Box(
                                modifier = Modifier
                                    .heightIn(min = 36.dp)
                                    .clip(CircleShape)
                                    .background(if (selected) c.surfaceElevated else c.surface)
                                    .border(1.dp, if (selected) c.outlineStrong else c.outline, CircleShape)
                                    .clickable { onFilterTarget(type) }
                                    .padding(horizontal = s.md, vertical = s.xs),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = type,
                                    style = StitchMonoText.xs,
                                    color = if (selected) c.onSurface else c.onSurfaceSecondary,
                                )
                            }
                        }
                    }
                }
            }

            if (!state.error.isNullOrBlank()) {
                item(key = "error") { ErrorBanner(state.error) }
            }

            if (state.loading && state.items.isEmpty()) {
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
            } else if (state.items.isEmpty()) {
                item(key = "empty") {
                    EmptyStateCard(
                        title = "No audit log entries",
                        subtitle = "Try clearing your search or target filter.",
                    )
                }
            } else {
                item(key = "log_list") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(r.lg))
                            .background(c.surface)
                            .border(1.dp, c.outline, RoundedCornerShape(r.lg)),
                    ) {
                        state.items.forEachIndexed { idx, log ->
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
                                    Text(
                                        text = log.action,
                                        style = StitchMonoText.sm,
                                        color = c.onSurface,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier
                                            .weight(1f)
                                            .padding(end = s.md),
                                    )
                                    Text(
                                        text = Formatters.relativeTime(log.createdAt),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = c.onSurfaceMuted,
                                    )
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = log.actorName ?: log.actorLabel ?: "System",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = c.onSurfaceSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text(
                                        text = log.targetType,
                                        style = StitchMonoText.xs,
                                        color = c.onSurfaceMuted,
                                    )
                                }
                            }
                            if (idx < state.items.lastIndex) {
                                HorizontalDivider(color = c.outline, thickness = 1.dp)
                            }
                        }
                    }
                }

                item(key = "footer_pagination") {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(s.md),
                    ) {
                        Text(
                            text = "Showing ${state.items.size} of ${state.total} events",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.onSurfaceMuted,
                        )
                        if (state.items.size < state.total) {
                            OutlinedButton(
                                onClick = onLoadMore,
                                shape = RoundedCornerShape(r.md),
                                border = BorderStroke(1.dp, c.outlineStrong),
                                colors = ButtonDefaults.outlinedButtonColors(
                                    containerColor = c.surface,
                                    contentColor = c.onSurface,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(44.dp),
                            ) {
                                Text("Load More", style = MaterialTheme.typography.labelMedium)
                            }
                        }
                    }
                }
            }
        }
    }
}
