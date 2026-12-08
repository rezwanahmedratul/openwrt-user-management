package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Router
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.WarningBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@Composable
fun SignInScreen(
    serverUrl: String,
    loading: Boolean,
    bannerMessage: String?,
    error: String?,
    onStartGoogleSignIn: () -> Unit,
    onChangeServer: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    val googleIcon = remember { googleMarkVector() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.canvas)
            .safeDrawingPadding()
            .padding(horizontal = s.lg, vertical = s.xxl),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = s.xxl),
            verticalArrangement = Arrangement.spacedBy(s.xxl),
        ) {
            // Brand Mark
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(s.md),
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(RoundedCornerShape(r.md))
                        .background(c.primary),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Router,
                        contentDescription = null,
                        tint = c.onPrimary,
                        modifier = Modifier.size(22.dp),
                    )
                }
                Text(
                    text = "OpenWrt Access",
                    style = MaterialTheme.typography.titleLarge,
                    color = c.onCanvas,
                )
            }

            // Headline & Subtitle
            Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                Text(
                    text = "Sign In",
                    style = MaterialTheme.typography.headlineLarge,
                    color = c.onCanvas,
                )
                Text(
                    text = "Authenticate with your authorized Google account to manage router access.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.onSurfaceSecondary,
                )
            }

            // Connected Server Instance Card
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(r.lg))
                    .background(c.surface)
                    .border(1.dp, c.outline, RoundedCornerShape(r.lg))
                    .padding(s.lg),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = s.md),
                    verticalArrangement = Arrangement.spacedBy(s.xs),
                ) {
                    Text(
                        text = "Server Instance",
                        style = MaterialTheme.typography.labelSmall,
                        color = c.onSurfaceMuted,
                    )
                    Text(
                        text = serverUrl,
                        style = StitchMonoText.sm,
                        color = c.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(r.sm))
                        .background(c.surfaceElevated)
                        .border(1.dp, c.outline, RoundedCornerShape(r.sm))
                        .clickable(enabled = !loading, onClick = onChangeServer)
                        .padding(horizontal = s.sm, vertical = s.xs),
                ) {
                    Text(
                        text = "Change",
                        style = MaterialTheme.typography.labelSmall,
                        color = c.onSurfaceSecondary,
                    )
                }
            }

            if (!bannerMessage.isNullOrBlank()) {
                WarningBanner(bannerMessage)
            }

            if (!error.isNullOrBlank()) {
                ErrorBanner(error)
            }

            // Google Sign-In CTA
            Button(
                onClick = onStartGoogleSignIn,
                enabled = !loading,
                shape = RoundedCornerShape(r.md),
                colors = ButtonDefaults.buttonColors(
                    containerColor = c.primary,
                    contentColor = c.onPrimary,
                    disabledContainerColor = c.surfaceElevated,
                    disabledContentColor = c.onSurfaceMuted,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
            ) {
                if (loading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        strokeWidth = 2.dp,
                        color = c.onPrimary,
                    )
                } else {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(s.sm),
                    ) {
                        Icon(
                            imageVector = googleIcon,
                            contentDescription = null,
                            tint = c.onPrimary,
                            modifier = Modifier.size(16.dp),
                        )
                        Text("Continue with Google", style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }

        // Minimal Monochrome Footer
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = s.xxl),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = "Designed by Rezwan Ahmed Ratul",
                style = MaterialTheme.typography.labelSmall,
                color = c.onSurfaceMuted,
                textAlign = TextAlign.Center,
            )
        }
    }
}

private fun googleMarkVector(): ImageVector {
    return ImageVector.Builder(
        name = "GoogleMark",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.Black)) {
            moveTo(21.8f, 12.2f)
            curveTo(21.8f, 11.5f, 21.7f, 10.8f, 21.6f, 10.2f)
            lineTo(12f, 10.2f)
            lineTo(12f, 14f)
            lineTo(17.5f, 14f)
            curveTo(17.3f, 15.2f, 16.5f, 16.3f, 15.5f, 17f)
            lineTo(15.5f, 19.5f)
            lineTo(18.8f, 19.5f)
            curveTo(20.7f, 17.7f, 21.8f, 15.1f, 21.8f, 12.2f)
            close()
        }
        path(fill = SolidColor(Color.Black)) {
            moveTo(12f, 22f)
            curveTo(14.7f, 22f, 17f, 21.1f, 18.7f, 19.6f)
            lineTo(15.4f, 17.1f)
            curveTo(14.5f, 17.7f, 13.3f, 18.1f, 12f, 18.1f)
            curveTo(9.4f, 18.1f, 7.1f, 16.3f, 6.3f, 13.9f)
            lineTo(2.9f, 13.9f)
            lineTo(2.9f, 16.5f)
            curveTo(4.6f, 19.8f, 8f, 22f, 12f, 22f)
            close()
        }
        path(fill = SolidColor(Color.Black)) {
            moveTo(6.3f, 13.9f)
            curveTo(6.1f, 13.3f, 6f, 12.7f, 6f, 12f)
            curveTo(6f, 11.3f, 6.1f, 10.7f, 6.3f, 10.1f)
            lineTo(6.3f, 7.5f)
            lineTo(2.9f, 7.5f)
            curveTo(2.3f, 8.8f, 2f, 10.4f, 2f, 12f)
            curveTo(2f, 13.6f, 2.3f, 15.2f, 2.9f, 16.5f)
            lineTo(6.3f, 13.9f)
            close()
        }
        path(fill = SolidColor(Color.Black)) {
            moveTo(12f, 5.9f)
            curveTo(13.5f, 5.9f, 14.8f, 6.4f, 15.8f, 7.4f)
            lineTo(18.7f, 4.5f)
            curveTo(17f, 2.9f, 14.7f, 2f, 12f, 2f)
            curveTo(8f, 2f, 4.6f, 4.2f, 2.9f, 7.5f)
            lineTo(6.3f, 10.1f)
            curveTo(7.1f, 7.7f, 9.4f, 5.9f, 12f, 5.9f)
            close()
        }
    }.build()
}
