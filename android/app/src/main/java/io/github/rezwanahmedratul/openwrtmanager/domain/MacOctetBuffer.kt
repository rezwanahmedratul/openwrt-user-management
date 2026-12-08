package io.github.rezwanahmedratul.openwrtmanager.domain

data class MacOctetState(
    val octets: List<String>,
    val focusIndex: Int? = null,
    val cursorOffsets: List<Int> = octets.map { it.length },
    val pastedDeviceName: String? = null,
)

object MacOctetBuffer {
    private val NON_HEX = Regex("[^0-9A-Fa-f]")

    fun onSegmentInput(
        octets: List<String>,
        index: Int,
        incoming: String,
        selectionEnd: Int = incoming.length,
    ): MacOctetState {
        val prevValue = octets.getOrElse(index) { "" }
        if (incoming.length > 2) {
            val smart = Validators.parseSmartPaste(incoming)
            if (smart.mac != null) {
                return MacOctetState(
                    octets = smart.octets,
                    focusIndex = null,
                    cursorOffsets = smart.octets.map { it.length },
                    pastedDeviceName = smart.name?.takeIf { it.isNotBlank() },
                )
            }
            val cleaned = incoming.replace(NON_HEX, "").uppercase()
            if (cleaned.length > 2) {
                val next = octets.toMutableList()
                var cursor = index
                var offset = 0
                while (cursor < 6 && offset < cleaned.length) {
                    val chunk = cleaned.substring(offset, minOf(offset + 2, cleaned.length))
                    next[cursor] = chunk
                    cursor++
                    offset += 2
                }
                return MacOctetState(
                    octets = next,
                    focusIndex = minOf(cursor, 5),
                    cursorOffsets = next.map { it.length },
                )
            }
        }

        val hex = incoming.replace(NON_HEX, "").uppercase().take(2)
        val next = octets.toMutableList()
        while (next.size < 6) next.add("")
        next[index] = hex

        val cursors = next.map { it.length }.toMutableList()
        cursors[index] = selectionEnd.coerceIn(0, hex.length)

        val nextFocus = if (hex.length == 2 && prevValue.length < 2 && index < 5) {
            cursors[index + 1] = next[index + 1].length
            index + 1
        } else {
            null
        }

        return MacOctetState(
            octets = next,
            focusIndex = nextFocus,
            cursorOffsets = cursors,
        )
    }

    fun onBackspaceOnEmpty(octets: List<String>, index: Int): MacOctetState? {
        if (index <= 0 || octets.getOrElse(index) { "" }.isNotEmpty()) return null
        val next = octets.toMutableList()
        while (next.size < 6) next.add("")
        val prevVal = next[index - 1]
        val trimmedPrev = if (prevVal.isNotEmpty()) prevVal.dropLast(1) else ""
        next[index - 1] = trimmedPrev
        val cursors = next.map { it.length }.toMutableList()
        cursors[index - 1] = trimmedPrev.length
        return MacOctetState(
            octets = next,
            focusIndex = index - 1,
            cursorOffsets = cursors,
        )
    }
}
