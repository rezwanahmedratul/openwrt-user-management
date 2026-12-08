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


