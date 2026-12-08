package io.github.rezwanahmedratul.openwrtmanager.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import io.github.rezwanahmedratul.openwrtmanager.R
import io.github.rezwanahmedratul.openwrtmanager.domain.ThemeMode

/**
 * Stitch design system color palette matching OpenWrt Access (Dark & Light).
 */
@Immutable
data class StitchColors(
    val isDark: Boolean,
    val canvas: Color,
    val onCanvas: Color,
    val surface: Color,
    val onSurface: Color,
    val surfaceElevated: Color,
    val onSurfaceElevated: Color,
    val onSurfaceSecondary: Color,
    val onSurfaceMuted: Color,
    val outline: Color,
    val outlineStrong: Color,
    val primary: Color,
    val onPrimary: Color,
    val success: Color,
    val onSuccess: Color,
    val successContainer: Color,
    val onSuccessContainer: Color,
    val warning: Color,
    val onWarning: Color,
    val warningContainer: Color,
    val onWarningContainer: Color,
    val danger: Color,
    val onDanger: Color,
    val dangerContainer: Color,
    val onDangerContainer: Color,
)

private val StitchDarkPalette = StitchColors(
    isDark = true,
    canvas = Color(0xFF0A0A0B),
    onCanvas = Color(0xFFF5F5F7),
    surface = Color(0xFF121214),
    onSurface = Color(0xFFF5F5F7),
    surfaceElevated = Color(0xFF1A1A1E),
    onSurfaceElevated = Color(0xFFF5F5F7),
    onSurfaceSecondary = Color(0xFFA1A1AA),
    onSurfaceMuted = Color(0xFF94949E),
    outline = Color(0xFF252528),
    outlineStrong = Color(0xFF38383E),
    primary = Color(0xFFF5F5F7),
    onPrimary = Color(0xFF0A0A0B),
    success = Color(0xFF4ADE80),
    onSuccess = Color(0xFF0A0A0B),
    successContainer = Color(0xFF0F291A),
    onSuccessContainer = Color(0xFF4ADE80),
    warning = Color(0xFFFBBF24),
    onWarning = Color(0xFF0A0A0B),
    warningContainer = Color(0xFF291F0B),
    onWarningContainer = Color(0xFFFBBF24),
    danger = Color(0xFFF87171),
    onDanger = Color(0xFF0A0A0B),
    dangerContainer = Color(0xFF2B1214),
    onDangerContainer = Color(0xFFF87171),
)

private val StitchLightPalette = StitchColors(
    isDark = false,
    canvas = Color(0xFFF7F7F8),
    onCanvas = Color(0xFF0A0A0C),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF0A0A0C),
    surfaceElevated = Color(0xFFF0F0F2),
    onSurfaceElevated = Color(0xFF0A0A0C),
    onSurfaceSecondary = Color(0xFF52525B),
    onSurfaceMuted = Color(0xFF5C5C66),
    outline = Color(0xFFE4E4E7),
    outlineStrong = Color(0xFFD4D4D8),
    primary = Color(0xFF0A0A0C),
    onPrimary = Color(0xFFFFFFFF),
    success = Color(0xFF15803D),
    onSuccess = Color(0xFFFFFFFF),
    successContainer = Color(0xFFDCFCE7),
    onSuccessContainer = Color(0xFF15803D),
    warning = Color(0xFFB45309),
    onWarning = Color(0xFFFFFFFF),
    warningContainer = Color(0xFFFEF3C7),
    onWarningContainer = Color(0xFFB45309),
    danger = Color(0xFFB91C1C),
    onDanger = Color(0xFFFFFFFF),
    dangerContainer = Color(0xFFFEE2E2),
    onDangerContainer = Color(0xFFB91C1C),
)

@Immutable
data class StitchSpacing(
    val xs: Dp = 4.dp,
    val sm: Dp = 8.dp,
    val md: Dp = 12.dp,
    val lg: Dp = 16.dp,
    val xl: Dp = 24.dp,
    val xxl: Dp = 32.dp,
    val section: Dp = 24.dp,
    val pageMargin: Dp = 16.dp,
)

