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

val LocalAvatarFetcher = staticCompositionLocalOf<(suspend (String) -> ByteArray?)?> { null }

private object AvatarBitmapCache {
    private val cache = LruCache<String, ImageBitmap>(32)

    fun get(url: String): ImageBitmap? = synchronized(cache) { cache.get(url) }

    fun put(url: String, bitmap: ImageBitmap) {
        synchronized(cache) { cache.put(url, bitmap) }
    }
}

@Composable
private fun DraftActionControls(
    hasDraftActions: Boolean,
    hasUnpublishedChanges: Boolean,
    canUndo: Boolean,
    canRedo: Boolean,
    busyAction: String?,
    onHistoryClick: () -> Unit,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    onPublish: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current

    Row(
        horizontalArrangement = Arrangement.spacedBy(s.sm),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (hasDraftActions) {
            Box(
                modifier = Modifier
                    .size(width = 36.dp, height = 34.dp)
                    .clip(RoundedCornerShape(r.md))
                    .background(c.surface)
                    .border(1.dp, c.outline, RoundedCornerShape(r.md))
                    .clickable(enabled = busyAction == null, onClick = onHistoryClick),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.History,
                    contentDescription = "Draft history",
                    tint = c.onSurface,
                    modifier = Modifier.size(18.dp),
                )
            }

            Row(
                modifier = Modifier
                    .height(34.dp)
                    .clip(RoundedCornerShape(r.md))
                    .background(c.surface)
                    .border(1.dp, c.outline, RoundedCornerShape(r.md)),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(width = 36.dp, height = 34.dp)
                        .clickable(
                            enabled = canUndo && busyAction == null,
                            onClick = onUndo,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.Undo,
                        contentDescription = "Undo",
                        tint = if (canUndo && busyAction == null) c.onSurface else c.onSurfaceMuted.copy(alpha = 0.45f),
                        modifier = Modifier.size(18.dp),
                    )
                }
                Box(
                    modifier = Modifier
                        .width(1.dp)
                        .fillMaxHeight()
                        .background(c.outline),
                )
                Box(
                    modifier = Modifier
                        .size(width = 36.dp, height = 34.dp)
                        .clickable(
                            enabled = canRedo && busyAction == null,
                            onClick = onRedo,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.Redo,
                        contentDescription = "Redo",
                        tint = if (canRedo && busyAction == null) c.onSurface else c.onSurfaceMuted.copy(alpha = 0.45f),
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }

        if (hasUnpublishedChanges) {
            Button(
                onClick = onPublish,
                enabled = busyAction == null,
                shape = RoundedCornerShape(r.md),
                colors = ButtonDefaults.buttonColors(
                    containerColor = c.primary,
                    contentColor = c.onPrimary,
                ),
                contentPadding = PaddingValues(horizontal = s.md, vertical = 0.dp),
                modifier = Modifier.height(36.dp),
            ) {
                Text(
                    text = if (busyAction == "publish") "…" else "Publish",
                    style = MaterialTheme.typography.labelMedium,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
fun StitchTopBar(
    title: String,
    showDraftControls: Boolean,
    hasDraftActions: Boolean,
    hasUnpublishedChanges: Boolean,
    canUndo: Boolean,
    canRedo: Boolean,
    busyAction: String?,
    onHistoryClick: () -> Unit,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    onPublish: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(c.canvas)
            .statusBarsPadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = s.lg, vertical = s.md),
            horizontalArrangement = Arrangement.spacedBy(s.sm),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.headlineMedium,
                color = c.onCanvas,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )

            if (showDraftControls && (hasDraftActions || hasUnpublishedChanges)) {
                DraftActionControls(
                    hasDraftActions = hasDraftActions,
                    hasUnpublishedChanges = hasUnpublishedChanges,
                    canUndo = canUndo,
                    canRedo = canRedo,
                    busyAction = busyAction,
                    onHistoryClick = onHistoryClick,
                    onUndo = onUndo,
                    onRedo = onRedo,
                    onPublish = onPublish,
                )
            }
        }
        HorizontalDivider(color = c.outline, thickness = 1.dp)
    }
}

@Composable
fun StitchBackTopBar(
    title: String,
    onBack: () -> Unit,
    showDraftControls: Boolean = false,
    hasDraftActions: Boolean = false,
    hasUnpublishedChanges: Boolean = false,
    canUndo: Boolean = false,
    canRedo: Boolean = false,
    busyAction: String? = null,
    onHistoryClick: () -> Unit = {},
    onUndo: () -> Unit = {},
    onRedo: () -> Unit = {},
    onPublish: () -> Unit = {},
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(c.canvas)
            .statusBarsPadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = s.lg, vertical = s.md),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(s.md),
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(RoundedCornerShape(r.md))
                    .background(c.surface)
                    .border(1.dp, c.outline, RoundedCornerShape(r.md))
                    .clickable(onClick = onBack),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                    contentDescription = "Back",
                    tint = c.onSurface,
                    modifier = Modifier.size(18.dp),
                )
            }
            Text(
                text = title,
                style = MaterialTheme.typography.headlineMedium,
                color = c.onCanvas,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (showDraftControls && (hasDraftActions || hasUnpublishedChanges)) {
                DraftActionControls(
                    hasDraftActions = hasDraftActions,
                    hasUnpublishedChanges = hasUnpublishedChanges,
                    canUndo = canUndo,
                    canRedo = canRedo,
                    busyAction = busyAction,
                    onHistoryClick = onHistoryClick,
                    onUndo = onUndo,
                    onRedo = onRedo,
                    onPublish = onPublish,
                )
            }
        }
        HorizontalDivider(color = c.outline, thickness = 1.dp)
    }
}

