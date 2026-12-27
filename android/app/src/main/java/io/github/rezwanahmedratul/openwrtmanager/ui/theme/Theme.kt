package io.github.rezwanahmedratul.openwrtmanager.ui.theme

import android.app.Activity
import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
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
 * OpenWrt Access — Material 3 Expressive design system color palette (Dark & Light).
 *
 * Electric Indigo primary, Chartreuse Lime tertiary accent, and Coral Rose error/destructive
 * palette anchored on deep midnight-indigo tonal surfaces (dark) and cool indigo-tinted
 * surfaces (light).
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
    // Material 3 Expressive extended tokens
    val primaryContainer: Color = Color(0xFF3A4379),
    val onPrimaryContainer: Color = Color(0xFFC7CDFF),
    val secondary: Color = Color(0xFFC4CAA9),
    val onSecondary: Color = Color(0xFF3D432A),
    val secondaryContainer: Color = Color(0xFF232812),
    val onSecondaryContainer: Color = Color(0xFFA1A788),
    val tertiary: Color = Color(0xFFF6FFBE),
    val onTertiary: Color = Color(0xFF586500),
    val tertiaryContainer: Color = Color(0xFFE3F581),
    val onTertiaryContainer: Color = Color(0xFF505C00),
    val surfaceContainerLowest: Color = Color(0xFF000000),
    val surfaceContainerLow: Color = Color(0xFF121123),
    val surfaceContainer: Color = Color(0xFF19172C),
    val surfaceContainerHigh: Color = Color(0xFF1E1D35),
    val surfaceContainerHighest: Color = Color(0xFF24223F),
    val surfaceBright: Color = Color(0xFF2B2849),
    val outlineSubtle: Color = Color(0xFF474563),
)

private val StitchDarkPalette = StitchColors(
    isDark = true,
    canvas = Color(0xFF0D0C1B),
    onCanvas = Color(0xFFE7E2FF),
    surface = Color(0xFF19172C),
    onSurface = Color(0xFFE7E2FF),
    surfaceElevated = Color(0xFF1E1D35),
    onSurfaceElevated = Color(0xFFE7E2FF),
    onSurfaceSecondary = Color(0xFFABA7CB).copy(alpha = 0.68f),
    onSurfaceMuted = Color(0xFFABA7CB).copy(alpha = 0.50f),
    outline = Color(0xFF474563),
    outlineStrong = Color(0xFF757293),
    primary = Color(0xFFB7C0FF),
    onPrimary = Color(0xFF313A70),
    // Chartreuse Lime subtle accents for live / connected / allowed states
    success = Color(0xFFE3F581),
    onSuccess = Color(0xFF282E00),
    successContainer = Color(0xFF232812),
    onSuccessContainer = Color(0xFFE3F581),
    warning = Color(0xFFFBBF24),
    onWarning = Color(0xFF2D1E00),
    warningContainer = Color(0xFF2F230D),
    onWarningContainer = Color(0xFFFCD34D),
    // Coral Rose strictly for blocked / destructive actions
    danger = Color(0xFFFD6F85),
    onDanger = Color(0xFF490013),
    dangerContainer = Color(0xFF8A1632),
    onDangerContainer = Color(0xFFFF97A3),
    // M3 Expressive tokens from Stitch spec
    primaryContainer = Color(0xFF3A4379),
    onPrimaryContainer = Color(0xFFC7CDFF),
    secondary = Color(0xFFC4CAA9),
    onSecondary = Color(0xFF3D432A),
    secondaryContainer = Color(0xFF232812),
    onSecondaryContainer = Color(0xFFA1A788),
    tertiary = Color(0xFFF6FFBE),
    onTertiary = Color(0xFF586500),
    tertiaryContainer = Color(0xFFE3F581),
    onTertiaryContainer = Color(0xFF505C00),
    surfaceContainerLowest = Color(0xFF000000),
    surfaceContainerLow = Color(0xFF121123),
    surfaceContainer = Color(0xFF19172C),
    surfaceContainerHigh = Color(0xFF1E1D35),
    surfaceContainerHighest = Color(0xFF24223F),
    surfaceBright = Color(0xFF2B2849),
    outlineSubtle = Color(0xFF343252),
)

