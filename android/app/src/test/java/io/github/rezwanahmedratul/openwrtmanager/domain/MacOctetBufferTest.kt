package io.github.rezwanahmedratul.openwrtmanager.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class MacOctetBufferTest {
    @Test
    fun `onSegmentInput auto-advances on two hex chars and handles smart paste`() {
        val step1 = MacOctetBuffer.onSegmentInput(listOf("", "", "", "", "", ""), 0, "ab")
        assertEquals(listOf("AB", "", "", "", "", ""), step1.octets)
        assertEquals(1, step1.focusIndex)

        val pasted = MacOctetBuffer.onSegmentInput(
            listOf("", "", "", "", "", ""),
            0,
            "aa:bb:cc:dd:ee:ff Living_Room_TV",
        )
        assertEquals(listOf("AA", "BB", "CC", "DD", "EE", "FF"), pasted.octets)
        assertEquals("Living_Room_TV", pasted.pastedDeviceName)
    }

    @Test
    fun `onBackspaceOnEmpty moves focus to previous segment and trims last char`() {
        val back = MacOctetBuffer.onBackspaceOnEmpty(listOf("AA", "", "", "", "", ""), 1)
        assertNotNull(back)
        assertEquals(listOf("A", "", "", "", "", ""), back!!.octets)
        assertEquals(0, back.focusIndex)

        assertNull(MacOctetBuffer.onBackspaceOnEmpty(listOf("AA", "BB", "", "", "", ""), 1))
    }
}