@Composable
fun StitchBottomBar(
    isAdmin: Boolean,
    canAccessSettings: Boolean,
    activeRoute: AppRoute,
    moreSheetOpen: Boolean,
    onSelectRoute: (AppRoute) -> Unit,
    onOpenMore: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val inMore = moreSheetOpen || activeRoute in setOf(
        AppRoute.ROUTER,
        AppRoute.LOGS,
        AppRoute.SETTINGS,
        AppRoute.ACCOUNT,
    )

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(c.canvas)
            .navigationBarsPadding(),
    ) {
        HorizontalDivider(color = c.outline, thickness = 1.dp)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = s.md, vertical = s.sm),
            horizontalArrangement = Arrangement.spacedBy(s.xs),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            StitchBottomNavItem(
                label = "Home",
                selected = activeRoute == AppRoute.OVERVIEW && !moreSheetOpen,
                selectedIcon = Icons.Filled.Home,
                unselectedIcon = Icons.Outlined.Home,
                onClick = { onSelectRoute(AppRoute.OVERVIEW) },
                modifier = Modifier.weight(1f),
            )
            StitchBottomNavItem(
                label = "Devices",
                selected = activeRoute == AppRoute.DEVICES && !moreSheetOpen,
                selectedIcon = Icons.Filled.Devices,
                unselectedIcon = Icons.Outlined.Devices,
                onClick = { onSelectRoute(AppRoute.DEVICES) },
                modifier = Modifier.weight(1f),
            )
            if (isAdmin) {
                StitchBottomNavItem(
                    label = "Config",
                    selected = activeRoute == AppRoute.CONFIG && !moreSheetOpen,
                    selectedIcon = Icons.Filled.Code,
                    unselectedIcon = Icons.Outlined.Code,
                    onClick = { onSelectRoute(AppRoute.CONFIG) },
                    modifier = Modifier.weight(1f),
                )
                StitchBottomNavItem(
                    label = "More",
                    selected = inMore,
                    selectedIcon = Icons.Filled.MoreHoriz,
                    unselectedIcon = Icons.Outlined.MoreHoriz,
                    onClick = onOpenMore,
                    modifier = Modifier.weight(1f),
                )
            } else {
                if (canAccessSettings) {
                    StitchBottomNavItem(
                        label = "Settings",
                        selected = activeRoute == AppRoute.SETTINGS,
                        selectedIcon = Icons.Filled.Settings,
                        unselectedIcon = Icons.Outlined.Settings,
                        onClick = { onSelectRoute(AppRoute.SETTINGS) },
                        modifier = Modifier.weight(1f),
                    )
                }
                StitchBottomNavItem(
                    label = "Account",
                    selected = activeRoute == AppRoute.ACCOUNT,
                    selectedIcon = Icons.Filled.Person,
                    unselectedIcon = Icons.Outlined.Person,
                    onClick = { onSelectRoute(AppRoute.ACCOUNT) },
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun StitchBottomNavItem(
    label: String,
    selected: Boolean,
    selectedIcon: ImageVector,
    unselectedIcon: ImageVector,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val tint = if (selected) c.onCanvas else c.onSurfaceMuted

    Column(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .padding(vertical = s.xs),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(s.xs),
    ) {
        Icon(
            imageVector = if (selected) selectedIcon else unselectedIcon,
            contentDescription = label,
            tint = tint,
            modifier = Modifier.size(20.dp),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = tint,
            maxLines = 1,
        )
    }
}

@Composable
fun StitchCard(
    modifier: Modifier = Modifier,
    backgroundColor: Color = LocalStitchColors.current.surface,
    borderColor: Color = LocalStitchColors.current.outline,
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
        border = BorderStroke(1.dp, borderColor),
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
        targetValue = if (checked) c.primary else c.surfaceElevated,
        animationSpec = tween(120),
        label = "switchTrack",
    )
    val thumbColor by animateColorAsState(
        targetValue = if (checked) c.onPrimary else c.onSurfaceSecondary,
        animationSpec = tween(120),
        label = "switchThumb",
    )
    val thumbOffset by animateDpAsState(
        targetValue = if (checked) 20.dp else 0.dp,
        animationSpec = tween(120),
        label = "switchOffset",
    )

    Box(
        modifier = modifier
            .size(width = 48.dp, height = 28.dp)
            .clip(CircleShape)
            .background(if (enabled) trackColor else trackColor.copy(alpha = 0.45f))
            .then(
                if (!checked) {
                    Modifier.border(1.dp, c.outlineStrong, CircleShape)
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
            )
            .padding(4.dp),
        contentAlignment = Alignment.CenterStart,
    ) {
        Box(
            modifier = Modifier
                .offset(x = thumbOffset)
                .size(20.dp)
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
    containerColor: Color = LocalStitchColors.current.surface,
    activeColor: Color = LocalStitchColors.current.surfaceElevated,
    itemHeight: Dp = 34.dp,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(r.md))
            .background(containerColor)
            .border(1.dp, c.outline, RoundedCornerShape(r.md))
            .padding(s.xs),
        horizontalArrangement = Arrangement.spacedBy(s.xs),
    ) {
        options.forEach { (value, label) ->
            val isSelected = value == selected
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(itemHeight)
                    .clip(RoundedCornerShape(r.xs))
                    .background(if (isSelected) activeColor else Color.Transparent)
                    .then(
                        if (isSelected) {
                            Modifier.border(1.dp, c.outline, RoundedCornerShape(r.xs))
                        } else {
                            Modifier
                        }
                    )
                    .clickable { onSelect(value) },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (isSelected) c.onSurface else c.onSurfaceMuted,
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
    minHeight: Dp = 44.dp,
    containerColor: Color = LocalStitchColors.current.surface,
    textStyle: TextStyle = MaterialTheme.typography.bodyMedium,
    leadingIcon: (@Composable () -> Unit)? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val hasError = !errorText.isNullOrBlank()
    val borderColor = if (hasError) c.danger else c.outline
    val focusRequester = remember { FocusRequester() }
    val keyboardController = LocalSoftwareKeyboardController.current
    val tapInteractionSource = remember { MutableInteractionSource() }
    val innerMinHeight = (minHeight - s.sm * 2).coerceAtLeast(20.dp)

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(s.xs),
    ) {
        if (!label.isNullOrBlank()) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = c.onSurface,
            )
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = minHeight)
                .clip(RoundedCornerShape(r.md))
                .background(if (enabled) containerColor else c.surfaceElevated)
                .border(1.dp, borderColor, RoundedCornerShape(r.md))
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
                .padding(horizontal = s.md, vertical = s.sm),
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
fun InitialsAvatar(
    name: String,
    modifier: Modifier = Modifier,
    size: Dp = 48.dp,
    textStyle: TextStyle = MaterialTheme.typography.titleMedium,
    avatarUrl: String? = null,
) {
    val c = LocalStitchColors.current
    val fetcher = LocalAvatarFetcher.current
    val cleanUrl = avatarUrl?.trim()?.takeIf { it.isNotEmpty() }
    var loadedBitmap by remember(cleanUrl) {
        mutableStateOf(cleanUrl?.let { AvatarBitmapCache.get(it) })
    }

    LaunchedEffect(cleanUrl, fetcher) {
        if (cleanUrl == null || loadedBitmap != null || fetcher == null) return@LaunchedEffect
        val bytes = fetcher(cleanUrl) ?: return@LaunchedEffect
        val bmp = runCatching {
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
        }.getOrNull() ?: return@LaunchedEffect
        AvatarBitmapCache.put(cleanUrl, bmp)
        loadedBitmap = bmp
    }

    val initials = remember(name) {
        name.trim()
            .split(Regex("\\s+"))
            .filter { it.isNotEmpty() }
            .take(2)
            .mapNotNull { it.firstOrNull()?.uppercaseChar() }
            .joinToString("")
            .ifEmpty { "OP" }
    }
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(c.surfaceElevated)
            .border(1.dp, c.outlineStrong, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        val bmp = loadedBitmap
        if (bmp != null) {
            Image(
                bitmap = bmp,
                contentDescription = name,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().clip(CircleShape),
            )
        } else {
            Text(
                text = initials,
                style = textStyle,
                color = c.onSurface,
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
            .background(c.dangerContainer)
            .border(1.dp, c.danger.copy(alpha = 0.4f), RoundedCornerShape(r.md))
            .padding(horizontal = s.md, vertical = s.md),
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
            .border(1.dp, c.warning.copy(alpha = 0.45f), RoundedCornerShape(r.md))
            .padding(horizontal = s.md, vertical = s.md),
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
            color = c.surface,
            border = BorderStroke(1.dp, c.outlineStrong),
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
                            .size(36.dp)
                            .clip(RoundedCornerShape(r.md))
                            .background(c.surfaceElevated)
                            .border(1.dp, c.outline, RoundedCornerShape(r.md))
                            .clickable(onClick = onDismiss),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Close,
                            contentDescription = "Close",
                            tint = c.onSurfaceSecondary,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
                content()
            }
        }
    }
}

@Composable
fun MacSegmentInput(
    octets: List<String>,
    onOctetsChange: (List<String>) -> Unit,
    onSmartPasteName: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val focusRequesters = remember { List(6) { FocusRequester() } }
    val selections = remember { mutableStateOf(List(6) { TextRange.Zero }) }

    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(s.xs),
    ) {
        for (index in 0 until 6) {
            val value = octets.getOrElse(index) { "" }
            val currentSel = selections.value.getOrElse(index) { TextRange(value.length) }
            val clampedSel = TextRange(
                currentSel.start.coerceIn(0, value.length),
                currentSel.end.coerceIn(0, value.length),
            )
            BasicTextField(
                value = TextFieldValue(text = value, selection = clampedSel),
                onValueChange = { incomingTf ->
                    val incoming = incomingTf.text
                    if (incoming.length > 2) {
                        val smart = Validators.parseSmartPaste(incoming)
                        if (smart.mac != null) {
                            onOctetsChange(smart.octets)
                            selections.value = smart.octets.map { TextRange(it.length) }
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
                            val targetIdx = minOf(cursor, 5)
                            selections.value = next.map { TextRange(it.length) }
                            focusRequesters[targetIdx].requestFocus()
                            return@BasicTextField
                        }
                    }

                    val hex = incoming.replace(Regex("[^0-9A-Fa-f]"), "").uppercase().take(2)
                    val next = octets.toMutableList()
                    next[index] = hex
                    val nextSels = selections.value.toMutableList()
                    nextSels[index] = TextRange(
                        incomingTf.selection.start.coerceIn(0, hex.length),
                        incomingTf.selection.end.coerceIn(0, hex.length),
                    )
                    selections.value = nextSels
                    onOctetsChange(next)
                    if (hex.length == 2 && value.length < 2 && index < 5) {
                        nextSels[index + 1] = TextRange(next[index + 1].length)
                        selections.value = nextSels
                        focusRequesters[index + 1].requestFocus()
                    }
                },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Characters,
                    keyboardType = KeyboardType.Ascii,
                ),
                textStyle = StitchMonoText.md.copy(
                    color = c.onSurface,
                    textAlign = TextAlign.Center,
                ),
                cursorBrush = SolidColor(c.primary),
                modifier = Modifier
                    .weight(1f)
                    .height(44.dp)
                    .focusRequester(focusRequesters[index])
                    .onPreviewKeyEvent { event ->
                        if (
                            event.type == KeyEventType.KeyDown &&
                            event.key == Key.Backspace &&
                            value.isEmpty() &&
                            index > 0
                        ) {
                            val next = octets.toMutableList()
                            val prevVal = next[index - 1]
                            val trimmedPrev = if (prevVal.isNotEmpty()) prevVal.dropLast(1) else ""
                            next[index - 1] = trimmedPrev
                            val nextSels = selections.value.toMutableList()
                            nextSels[index - 1] = TextRange(trimmedPrev.length)
                            selections.value = nextSels
                            onOctetsChange(next)
                            focusRequesters[index - 1].requestFocus()
                            true
                        } else {
                            false
                        }
                    }
                    .clip(RoundedCornerShape(r.md))
                    .background(c.canvas)
                    .border(1.dp, c.outline, RoundedCornerShape(r.md)),
                decorationBox = { inner ->
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (value.isEmpty()) {
                            Text(
                                text = "00",
                                style = StitchMonoText.md,
                                color = c.onSurfaceMuted.copy(alpha = 0.45f),
                            )
                        }
                        inner()
                    }
                },
            )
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
fun MoreMenuBottomSheet(
    account: Account,
    items: List<MoreMenuItem>,
    onOpenAccount: () -> Unit,
    onDismiss: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current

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
            verticalArrangement = Arrangement.spacedBy(s.lg),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "More",
                    style = MaterialTheme.typography.headlineMedium,
                    color = c.onSurface,
                )
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(RoundedCornerShape(r.md))
                        .background(c.surfaceElevated)
                        .border(1.dp, c.outline, RoundedCornerShape(r.md))
                        .clickable(onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Close,
                        contentDescription = "Close",
                        tint = c.onSurfaceSecondary,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }

            // Account Profile Card matching Stitch More Menu
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(r.lg))
                    .background(c.surfaceElevated)
                    .border(1.dp, c.outline, RoundedCornerShape(r.lg))
                    .clickable {
                        onDismiss()
                        onOpenAccount()
                    }
                    .padding(s.lg),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(s.md),
            ) {
                InitialsAvatar(name = account.name, size = 48.dp, avatarUrl = account.avatarUrl)
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = account.name,
                        style = MaterialTheme.typography.titleMedium,
                        color = c.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = account.email,
                        style = MaterialTheme.typography.bodySmall,
                        color = c.onSurfaceSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(RoundedCornerShape(r.md))
                        .background(c.surface)
                        .border(1.dp, c.outline, RoundedCornerShape(r.md)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.ArrowForward,
                        contentDescription = "Account & Preferences",
                        tint = c.onSurface,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }

            // Divided Navigation Menu Card matching Stitch More Menu
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(r.lg))
                    .background(c.canvas)
                    .border(1.dp, c.outline, RoundedCornerShape(r.lg)),
            ) {
                items.forEachIndexed { index, item ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 68.dp)
                            .clickable {
                                onDismiss()
                                item.onClick()
                            }
                            .padding(horizontal = s.lg, vertical = s.md),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(s.md),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .clip(RoundedCornerShape(r.md))
                                .background(c.surface)
                                .border(1.dp, c.outline, RoundedCornerShape(r.md)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = item.icon,
                                contentDescription = null,
                                tint = c.onSurface,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(s.xs),
                        ) {
                            Text(
                                text = item.title,
                                style = MaterialTheme.typography.titleMedium,
                                color = c.onSurface,
                            )
                            Text(
                                text = item.subtitle,
                                style = MaterialTheme.typography.bodySmall,
                                color = c.onSurfaceSecondary,
                            )
                        }
                        Icon(
                            imageVector = Icons.Outlined.ChevronRight,
                            contentDescription = null,
                            tint = c.onSurfaceMuted,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    if (index < items.lastIndex) {
                        HorizontalDivider(color = c.outline, thickness = 1.dp)
                    }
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
