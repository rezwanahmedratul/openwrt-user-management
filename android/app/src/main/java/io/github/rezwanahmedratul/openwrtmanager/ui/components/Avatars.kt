package io.github.rezwanahmedratul.openwrtmanager.ui.components

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.Formatters
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors

val LocalAvatarFetcher = staticCompositionLocalOf<(suspend (String) -> ByteArray?)?> { null }

private object AvatarBitmapCache {
    private val cache = LruCache<String, ImageBitmap>(32)

    fun get(url: String): ImageBitmap? = synchronized(cache) { cache.get(url) }

    fun put(url: String, bitmap: ImageBitmap) {
        synchronized(cache) { cache.put(url, bitmap) }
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

    val initials = remember(name) { Formatters.initials(name) }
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
