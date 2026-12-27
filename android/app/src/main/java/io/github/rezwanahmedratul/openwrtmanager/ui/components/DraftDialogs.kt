package io.github.rezwanahmedratul.openwrtmanager.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.DraftActionListItem
import io.github.rezwanahmedratul.openwrtmanager.domain.Formatters
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DraftHistoryBottomSheet(
    actions: List<DraftActionListItem>,
    onDismiss: () -> Unit,
    onDiscard: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    var confirmDiscard by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = c.surfaceContainerLow,
        contentColor = c.onSurface,
        shape = RoundedCornerShape(topStart = r.xl, topEnd = r.xl),
        dragHandle = {
            Box(
                modifier = Modifier
                    .padding(top = s.md, bottom = s.xs)
                    .size(width = 36.dp, height = 4.dp)
                    .clip(CircleShape)
                    .background(c.outlineStrong.copy(alpha = 0.6f)),
            )
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = s.pageMargin)
                .padding(bottom = s.xl),
            verticalArrangement = Arrangement.spacedBy(s.md),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Local Changes",
                    style = MaterialTheme.typography.headlineMedium,
                    color = c.onSurface,
                )
                if (actions.isNotEmpty()) {
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(c.dangerContainer.copy(alpha = if (c.isDark) 0.55f else 1f))
                            .clickable { confirmDiscard = true }
                            .padding(horizontal = s.md, vertical = 6.dp),
                    ) {
                        Text(
                            text = "Discard",
                            style = MaterialTheme.typography.labelMedium,
                            color = c.onDangerContainer,
                        )
                    }
                }
            }

            if (actions.isEmpty()) {
                Text(
                    text = "No unpublished local changes.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.onSurfaceSecondary,
                    modifier = Modifier.padding(vertical = s.lg),
                )
            } else {
                LazyColumn(
                    modifier = Modifier.heightIn(max = 360.dp),
                    verticalArrangement = Arrangement.spacedBy(s.sm),
                ) {
                    items(actions, key = { it.id }) { item ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(r.md))
                                .background(c.surfaceContainerHigh)
                                .padding(s.md),
                            verticalArrangement = Arrangement.spacedBy(s.xs),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(s.sm),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = item.summary,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (item.undone) c.onSurfaceMuted else c.onSurface,
                                    modifier = Modifier.weight(1f),
                                )
                                Box(
                                    modifier = Modifier
                                        .clip(CircleShape)
                                        .background(
                                            if (item.undone) c.warningContainer else c.primaryContainer,
                                        )
                                        .padding(horizontal = s.sm, vertical = 3.dp),
                                ) {
                                    Text(
                                        text = if (item.undone) "Undone" else "Local",
                                        style = StitchMonoText.xs,
                                        color = if (item.undone) c.onWarningContainer else c.onPrimaryContainer,
                                    )
                                }
                            }
                            Text(
                                text = "${item.actorName ?: item.actorLabel ?: "Operator"} · ${Formatters.relativeTime(item.createdAt)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.onSurfaceMuted,
                            )
                        }
                    }
                }
            }
        }
    }

    if (confirmDiscard) {
        ConfirmActionDialog(
            title = "Discard local changes?",
            message = "Discards all ${actions.size} local unpublished change${if (actions.size == 1) "" else "s"} and clears Undo/Redo history.",
            confirmLabel = "Discard",
            isDestructive = true,
            onConfirm = {
                confirmDiscard = false
                onDiscard()
            },
            onDismiss = { confirmDiscard = false },
        )
    }
}

data class MoreMenuItem(
    val title: String,
    val subtitle: String,
    val icon: ImageVector,
    val onClick: () -> Unit,
)

