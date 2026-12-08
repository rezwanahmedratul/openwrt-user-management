package io.github.rezwanahmedratul.openwrtmanager.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FormattersTest {
    @Test
    fun `initials extracts up to two uppercase initials and falls back to OP`() {
        assertEquals("SR", Formatters.initials("Sadia Rahman"))
        assertEquals("A", Formatters.initials("Admin"))
        assertEquals("OP", Formatters.initials("   "))
    }

    @Test
    fun `isValidEmail validates basic email addresses`() {
        assertTrue(Validators.isValidEmail("admin@example.com"))
        assertFalse(Validators.isValidEmail("not-an-email"))
        assertFalse(Validators.isValidEmail("missing@domain"))
    }
}
