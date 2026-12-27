package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.ConfigUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.*
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ConfigScreen(
    state: ConfigUiState,
    hasAnyLocalEdits: Boolean = false,
    onRefresh: () -> Unit,
    onInspectVersion: (Int) -> Unit,
    onClearInspectVersion: () -> Unit,
    onDiffVersion: (version: Int, previousVersion: Int) -> Unit = { _, _ -> },
    onClearVersionDiff: () -> Unit = {},
    onApplyVersion: (Int) -> Unit,
    onNotify: (String) -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val cs = MaterialTheme.colorScheme
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current

    var cardTab by remember { mutableStateOf("firewall") } // firewall | ethers | versions
    var viewMode by remember { mutableStateOf("unified") } // unified | draft | published
    var confirmApplyVersion by remember { mutableStateOf<Int?>(null) }
    var pendingSaveContent by remember { mutableStateOf<String?>(null) }

    val saveFileLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("text/plain"),
    ) { uri ->
        val content = pendingSaveContent
        pendingSaveContent = null
        if (uri != null && content != null) {
            runCatching {
                context.contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(content.toByteArray(Charsets.UTF_8))
                }
            }
        }
    }

    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 20.dp),
        ) {
            Spacer(Modifier.height(16.dp))

            // M3 Expressive Underline 3-Tab Switcher
            Row(
                modifier = Modifier.fillMaxWidth(),
            ) {
                listOf("firewall" to "Firewall", "ethers" to "Ethers", "versions" to "Versions").forEach { (key, label) ->
                    val selected = cardTab == key
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clickable { cardTab = key },
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelLarge,
                            color = if (selected) cs.onSurface else cs.onSurfaceVariant,
                            modifier = Modifier.padding(bottom = 12.dp),
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(if (selected) 0.85f else 1f)
                                .height(if (selected) 3.dp else 1.dp)
                                .clip(CircleShape)
                                .background(
                                    if (selected) cs.primary else cs.outlineVariant.copy(alpha = 0.5f)
                                ),
                        )
                    }
                }
            }

            Spacer(Modifier.height(16.dp))

            if (!state.error.isNullOrBlank()) {
                ErrorBanner(state.error)
                Spacer(Modifier.height(16.dp))
            }

            if (state.loading && state.preview == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(strokeWidth = 2.5.dp, color = cs.primary)
                }
                return@PullToRefreshBox
            }

            if (cardTab == "versions") {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = s.xl),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    if (state.versions.isEmpty()) {
                        item {
                            EmptyStateCard(
                                title = "No published configs",
                                subtitle = "Publish your first config from the top bar.",
                            )
                        }
                    } else {
                        val liveVersion = state.preview?.published?.version
                        itemsIndexed(state.versions, key = { _, meta -> meta.version }) { index, meta ->
                            val isLive = liveVersion != null && meta.version == liveVersion
                            val canApply = meta.restorable && (!isLive || hasAnyLocalEdits)
                            val previousVersion = state.versions.getOrNull(index + 1)?.version
                            val loadingDiff = state.versionDiffLoadingVersion == meta.version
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
                                    Column(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            Text(
                                                text = "v${meta.version}" + (meta.restoredFromVersion?.let { " · restored from v$it" } ?: ""),
                                                style = StitchMonoText.md,
                                                color = cs.onSurface,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f, fill = false),
                                            )
                                            if (isLive) {
                                                Surface(
                                                    shape = CircleShape,
                                                    color = cs.tertiaryContainer,
                                                ) {
                                                    Text(
                                                        text = "Current",
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = cs.onTertiaryContainer,
                                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                                                    )
                                                }
                                            }
                                        }
                                        Text(
                                            text = "${meta.publishedByName ?: meta.publishedByLabel ?: "Admin"} · ${Formatters.relativeTime(meta.createdAt)}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = meta.hash.take(12),
                                            style = StitchMonoText.xs,
                                            color = c.onSurfaceMuted,
                                        )
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Button(
                                            onClick = { onInspectVersion(meta.version) },
                                            shape = CircleShape,
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = cs.surfaceContainerHighest,
                                                contentColor = cs.onSurface,
                                            ),
                                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 0.dp),
                                            modifier = Modifier.height(36.dp),
                                        ) {
                                            Text("View", style = MaterialTheme.typography.labelMedium)
                                        }
                                        if (previousVersion != null) {
                                            Button(
                                                onClick = { onDiffVersion(meta.version, previousVersion) },
                                                enabled = state.versionDiffLoadingVersion == null,
                                                shape = CircleShape,
                                                colors = ButtonDefaults.buttonColors(
                                                    containerColor = cs.surfaceContainerHighest,
                                                    contentColor = cs.onSurface,
                                                ),
                                                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 0.dp),
                                                modifier = Modifier.height(36.dp),
                                            ) {
                                                Text(
                                                    text = if (loadingDiff) "…" else "Diff",
                                                    style = MaterialTheme.typography.labelMedium,
                                                )
                                            }
                                        }
                                        if (canApply) {
                                            Button(
                                                onClick = { confirmApplyVersion = meta.version },
                                                shape = CircleShape,
                                                colors = ButtonDefaults.buttonColors(
                                                    containerColor = cs.primaryContainer,
                                                    contentColor = cs.onPrimaryContainer,
                                                ),
                                                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 0.dp),
                                                modifier = Modifier.height(36.dp),
                                            ) {
                                                Text("Apply", style = MaterialTheme.typography.labelMedium)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                val preview = state.preview
                val draftText = if (cardTab == "firewall") preview?.draft?.firewallText.orEmpty() else preview?.draft?.ethersText.orEmpty()
                val publishedText = if (cardTab == "firewall") preview?.published?.firewallText.orEmpty() else preview?.published?.ethersText.orEmpty()
                val diffRows = if (cardTab == "firewall") state.firewallDiffRows else state.ethersDiffRows
                val fileName = if (cardTab == "firewall") "firewall" else "ethers"

                // Pill Mode Switcher & Circular Export Controls
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(cs.surfaceContainer)
                            .padding(4.dp),
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        listOf("unified" to "Diff", "draft" to "Draft", "published" to "Live").forEach { (key, label) ->
                            val selected = viewMode == key
                            Box(
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(if (selected) cs.primaryContainer else Color.Transparent)
                                    .clickable { viewMode = key }
                                    .padding(horizontal = 14.dp, vertical = 7.dp),
                            ) {
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (selected) cs.onPrimaryContainer else cs.onSurfaceVariant,
                                )
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        ExportCircleButton(
                            icon = Icons.Outlined.ContentCopy,
                            contentDescription = "Copy $fileName",
                            onClick = {
                                val exportText = if (viewMode == "published") publishedText else draftText
                                clipboard.setText(AnnotatedString(exportText))
                                onNotify("Copied $fileName")
                            },
                        )
                        ExportCircleButton(
                            icon = Icons.Outlined.Share,
                            contentDescription = "Share $fileName",
                            onClick = {
                                val exportText = if (viewMode == "published") publishedText else draftText
                                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_SUBJECT, "OpenWrt $fileName")
                                    putExtra(Intent.EXTRA_TEXT, exportText)
                                }
                                context.startActivity(Intent.createChooser(shareIntent, "Share $fileName"))
                            },
                        )
                        ExportCircleButton(
                            icon = Icons.Outlined.Download,
                            contentDescription = "Download $fileName",
                            onClick = {
                                pendingSaveContent = if (viewMode == "published") publishedText else draftText
                                saveFileLauncher.launch(fileName)
                            },
                        )
                    }
                }

                Spacer(Modifier.height(14.dp))

                if (viewMode == "unified") {
                    state.diffSummary?.let { summary ->
                        val addedCount = remember(diffRows) { diffRows.count { it.type == DiffRowType.ADDED } }
                        val removedCount = remember(diffRows) { diffRows.count { it.type == DiffRowType.REMOVED } }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = 10.dp, start = 4.dp, end = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = summary,
                                style = StitchMonoText.xs,
                                color = cs.onSurfaceVariant,
                            )
                            if (addedCount > 0 || removedCount > 0) {
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    if (addedCount > 0) {
                                        Text(
                                            text = "+$addedCount",
                                            style = StitchMonoText.xs,
                                            color = c.onSuccessContainer,
                                        )
                                    }
                                    if (removedCount > 0) {
                                        Text(
                                            text = "-$removedCount",
                                            style = StitchMonoText.xs,
                                            color = cs.error,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    if (diffRows.isEmpty()) {
                        val emptySubtitle = when {
                            state.diffSummary != null -> "No differences between ${state.diffSummary} for $fileName."
                            preview?.published != null -> "No previous Published Config to compare against v${preview.published.version}."
                            else -> "Draft matches the latest Published Config."
                        }
                        EmptyStateCard(
                            title = "No changes in $fileName",
                            subtitle = emptySubtitle,
                        )
                    } else {
                        val maxLineNum = remember(diffRows) {
                            diffRows.maxOfOrNull { maxOf(it.oldLine ?: 0, it.newLine ?: 0) } ?: 0
                        }
                        val lineNumDigits = maxLineNum.toString().length.coerceAtLeast(3)
                        val lineNumSample = "${"9".repeat(lineNumDigits)} ${"9".repeat(lineNumDigits)}"
                        val diffLinesForMeasure = remember(diffRows) {
                            diffRows.map { row ->
                                val prefix = when (row.type) {
                                    DiffRowType.ADDED -> "+"
                                    DiffRowType.REMOVED -> "-"
                                    DiffRowType.HUNK -> "⋯"
                                    DiffRowType.CONTEXT -> " "
                                }
                                "$prefix ${row.text}"
                            }
                        }
                        HorizontallyScrollableCodeBox(
                            modifier = Modifier
                                .weight(1f)
                                .padding(bottom = s.lg),
                            resetKey = cardTab to viewMode,
                            measureKey = diffLinesForMeasure,
                            lineNumberSample = lineNumSample,
                            lines = diffLinesForMeasure,
                        ) {
                            items(diffRows.size) { idx ->
                                val row = diffRows[idx]
                                val bg = when (row.type) {
                                    DiffRowType.ADDED -> c.successContainer
                                    DiffRowType.REMOVED -> cs.errorContainer.copy(alpha = 0.72f)
                                    DiffRowType.HUNK -> cs.surfaceContainerHigh
                                    DiffRowType.CONTEXT -> Color.Transparent
                                }
                                val txtColor = when (row.type) {
                                    DiffRowType.ADDED -> c.onSuccessContainer
                                    DiffRowType.REMOVED -> cs.onErrorContainer
                                    DiffRowType.HUNK -> cs.onSurfaceVariant
                                    DiffRowType.CONTEXT -> cs.onSurface
                                }
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(bg)
                                        .padding(horizontal = 12.dp, vertical = 3.dp),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Text(
                                        text = "${row.oldLine?.toString()?.padStart(3) ?: "   "} ${row.newLine?.toString()?.padStart(3) ?: "   "}",
                                        style = StitchMonoText.xs,
                                        color = cs.onSurfaceVariant.copy(alpha = 0.85f),
                                        softWrap = false,
                                    )
                                    Text(
                                        text = diffLinesForMeasure[idx],
                                        style = StitchMonoText.xs,
                                        color = txtColor,
                                        softWrap = false,
                                    )
                                }
                            }
                        }
                    }
                } else {
                    val rawLines = remember(viewMode, draftText, publishedText) {
                        (if (viewMode == "published") publishedText else draftText).split("\n")
                    }
                    val lineNumDigits = rawLines.size.toString().length.coerceAtLeast(3)
                    val lineNumSample = "9".repeat(lineNumDigits)
                    HorizontallyScrollableCodeBox(
                        modifier = Modifier
                            .weight(1f)
                            .padding(bottom = s.lg),
                        resetKey = cardTab to viewMode,
                        measureKey = rawLines,
                        lineNumberSample = lineNumSample,
                        lines = rawLines,
                    ) {
                        items(rawLines.size) { idx ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 2.dp),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text(
                                    text = (idx + 1).toString().padStart(3),
                                    style = StitchMonoText.xs,
                                    color = cs.onSurfaceVariant.copy(alpha = 0.8f),
                                    softWrap = false,
                                )
                                Text(
                                    text = rawLines[idx],
                                    style = StitchMonoText.xs,
                                    color = cs.onSurface,
                                    softWrap = false,
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    state.selectedVersionDetail?.let { detail ->
        var inspectTab by remember(detail.version) { mutableStateOf("firewall") }
        val inspectText = if (inspectTab == "firewall") {
            detail.firewallText.ifBlank { "(empty firewall)" }
        } else {
            detail.ethersText.ifBlank { "(empty ethers)" }
        }
        StitchDialogCard(
            title = "Config v${detail.version}",
            onDismiss = onClearInspectVersion,
            scrollable = false,
        ) {
            Text(
                text = "Hash: ${detail.hash.take(16)} · ${Formatters.relativeTime(detail.createdAt)}",
                style = StitchMonoText.xs,
                color = cs.onSurfaceVariant,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .clip(CircleShape)
                        .background(cs.surfaceContainerHigh)
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    listOf("firewall" to "Firewall", "ethers" to "Ethers").forEach { (key, label) ->
                        val selected = inspectTab == key
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(34.dp)
                                .clip(CircleShape)
                                .background(if (selected) cs.primaryContainer else Color.Transparent)
                                .clickable { inspectTab = key },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelMedium,
                                color = if (selected) cs.onPrimaryContainer else cs.onSurfaceVariant,
                            )
                        }
                    }
                }
                ExportCircleButton(
                    icon = Icons.Outlined.ContentCopy,
                    contentDescription = "Copy $inspectTab",
                    onClick = {
                        clipboard.setText(AnnotatedString(inspectText))
                        onNotify("Copied v${detail.version} $inspectTab")
                    },
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 260.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(cs.surfaceContainerLowest)
                    .verticalScroll(rememberScrollState())
                    .horizontalScroll(rememberScrollState())
                    .padding(12.dp),
            ) {
                Text(
                    text = inspectText,
                    style = StitchMonoText.xs,
                    color = cs.onSurface,
                    softWrap = false,
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Button(
                    onClick = onClearInspectVersion,
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = cs.surfaceContainerHighest,
                        contentColor = cs.onSurface,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(46.dp),
                ) {
                    Text("Close", style = MaterialTheme.typography.labelLarge)
                }
                val canApplyInspected = detail.restorable &&
                    (state.preview?.published?.version != detail.version || hasAnyLocalEdits)
                if (canApplyInspected) {
                    Button(
                        onClick = {
                            val ver = detail.version
                            onClearInspectVersion()
                            confirmApplyVersion = ver
                        },
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = cs.primaryContainer,
                            contentColor = cs.onPrimaryContainer,
                        ),
                        modifier = Modifier
                            .weight(1f)
                            .height(46.dp),
                    ) {
                        Text("Apply v${detail.version}", style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
    }

    state.versionDiff?.let { diff ->
        var diffTab by remember(diff.previousVersion, diff.currentVersion) { mutableStateOf("firewall") }
        val activeRows = if (diffTab == "firewall") diff.firewallRows else diff.ethersRows
        val addedCount = if (diffTab == "firewall") diff.firewallAdded else diff.ethersAdded
        val removedCount = if (diffTab == "firewall") diff.firewallRemoved else diff.ethersRemoved
        val diffCopyText = remember(activeRows) {
            if (activeRows.isEmpty()) {
                "(no changes)"
            } else {
                activeRows.joinToString("\n") { row ->
                    val prefix = when (row.type) {
                        DiffRowType.ADDED -> "+"
                        DiffRowType.REMOVED -> "-"
                        DiffRowType.HUNK -> "⋯"
                        DiffRowType.CONTEXT -> " "
                    }
                    "$prefix ${row.text}"
                }
            }
        }
        StitchDialogCard(
            title = "v${diff.previousVersion} → v${diff.currentVersion}",
            onDismiss = onClearVersionDiff,
            scrollable = false,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .clip(CircleShape)
                        .background(cs.surfaceContainerHigh)
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    listOf("firewall" to "Firewall", "ethers" to "Ethers").forEach { (key, label) ->
                        val selected = diffTab == key
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(34.dp)
                                .clip(CircleShape)
                                .background(if (selected) cs.primaryContainer else Color.Transparent)
                                .clickable { diffTab = key },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelMedium,
                                color = if (selected) cs.onPrimaryContainer else cs.onSurfaceVariant,
                            )
                        }
                    }
                }
                ExportCircleButton(
                    icon = Icons.Outlined.ContentCopy,
                    contentDescription = "Copy $diffTab diff",
                    onClick = {
                        clipboard.setText(AnnotatedString(diffCopyText))
                        onNotify("Copied v${diff.previousVersion} → v${diff.currentVersion} $diffTab diff")
                    },
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (activeRows.isEmpty()) "No changes in $diffTab" else "Changes in $diffTab",
                    style = StitchMonoText.xs,
                    color = cs.onSurfaceVariant,
                )
                if (addedCount > 0 || removedCount > 0) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (addedCount > 0) {
                            Text(
                                text = "+$addedCount",
                                style = StitchMonoText.xs,
                                color = c.onSuccessContainer,
                            )
                        }
                        if (removedCount > 0) {
                            Text(
                                text = "-$removedCount",
                                style = StitchMonoText.xs,
                                color = cs.error,
                            )
                        }
                    }
                }
            }
            if (activeRows.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(cs.surfaceContainerLowest)
                        .padding(horizontal = 16.dp, vertical = 28.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "No differences between v${diff.previousVersion} and v${diff.currentVersion} for $diffTab.",
                        style = MaterialTheme.typography.bodySmall,
                        color = cs.onSurfaceVariant,
                    )
                }
            } else {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 320.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(cs.surfaceContainerLowest)
                        .verticalScroll(rememberScrollState())
                        .horizontalScroll(rememberScrollState())
                        .padding(vertical = 8.dp),
                ) {
                    Column(modifier = Modifier.width(IntrinsicSize.Max)) {
                        activeRows.forEach { row ->
                            val bg = when (row.type) {
                                DiffRowType.ADDED -> c.successContainer
                                DiffRowType.REMOVED -> cs.errorContainer.copy(alpha = 0.72f)
                                DiffRowType.HUNK -> cs.surfaceContainerHigh
                                DiffRowType.CONTEXT -> Color.Transparent
                            }
                            val txtColor = when (row.type) {
                                DiffRowType.ADDED -> c.onSuccessContainer
                                DiffRowType.REMOVED -> cs.onErrorContainer
                                DiffRowType.HUNK -> cs.onSurfaceVariant
                                DiffRowType.CONTEXT -> cs.onSurface.copy(alpha = 0.85f)
                            }
                            val prefix = when (row.type) {
                                DiffRowType.ADDED -> "+"
                                DiffRowType.REMOVED -> "-"
                                DiffRowType.HUNK -> "⋯"
                                DiffRowType.CONTEXT -> " "
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(bg)
                                    .padding(horizontal = 12.dp, vertical = 3.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = "${row.oldLine?.toString()?.padStart(3) ?: "   "} ${row.newLine?.toString()?.padStart(3) ?: "   "}",
                                    style = StitchMonoText.xs,
                                    color = cs.onSurfaceVariant.copy(alpha = 0.7f),
                                    softWrap = false,
                                )
                                Text(
                                    text = "$prefix ${row.text}",
                                    style = StitchMonoText.xs,
                                    color = txtColor,
                                    softWrap = false,
                                )
                            }
                        }
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Button(
                    onClick = onClearVersionDiff,
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = cs.surfaceContainerHighest,
                        contentColor = cs.onSurface,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(46.dp),
                ) {
                    Text("Close", style = MaterialTheme.typography.labelLarge)
                }
                val canApplyDiffTarget = diff.currentRestorable &&
                    (state.preview?.published?.version != diff.currentVersion || hasAnyLocalEdits)
                if (canApplyDiffTarget) {
                    Button(
                        onClick = {
                            val ver = diff.currentVersion
                            onClearVersionDiff()
                            confirmApplyVersion = ver
                        },
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = cs.primaryContainer,
                            contentColor = cs.onPrimaryContainer,
                        ),
                        modifier = Modifier
                            .weight(1f)
                            .height(46.dp),
                    ) {
                        Text("Apply v${diff.currentVersion}", style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
    }

    confirmApplyVersion?.let { ver ->
        val localWarn = if (hasAnyLocalEdits || state.preview?.hasChanges == true) {
            " Any unpublished local changes will be discarded."
        } else ""
        ConfirmActionDialog(
            title = "Apply Published Config v$ver?",
            message = "Restores v$ver and publishes a new version for the router.$localWarn",
            confirmLabel = "Apply v$ver",
            isDestructive = true,
            onConfirm = {
                confirmApplyVersion = null
                onApplyVersion(ver)
            },
            onDismiss = { confirmApplyVersion = null },
        )
    }
}

@Composable
private fun HorizontallyScrollableCodeBox(
    modifier: Modifier = Modifier,
    resetKey: Any?,
    measureKey: Any?,
    lineNumberSample: String,
    lines: List<String>,
    content: LazyListScope.() -> Unit,
) {
    val cs = MaterialTheme.colorScheme
    val density = LocalDensity.current
    val textMeasurer = rememberTextMeasurer()
    val hScroll = rememberScrollState()

    LaunchedEffect(resetKey) {
        hScroll.scrollTo(0)
    }

    val requiredWidthDp = remember(measureKey, lineNumberSample, density, textMeasurer) {
        measureRequiredCodeWidthDp(
            lines = lines,
            lineNumberSample = lineNumberSample,
            horizontalPadding = 24.dp,
            columnSpacing = 10.dp,
            density = density,
            textMeasurer = textMeasurer,
        )
    }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(24.dp))
            .background(cs.surfaceContainer),
    ) {
        val contentWidth = maxOf(maxWidth, requiredWidthDp)
        Box(
            modifier = Modifier
                .fillMaxSize()
                .horizontalScroll(hScroll),
        ) {
            LazyColumn(
                modifier = Modifier
                    .width(contentWidth)
                    .fillMaxHeight(),
                contentPadding = PaddingValues(vertical = 10.dp),
                content = content,
            )
        }
    }
}

private fun measureRequiredCodeWidthDp(
    lines: List<String>,
    lineNumberSample: String,
    horizontalPadding: Dp,
    columnSpacing: Dp,
    density: Density,
    textMeasurer: TextMeasurer,
): Dp {
    val lineNumWidthPx = textMeasurer.measure(
        text = lineNumberSample,
        style = StitchMonoText.xs,
        softWrap = false,
    ).size.width

    val maxCodeWidthPx = lines
        .sortedByDescending { it.length }
        .take(5)
        .maxOfOrNull { line ->
            textMeasurer.measure(
                text = line,
                style = StitchMonoText.xs,
                softWrap = false,
            ).size.width
        } ?: 0

    return with(density) {
        val totalPx = horizontalPadding.roundToPx() +
            lineNumWidthPx +
            columnSpacing.roundToPx() +
            maxCodeWidthPx +
            4.dp.roundToPx()
        totalPx.toDp()
    }
}

@Composable
private fun ExportCircleButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
) {
    val cs = MaterialTheme.colorScheme
    Box(
        modifier = Modifier
            .size(38.dp)
            .clip(CircleShape)
            .background(cs.surfaceContainerHigh)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = cs.onSurfaceVariant,
            modifier = Modifier.size(18.dp),
        )
    }
}