@Composable
fun ConfirmActionDialog(
    title: String,
    message: String,
    confirmLabel: String,
    isDestructive: Boolean = false,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current

    StitchDialogCard(
        title = title,
        onDismiss = onDismiss,
        scrollable = false,
    ) {
        Text(
            text = message,
            style = MaterialTheme.typography.bodyMedium,
            color = c.onSurfaceSecondary,
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min),
            horizontalArrangement = Arrangement.spacedBy(s.md),
        ) {
            OutlinedButton(
                onClick = onDismiss,
                shape = CircleShape,
                border = BorderStroke(1.dp, c.outlineSubtle),
                contentPadding = PaddingValues(horizontal = s.md, vertical = s.sm),
                colors = ButtonDefaults.outlinedButtonColors(
                    containerColor = c.surfaceContainerHigh,
                    contentColor = c.onSurface,
                ),
                modifier = Modifier
                    .weight(1f)
                    .defaultMinSize(minHeight = 48.dp)
                    .fillMaxHeight(),
            ) {
                Text(
                    text = "Cancel",
                    style = MaterialTheme.typography.labelLarge,
                    textAlign = TextAlign.Center,
                )
            }
            Button(
                onClick = onConfirm,
                shape = CircleShape,
                contentPadding = PaddingValues(horizontal = s.md, vertical = s.sm),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isDestructive) c.danger else c.primary,
                    contentColor = if (isDestructive) c.onDanger else c.onPrimary,
                ),
                modifier = Modifier
                    .weight(1f)
                    .defaultMinSize(minHeight = 48.dp)
                    .fillMaxHeight(),
            ) {
                Text(
                    text = confirmLabel,
                    style = MaterialTheme.typography.labelLarge,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
fun UpdatePromptDialog(
    versionName: String,
    currentVersionName: String,
    isDownloading: Boolean,
    isVerifying: Boolean,
    awaitingInstallPermission: Boolean,
    bytesDownloaded: Long,
    totalBytes: Long,
    errorMessage: String?,
    hasAnyLocalEdits: Boolean,
    onConfirmDownload: () -> Unit,
    onCancelDownload: () -> Unit,
    onLater: () -> Unit,
    onSkipVersion: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val cleanCurrent = currentVersionName.removeSuffix("-debug")

    val title = when {
        isVerifying -> "Verifying update"
        isDownloading -> "Downloading update"
        awaitingInstallPermission -> "Allow app installs"
        else -> "Update available"
    }

    val dismissAction: () -> Unit = when {
        isDownloading || isVerifying -> onCancelDownload
        else -> onLater
    }

    StitchDialogCard(
        title = title,
        onDismiss = dismissAction,
        scrollable = false,
    ) {
        when {
            isDownloading || isVerifying -> {
                val hasProgress = isDownloading && totalBytes > 0L
                val progress = if (hasProgress) {
                    (bytesDownloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f)
                } else {
                    0f
                }
                val pct = if (hasProgress) {
                    ((bytesDownloaded * 100L) / totalBytes).coerceIn(0L, 100L)
                } else {
                    0L
                }
                Text(
                    text = when {
                        isVerifying -> "Verifying SHA-256 checksum for v$versionName…"
                        hasProgress -> "Downloading v$versionName… $pct%"
                        else -> "Downloading v$versionName…"
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.onSurfaceSecondary,
                )
                if (hasProgress) {
                    LinearProgressIndicator(
                        progress = { progress },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(8.dp)
                            .clip(CircleShape),
                        color = c.primary,
                        trackColor = c.surfaceContainerHighest,
                        strokeCap = StrokeCap.Round,
                    )
                } else {
                    LinearProgressIndicator(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(8.dp)
                            .clip(CircleShape),
                        color = c.primary,
                        trackColor = c.surfaceContainerHighest,
                        strokeCap = StrokeCap.Round,
                    )
                }
                OutlinedButton(
                    onClick = onCancelDownload,
                    shape = CircleShape,
                    border = BorderStroke(1.dp, c.outlineSubtle),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = c.surfaceContainerHigh,
                        contentColor = c.onSurface,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                ) {
                    Text("Cancel", style = MaterialTheme.typography.labelLarge)
                }
            }

            awaitingInstallPermission -> {
                Text(
                    text = "Allow \"Install unknown apps\" for OpenWrt Access in Settings to install v$versionName.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.onSurfaceSecondary,
                )
                if (!errorMessage.isNullOrBlank()) {
                    ErrorBanner(message = errorMessage)
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(s.md),
                ) {
                    OutlinedButton(
                        onClick = onLater,
                        shape = CircleShape,
                        border = BorderStroke(1.dp, c.outlineSubtle),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = c.surfaceContainerHigh,
                            contentColor = c.onSurface,
                        ),
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                    ) {
                        Text("Later", style = MaterialTheme.typography.labelLarge)
                    }
                    Button(
                        onClick = onOpenSettings,
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = c.primary,
                            contentColor = c.onPrimary,
                        ),
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                    ) {
                        Text("Open Settings", style = MaterialTheme.typography.labelLarge)
                    }
                }
            }

            else -> {
                Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                    Text(
                        text = "Version v$versionName is ready (current: v$cleanCurrent).",
                        style = MaterialTheme.typography.bodyMedium,
                        color = c.onSurfaceSecondary,
                    )
                    if (hasAnyLocalEdits) {
                        WarningBanner(
                            message = "Applying this update restarts the app and discards your unpublished local changes.",
                        )
                    }
                    if (!errorMessage.isNullOrBlank()) {
                        ErrorBanner(message = errorMessage)
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                    Button(
                        onClick = onConfirmDownload,
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = c.primary,
                            contentColor = c.onPrimary,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp),
                    ) {
                        Text("Yes, download and apply", style = MaterialTheme.typography.labelLarge)
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(s.md),
                    ) {
                        OutlinedButton(
                            onClick = onLater,
                            shape = CircleShape,
                            border = BorderStroke(1.dp, c.outlineSubtle),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = c.surfaceContainerHigh,
                                contentColor = c.onSurface,
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp),
                        ) {
                            Text("Later", style = MaterialTheme.typography.labelLarge)
                        }
                        OutlinedButton(
                            onClick = onSkipVersion,
                            shape = CircleShape,
                            border = BorderStroke(1.dp, c.outlineSubtle),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = c.surfaceContainer,
                                contentColor = c.onSurfaceSecondary,
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp),
                        ) {
                            Text("Skip this version", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }
        }
    }
}
