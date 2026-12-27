package io.github.rezwanahmedratul.openwrtmanager.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing

@Composable
fun StitchCard(
    modifier: Modifier = Modifier,
    backgroundColor: Color = LocalStitchColors.current.surface,
    borderColor: Color = if (LocalStitchColors.current.isDark) {
        Color.Transparent
    } else {
        LocalStitchColors.current.outlineSubtle
    },
    contentPadding: PaddingValues = PaddingValues(16.dp),
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val r = LocalStitchRadii.current
    val shape = RoundedCornerShape(r.lg)
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .then(
                if (onClick != null) {
                    Modifier.clip(shape).clickable(onClick = onClick)
                } else {
                    Modifier
                }
            ),
        shape = shape,
        color = backgroundColor,
        border = if (borderColor.alpha > 0f) BorderStroke(1.dp, borderColor) else null,
        tonalElevation = 0.dp,
        shadowElevation = 0.dp,
    ) {
        Column(modifier = Modifier.padding(contentPadding), content = content)
    }
}

@Composable
fun StitchSwitch(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val c = LocalStitchColors.current
    val trackColor by animateColorAsState(
        targetValue = if (checked) c.primary else c.surfaceContainerHighest,
        animationSpec = tween(150),
        label = "switchTrack",
    )
    val thumbColor by animateColorAsState(
        targetValue = if (checked) c.onPrimary else c.onSurfaceSecondary,
        animationSpec = tween(150),
        label = "switchThumb",
    )
    val thumbSize by animateDpAsState(
        targetValue = if (checked) 24.dp else 16.dp,
        animationSpec = tween(150),
        label = "switchThumbSize",
    )
    val thumbOffset by animateDpAsState(
        targetValue = if (checked) 24.dp else 8.dp,
        animationSpec = tween(150),
        label = "switchOffset",
    )

    Box(
        modifier = modifier
            .size(width = 52.dp, height = 32.dp)
            .clip(CircleShape)
            .background(if (enabled) trackColor else trackColor.copy(alpha = 0.45f))
            .then(
                if (!checked) {
                    Modifier.border(
                        width = 1.5.dp,
                        color = if (enabled) c.outline else c.outline.copy(alpha = 0.45f),
                        shape = CircleShape,
                    )
                } else {
                    Modifier
                }
            )
            .clickable(
                enabled = enabled,
                role = Role.Switch,
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = { onCheckedChange(!checked) },
            ),
        contentAlignment = Alignment.CenterStart,
    ) {
        Box(
            modifier = Modifier
                .offset(x = thumbOffset)
                .size(thumbSize)
                .clip(CircleShape)
                .background(if (enabled) thumbColor else thumbColor.copy(alpha = 0.6f)),
        )
    }
}

@Composable
fun <T> StitchSegmentedControl(
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    containerColor: Color = LocalStitchColors.current.surfaceContainerLow,
    activeColor: Color = LocalStitchColors.current.primary,
    itemHeight: Dp = 36.dp,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val activeTextColor = if (activeColor == c.primary) c.onPrimary else c.onSurface

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(CircleShape)
            .background(containerColor)
            .padding(s.xs),
        horizontalArrangement = Arrangement.spacedBy(s.xs),
    ) {
        options.forEach { (value, label) ->
            val isSelected = value == selected
            val bgColor by animateColorAsState(
                targetValue = if (isSelected) activeColor else Color.Transparent,
                animationSpec = tween(150),
                label = "segmentBg",
            )
            val txtColor by animateColorAsState(
                targetValue = if (isSelected) activeTextColor else c.onSurfaceSecondary,
                animationSpec = tween(150),
                label = "segmentText",
            )
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(itemHeight)
                    .clip(CircleShape)
                    .background(bgColor)
                    .clickable { onSelect(value) },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.SemiBold,
                    ),
                    color = txtColor,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
fun StitchTextInput(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    label: String? = null,
    errorText: String? = null,
    helperText: String? = null,
    enabled: Boolean = true,
    readOnly: Boolean = false,
    singleLine: Boolean = true,
    minHeight: Dp = 48.dp,
    containerColor: Color = LocalStitchColors.current.surfaceContainerHigh,
    textStyle: TextStyle = MaterialTheme.typography.bodyMedium,
    leadingIcon: (@Composable () -> Unit)? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val hasError = !errorText.isNullOrBlank()
    val inputShape = if (singleLine) CircleShape else RoundedCornerShape(r.md)
    val horizontalPad = if (singleLine) s.lg else s.md
    val verticalPad = if (singleLine) s.sm else s.md
    val borderColor = if (hasError) c.danger else if (c.isDark) Color.Transparent else c.outlineSubtle
    val focusRequester = remember { FocusRequester() }
    val keyboardController = LocalSoftwareKeyboardController.current
    val tapInteractionSource = remember { MutableInteractionSource() }
    val innerMinHeight = (minHeight - verticalPad * 2).coerceAtLeast(20.dp)

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(s.xs),
    ) {
        if (!label.isNullOrBlank()) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = c.onSurfaceSecondary,
            )
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = minHeight)
                .clip(inputShape)
                .background(if (enabled) containerColor else c.surfaceContainer)
                .then(
                    if (borderColor.alpha > 0f) {
                        Modifier.border(if (hasError) 1.5.dp else 1.dp, borderColor, inputShape)
                    } else {
                        Modifier
                    }
                )
                .then(
                    if (enabled && !readOnly) {
                        Modifier.clickable(
                            interactionSource = tapInteractionSource,
                            indication = null,
                        ) {
                            focusRequester.requestFocus()
                            keyboardController?.show()
                        }
                    } else {
                        Modifier
                    }
                )
                .padding(horizontal = horizontalPad, vertical = verticalPad),
            verticalAlignment = if (singleLine) Alignment.CenterVertically else Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(s.sm),
        ) {
            if (leadingIcon != null) {
                leadingIcon()
            }
            Box(
                modifier = Modifier
                    .weight(1f)
                    .then(if (!singleLine) Modifier.heightIn(min = innerMinHeight) else Modifier),
            ) {
                if (value.isEmpty()) {
                    Text(
                        text = placeholder,
                        style = textStyle,
                        color = c.onSurfaceMuted,
                    )
                }
                BasicTextField(
                    value = value,
                    onValueChange = onValueChange,
                    enabled = enabled,
                    readOnly = readOnly,
                    singleLine = singleLine,
                    textStyle = textStyle.copy(
                        color = if (enabled) c.onSurface else c.onSurfaceMuted,
                    ),
                    cursorBrush = SolidColor(c.primary),
                    keyboardOptions = keyboardOptions,
                    keyboardActions = keyboardActions,
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(if (!singleLine) Modifier.heightIn(min = innerMinHeight) else Modifier)
                        .focusRequester(focusRequester),
                )
            }
        }
        if (hasError) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.ErrorOutline,
                    contentDescription = null,
                    tint = c.danger,
                    modifier = Modifier.size(14.dp),
                )
                Text(
                    text = errorText!!,
                    style = MaterialTheme.typography.labelSmall,
                    color = c.danger,
                )
            }
        } else if (!helperText.isNullOrBlank()) {
            Text(
                text = helperText,
                style = MaterialTheme.typography.labelSmall,
                color = c.onSurfaceMuted,
            )
        }
    }
}

