package io.github.rezwanahmedratul.openwrtmanager.ui.screens.dialogs

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchDialogCard
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchSwitch
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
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
    val cs = MaterialTheme.colorScheme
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
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            // Dashed tonal file picker
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "SOURCE FILE",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                )
                val dashColor = cs.outlineVariant
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .clip(RoundedCornerShape(20.dp))
                        .background(cs.surfaceContainerHigh)
                        .drawBehind {
                            drawRoundRect(
                                color = dashColor,
                                cornerRadius = CornerRadius(20.dp.toPx(), 20.dp.toPx()),
                                style = Stroke(
                                    width = 1.dp.toPx(),
                                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f), 0f),
                                ),
                            )
                        }
                        .clickable { filePicker.launch(arrayOf("text/*", "*/*")) }
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = 8.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .clip(CircleShape)
                                .background(cs.surfaceContainerHighest),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.UploadFile,
                                contentDescription = null,
                                tint = cs.primary,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                        Text(
                            text = fileLabel ?: "Choose CSV or TXT file",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Surface(
                        shape = CircleShape,
                        color = cs.surfaceContainerHighest,
                    ) {
                        Text(
                            text = "Browse",
                            style = MaterialTheme.typography.labelSmall,
                            color = cs.onSurface,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        )
                    }
                }
            }

            // Paste MAC & Name List
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "PASTE MAC & NAME LIST",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                )
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 112.dp)
                        .clip(RoundedCornerShape(20.dp))
                        .background(cs.surfaceContainerHigh)
                        .padding(14.dp),
                ) {
                    if (text.isEmpty()) {
                        Text(
                            text = "AA:BB:CC:DD:EE:FF Living_Room_TV",
                            style = StitchMonoText.sm,
                            color = cs.onSurfaceVariant.copy(alpha = 0.7f),
                        )
                    }
                    BasicTextField(
                        value = text,
                        onValueChange = {
                            text = it
                            report = null
                        },
                        textStyle = StitchMonoText.sm.copy(color = cs.onSurface),
                        cursorBrush = SolidColor(cs.primary),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 84.dp),
                    )
                }
            }

            // Target Group Selector
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "TARGET GROUP",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = cs.onSurfaceVariant,
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (admin) {
                        item {
                            ImportPillChip(
                                label = "Ungrouped",
                                selected = selectedGroupId == null,
                                onClick = { selectedGroupId = null },
                            )
                        }
                    }
                    items(manageableGroups, key = { it.id }) { g ->
                        ImportPillChip(
                            label = g.name,
                            selected = selectedGroupId == g.id,
                            onClick = { selectedGroupId = g.id },
                        )
                    }
                }
            }

            // Allow Imported Devices Switch Card
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                color = cs.surfaceContainerHigh,
                tonalElevation = 0.dp,
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = "Allow imported devices",
                            style = MaterialTheme.typography.titleMedium,
                            color = cs.onSurface,
                        )
                        Text(
                            text = "Grant WAN access immediately on import",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant,
                        )
                    }
                    StitchSwitch(
                        checked = enabled,
                        onCheckedChange = { enabled = it },
                    )
                }
            }

            // Dry-Run Validation Report
            report?.let { res ->
                val valid = res.report.count { it.status == "valid" }
                val skipped = res.report.size - valid
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    color = cs.surfaceContainerLowest,
                    tonalElevation = 0.dp,
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            text = "Dry run: $valid valid · $skipped skipped",
                            style = MaterialTheme.typography.labelMedium,
                            color = cs.onSurface,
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
            }

            if (running) {
                Text(
                    text = "Checking for duplicates…",
                    style = MaterialTheme.typography.bodySmall,
                    color = cs.onSurfaceVariant,
                )
            }

            if (!error.isNullOrBlank()) {
                ErrorBanner(error!!)
            }

            // Validate pill button + Cancel / Import row
            Button(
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
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = cs.surfaceContainerHigh,
                    contentColor = cs.onSurface,
                    disabledContainerColor = cs.surfaceContainerHigh.copy(alpha = 0.6f),
                    disabledContentColor = cs.onSurfaceVariant.copy(alpha = 0.55f),
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(44.dp),
            ) {
                Text("Validate List", style = MaterialTheme.typography.labelLarge)
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Button(
                    onClick = onDismiss,
                    enabled = !running,
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = cs.surfaceContainerHighest,
                        contentColor = cs.onSurface,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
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
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = cs.primaryContainer,
                        contentColor = cs.onPrimaryContainer,
                        disabledContainerColor = cs.surfaceContainerHigh,
                        disabledContentColor = cs.onSurfaceVariant.copy(alpha = 0.55f),
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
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
private fun ImportPillChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val cs = MaterialTheme.colorScheme
    Surface(
        modifier = Modifier
            .heightIn(min = 36.dp)
            .clip(CircleShape)
            .clickable(onClick = onClick),
        shape = CircleShape,
        color = if (selected) cs.primaryContainer else cs.surfaceContainerHigh,
        tonalElevation = 0.dp,
    ) {
        Box(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = if (selected) cs.onPrimaryContainer else cs.onSurfaceVariant,
                maxLines = 1,
            )
        }
    }
}
