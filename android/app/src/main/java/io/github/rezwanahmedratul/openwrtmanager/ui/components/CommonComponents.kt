package io.github.rezwanahmedratul.openwrtmanager.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.rezwanahmedratul.openwrtmanager.domain.DraftActionListItem
import io.github.rezwanahmedratul.openwrtmanager.domain.Formatters
import io.github.rezwanahmedratul.openwrtmanager.domain.Validators
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalOpenWrtColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.MonoFontFamily

@Composable
fun HairlineCard(
    modifier: Modifier = Modifier,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    val c = LocalOpenWrtColors.current
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.hairline),
        tonalElevation = 0.dp,
        shadowElevation = 0.dp,
    ) {
        Column(modifier = Modifier.padding(contentPadding), content = content)
    }
}

@Composable
fun StatusDotLabel(
    label: String,
    dotColor: Color,
    modifier: Modifier = Modifier,
) {
    val c = LocalOpenWrtColors.current
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            modifier = Modifier
                .size(7.dp)
                .clip(CircleShape)
                .background(dotColor),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = c.inkMuted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun ErrorBanner(
    message: String,
    modifier: Modifier = Modifier,
) {
    val c = LocalOpenWrtColors.current
    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(c.surface2)
            .border(1.dp, c.statusErr.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
            .padding(horizontal = 14.dp, vertical = 12.dp),
    ) {
        Text(
            text = message,
            style = MaterialTheme.typography.bodySmall,
            color = c.statusErr,
        )
    }
}

@Composable
fun EmptyStateCard(
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
) {
    val c = LocalOpenWrtColors.current
    HairlineCard(modifier = modifier) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(title, style = MaterialTheme.typography.titleMedium, color = c.ink)
            Text(
                subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = c.inkMuted,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/**
 * 6-segment MAC address input mirroring web MacSegmentInput with auto-advance and Smart Paste
 * (`<MAC> <Name>`, `<Name> <MAC>`, or raw 12-hex / hyphen / colon MAC strings).
 */
@Composable
fun MacSegmentInput(
    octets: List<String>,
    onOctetsChange: (List<String>) -> Unit,
    onSmartPasteName: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = LocalOpenWrtColors.current
    val focusRequesters = remember { List(6) { FocusRequester() } }

    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        for (index in 0 until 6) {
            val value = octets.getOrElse(index) { "" }
            BasicTextField(
                value = value,
                onValueChange = { incoming ->
                    if (incoming.length > 2) {
                        val smart = Validators.parseSmartPaste(incoming)
                        if (smart.mac != null) {
                            onOctetsChange(smart.octets)
                            if (!smart.name.isNullOrBlank()) {
                                onSmartPasteName(smart.name)
                            }
                            return@BasicTextField
                        }
                        val cleaned = incoming.replace(Regex("[^0-9A-Fa-f]"), "").uppercase()
                        if (cleaned.length > 2) {
                            val next = octets.toMutableList()
                            var cursor = index
                            var offset = 0
                            while (cursor < 6 && offset < cleaned.length) {
                                val chunk = cleaned.substring(offset, minOf(offset + 2, cleaned.length))
                                next[cursor] = chunk
                                cursor++
                                offset += 2
                            }
                            onOctetsChange(next)
                            focusRequesters[minOf(cursor, 5)].requestFocus()
                            return@BasicTextField
                        }
                    }

                    val hex = incoming.replace(Regex("[^0-9A-Fa-f]"), "").uppercase().take(2)
                    val next = octets.toMutableList()
                    next[index] = hex
                    onOctetsChange(next)
                    if (hex.length == 2 && index < 5) {
                        focusRequesters[index + 1].requestFocus()
                    } else if (hex.isEmpty() && value.isNotEmpty() && index > 0) {
                        focusRequesters[index - 1].requestFocus()
                    }
                },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Characters,
                    keyboardType = KeyboardType.Ascii,
                ),
                textStyle = TextStyle(
                    fontFamily = MonoFontFamily,
                    fontWeight = FontWeight.Medium,
                    fontSize = 14.sp,
                    color = c.ink,
                    textAlign = TextAlign.Center,
                ),
                cursorBrush = SolidColor(c.accent),
                modifier = Modifier
                    .weight(1f)
                    .height(46.dp)
                    .focusRequester(focusRequesters[index])
                    .clip(RoundedCornerShape(10.dp))
                    .background(c.canvas)
                    .border(1.dp, c.hairlineStrong, RoundedCornerShape(10.dp)),
                decorationBox = { inner ->
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (value.isEmpty()) {
                            Text(
                                text = "00",
                                fontFamily = MonoFontFamily,
                                fontSize = 14.sp,
                                color = c.inkSubtle.copy(alpha = 0.5f),
                            )
                        }
                        inner()
                    }
                },
            )
            if (index < 5) {
                Text(
                    text = ":",
                    fontFamily = MonoFontFamily,
                    color = c.inkSubtle,
                    fontSize = 14.sp,
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DraftHistoryBottomSheet(
    actions: List<DraftActionListItem>,
    loading: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onRefresh: () -> Unit,
) {
    val c = LocalOpenWrtColors.current
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = c.surface,
        contentColor = c.ink,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Draft History", style = MaterialTheme.typography.titleMedium, color = c.ink)
                TextButton(onClick = onRefresh) {
                    Text("Refresh", color = c.inkMuted)
                }
            }

            if (loading && actions.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 24.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.dp)
                }
            } else if (error != null) {
                ErrorBanner(error)
            } else if (actions.isEmpty()) {
                Text(
                    "No unpublished draft actions.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.inkMuted,
                    modifier = Modifier.padding(vertical = 16.dp),
                )
            } else {
                LazyColumn(
                    modifier = Modifier.heightIn(max = 360.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items(actions, key = { it.id }) { item ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(c.canvas)
                                .border(1.dp, c.hairline, RoundedCornerShape(12.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = item.summary,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (item.undone) c.inkSubtle else c.ink,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(
                                    text = if (item.undone) "Undone" else "#${item.seq}",
                                    style = MaterialTheme.typography.labelSmall,
                                    fontFamily = MonoFontFamily,
                                    color = if (item.undone) c.statusWarn else c.inkMuted,
                                )
                            }
                            Text(
                                text = "${item.actorName ?: item.actorLabel ?: "Operator"} · ${Formatters.relativeTime(item.createdAt)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.inkSubtle,
                            )
                            if (!item.blockedReason.isNullOrBlank()) {
                                Text(
                                    text = item.blockedReason,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.statusWarn,
                                )
                            }
                        }
                    }
                }
            }
        }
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
fun MoreMenuBottomSheet(
    items: List<MoreMenuItem>,
    onDismiss: () -> Unit,
) {
    val c = LocalOpenWrtColors.current
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = c.surface,
        contentColor = c.ink,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                text = "More",
                style = MaterialTheme.typography.titleMedium,
                color = c.ink,
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
            )
            items.forEach { item ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .clickable {
                            onDismiss()
                            item.onClick()
                        }
                        .padding(horizontal = 12.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Icon(item.icon, contentDescription = null, tint = c.ink)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(item.title, style = MaterialTheme.typography.bodyMedium, color = c.ink)
                        Text(item.subtitle, style = MaterialTheme.typography.bodySmall, color = c.inkMuted)
                    }
                    Icon(
                        Icons.Outlined.ChevronRight,
                        contentDescription = null,
                        tint = c.inkSubtle,
                    )
                }
            }
        }
    }
}

@Composable
fun ConfirmActionDialog(
    title: String,
    message: String,
    confirmLabel: String,
    isDestructive: Boolean = false,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    val c = LocalOpenWrtColors.current
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = c.surface,
        titleContentColor = c.ink,
        textContentColor = c.inkMuted,
        title = { Text(title, style = MaterialTheme.typography.titleMedium) },
        text = { Text(message, style = MaterialTheme.typography.bodyMedium) },
        confirmButton = {
            Button(
                onClick = onConfirm,
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isDestructive) c.statusErr else c.accent,
                    contentColor = if (isDestructive) Color.White else c.onAccent,
                ),
            ) {
                Text(confirmLabel)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel", color = c.inkMuted)
            }
        },
    )
}
