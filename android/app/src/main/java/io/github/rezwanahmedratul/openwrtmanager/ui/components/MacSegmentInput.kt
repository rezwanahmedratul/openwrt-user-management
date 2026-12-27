package io.github.rezwanahmedratul.openwrtmanager.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.MacOctetBuffer
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.StitchMonoText

@Composable
fun MacSegmentInput(
    octets: List<String>,
    onOctetsChange: (List<String>) -> Unit,
    onSmartPasteName: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val squircleShape = RoundedCornerShape(16.dp)
    val focusRequesters = remember { List(6) { FocusRequester() } }
    val selections = remember { mutableStateOf(List(6) { TextRange.Zero }) }

    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(s.sm),
    ) {
        for (index in 0 until 6) {
            val value = octets.getOrElse(index) { "" }
            val currentSel = selections.value.getOrElse(index) { TextRange(value.length) }
            val clampedSel = TextRange(
                currentSel.start.coerceIn(0, value.length),
                currentSel.end.coerceIn(0, value.length),
            )
            BasicTextField(
                value = TextFieldValue(text = value, selection = clampedSel),
                onValueChange = { incomingTf ->
                    val nextState = MacOctetBuffer.onSegmentInput(
                        octets = octets,
                        index = index,
                        incoming = incomingTf.text,
                        selectionEnd = incomingTf.selection.end,
                    )
                    selections.value = nextState.cursorOffsets.map { TextRange(it) }
                    onOctetsChange(nextState.octets)
                    nextState.pastedDeviceName?.let(onSmartPasteName)
                    nextState.focusIndex?.let { focusRequesters[it].requestFocus() }
                },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Characters,
                    keyboardType = KeyboardType.Ascii,
                ),
                textStyle = StitchMonoText.md.copy(
                    color = c.onSurface,
                    textAlign = TextAlign.Center,
                ),
                cursorBrush = SolidColor(c.primary),
                modifier = Modifier
                    .weight(1f)
                    .height(50.dp)
                    .focusRequester(focusRequesters[index])
                    .onPreviewKeyEvent { event ->
                        if (event.type == KeyEventType.KeyDown && event.key == Key.Backspace) {
                            val nextState = MacOctetBuffer.onBackspaceOnEmpty(octets, index)
                            if (nextState != null) {
                                selections.value = nextState.cursorOffsets.map { TextRange(it) }
                                onOctetsChange(nextState.octets)
                                nextState.focusIndex?.let { focusRequesters[it].requestFocus() }
                                true
                            } else {
                                false
                            }
                        } else {
                            false
                        }
                    }
                    .clip(squircleShape)
                    .background(c.surfaceContainerHigh)
                    .then(
                        if (c.isDark) {
                            Modifier
                        } else {
                            Modifier.border(1.dp, c.outlineSubtle, squircleShape)
                        }
                    ),
                decorationBox = { inner ->
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (value.isEmpty()) {
                            Text(
                                text = "00",
                                style = StitchMonoText.md,
                                color = c.onSurfaceMuted.copy(alpha = 0.55f),
                            )
                        }
                        inner()
                    }
                },
            )
        }
    }
}
