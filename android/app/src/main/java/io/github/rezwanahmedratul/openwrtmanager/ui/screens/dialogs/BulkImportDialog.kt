package io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.UploadFile
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchDialogCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchSwitch
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchTextInput
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText
import kotlinx.coroutines.launch

@Composable
fun BulkImportDialog(
    account: Account,
    groups: List<Group>,
    defaultGroupId: String?,
    onRunImport: suspend (text: String, groupId: String?, enabled: Boolean, dryRun: Boolean) -> Result<BulkImportResponse>,
    onDismiss: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val admin = Rbac.isAdmin(account)
    val manageableGroups = remember(groups, account) {
        groups.filter { Rbac.canManageGroup(account, it.id) }
    }

    var text by remember { mutableStateOf("") }
    var fileLabel by remember { mutableStateOf<String?>(null) }
    var selectedGroupId by remember {
        mutableStateOf(
            defaultGroupId?.takeIf { id -> manageableGroups.any { it.id == id } }
                ?: if (admin) null else manageableGroups.firstOrNull()?.id
        )
    }
    var enabled by remember { mutableStateOf(true) }
    var report by remember { mutableStateOf<BulkImportResponse?>(null) }
    var running by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            runCatching {
                context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
            }.onSuccess { content ->
                text = content
                fileLabel = uri.lastPathSegment ?: "Selected file"
                report = null
            }.onFailure {
                error = it.message ?: "Unable to read file"
            }
        }
    }

    val validCount = remember(text) {
        Validators.parseBulkImportLines(text).count { it.error == null }
    }

    StitchDialogCard(
        title = "Bulk Import",
        onDismiss = onDismiss,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(s.lg)) {
            // Dashed File Picker matching Stitch Bulk Import
            Column(verticalArrangement = Arrangement.spacedBy(s.xs)) {
                Text(
                    text = "Source File",
                    style = MaterialTheme.typography.labelMedium,
                    color = c.onSurface,
                )
                val dashColor = c.outlineStrong
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .clip(RoundedCornerShape(r.md))
                        .background(c.canvas)
                        .drawBehind {
                            drawRoundRect(
                                color = dashColor,
                                cornerRadius = CornerRadius(r.md.toPx(), r.md.toPx()),
                                style = Stroke(
                                    width = 1.dp.toPx(),
                                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f), 0f),
                                ),
                            )
                        }
                        .clickable { filePicker.launch(arrayOf("text/*", "*/*")) }
                        .padding(horizontal = s.md, vertical = s.sm),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(s.sm),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.UploadFile,
                            contentDescription = null,
                            tint = c.onSurfaceSecondary,
                            modifier = Modifier.size(18.dp),
                        )
                        Text(
                            text = fileLabel ?: "Choose CSV or TXT file",
                            style = MaterialTheme.typography.bodySmall,
                            color = c.onSurfaceSecondary,
                            maxLines = 1,
                        )
                    }
                    Text(
                        text = "Browse",
                        style = MaterialTheme.typography.labelSmall,
                        color = c.onSurfaceMuted,
                    )
                }
            }

            // Paste MAC & Name List
            StitchTextInput(
                value = text,
                onValueChange = {
                    text = it
                    report = null
                },
                label = "Paste MAC & Name List",
                placeholder = "AA:BB:CC:DD:EE:FF Living_Room_TV",
                singleLine = false,
                minHeight = 112.dp,
                containerColor = c.canvas,
                textStyle = StitchMonoText.sm,
            )

            // Target Group Selector
            Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                Text(
                    text = "Target Group",
                    style = MaterialTheme.typography.labelMedium,
                    color = c.onSurface,
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(s.sm)) {
                    if (admin) {
                        item {
                            ImportGroupChip(
                                label = "Ungrouped",
                                selected = selectedGroupId == null,
                                onClick = { selectedGroupId = null },
                            )
                        }
                    }
                    items(manageableGroups, key = { it.id }) { g ->
                        ImportGroupChip(
                            label = g.name,
                            selected = selectedGroupId == g.id,
                            onClick = { selectedGroupId = g.id },
                        )
                    }
                }
            }

            // Allow Imported Devices Switch Card
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(r.md))
                    .background(c.canvas)
                    .border(1.dp, c.outline, RoundedCornerShape(r.md))
                    .padding(horizontal = s.md, vertical = s.md),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = s.md),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = "Allow imported devices",
                        style = MaterialTheme.typography.titleMedium,
                        color = c.onSurface,
                    )
                    Text(
                        text = "Grant WAN access immediately on import",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.onSurfaceSecondary,
                    )
                }
                StitchSwitch(
                    checked = enabled,
                    onCheckedChange = { enabled = it },
                )
            }

            // Dry-Run Validation Report
            report?.let { res ->
                val valid = res.report.count { it.status == "valid" }
                val skipped = res.report.size - valid
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(r.md))
                        .background(c.canvas)
                        .border(1.dp, c.outline, RoundedCornerShape(r.md))
                        .padding(s.md),
                    verticalArrangement = Arrangement.spacedBy(s.xs),
                ) {
                    Text(
                        text = "Dry run: $valid valid · $skipped skipped",
                        style = MaterialTheme.typography.labelMedium,
                        color = c.onSurface,
                    )
                    res.report.take(8).forEach { line ->
                        Text(
                            text = "L${line.lineNumber}: ${line.mac.orEmpty().ifBlank { "?" }} ${line.name} — ${line.status}",
                            style = StitchMonoText.xs,
                            color = if (line.status == "valid") c.success else c.warning,
                        )
                    }
                }
            }

            if (running) {
                Text(
                    text = "Checking for duplicates…",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.onSurfaceSecondary,
                )
            }

            if (!error.isNullOrBlank()) {
                ErrorBanner(error!!)
            }

            // Validate + Cancel / Import Actions
            OutlinedButton(
                onClick = {
                    running = true
                    error = null
                    scope.launch {
                        onRunImport(text, selectedGroupId, enabled, true)
                            .onSuccess { report = it }
                            .onFailure { error = it.message ?: "Validation failed" }
                        running = false
                    }
                },
                enabled = !running && text.isNotBlank(),
                shape = RoundedCornerShape(r.md),
                border = BorderStroke(1.dp, c.outlineStrong),
                colors = ButtonDefaults.outlinedButtonColors(
                    containerColor = c.canvas,
                    contentColor = c.onSurface,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(40.dp),
            ) {
                Text("Validate", style = MaterialTheme.typography.labelMedium)
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(s.sm),
            ) {
                OutlinedButton(
                    onClick = onDismiss,
                    enabled = !running,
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
                    Text("Cancel", style = MaterialTheme.typography.labelLarge)
                }
                Button(
                    onClick = {
                        running = true
                        error = null
                        scope.launch {
                            onRunImport(text, selectedGroupId, enabled, false)
                                .onSuccess { onDismiss() }
                                .onFailure { error = it.message ?: "Import failed" }
                            running = false
                        }
                    },
                    enabled = !running && text.isNotBlank(),
                    shape = RoundedCornerShape(r.md),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = c.primary,
                        contentColor = c.onPrimary,
                        disabledContainerColor = c.surfaceElevated,
                        disabledContentColor = c.onSurfaceMuted,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp),
                ) {
                    val label = when {
                        running -> "Importing…"
                        validCount > 0 -> "Import $validCount"
                        else -> "Import"
                    }
                    Text(label, style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

@Composable
private fun ImportGroupChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    Box(
        modifier = Modifier
            .heightIn(min = 36.dp)
            .clip(CircleShape)
            .background(if (selected) c.surfaceElevated else c.canvas)
            .border(1.dp, if (selected) c.outlineStrong else c.outline, CircleShape)
            .clickable(onClick = onClick)
            .padding(horizontal = s.md, vertical = s.xs),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = if (selected) c.onSurface else c.onSurfaceSecondary,
            maxLines = 1,
        )
    }
}
