package io.github.rezwanahmedratul.openwrtmanager.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import io.github.rezwanahmedratul.openwrtmanager.R
import io.github.rezwanahmedratul.openwrtmanager.domain.ThemeMode

@Immutable
data class OpenWrtColors(
    val isDark: Boolean,
    val canvas: Color,
    val surface: Color,
    val surface2: Color,
    val hairline: Color,
    val hairlineStrong: Color,
    val ink: Color,
    val inkMuted: Color,
    val inkSubtle: Color,
    val accent: Color,
    val onAccent: Color,
    val statusOk: Color,
    val statusWarn: Color,
    val statusErr: Color,
    val diffAddBg: Color,
    val diffDelBg: Color,
)

private val DarkPalette = OpenWrtColors(
    isDark = true,
    canvas = Color(0xFF0A0A0B),
    surface = Color(0xFF121214),
    surface2 = Color(0xFF1A1A1E),
    hairline = Color(0x14FFFFFF),
    hairlineStrong = Color(0x29FFFFFF),
    ink = Color(0xFFF5F5F7),
    inkMuted = Color(0xFFA1A1AA),
    inkSubtle = Color(0xFF94949E),
    accent = Color(0xFFF5F5F7),
    onAccent = Color(0xFF0A0A0B),
    statusOk = Color(0xFF4ADE80),
    statusWarn = Color(0xFFFBBF24),
    statusErr = Color(0xFFF87171),
    diffAddBg = Color(0x144ADE80),
    diffDelBg = Color(0x17F87171),
)

private val LightPalette = OpenWrtColors(
    isDark = false,
    canvas = Color(0xFFF7F7F8),
    surface = Color(0xFFFFFFFF),
    surface2 = Color(0xFFF0F0F2),
    hairline = Color(0x140A0A0C),
    hairlineStrong = Color(0x2B0A0A0C),
    ink = Color(0xFF0A0A0C),
    inkMuted = Color(0xFF52525B),
    inkSubtle = Color(0xFF5C5C66),
    accent = Color(0xFF0A0A0C),
    onAccent = Color(0xFFFFFFFF),
    statusOk = Color(0xFF15803D),
    statusWarn = Color(0xFFB45309),
    statusErr = Color(0xFFB91C1C),
    diffAddBg = Color(0x1215803D),
    diffDelBg = Color(0x12B91C1C),
)

val LocalOpenWrtColors = staticCompositionLocalOf { DarkPalette }

val SansFontFamily: FontFamily = FontFamily(
    Font(R.font.plus_jakarta_sans_regular, FontWeight.Normal),
    Font(R.font.plus_jakarta_sans_medium, FontWeight.Medium),
    Font(R.font.plus_jakarta_sans_semibold, FontWeight.SemiBold),
)

val MonoFontFamily: FontFamily = FontFamily(
    Font(R.font.ibm_plex_mono_regular, FontWeight.Normal),
    Font(R.font.ibm_plex_mono_medium, FontWeight.Medium),
)

private val AppTypography = Typography(
    headlineSmall = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.3).sp,
        fontFeatureSettings = "tnum",
    ),
    titleMedium = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontFeatureSettings = "tnum",
    ),
    labelMedium = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontFeatureSettings = "tnum",
    ),
    labelSmall = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        fontFeatureSettings = "tnum",
    ),
)

@Composable
fun OpenWrtTheme(
    themeMode: ThemeMode,
    content: @Composable () -> Unit,
) {
    val useDark = when (themeMode) {
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val colors = if (useDark) DarkPalette else LightPalette
    val m3Scheme = if (useDark) {
        darkColorScheme(
            primary = colors.accent,
            onPrimary = colors.onAccent,
            background = colors.canvas,
            onBackground = colors.ink,
            surface = colors.surface,
            onSurface = colors.ink,
            surfaceVariant = colors.surface2,
            onSurfaceVariant = colors.inkMuted,
            outline = colors.hairlineStrong,
            outlineVariant = colors.hairline,
            error = colors.statusErr,
        )
    } else {
        lightColorScheme(
            primary = colors.accent,
            onPrimary = colors.onAccent,
            background = colors.canvas,
            onBackground = colors.ink,
            surface = colors.surface,
            onSurface = colors.ink,
            surfaceVariant = colors.surface2,
            onSurfaceVariant = colors.inkMuted,
            outline = colors.hairlineStrong,
            outlineVariant = colors.hairline,
            error = colors.statusErr,
        )
    }

    CompositionLocalProvider(LocalOpenWrtColors provides colors) {
        MaterialTheme(
            colorScheme = m3Scheme,
            typography = AppTypography,
            content = content,
        )
    }
}
