package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.WarningBanner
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
    val cs = MaterialTheme.colorScheme
    val googleIcon = remember { googleMarkVector() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(cs.background)
            .safeDrawingPadding()
            .padding(horizontal = 24.dp, vertical = 32.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        // Brand Mark Header
        Row(
            modifier = Modifier.padding(top = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(cs.primaryContainer),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.Router,
                    contentDescription = null,
                    tint = cs.onPrimaryContainer,
                    modifier = Modifier.size(24.dp),
                )
            }
            Text(
                text = "OpenWrt Access",
                style = MaterialTheme.typography.titleLarge,
                color = cs.onBackground,
            )
        }

        // Main Content Block
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Sign In",
                    style = MaterialTheme.typography.headlineLarge,
                    fontWeight = FontWeight.Bold,
                    color = cs.onBackground,
                )
                Text(
                    text = "Authenticate with your authorized Google account to manage router access.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = cs.onSurfaceVariant,
                )
            }

            // Tonal Server Instance Card
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                color = cs.surfaceContainer,
                tonalElevation = 0.dp,
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 18.dp, vertical = 16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            text = "SERVER INSTANCE",
                            style = MaterialTheme.typography.labelSmall,
                            color = cs.onSurfaceVariant,
                        )
                        Text(
                            text = serverUrl,
                            style = StitchMonoText.sm,
                            color = cs.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Button(
                        onClick = onChangeServer,
                        enabled = !loading,
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = cs.surfaceContainerHighest,
                            contentColor = cs.onSurface,
                        ),
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 0.dp),
                        modifier = Modifier.height(36.dp),
                    ) {
                        Text("Change", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }

            if (!bannerMessage.isNullOrBlank()) {
                WarningBanner(bannerMessage)
            }

            if (!error.isNullOrBlank()) {
                ErrorBanner(error)
            }

            // Pill Primary CTA
            Button(
                onClick = onStartGoogleSignIn,
                enabled = !loading,
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = cs.primaryContainer,
                    contentColor = cs.onPrimaryContainer,
                    disabledContainerColor = cs.surfaceContainerHigh,
                    disabledContentColor = cs.onSurfaceVariant,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(54.dp),
            ) {
                if (loading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        strokeWidth = 2.5.dp,
                        color = cs.onPrimaryContainer,
                    )
                } else {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(
                            imageVector = googleIcon,
                            contentDescription = null,
                            tint = cs.onPrimaryContainer,
                            modifier = Modifier.size(18.dp),
                        )
                        Text("Continue with Google", style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }

        // Footer
        Box(
            modifier = Modifier.fillMaxWidth(),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = "Designed by Rezwan Ahmed Ratul",
                style = MaterialTheme.typography.labelSmall,
                color = cs.onSurfaceVariant,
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
