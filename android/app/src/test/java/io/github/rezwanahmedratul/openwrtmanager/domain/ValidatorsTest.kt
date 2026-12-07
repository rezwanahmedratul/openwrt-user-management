package io.github.rezwanahmedratul.openwrtmanager.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ValidatorsTest {
    @Test
    fun normalizeMac_handlesColonsHyphensAndPlainHex() {
        assertEquals("AA:BB:CC:DD:EE:FF", Validators.normalizeMac("aa:bb:cc:dd:ee:ff"))
        assertEquals("AA:BB:CC:DD:EE:FF", Validators.normalizeMac("aa-bb-cc-dd-ee-ff"))
        assertEquals("AA:BB:CC:DD:EE:FF", Validators.normalizeMac("aabbccddeeff"))
        assertEquals("01:23:45:67:89:AB", Validators.normalizeMac(" 01:23:45:67:89:ab "))
        assertNull(Validators.normalizeMac("invalid-mac"))
        assertNull(Validators.normalizeMac("AA:BB:CC:DD:EE"))
        assertNull(Validators.normalizeMac("GG:BB:CC:DD:EE:FF"))
    }

    @Test
    fun macToOctets_splitsFullAndPartialMacs() {
        assertEquals(
            listOf("AA", "BB", "CC", "DD", "EE", "FF"),
            Validators.macToOctets("aa-bb-cc-dd-ee-ff")
        )
        assertEquals(
            listOf("AA", "BB", "C", "", "", ""),
            Validators.macToOctets("aa:bb:c")
        )
        assertEquals(List(6) { "" }, Validators.macToOctets(null))
    }

    @Test
    fun sanitizeEthersName_replacesSpacesAndStripsInvalidCharacters() {
        assertEquals("Living_Room_TV", Validators.sanitizeEthersName("  Living Room TV!! "))
        assertEquals("Alice-Phone_2", Validators.sanitizeEthersName("Alice-Phone__2"))
        assertEquals("", Validators.sanitizeEthersName("___---***"))
        val longName = "a".repeat(80)
        assertEquals(64, Validators.sanitizeEthersName(longName).length)
    }

    @Test
    fun parseSmartPaste_handlesBothOrdersAndStandaloneMac() {
        val macFirst = Validators.parseSmartPaste("aa:bb:cc:dd:ee:ff Kitchen Tablet")
        assertEquals("AA:BB:CC:DD:EE:FF", macFirst.mac)
        assertEquals("Kitchen_Tablet", macFirst.name)

        val nameFirst = Validators.parseSmartPaste("Bedroom-Laptop, 11-22-33-44-55-66")
        assertEquals("11:22:33:44:55:66", nameFirst.mac)
        assertEquals("Bedroom-Laptop", nameFirst.name)

        val macOnly = Validators.parseSmartPaste("aabbccddeeff")
        assertEquals("AA:BB:CC:DD:EE:FF", macOnly.mac)
        assertNull(macOnly.name)

        val skippedComment = Validators.parseSmartPaste("# comment\n00:11:22:33:44:55 NAS")
        assertEquals("00:11:22:33:44:55", skippedComment.mac)
        assertEquals("NAS", skippedComment.name)
    }

    @Test
    fun parseBulkImportLines_flagsErrorsAndDuplicates() {
        val input = """
            # OpenWrt ethers backup
            aa:bb:cc:dd:ee:ff Phone_1
            11:22:33:44:55:66 Laptop_1
            aa-bb-cc-dd-ee-ff Duplicate_Mac
            22:33:44:55:66:77 phone_1
            33:44:55:66:77:88
            not_a_mac Some_Device
        """.trimIndent()

        val rows = Validators.parseBulkImportLines(input)
        assertEquals(6, rows.size)

        assertNull(rows[0].error)
        assertEquals("AA:BB:CC:DD:EE:FF", rows[0].mac)
        assertEquals("Phone_1", rows[0].name)

        assertNull(rows[1].error)
        assertEquals("11:22:33:44:55:66", rows[1].mac)

        assertNotNull(rows[2].error)
        assertTrue(rows[2].duplicateInBatch)

        assertNotNull(rows[3].error)
        assertTrue(rows[3].duplicateInBatch)

        assertNotNull(rows[4].error)
        assertFalse(rows[4].duplicateInBatch)

        assertNotNull(rows[5].error)
        assertNull(rows[5].mac)
    }

    @Test
    fun validateGroupSchedule_validatesDatesAndTimes() {
        assertTrue(Validators.validateGroupSchedule(null, null, null, null).valid)
        assertTrue(
            Validators.validateGroupSchedule("2026-01-01", "2026-12-31", "08:00", "22:30").valid
        )
        assertFalse(
            Validators.validateGroupSchedule("2026-12-31", "2026-01-01", null, null).valid
        )
        assertFalse(
            Validators.validateGroupSchedule("2026-02-30", null, null, null).valid
        )
        assertFalse(
            Validators.validateGroupSchedule(null, null, "25:00", null).valid
        )
        assertFalse(
            Validators.validateGroupSchedule(null, null, "08:00", "9:00").valid
        )
    }

    @Test
    fun normalizeServerUrl_enforcesHttpsInReleaseAndAllowsLocalHttpInDebug() {
        assertEquals(
            "https://panel.example.com",
            Validators.normalizeServerUrl("panel.example.com/", allowLocalHttp = false).getOrThrow()
        )
        assertEquals(
            "https://panel.example.com:8443/sub",
            Validators.normalizeServerUrl("https://PANEL.EXAMPLE.COM:8443/sub/", allowLocalHttp = false).getOrThrow()
        )
        assertEquals(
            "https://panel.example.com",
            Validators.normalizeServerUrl("https://panel.example.com/login?mobile=1", allowLocalHttp = false).getOrThrow()
        )
        assertEquals(
            "https://panel.example.com",
            Validators.normalizeServerUrl("https://panel.example.com/devices/", allowLocalHttp = false).getOrThrow()
        )
        assertTrue(
            Validators.normalizeServerUrl("http://panel.example.com", allowLocalHttp = false).isFailure
        )
        assertTrue(
            Validators.normalizeServerUrl("http://10.0.2.2:3000", allowLocalHttp = false).isFailure
        )
        assertEquals(
            "http://10.0.2.2:3000",
            Validators.normalizeServerUrl("http://10.0.2.2:3000/", allowLocalHttp = true).getOrThrow()
        )
        assertEquals(
            "http://localhost:3000",
            Validators.normalizeServerUrl("http://localhost:3000", allowLocalHttp = true).getOrThrow()
        )
        assertTrue(
            Validators.normalizeServerUrl("http://evil.example.com", allowLocalHttp = true).isFailure
        )
        assertTrue(
            Validators.normalizeServerUrl("ftp://panel.example.com", allowLocalHttp = true).isFailure
        )
    }
}
