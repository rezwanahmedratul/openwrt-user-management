package io.github.rezwanahmedratul.openwrtmanager.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class AllowAllScheduleValidatorTest {
    @Test
    fun `to24Hour and from24Hour convert 12-hour and 24-hour clocks`() {
        assertEquals(0, AllowAllScheduleValidator.to24Hour(12, Meridiem.AM))
        assertEquals(12, AllowAllScheduleValidator.to24Hour(12, Meridiem.PM))
        assertEquals(23, AllowAllScheduleValidator.to24Hour(11, Meridiem.PM))

        assertEquals(12 to Meridiem.AM, AllowAllScheduleValidator.from24Hour(0))
        assertEquals(12 to Meridiem.PM, AllowAllScheduleValidator.from24Hour(12))
        assertEquals(11 to Meridiem.PM, AllowAllScheduleValidator.from24Hour(23))
    }

    @Test
    fun `validateTarget enforces future timestamp and role maxDays caps`() {
        val now = Instant.parse("2026-12-08T12:00:00Z")
        val past = AllowAllScheduleValidator.validateTarget(AccountRole.ADMIN, now.minusSeconds(60), now)
        assertTrue(past is AllowAllValidation.Invalid && !past.isCapError)

        val memberOverCap = AllowAllScheduleValidator.validateTarget(
            AccountRole.MEMBER,
            now.plusSeconds(4 * 86_400L),
            now,
        )
        assertTrue(memberOverCap is AllowAllValidation.Invalid && memberOverCap.isCapError)

        val managerOk = AllowAllScheduleValidator.validateTarget(
            AccountRole.MANAGER,
            now.plusSeconds(6 * 86_400L),
            now,
        )
        assertEquals(AllowAllValidation.Valid, managerOk)
    }

    @Test
    fun `checkMaxWinsBlocked prevents non-ADMIN from shortening active window`() {
        val blocked = AllowAllScheduleValidator.checkMaxWinsBlocked(
            role = AccountRole.MANAGER,
            allowAllMode = true,
            allowAllUntil = "2099-01-02T00:00:00Z",
            candidateInstant = Instant.parse("2099-01-01T12:00:00Z"),
        )
        assertNotNull(blocked)

        val adminOk = AllowAllScheduleValidator.checkMaxWinsBlocked(
            role = AccountRole.ADMIN,
            allowAllMode = true,
            allowAllUntil = "2099-01-02T00:00:00Z",
            candidateInstant = Instant.parse("2099-01-01T12:00:00Z"),
        )
        assertNull(adminOk)
    }

    @Test
    fun `formatDurationLabel pluralizes hours and days`() {
        assertEquals("hour", AllowAllScheduleValidator.formatDurationLabel(AllowAllDurationUnit.HOURS, 1))
        assertEquals("hours", AllowAllScheduleValidator.formatDurationLabel(AllowAllDurationUnit.HOURS, 3))
        assertEquals("day", AllowAllScheduleValidator.formatDurationLabel(AllowAllDurationUnit.DAYS, 1))
        assertEquals("days", AllowAllScheduleValidator.formatDurationLabel(AllowAllDurationUnit.DAYS, 7))
    }
}