private val StitchLightPalette = StitchColors(
    isDark = false,
    canvas = Color(0xFFF4F4FB),
    onCanvas = Color(0xFF17162A),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF17162A),
    surfaceElevated = Color(0xFFECECF7),
    onSurfaceElevated = Color(0xFF17162A),
    onSurfaceSecondary = Color(0xFF4A4865).copy(alpha = 0.68f),
    onSurfaceMuted = Color(0xFF4A4865).copy(alpha = 0.52f),
    outline = Color(0xFFD5D4E8),
    outlineStrong = Color(0xFF7B7898),
    primary = Color(0xFF485399),
    onPrimary = Color(0xFFFFFFFF),
    success = Color(0xFF4D5900),
    onSuccess = Color(0xFFFFFFFF),
    successContainer = Color(0xFFE6F4A3),
    onSuccessContainer = Color(0xFF283000),
    warning = Color(0xFF92400E),
    onWarning = Color(0xFFFFFFFF),
    warningContainer = Color(0xFFFEF3C7),
    onWarningContainer = Color(0xFF78350F),
    danger = Color(0xFFBA1A41),
    onDanger = Color(0xFFFFFFFF),
    dangerContainer = Color(0xFFFFD9DF),
    onDangerContainer = Color(0xFF400012),
    // M3 Expressive light tokens derived from Electric Indigo / Chartreuse Lime / Coral Rose
    primaryContainer = Color(0xFFDEE2FF),
    onPrimaryContainer = Color(0xFF1F2863),
    secondary = Color(0xFF5A6242),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFE0E6C3),
    onSecondaryContainer = Color(0xFF1C210B),
    tertiary = Color(0xFF4D5900),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFE3F581),
    onTertiaryContainer = Color(0xFF1E2400),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF3F3FD),
    surfaceContainer = Color(0xFFECECF7),
    surfaceContainerHigh = Color(0xFFE5E5F3),
    surfaceContainerHighest = Color(0xFFDEDEEE),
    surfaceBright = Color(0xFFFFFFFF),
    outlineSubtle = Color(0xFFE2E1F0),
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
    val pageMargin: Dp = 20.dp,
)

@Immutable
data class StitchRadii(
    val xs: Dp = 8.dp,
    val sm: Dp = 12.dp,
    val md: Dp = 20.dp,
    val lg: Dp = 24.dp,
    val xl: Dp = 28.dp,
)

val LocalStitchColors = staticCompositionLocalOf { StitchDarkPalette }
val LocalStitchSpacing = staticCompositionLocalOf { StitchSpacing() }
val LocalStitchRadii = staticCompositionLocalOf { StitchRadii() }

val DisplayFontFamily: FontFamily = FontFamily(
    Font(R.font.google_sans_flex_regular, FontWeight.Normal),
    Font(R.font.google_sans_flex_medium, FontWeight.Medium),
    Font(R.font.google_sans_flex_semibold, FontWeight.SemiBold),
    Font(R.font.google_sans_flex_bold, FontWeight.Bold),
)

val SansFontFamily: FontFamily = FontFamily(
    Font(R.font.radio_canada_big_regular, FontWeight.Normal),
    Font(R.font.radio_canada_big_medium, FontWeight.Medium),
    Font(R.font.radio_canada_big_semibold, FontWeight.SemiBold),
    Font(R.font.radio_canada_big_bold, FontWeight.Bold),
)

val MonoFontFamily: FontFamily = FontFamily(
    Font(R.font.fira_code_regular, FontWeight.Normal),
    Font(R.font.fira_code_medium, FontWeight.Medium),
    Font(R.font.fira_code_semibold, FontWeight.SemiBold),
)

object StitchMonoText {
    val md = TextStyle(
        fontFamily = MonoFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = 0.03.em,
        fontFeatureSettings = "tnum",
    )
    val sm = TextStyle(
        fontFamily = MonoFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.03.em,
        fontFeatureSettings = "tnum",
    )
    val xs = TextStyle(
        fontFamily = MonoFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.02.em,
        fontFeatureSettings = "tnum",
    )
}

