package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.Formatters
import io.github.rezwanahmedratul.openwrtmanager.ui.LogsUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.EmptyStateCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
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
    val s = LocalStitchSpacing.current
    val cs = MaterialTheme.colorScheme
    var searchDraft by remember(state.searchQuery) { mutableStateOf(state.searchQuery) }

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = s.xl),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            item(key = "search_and_filters") {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 48.dp),
                            shape = CircleShape,
                            color = cs.surfaceContainer,
                            tonalElevation = 0.dp,
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Search,
                                    contentDescription = null,
                                    tint = cs.onSurfaceVariant,
                                    modifier = Modifier.size(20.dp),
                                )
                                Box(modifier = Modifier.weight(1f)) {
                                    if (searchDraft.isEmpty()) {
                                        Text(
                                            text = "Search actions or actors...",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = cs.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    BasicTextField(
                                        value = searchDraft,
                                        onValueChange = { searchDraft = it },
                                        singleLine = true,
                                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = cs.onSurface),
                                        cursorBrush = SolidColor(cs.primary),
                                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                        keyboardActions = KeyboardActions(onSearch = { onSearch(searchDraft) }),
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                            }
                        }

                        Button(
                            onClick = { onSearch(searchDraft) },
                            shape = CircleShape,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = cs.primaryContainer,
                                contentColor = cs.onPrimaryContainer,
                            ),
                            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 0.dp),
                            modifier = Modifier.height(48.dp),
                        ) {
                            Text("Go", style = MaterialTheme.typography.labelLarge)
                        }
                    }

                    // Filter chips — KEEPING ROUTER
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(listOf("ALL", "DEVICE", "GROUP", "CONFIG", "ACCOUNT", "SETTINGS", "ROUTER")) { type ->
                            val selected = state.targetType == type
                            Surface(
                                modifier = Modifier
                                    .heightIn(min = 36.dp)
                                    .clip(CircleShape)
                                    .clickable { onFilterTarget(type) },
                                shape = CircleShape,
                                color = if (selected) cs.primaryContainer else cs.surfaceContainer,
                                tonalElevation = 0.dp,
                            ) {
                                Box(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = type,
                                        style = StitchMonoText.xs,
                                        color = if (selected) cs.onPrimaryContainer else cs.onSurfaceVariant,
                                    )
                                }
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
                        CircularProgressIndicator(strokeWidth = 2.5.dp, color = cs.primary)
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
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(24.dp),
                        color = cs.surfaceContainer,
                        tonalElevation = 0.dp,
                    ) {
                        Column {
                            state.items.forEachIndexed { idx, log ->
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 16.dp, vertical = 14.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = log.action,
                                            style = StitchMonoText.sm,
                                            color = cs.onSurface,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier
                                                .weight(1f)
                                                .padding(end = 12.dp),
                                        )
                                        Text(
                                            text = Formatters.relativeTime(log.createdAt),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = cs.onSurfaceVariant,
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
                                            color = cs.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier
                                                .weight(1f)
                                                .padding(end = 12.dp),
                                        )
                                        Surface(
                                            shape = CircleShape,
                                            color = cs.surfaceContainerHigh,
                                        ) {
                                            Text(
                                                text = log.targetType,
                                                style = StitchMonoText.xs,
                                                color = cs.onSurfaceVariant,
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                                            )
                                        }
                                    }
                                }
                                if (idx < state.items.lastIndex) {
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

                // Footer pagination — KEEPING "Showing X of Y events"
                item(key = "footer_pagination") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 4.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text(
                            text = "Showing ${state.items.size} of ${state.total} events",
                            style = MaterialTheme.typography.labelSmall,
                            color = cs.onSurfaceVariant,
                        )
                        if (state.items.size < state.total) {
                            Button(
                                onClick = onLoadMore,
                                shape = CircleShape,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = cs.primaryContainer,
                                    contentColor = cs.onPrimaryContainer,
                                ),
                                contentPadding = PaddingValues(horizontal = 24.dp, vertical = 0.dp),
                                modifier = Modifier.height(44.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.ExpandMore,
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp),
                                )
                                Spacer(Modifier.width(6.dp))
                                Text("Load More", style = MaterialTheme.typography.labelLarge)
                            }
                        }
                    }
                }
            }
        }
    }
}
