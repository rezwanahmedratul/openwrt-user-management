package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Router
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.StitchTextInput
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@Composable
fun ConnectServerScreen(
    loading: Boolean,
    error: String?,
    onConnect: (String) -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    var urlInput by remember { mutableStateOf("") }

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

            // Headline
            Text(
                text = "Connect to Server Instance",
                style = MaterialTheme.typography.headlineLarge,
                color = c.onCanvas,
            )

            // Form
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(s.lg),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                    Text(
                        text = "Server URL",
                        style = MaterialTheme.typography.labelMedium,
                        color = c.onSurfaceSecondary,
                    )
                    StitchTextInput(
                        value = urlInput,
                        onValueChange = { urlInput = it },
                        placeholder = "https://your-panel.vercel.app",
                        enabled = !loading,
                        minHeight = 48.dp,
                        containerColor = c.surface,
                        textStyle = StitchMonoText.sm,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Uri,
                            imeAction = ImeAction.Go,
                        ),
                        keyboardActions = KeyboardActions(
                            onGo = { if (!loading && urlInput.isNotBlank()) onConnect(urlInput) },
                        ),
                    )
                }

                if (!error.isNullOrBlank()) {
                    ErrorBanner(error)
                }

                Button(
                    onClick = { onConnect(urlInput) },
                    enabled = !loading && urlInput.isNotBlank(),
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
                        Text("Continue", style = MaterialTheme.typography.labelLarge)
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