@Composable
fun ErrorBanner(
    message: String,
    modifier: Modifier = Modifier,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(r.md))
            .background(c.dangerContainer.copy(alpha = if (c.isDark) 0.55f else 1f))
            .padding(horizontal = s.lg, vertical = s.md),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(s.sm),
    ) {
        Icon(
            imageVector = Icons.Outlined.ErrorOutline,
            contentDescription = null,
            tint = c.onDangerContainer,
            modifier = Modifier.size(18.dp),
        )
        Text(
            text = message,
            style = MaterialTheme.typography.bodySmall,
            color = c.onDangerContainer,
        )
    }
}

@Composable
fun WarningBanner(
    message: String,
    modifier: Modifier = Modifier,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(r.md))
            .background(c.warningContainer)
            .padding(horizontal = s.lg, vertical = s.md),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(s.sm),
    ) {
        Icon(
            imageVector = Icons.Outlined.WarningAmber,
            contentDescription = null,
            tint = c.onWarningContainer,
            modifier = Modifier.size(18.dp),
        )
        Text(
            text = message,
            style = MaterialTheme.typography.bodySmall,
            color = c.onWarningContainer,
        )
    }
}

@Composable
fun EmptyStateCard(
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    StitchCard(modifier = modifier) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = s.md),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(s.xs),
        ) {
            Text(title, style = MaterialTheme.typography.titleMedium, color = c.onSurface)
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = c.onSurfaceSecondary,
                textAlign = TextAlign.Center,
            )
        }
    }
}

@Composable
fun StitchDialogCard(
    title: String,
    onDismiss: () -> Unit,
    scrollable: Boolean = true,
    content: @Composable ColumnScope.() -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = s.md, vertical = s.lg)
                .widthIn(max = 420.dp),
            shape = RoundedCornerShape(r.xl),
            color = c.surfaceContainer,
            border = if (c.isDark) BorderStroke(1.dp, c.outlineSubtle) else null,
            tonalElevation = 0.dp,
            shadowElevation = 0.dp,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(s.xl)
                    .then(if (scrollable) Modifier.verticalScroll(rememberScrollState()) else Modifier),
                verticalArrangement = Arrangement.spacedBy(s.xl),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.headlineMedium,
                        color = c.onSurface,
                        modifier = Modifier.weight(1f),
                    )
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(c.surfaceContainerHigh)
                            .clickable(onClick = onDismiss),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Close,
                            contentDescription = "Close",
                            tint = c.onSurfaceSecondary,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
                content()
            }
        }
    }
}

@Composable
fun StitchChoiceChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val bgColor by animateColorAsState(
        targetValue = if (selected) c.primaryContainer else c.surfaceContainerHigh,
        animationSpec = tween(150),
        label = "chipBg",
    )
    val txtColor by animateColorAsState(
        targetValue = if (selected) c.onPrimaryContainer else c.onSurfaceSecondary,
        animationSpec = tween(150),
        label = "chipText",
    )
    Box(
        modifier = modifier
            .clip(CircleShape)
            .background(bgColor)
            .clickable(onClick = onClick)
            .padding(horizontal = s.lg, vertical = s.sm),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = txtColor,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
