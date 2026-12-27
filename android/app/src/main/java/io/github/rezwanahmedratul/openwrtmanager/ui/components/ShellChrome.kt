package io.github.rezwanahmedratul.openwrtmanager.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.Devices
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.Account
import io.github.rezwanahmedratul.openwrtmanager.ui.AppRoute
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing

data class DraftControlsState(
    val show: Boolean,
    val hasDraftActions: Boolean,
    val hasUnpublishedChanges: Boolean,
    val canUndo: Boolean,
    val canRedo: Boolean,
    val busyAction: String?,
    val onHistoryClick: () -> Unit,
    val onUndo: () -> Unit,
    val onRedo: () -> Unit,
    val onPublish: () -> Unit,
)

@Composable
private fun DraftActionControls(controls: DraftControlsState) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current

    Row(
        horizontalArrangement = Arrangement.spacedBy(s.sm),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (controls.hasDraftActions) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(c.surfaceContainerHigh)
                    .border(1.dp, c.outlineSubtle, CircleShape)
                    .clickable(enabled = controls.busyAction == null, onClick = controls.onHistoryClick),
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
                    .height(36.dp)
                    .clip(CircleShape)
                    .background(c.surfaceContainerHigh)
                    .border(1.dp, c.outlineSubtle, CircleShape),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clickable(
                            enabled = controls.canUndo && controls.busyAction == null,
                            onClick = controls.onUndo,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.Undo,
                        contentDescription = "Undo",
                        tint = if (controls.canUndo && controls.busyAction == null) {
                            c.onSurface
                        } else {
                            c.onSurfaceMuted.copy(alpha = 0.4f)
                        },
                        modifier = Modifier.size(18.dp),
                    )
                }
                Box(
                    modifier = Modifier
                        .width(1.dp)
                        .fillMaxHeight(0.55f)
                        .background(c.outline.copy(alpha = 0.6f)),
                )
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clickable(
                            enabled = controls.canRedo && controls.busyAction == null,
                            onClick = controls.onRedo,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.Redo,
                        contentDescription = "Redo",
                        tint = if (controls.canRedo && controls.busyAction == null) {
                            c.onSurface
                        } else {
                            c.onSurfaceMuted.copy(alpha = 0.4f)
                        },
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }

        if (controls.hasUnpublishedChanges) {
            Button(
                onClick = controls.onPublish,
                enabled = controls.busyAction == null,
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = c.primary,
                    contentColor = c.onPrimary,
                    disabledContainerColor = c.surfaceContainerHighest,
                    disabledContentColor = c.onSurfaceMuted,
                ),
                contentPadding = PaddingValues(horizontal = s.lg, vertical = 0.dp),
                modifier = Modifier.height(36.dp),
            ) {
                Text(
                    text = if (controls.busyAction == "publish") "…" else "Publish",
                    style = MaterialTheme.typography.labelLarge,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
fun StitchTopBar(
    title: String,
    draftControls: DraftControlsState,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val showDraftControls = draftControls.show &&
        (draftControls.hasDraftActions || draftControls.hasUnpublishedChanges)

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(c.canvas)
            .statusBarsPadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = s.pageMargin, vertical = s.md),
            horizontalArrangement = Arrangement.spacedBy(s.sm),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = title,
                style = if (showDraftControls) {
                    MaterialTheme.typography.headlineMedium
                } else {
                    MaterialTheme.typography.headlineLarge
                },
                color = c.onCanvas,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )

            if (showDraftControls) {
                DraftActionControls(draftControls)
            }
        }
    }
}

@Composable
fun StitchBackTopBar(
    title: String,
    onBack: () -> Unit,
    draftControls: DraftControlsState? = null,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val showDraftControls = draftControls != null &&
        draftControls.show &&
        (draftControls.hasDraftActions || draftControls.hasUnpublishedChanges)

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(c.canvas)
            .statusBarsPadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = s.pageMargin, vertical = s.md),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(s.md),
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(c.surfaceContainerHigh)
                    .clickable(onClick = onBack),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                    contentDescription = "Back",
                    tint = c.onSurface,
                    modifier = Modifier.size(20.dp),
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
            if (showDraftControls && draftControls != null) {
                DraftActionControls(draftControls)
            }
        }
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
            .background(c.surfaceContainerLow)
            .navigationBarsPadding(),
    ) {
        HorizontalDivider(color = c.outlineSubtle, thickness = 1.dp)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(80.dp)
                .padding(horizontal = s.sm),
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
    val pillColor by animateColorAsState(
        targetValue = if (selected) c.primaryContainer else Color.Transparent,
        animationSpec = tween(150),
        label = "navPillBg",
    )
    val iconTint by animateColorAsState(
        targetValue = if (selected) c.onPrimaryContainer else c.onSurfaceSecondary,
        animationSpec = tween(150),
        label = "navIconTint",
    )
    val labelTint by animateColorAsState(
        targetValue = if (selected) c.onSurface else c.onSurfaceSecondary,
        animationSpec = tween(150),
        label = "navLabelTint",
    )

    Column(
        modifier = modifier
            .fillMaxHeight()
            .clip(RoundedCornerShape(20.dp))
            .clickable(onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
    ) {
        Box(
            modifier = Modifier
                .size(width = 64.dp, height = 32.dp)
                .clip(CircleShape)
                .background(pillColor),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = if (selected) selectedIcon else unselectedIcon,
                contentDescription = label,
                tint = iconTint,
                modifier = Modifier.size(22.dp),
            )
        }
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium.copy(
                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            ),
            color = labelTint,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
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

            // Account Profile Card matching Stitch More sheet
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(r.lg))
                    .background(c.surfaceContainerHigh)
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
                Icon(
                    imageVector = Icons.AutoMirrored.Outlined.ArrowForward,
                    contentDescription = "Account & Preferences",
                    tint = c.onSurfaceSecondary,
                    modifier = Modifier.size(20.dp),
                )
            }

            // Divided Navigation Menu Card matching Stitch More sheet
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(r.lg))
                    .background(c.surfaceContainerHigh),
            ) {
                items.forEachIndexed { index, item ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 72.dp)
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
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(c.primaryContainer),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = item.icon,
                                contentDescription = null,
                                tint = c.onPrimaryContainer,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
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
                        HorizontalDivider(
                            color = c.outlineSubtle,
                            thickness = 1.dp,
                            modifier = Modifier.padding(horizontal = s.lg),
                        )
                    }
                }
            }
        }
    }
}