private val StitchTypography = Typography(
    displayLarge = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 32.sp,
        lineHeight = 38.sp,
        letterSpacing = (-0.015).em,
        fontFeatureSettings = "tnum",
    ),
    headlineLarge = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 28.sp,
        lineHeight = 34.sp,
        letterSpacing = (-0.015).em,
        fontFeatureSettings = "tnum",
    ),
    headlineMedium = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 24.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.01).em,
        fontFeatureSettings = "tnum",
    ),
    titleLarge = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp,
        letterSpacing = 0.em,
    ),
    titleMedium = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        letterSpacing = 0.006.em,
    ),
    bodyLarge = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 16.sp,
        lineHeight = 24.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = 0.007.em,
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
        letterSpacing = 0.007.em,
    ),
    labelMedium = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.025.em,
        fontFeatureSettings = "tnum",
    ),
    labelSmall = TextStyle(
        fontFamily = SansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.03.em,
        fontFeatureSettings = "tnum",
    ),
)

private val StitchShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(20.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

private fun stitchColorsFromScheme(scheme: ColorScheme, isDark: Boolean): StitchColors {
    val warningBase = if (isDark) StitchDarkPalette else StitchLightPalette
    val secondaryAlpha = if (isDark) 0.62f else 0.65f
    val mutedAlpha = if (isDark) 0.48f else 0.52f
    return StitchColors(
        isDark = isDark,
        canvas = scheme.background,
        onCanvas = scheme.onBackground,
        surface = scheme.surfaceContainer,
        onSurface = scheme.onSurface,
        surfaceElevated = scheme.surfaceContainerHigh,
        onSurfaceElevated = scheme.onSurface,
        onSurfaceSecondary = scheme.onSurfaceVariant.copy(alpha = secondaryAlpha),
        onSurfaceMuted = scheme.onSurfaceVariant.copy(alpha = mutedAlpha),
        outline = scheme.outlineVariant,
        outlineStrong = scheme.outline,
        primary = scheme.primary,
        onPrimary = scheme.onPrimary,
        success = if (isDark) scheme.tertiary else scheme.onTertiaryContainer,
        onSuccess = if (isDark) scheme.onTertiary else scheme.tertiaryContainer,
        successContainer = scheme.tertiaryContainer,
        onSuccessContainer = scheme.onTertiaryContainer,
        warning = warningBase.warning,
        onWarning = warningBase.onWarning,
        warningContainer = warningBase.warningContainer,
        onWarningContainer = warningBase.onWarningContainer,
        danger = scheme.error,
        onDanger = scheme.onError,
        dangerContainer = scheme.errorContainer,
        onDangerContainer = scheme.onErrorContainer,
        primaryContainer = scheme.primaryContainer,
        onPrimaryContainer = scheme.onPrimaryContainer,
        secondary = scheme.secondary,
        onSecondary = scheme.onSecondary,
        secondaryContainer = scheme.secondaryContainer,
        onSecondaryContainer = scheme.onSecondaryContainer,
        tertiary = scheme.tertiary,
        onTertiary = scheme.onTertiary,
        tertiaryContainer = scheme.tertiaryContainer,
        onTertiaryContainer = scheme.onTertiaryContainer,
        surfaceContainerLowest = scheme.surfaceContainerLowest,
        surfaceContainerLow = scheme.surfaceContainerLow,
        surfaceContainer = scheme.surfaceContainer,
        surfaceContainerHigh = scheme.surfaceContainerHigh,
        surfaceContainerHighest = scheme.surfaceContainerHighest,
        surfaceBright = scheme.surfaceBright,
        outlineSubtle = scheme.outlineVariant.copy(alpha = 0.65f),
    )
}

@Composable
fun OpenWrtTheme(
    themeMode: ThemeMode,
    dynamicColor: Boolean = true,
    content: @Composable () -> Unit,
) {
    val useDark = when (themeMode) {
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val context = LocalContext.current
    val useDynamic = dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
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

    val baseM3Scheme = when {
        useDynamic && useDark -> dynamicDarkColorScheme(context)
        useDynamic -> dynamicLightColorScheme(context)
        useDark -> {
            val fallback = StitchDarkPalette
            darkColorScheme(
                primary = fallback.primary,
                onPrimary = fallback.onPrimary,
                primaryContainer = fallback.primaryContainer,
                onPrimaryContainer = fallback.onPrimaryContainer,
                secondary = fallback.secondary,
                onSecondary = fallback.onSecondary,
                secondaryContainer = fallback.secondaryContainer,
                onSecondaryContainer = fallback.onSecondaryContainer,
                tertiary = fallback.tertiary,
                onTertiary = fallback.onTertiary,
                tertiaryContainer = fallback.tertiaryContainer,
                onTertiaryContainer = fallback.onTertiaryContainer,
                background = fallback.canvas,
                onBackground = fallback.onCanvas,
                surface = fallback.canvas,
                onSurface = fallback.onSurface,
                surfaceVariant = fallback.surfaceContainerHighest,
                onSurfaceVariant = fallback.onSurfaceSecondary,
                surfaceDim = fallback.canvas,
                surfaceBright = fallback.surfaceBright,
                surfaceContainerLowest = fallback.surfaceContainerLowest,
                surfaceContainerLow = fallback.surfaceContainerLow,
                surfaceContainer = fallback.surfaceContainer,
                surfaceContainerHigh = fallback.surfaceContainerHigh,
                surfaceContainerHighest = fallback.surfaceContainerHighest,
                outline = fallback.outlineStrong,
                outlineVariant = fallback.outline,
                error = fallback.danger,
                onError = fallback.onDanger,
                errorContainer = fallback.dangerContainer,
                onErrorContainer = fallback.onDangerContainer,
                inverseSurface = Color(0xFFFCF8FF),
                inverseOnSurface = Color(0xFF555365),
                inversePrimary = Color(0xFF525B93),
                scrim = Color(0xFF000000),
            )
        }
        else -> {
            val fallback = StitchLightPalette
            lightColorScheme(
                primary = fallback.primary,
                onPrimary = fallback.onPrimary,
                primaryContainer = fallback.primaryContainer,
                onPrimaryContainer = fallback.onPrimaryContainer,
                secondary = fallback.secondary,
                onSecondary = fallback.onSecondary,
                secondaryContainer = fallback.secondaryContainer,
                onSecondaryContainer = fallback.onSecondaryContainer,
                tertiary = fallback.tertiary,
                onTertiary = fallback.onTertiary,
                tertiaryContainer = fallback.tertiaryContainer,
                onTertiaryContainer = fallback.onTertiaryContainer,
                background = fallback.canvas,
                onBackground = fallback.onCanvas,
                surface = fallback.canvas,
                onSurface = fallback.onSurface,
                surfaceVariant = fallback.surfaceContainerHighest,
                onSurfaceVariant = fallback.onSurfaceSecondary,
                surfaceDim = fallback.surfaceContainerHigh,
                surfaceBright = fallback.surfaceBright,
                surfaceContainerLowest = fallback.surfaceContainerLowest,
                surfaceContainerLow = fallback.surfaceContainerLow,
                surfaceContainer = fallback.surfaceContainer,
                surfaceContainerHigh = fallback.surfaceContainerHigh,
                surfaceContainerHighest = fallback.surfaceContainerHighest,
                outline = fallback.outlineStrong,
                outlineVariant = fallback.outline,
                error = fallback.danger,
                onError = fallback.onDanger,
                errorContainer = fallback.dangerContainer,
                onErrorContainer = fallback.onDangerContainer,
                inverseSurface = Color(0xFF282640),
                inverseOnSurface = Color(0xFFEBE8FF),
                inversePrimary = Color(0xFFB7C0FF),
                scrim = Color(0xFF000000),
            )
        }
    }
    val m3Scheme = if (useDynamic) {
        val secondaryAlpha = if (useDark) 0.62f else 0.65f
        baseM3Scheme.copy(
            onSurfaceVariant = baseM3Scheme.onSurfaceVariant.copy(alpha = secondaryAlpha),
        )
    } else {
        baseM3Scheme
    }
    val colors = if (useDynamic) {
        stitchColorsFromScheme(baseM3Scheme, isDark = useDark)
    } else if (useDark) {
        StitchDarkPalette
    } else {
        StitchLightPalette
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
