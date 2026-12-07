package io.github.rezwanahmedratul.openwrtmanager.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Wifi
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.ui.components.ErrorBanner
import io.github.rezwanahmedratul.openwrtmanager.ui.components.HairlineCard
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalOpenWrtColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.MonoFontFamily

@Composable
fun ServerConnectScreen(
    loading: Boolean,
    error: String?,
    onConnect: (String) -> Unit,
) {
    val c = LocalOpenWrtColors.current
    var urlInput by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.canvas)
            .safeDrawingPadding()
            .padding(24.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(c.accent),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    Icons.Outlined.Wifi,
                    contentDescription = null,
                    tint = c.onAccent,
                    modifier = Modifier.size(18.dp),
                )
            }
            Text("OpenWrt Access", style = MaterialTheme.typography.titleMedium, color = c.ink)
        }

        HairlineCard(contentPadding = PaddingValues(24.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        "Connect to Server Instance",
                        style = MaterialTheme.typography.headlineSmall,
                        color = c.ink,
                    )
                    Text(
                        "Enter the HTTPS URL of your self-hosted OpenWrt Access Manager deployment on Vercel.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.inkMuted,
                    )
                }

                OutlinedTextField(
                    value = urlInput,
                    onValueChange = { urlInput = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    enabled = !loading,
                    label = { Text("Server Instance URL") },
                    placeholder = { Text("https://your-panel.vercel.app", fontFamily = MonoFontFamily) },
                    leadingIcon = { Icon(Icons.Outlined.Public, contentDescription = null) },
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Uri,
                        imeAction = ImeAction.Go,
                    ),
                    keyboardActions = KeyboardActions(
                        onGo = { if (!loading && urlInput.isNotBlank()) onConnect(urlInput) }
                    ),
                    shape = RoundedCornerShape(12.dp),
                )

                Button(
                    onClick = { onConnect(urlInput) },
                    enabled = !loading && urlInput.isNotBlank(),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = c.accent,
                        contentColor = c.onAccent,
                    ),
                ) {
                    if (loading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = c.onAccent,
                        )
                    } else {
                        Text("Continue")
                    }
                }

                if (!error.isNullOrBlank()) {
                    ErrorBanner(error)
                }
            }
        }

        Text(
            text = "Open-source BYO-Server client · HTTPS enforced",
            style = MaterialTheme.typography.labelSmall,
            color = c.inkSubtle,
        )
    }
}

@Composable
fun SignInScreen(
    serverUrl: String,
    loading: Boolean,
    bannerMessage: String?,
    error: String?,
    onStartGoogleSignIn: () -> Unit,
    onChangeServer: () -> Unit,
) {
    val c = LocalOpenWrtColors.current

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.canvas)
            .safeDrawingPadding()
            .padding(24.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(32.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(c.accent),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.Outlined.Wifi,
                        contentDescription = null,
                        tint = c.onAccent,
                        modifier = Modifier.size(18.dp),
                    )
                }
                Text("OpenWrt Access", style = MaterialTheme.typography.titleMedium, color = c.ink)
            }
            TextButton(onClick = onChangeServer, enabled = !loading) {
                Text("Change server", color = c.inkMuted)
            }
        }

        HairlineCard(contentPadding = PaddingValues(24.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Sign in", style = MaterialTheme.typography.headlineSmall, color = c.ink)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            Icons.Outlined.Lock,
                            contentDescription = null,
                            tint = c.statusOk,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = serverUrl.removePrefix("https://").removePrefix("http://"),
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = MonoFontFamily,
                            color = c.inkMuted,
                        )
                    }
                }

                if (!bannerMessage.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = c.surface2,
                        border = BorderStroke(1.dp, c.hairlineStrong),
                    ) {
                        Text(
                            text = bannerMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = c.inkMuted,
                            modifier = Modifier.padding(12.dp),
                        )
                    }
                }

                Button(
                    onClick = onStartGoogleSignIn,
                    enabled = !loading,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = c.accent,
                        contentColor = c.onAccent,
                    ),
                ) {
                    if (loading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = c.onAccent,
                        )
                    } else {
                        Text("Continue with Google")
                    }
                }

                Text(
                    text = "Opens your Server Instance's Google sign-in securely in Chrome Custom Tabs and returns automatically.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.inkSubtle,
                )

                if (!error.isNullOrBlank()) {
                    ErrorBanner(error)
                }
            }
        }

        Text(
            text = "Invite-only access · 30-day encrypted session",
            style = MaterialTheme.typography.labelSmall,
            color = c.inkSubtle,
        )
    }
}