@Immutable
data class StitchRadii(
    val xs: Dp = 4.dp,
    val sm: Dp = 8.dp,
    val md: Dp = 12.dp,
    val lg: Dp = 16.dp,
    val xl: Dp = 24.dp,
)

val LocalStitchColors = staticCompositionLocalOf { StitchDarkPalette }
val LocalStitchSpacing = staticCompositionLocalOf { StitchSpacing() }
val LocalStitchRadii = staticCompositionLocalOf { StitchRadii() }

val SansFontFamily: FontFamily = FontFamily(
    Font(R.font.plus_jakarta_sans_regular, FontWeight.Normal),
    Font(R.font.plus_jakarta_sans_medium, FontWeight.Medium),
    Font(R.font.plus_jakarta_sans_semibold, FontWeight.SemiBold),
)

val MonoFontFamily: FontFamily = FontFamily(
    Font(R.font.ibm_plex_mono_regular, FontWeight.Normal),
    Font(R.font.ibm_plex_mono_medium, FontWeight.Medium),
)

object StitchMonoText {
    val md = TextStyle(
        fontFamily = MonoFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        letterSpacing = 0.em,
        fontFeatureSettings = "tnum",
    )
    val sm = TextStyle(
        fontFamily = MonoFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.em,
        fontFeatureSettings = "tnum",
    )
    val xs = TextStyle(
        fontFamily = MonoFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.em,
        fontFeatureSettings = "tnum",
    )
}

private val StitchTypography = Typography(
    headlineLarge = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 24.sp,
        lineHeight = 32.sp,
        letterSpacing = (-0.02).em,
        fontFeatureSettings = "tnum",
    ),
    headlineMedium = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.015).em,
        fontFeatureSettings = "tnum",
    ),
    titleLarge = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 17.sp,
        lineHeight = 24.sp,
        letterSpacing = (-0.01).em,
    ),
    titleMedium = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp,
        letterSpacing = (-0.005).em,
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
        fontSize = 13.sp,
        lineHeight = 18.sp,
        fontFeatureSettings = "tnum",
    ),
    labelLarge = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.01.em,
        fontFeatureSettings = "tnum",
    ),
    labelSmall = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.02.em,
        fontFeatureSettings = "tnum",
    ),
)

private val StitchShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(24.dp),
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
    val colors = if (useDark) StitchDarkPalette else StitchLightPalette
    val spacing = StitchSpacing()
    val radii = StitchRadii()

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window
            if (window != null) {
                WindowCompat.getInsetsController(window, view).apply {
                    isAppearanceLightStatusBars = !useDark
                    isAppearanceLightNavigationBars = !useDark
                }
            }
        }
    }

    val m3Scheme = if (useDark) {
        darkColorScheme(
            primary = colors.primary,
            onPrimary = colors.onPrimary,
            background = colors.canvas,
            onBackground = colors.onCanvas,
            surface = colors.surface,
            onSurface = colors.onSurface,
            surfaceVariant = colors.surfaceElevated,
            onSurfaceVariant = colors.onSurfaceSecondary,
            outline = colors.outlineStrong,
            outlineVariant = colors.outline,
            error = colors.danger,
            onError = colors.onDanger,
            errorContainer = colors.dangerContainer,
            onErrorContainer = colors.onDangerContainer,
        )
    } else {
        lightColorScheme(
            primary = colors.primary,
            onPrimary = colors.onPrimary,
            background = colors.canvas,
            onBackground = colors.onCanvas,
            surface = colors.surface,
            onSurface = colors.onSurface,
            surfaceVariant = colors.surfaceElevated,
            onSurfaceVariant = colors.onSurfaceSecondary,
            outline = colors.outlineStrong,
            outlineVariant = colors.outline,
            error = colors.danger,
            onError = colors.onDanger,
            errorContainer = colors.dangerContainer,
            onErrorContainer = colors.onDangerContainer,
        )
    }

    CompositionLocalProvider(
        LocalStitchColors provides colors,
        LocalStitchSpacing provides spacing,
        LocalStitchRadii provides radii,
    ) {
        MaterialTheme(
            colorScheme = m3Scheme,
            typography = StitchTypography,
            shapes = StitchShapes,
            content = content,
        )
    }
}
