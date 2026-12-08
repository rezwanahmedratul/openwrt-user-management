package io.github.rezwanahmedratul.openwrtmanager.ui.components

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.filled.Code
import androidx.compose.material.icons.filled.Devices
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import io.github.rezwanahmedratul.openwrtmanager.domain.Account
import io.github.rezwanahmedratul.openwrtmanager.domain.DraftActionListItem
import io.github.rezwanahmedratul.openwrtmanager.domain.Formatters
import io.github.rezwanahmedratul.openwrtmanager.domain.Validators
import io.github.rezwanahmedratul.openwrtmanager.ui.AppRoute
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.MonoFontFamily
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText


@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DraftHistoryBottomSheet(
    actions: List<DraftActionListItem>,
    loading: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onDiscard: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    var confirmDiscard by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = c.surface,
        contentColor = c.onSurface,
        shape = RoundedCornerShape(topStart = r.xl, topEnd = r.xl),
        dragHandle = {
            Box(
                modifier = Modifier
                    .padding(top = s.md, bottom = s.xs)
                    .size(width = 32.dp, height = 4.dp)
                    .clip(CircleShape)
                    .background(c.outlineStrong),
            )
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = s.lg)
                .padding(bottom = s.xl),
            verticalArrangement = Arrangement.spacedBy(s.md),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Local Changes", style = MaterialTheme.typography.headlineMedium, color = c.onSurface)
                if (actions.isNotEmpty()) {
                    TextButton(onClick = { confirmDiscard = true }) {
                        Text("Discard", style = MaterialTheme.typography.labelMedium, color = c.danger)
                    }
                }
            }

            if (loading && actions.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = s.xl),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.dp, color = c.primary)
                }
            } else if (error != null) {
                ErrorBanner(error)
            } else if (actions.isEmpty()) {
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
                                .background(c.canvas)
                                .border(1.dp, c.outline, RoundedCornerShape(r.md))
                                .padding(s.md),
                            verticalArrangement = Arrangement.spacedBy(s.xs),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = item.summary,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (item.undone) c.onSurfaceMuted else c.onSurface,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(
                                    text = if (item.undone) "Undone" else "Local",
                                    style = StitchMonoText.xs,
                                    color = if (item.undone) c.warning else c.onSurfaceSecondary,
                                )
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

@OptIn(ExperimentalMaterial3Api::class)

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
    val r = LocalStitchRadii.current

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
                shape = RoundedCornerShape(r.md),
                border = BorderStroke(1.dp, c.outlineStrong),
                contentPadding = PaddingValues(horizontal = s.md, vertical = s.sm),
                colors = ButtonDefaults.outlinedButtonColors(
                    containerColor = c.surfaceElevated,
                    contentColor = c.onSurface,
                ),
                modifier = Modifier
                    .weight(1f)
                    .defaultMinSize(minHeight = 44.dp)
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
                shape = RoundedCornerShape(r.md),
                contentPadding = PaddingValues(horizontal = s.md, vertical = s.sm),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isDestructive) c.dangerContainer else c.primary,
                    contentColor = if (isDestructive) c.onDangerContainer else c.onPrimary,
                ),
                modifier = Modifier
                    .weight(1f)
                    .defaultMinSize(minHeight = 44.dp)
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
    val r = LocalStitchRadii.current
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
                        modifier = Modifier.fillMaxWidth(),
                        color = c.primary,
                        trackColor = c.surfaceElevated,
                    )
                } else {
                    LinearProgressIndicator(
                        modifier = Modifier.fillMaxWidth(),
                        color = c.primary,
                        trackColor = c.surfaceElevated,
                    )
                }
                OutlinedButton(
                    onClick = onCancelDownload,
                    shape = RoundedCornerShape(r.md),
                    border = BorderStroke(1.dp, c.outlineStrong),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = c.surfaceElevated,
                        contentColor = c.onSurface,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(44.dp),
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
                    Text(
                        text = errorMessage,
                        style = MaterialTheme.typography.bodySmall,
                        color = c.danger,
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(s.md),
                ) {
                    OutlinedButton(
                        onClick = onLater,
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
                        Text("Later", style = MaterialTheme.typography.labelLarge)
                    }
                    Button(
                        onClick = onOpenSettings,
                        shape = RoundedCornerShape(r.md),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = c.primary,
                            contentColor = c.onPrimary,
                        ),
                        modifier = Modifier
                            .weight(1f)
                            .height(44.dp),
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
                        Text(
                            text = "Warning: Applying this update restarts the app and discards your unpublished local changes.",
                            style = MaterialTheme.typography.bodySmall,
                            color = c.danger,
                        )
                    }
                    if (!errorMessage.isNullOrBlank()) {
                        Text(
                            text = errorMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = c.danger,
                        )
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                    Button(
                        onClick = onConfirmDownload,
                        shape = RoundedCornerShape(r.md),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = c.primary,
                            contentColor = c.onPrimary,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(44.dp),
                    ) {
                        Text("Yes, download and apply", style = MaterialTheme.typography.labelLarge)
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(s.md),
                    ) {
                        OutlinedButton(
                            onClick = onLater,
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
                            Text("Later", style = MaterialTheme.typography.labelLarge)
                        }
                        OutlinedButton(
                            onClick = onSkipVersion,
                            shape = RoundedCornerShape(r.md),
                            border = BorderStroke(1.dp, c.outline),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = c.surface,
                                contentColor = c.onSurfaceSecondary,
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .height(44.dp),
                        ) {
                            Text("Skip this version", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }
        }
    }
}

