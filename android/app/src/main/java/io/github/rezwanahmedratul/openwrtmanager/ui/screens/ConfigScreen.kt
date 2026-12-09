package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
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
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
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
    onApplyVersion: (Int) -> Unit,
    onNotify: (String) -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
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
                .padding(horizontal = s.lg),
        ) {
            Spacer(Modifier.height(s.xl))

            // Stitch Underline 3-Tab Switcher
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
                            style = MaterialTheme.typography.labelMedium,
                            color = if (selected) c.onCanvas else c.onSurfaceMuted,
                            modifier = Modifier.padding(bottom = s.md),
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(if (selected) 2.dp else 1.dp)
                                .background(if (selected) c.primary else c.outline),
                        )
                    }
                }
            }

            Spacer(Modifier.height(s.xl))

            if (!state.error.isNullOrBlank()) {
                ErrorBanner(state.error)
                Spacer(Modifier.height(s.lg))
            }

            if (state.loading && state.preview == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(strokeWidth = 2.dp, color = c.primary)
                }
                return@PullToRefreshBox
            }

            if (cardTab == "versions") {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = s.xl),
                    verticalArrangement = Arrangement.spacedBy(s.sm),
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
                        items(state.versions, key = { it.version }) { meta ->
                            val isLive = liveVersion != null && meta.version == liveVersion
                            val canApply = meta.restorable && (!isLive || hasAnyLocalEdits)
                            StitchCard {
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
                                            horizontalArrangement = Arrangement.spacedBy(s.xs),
                                        ) {
                                            Text(
                                                text = "v${meta.version}" + (meta.restoredFromVersion?.let { " · restored from v$it" } ?: ""),
                                                style = StitchMonoText.md,
                                                color = c.onSurface,
                                            )
                                            if (isLive) {
                                                Text(
                                                    text = "Current",
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = c.success,
                                                )
                                            }
                                        }
                                        Text(
                                            text = "${meta.publishedByName ?: meta.publishedByLabel ?: "Admin"} · ${Formatters.relativeTime(meta.createdAt)}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = c.onSurfaceSecondary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = meta.hash.take(12),
                                            style = StitchMonoText.xs,
                                            color = c.onSurfaceMuted,
                                        )
                                    }
                                    Row(horizontalArrangement = Arrangement.spacedBy(s.xs)) {
                                        OutlinedButton(
                                            onClick = { onInspectVersion(meta.version) },
                                            shape = RoundedCornerShape(r.sm),
                                            border = BorderStroke(1.dp, c.outline),
                                            colors = ButtonDefaults.outlinedButtonColors(
                                                containerColor = c.surfaceElevated,
                                                contentColor = c.onSurface,
                                            ),
                                            contentPadding = PaddingValues(horizontal = s.md, vertical = 0.dp),
                                            modifier = Modifier.height(34.dp),
                                        ) {
                                            Text("View", style = MaterialTheme.typography.labelSmall)
                                        }
                                        if (canApply) {
                                            Button(
                                                onClick = { confirmApplyVersion = meta.version },
                                                shape = RoundedCornerShape(r.sm),
                                                colors = ButtonDefaults.buttonColors(
                                                    containerColor = c.primary,
                                                    contentColor = c.onPrimary,
                                                ),
                                                contentPadding = PaddingValues(horizontal = s.md, vertical = 0.dp),
                                                modifier = Modifier.height(34.dp),
                                            ) {
                                                Text("Apply", style = MaterialTheme.typography.labelSmall)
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

                // Mode Switcher & Minimal Export Controls
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(r.md))
                            .background(c.surface)
                            .border(1.dp, c.outline, RoundedCornerShape(r.md))
                            .padding(s.xs),
                        horizontalArrangement = Arrangement.spacedBy(s.xs),
                    ) {
                        listOf("unified" to "Diff", "draft" to "Draft", "published" to "Live").forEach { (key, label) ->
                            val selected = viewMode == key
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(r.xs))
                                    .background(if (selected) c.surfaceElevated else Color.Transparent)
                                    .clickable { viewMode = key }
                                    .padding(horizontal = s.md, vertical = s.xs),
                            ) {
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (selected) c.onSurface else c.onSurfaceMuted,
                                )
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(s.xs)) {
                        ExportSquareButton(
                            icon = Icons.Outlined.ContentCopy,
                            contentDescription = "Copy $fileName",
                            onClick = {
                                val exportText = if (viewMode == "published") publishedText else draftText
                                clipboard.setText(AnnotatedString(exportText))
                                onNotify("Copied $fileName")
                            },
                        )
                        ExportSquareButton(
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
                        ExportSquareButton(
                            icon = Icons.Outlined.Download,
                            contentDescription = "Download $fileName",
                            onClick = {
                                pendingSaveContent = if (viewMode == "published") publishedText else draftText
                                saveFileLauncher.launch(fileName)
                            },
                        )
                    }
                }

                Spacer(Modifier.height(s.lg))

                if (viewMode == "unified") {
                    state.diffSummary?.let { summary ->
                        val addedCount = remember(diffRows) { diffRows.count { it.type == DiffRowType.ADDED } }
                        val removedCount = remember(diffRows) { diffRows.count { it.type == DiffRowType.REMOVED } }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = s.sm),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = summary,
                                style = StitchMonoText.xs,
                                color = c.onSurfaceSecondary,
                            )
                            if (addedCount > 0 || removedCount > 0) {
                                Row(horizontalArrangement = Arrangement.spacedBy(s.sm)) {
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
                                            color = c.onDangerContainer,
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
                                    DiffRowType.REMOVED -> c.dangerContainer
                                    DiffRowType.HUNK -> c.surfaceElevated
                                    DiffRowType.CONTEXT -> Color.Transparent
                                }
                                val txtColor = when (row.type) {
                                    DiffRowType.ADDED -> c.onSuccessContainer
                                    DiffRowType.REMOVED -> c.onDangerContainer
                                    DiffRowType.HUNK -> c.onSurfaceMuted
                                    DiffRowType.CONTEXT -> c.onSurfaceSecondary
                                }
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(bg)
                                        .padding(horizontal = s.md, vertical = 3.dp),
                                    horizontalArrangement = Arrangement.spacedBy(s.sm),
                                ) {
                                    Text(
                                        text = "${row.oldLine?.toString()?.padStart(3) ?: "   "} ${row.newLine?.toString()?.padStart(3) ?: "   "}",
                                        style = StitchMonoText.xs,
                                        color = c.onSurfaceMuted,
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
                                    .padding(horizontal = s.md, vertical = 2.dp),
                                horizontalArrangement = Arrangement.spacedBy(s.sm),
                            ) {
                                Text(
                                    text = (idx + 1).toString().padStart(3),
                                    style = StitchMonoText.xs,
                                    color = c.onSurfaceMuted,
                                    softWrap = false,
                                )
                                Text(
                                    text = rawLines[idx],
                                    style = StitchMonoText.xs,
                                    color = c.onSurface,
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
                color = c.onSurfaceMuted,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(s.sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                StitchSegmentedControl(
                    options = listOf("firewall" to "Firewall", "ethers" to "Ethers"),
                    selected = inspectTab,
                    onSelect = { inspectTab = it },
                    containerColor = c.canvas,
                    modifier = Modifier.weight(1f),
                )
                ExportSquareButton(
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
                    .clip(RoundedCornerShape(r.md))
                    .background(c.canvas)
                    .border(1.dp, c.outline, RoundedCornerShape(r.md))
                    .verticalScroll(rememberScrollState())
                    .horizontalScroll(rememberScrollState())
                    .padding(s.md),
            ) {
                Text(
                    text = inspectText,
                    style = StitchMonoText.xs,
                    color = c.onSurface,
                    softWrap = false,
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(s.sm),
            ) {
                OutlinedButton(
                    onClick = onClearInspectVersion,
                    shape = RoundedCornerShape(r.md),
                    border = BorderStroke(1.dp, c.outlineStrong),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = c.surfaceElevated,
                        contentColor = c.onSurface,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp),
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
                        shape = RoundedCornerShape(r.md),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = c.primary,
                            contentColor = c.onPrimary,
                        ),
                        modifier = Modifier
                            .weight(1f)
                            .height(44.dp),
                    ) {
                        Text("Apply v${detail.version}", style = MaterialTheme.typography.labelLarge)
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
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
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
            horizontalPadding = s.md * 2,
            columnSpacing = s.sm,
            density = density,
            textMeasurer = textMeasurer,
        )
    }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(r.lg))
            .background(c.surface)
            .border(1.dp, c.outline, RoundedCornerShape(r.lg)),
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
                contentPadding = PaddingValues(vertical = s.sm),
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

    // Measure the longest candidates so wide glyphs/tabs are accounted for without O(N) TextMeasurer calls.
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
private fun ExportSquareButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
) {
    val c = LocalStitchColors.current
    val r = LocalStitchRadii.current
    Box(
        modifier = Modifier
            .size(36.dp)
            .clip(RoundedCornerShape(r.md))
            .background(c.surface)
            .border(1.dp, c.outline, RoundedCornerShape(r.md))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = c.onSurfaceSecondary,
            modifier = Modifier.size(18.dp),
        )
    }
}
