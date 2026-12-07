package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.ConfigUiState
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ConfirmActionDialog
import io.github.rezwanahmedratul.openwrtmanager.ui.components.EmptyStateCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.HairlineCard
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalOpenWrtColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.MonoFontFamily

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ConfigScreen(
    state: ConfigUiState,
    onRefresh: () -> Unit,
    onInspectVersion: (Int) -> Unit,
    onClearInspectVersion: () -> Unit,
    onApplyVersion: (Int) -> Unit,
    onNotify: (String) -> Unit,
) {
    val c = LocalOpenWrtColors.current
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
        Column(modifier = Modifier.fillMaxSize()) {
            SingleChoiceSegmentedButtonRow(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 10.dp),
            ) {
                listOf("firewall" to "Firewall", "ethers" to "Ethers", "versions" to "Versions").forEachIndexed { idx, (key, label) ->
                    SegmentedButton(
                        selected = cardTab == key,
                        onClick = { cardTab = key },
                        shape = SegmentedButtonDefaults.itemShape(index = idx, count = 3),
                        label = { Text(label) },
                    )
                }
            }

            if (!state.error.isNullOrBlank()) {
                Box(Modifier.padding(horizontal = 16.dp)) { ErrorBanner(state.error) }
            }

            if (state.loading && state.preview == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(strokeWidth = 2.dp)
                }
                return@PullToRefreshBox
            }

            if (cardTab == "versions") {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (state.versions.isEmpty()) {
                        item {
                            EmptyStateCard(
                                title = "No published configs",
                                subtitle = "Publish your first config from the top bar.",
                            )
                        }
                    } else {
                        items(state.versions, key = { it.version }) { meta ->
                            HairlineCard(contentPadding = PaddingValues(14.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "v${meta.version}" + (meta.restoredFromVersion?.let { " (restored from v$it)" } ?: ""),
                                            style = MaterialTheme.typography.titleMedium,
                                            fontFamily = MonoFontFamily,
                                            color = c.ink,
                                        )
                                        Text(
                                            text = "${meta.publishedByName ?: meta.publishedByLabel ?: "Admin"} · ${Formatters.relativeTime(meta.createdAt)}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = c.inkMuted,
                                        )
                                        Text(
                                            text = meta.hash.take(12),
                                            style = MaterialTheme.typography.labelSmall,
                                            fontFamily = MonoFontFamily,
                                            color = c.inkSubtle,
                                        )
                                    }
                                    Row {
                                        TextButton(onClick = { onInspectVersion(meta.version) }) {
                                            Text("View", color = c.inkMuted)
                                        }
                                        if (meta.restorable) {
                                            TextButton(onClick = { confirmApplyVersion = meta.version }) {
                                                Text("Apply", color = c.ink)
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

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("unified" to "Diff", "draft" to "Draft", "published" to "Live").forEach { (key, label) ->
                            FilterChip(
                                selected = viewMode == key,
                                onClick = { viewMode = key },
                                label = { Text(label) },
                            )
                        }
                    }
                    Row {
                        IconButton(onClick = {
                            val exportText = if (viewMode == "published") publishedText else draftText
                            clipboard.setText(AnnotatedString(exportText))
                            onNotify("Copied $fileName")
                        }) {
                            Icon(Icons.Outlined.ContentCopy, contentDescription = "Copy $fileName", tint = c.inkMuted)
                        }
                        IconButton(onClick = {
                            val exportText = if (viewMode == "published") publishedText else draftText
                            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_SUBJECT, "OpenWrt $fileName")
                                putExtra(Intent.EXTRA_TEXT, exportText)
                            }
                            context.startActivity(Intent.createChooser(shareIntent, "Share $fileName"))
                        }) {
                            Icon(Icons.Outlined.Share, contentDescription = "Share $fileName", tint = c.inkMuted)
                        }
                        IconButton(onClick = {
                            pendingSaveContent = if (viewMode == "published") publishedText else draftText
                            saveFileLauncher.launch(fileName)
                        }) {
                            Icon(Icons.Outlined.Download, contentDescription = "Save $fileName", tint = c.inkMuted)
                        }
                    }
                }

                Spacer(Modifier.height(8.dp))

                if (viewMode == "unified") {
                    if (diffRows.isEmpty()) {
                        Box(Modifier.padding(16.dp)) {
                            EmptyStateCard(
                                title = "No changes in $fileName",
                                subtitle = "Draft matches the latest Published Config.",
                            )
                        }
                    } else {
                        val hScroll = rememberScrollState()
                        LazyColumn(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(horizontal = 12.dp),
                            contentPadding = PaddingValues(bottom = 16.dp),
                        ) {
                            items(diffRows.size) { idx ->
                                val row = diffRows[idx]
                                val bg = when (row.type) {
                                    DiffRowType.ADDED -> c.diffAddBg
                                    DiffRowType.REMOVED -> c.diffDelBg
                                    DiffRowType.HUNK -> c.surface2
                                    DiffRowType.CONTEXT -> Color.Transparent
                                }
                                val prefix = when (row.type) {
                                    DiffRowType.ADDED -> "+"
                                    DiffRowType.REMOVED -> "-"
                                    DiffRowType.HUNK -> "⋯"
                                    DiffRowType.CONTEXT -> " "
                                }
                                val txtColor = when (row.type) {
                                    DiffRowType.ADDED -> c.statusOk
                                    DiffRowType.REMOVED -> c.statusErr
                                    DiffRowType.HUNK -> c.inkSubtle
                                    DiffRowType.CONTEXT -> c.ink
                                }
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(bg)
                                        .horizontalScroll(hScroll)
                                        .padding(horizontal = 8.dp, vertical = 2.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(
                                        text = "${row.oldLine?.toString()?.padStart(3) ?: "   "} ${row.newLine?.toString()?.padStart(3) ?: "   "} $prefix ${row.text}",
                                        fontFamily = MonoFontFamily,
                                        fontSize = 12.sp,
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
                    val hScroll = rememberScrollState()
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(horizontal = 12.dp),
                        contentPadding = PaddingValues(bottom = 16.dp),
                    ) {
                        items(rawLines.size) { idx ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(hScroll)
                                    .padding(horizontal = 6.dp, vertical = 1.dp),
                            ) {
                                Text(
                                    text = "${(idx + 1).toString().padStart(3)}  ${rawLines[idx]}",
                                    fontFamily = MonoFontFamily,
                                    fontSize = 12.sp,
                                    color = c.ink,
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
        AlertDialog(
            onDismissRequest = onClearInspectVersion,
            containerColor = c.surface,
            title = { Text("Published Config v${detail.version}", fontFamily = MonoFontFamily) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Hash: ${detail.hash.take(16)} · ${Formatters.relativeTime(detail.createdAt)}",
                        style = MaterialTheme.typography.labelSmall,
                        fontFamily = MonoFontFamily,
                        color = c.inkMuted,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("firewall" to "Firewall", "ethers" to "Ethers").forEach { (key, label) ->
                                FilterChip(
                                    selected = inspectTab == key,
                                    onClick = { inspectTab = key },
                                    label = { Text(label) },
                                )
                            }
                        }
                        IconButton(onClick = {
                            clipboard.setText(AnnotatedString(inspectText))
                            onNotify("Copied v${detail.version} $inspectTab")
                        }) {
                            Icon(Icons.Outlined.ContentCopy, contentDescription = "Copy $inspectTab", tint = c.inkMuted)
                        }
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 280.dp)
                            .verticalScroll(rememberScrollState())
                            .horizontalScroll(rememberScrollState())
                            .background(c.canvas, RoundedCornerShape(8.dp))
                            .padding(10.dp),
                    ) {
                        Text(
                            text = inspectText,
                            fontFamily = MonoFontFamily,
                            fontSize = 11.sp,
                            color = c.ink,
                            softWrap = false,
                        )
                    }
                }
            },
            confirmButton = {
                if (detail.restorable) {
                    Button(
                        onClick = { confirmApplyVersion = detail.version },
                        colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = c.onAccent),
                    ) {
                        Text("Apply v${detail.version}")
                    }
                }
            },
            dismissButton = {
                TextButton(onClick = onClearInspectVersion) {
                    Text("Close", color = c.inkMuted)
                }
            },
        )
    }

    confirmApplyVersion?.let { v ->
        ConfirmActionDialog(
            title = "Apply Published Config v$v?",
            message = "Restores devices, groups, template, and Allow All Mode from v$v, discards unpublished drafts, and publishes a new version.",
            confirmLabel = "Apply v$v",
            onConfirm = {
                onApplyVersion(v)
                confirmApplyVersion = null
            },
            onDismiss = { confirmApplyVersion = null },
        )
    }
}
