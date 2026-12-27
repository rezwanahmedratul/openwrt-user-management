package io.github.rezwanahmedratul.openwrtmanager.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.LockOpen
import androidx.compose.material.icons.outlined.Save
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.AccessControlSettings
import io.github.rezwanahmedratul.openwrtmanager.domain.Account
import io.github.rezwanahmedratul.openwrtmanager.domain.AllowAllDurationSpec
import io.github.rezwanahmedratul.openwrtmanager.domain.AllowAllDurationUnit
import io.github.rezwanahmedratul.openwrtmanager.domain.AllowAllScheduleValidator
import io.github.rezwanahmedratul.openwrtmanager.domain.AllowAllValidation
import io.github.rezwanahmedratul.openwrtmanager.domain.Formatters
import io.github.rezwanahmedratul.openwrtmanager.domain.Meridiem
import io.github.rezwanahmedratul.openwrtmanager.domain.Rbac
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchColors
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchRadii
import io.github.rezwanahmedratul.openwrtmanager.ui.theme.LocalStitchSpacing
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.TextStyle
import java.util.Locale

@Composable
fun AccessControlCard(
    currentAccount: Account,
    accessControl: AccessControlSettings,
    pendingDuration: AllowAllDurationSpec?,
    saving: Boolean,
    onToggleIndefinite: ((Boolean) -> Unit)?,
    onStageDuration: (AllowAllDurationUnit, Int) -> Unit,
    onStageUntil: (String) -> Unit,
    onTurnOff: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current

    val isAdmin = Rbac.isAdmin(currentAccount)
    val maxDays = Rbac.getAllowAllMaxDays(currentAccount.role)
    val zone = remember { ZoneId.systemDefault() }

    var selectedHours by remember { mutableStateOf<Int?>(null) }
    var calendarOpen by remember { mutableStateOf(false) }

    var hoursMenuOpen by remember { mutableStateOf(false) }
    var hour12MenuOpen by remember { mutableStateOf(false) }
    var minuteMenuOpen by remember { mutableStateOf(false) }

    val today = LocalDate.now(zone)
    var viewMonth by remember { mutableStateOf(YearMonth.from(today)) }
    var pickedDate by remember { mutableStateOf<LocalDate?>(today) }
    var hour12 by remember { mutableIntStateOf(11) }
    var minute by remember { mutableIntStateOf(59) }
    var meridiem by remember { mutableStateOf(Meridiem.PM) }

    val nowInstant = Instant.now()
    val maxAllowedInstant = maxDays?.let { nowInstant.plusSeconds(it.toLong() * 86_400L) }

    val pickedInstant: Instant? = remember(calendarOpen, pickedDate, hour12, minute, meridiem) {
        if (!calendarOpen || pickedDate == null) {
            null
        } else {
            val ldt = LocalDateTime.of(
                pickedDate!!.year,
                pickedDate!!.monthValue,
                pickedDate!!.dayOfMonth,
                AllowAllScheduleValidator.to24Hour(hour12, meridiem),
                minute,
                0,
            )
            ldt.atZone(zone).toInstant()
        }
    }

    val capError: Pair<Boolean, String>? = remember(pickedInstant, currentAccount.role, calendarOpen) {
        if (!calendarOpen || pickedInstant == null) return@remember null
        when (val res = AllowAllScheduleValidator.validateTarget(currentAccount.role, pickedInstant)) {
            AllowAllValidation.Valid -> null
            is AllowAllValidation.Invalid -> res.isCapError to res.message
        }
    }

    val candidateInstant: Instant? = remember(selectedHours, pickedInstant, capError, calendarOpen) {
        val now = Instant.now()
        when {
            selectedHours != null -> now.plusSeconds(selectedHours!!.toLong() * 3_600L)
            calendarOpen && pickedInstant != null && capError == null -> pickedInstant
            else -> null
        }
    }

    val blockedByHigherWindow: String? = remember(
        currentAccount.role,
        accessControl.allowAllMode,
        accessControl.allowAllUntil,
        candidateInstant,
    ) {
        AllowAllScheduleValidator.checkMaxWinsBlocked(
            role = currentAccount.role,
            allowAllMode = accessControl.allowAllMode,
            allowAllUntil = accessControl.allowAllUntil,
            candidateInstant = candidateInstant,
        )
    }

    val canTurnOff = Rbac.canTurnOffAllowAll(
        actorRole = currentAccount.role,
        activeAllowAllMode = accessControl.allowAllMode,
        activeSetByRole = accessControl.allowAllSetByRole,
        activeUntil = accessControl.allowAllUntil,
    )

    val statusText = remember(accessControl, pendingDuration) {
        AllowAllScheduleValidator.formatStatusText(
            allowAllMode = accessControl.allowAllMode,
            allowAllUntil = accessControl.allowAllUntil,
            pendingDuration = pendingDuration,
        )
    }

    val canSaveDraft = !saving &&
        blockedByHigherWindow == null &&
        capError == null &&
        (selectedHours != null || (calendarOpen && pickedInstant != null))

    StitchCard(contentPadding = PaddingValues(s.lg)) {
        Column(verticalArrangement = Arrangement.spacedBy(s.lg)) {
            // Header row matching Stitch Settings Allow All Mode card
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = s.md),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(s.md),
                ) {
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                            .background(
                                if (accessControl.allowAllMode) c.successContainer else c.primaryContainer,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = if (accessControl.allowAllMode) {
                                Icons.Outlined.LockOpen
                            } else {
                                Icons.Outlined.Lock
                            },
                            contentDescription = null,
                            tint = if (accessControl.allowAllMode) {
                                c.onSuccessContainer
                            } else {
                                c.onPrimaryContainer
                            },
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Text(
                        text = "Allow All Mode",
                        style = MaterialTheme.typography.titleMedium,
                        color = c.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                if (isAdmin && onToggleIndefinite != null) {
                    StitchSwitch(
                        checked = accessControl.allowAllMode &&
                            accessControl.allowAllUntil.isNullOrBlank() &&
                            pendingDuration == null,
                        enabled = !saving,
                        onCheckedChange = onToggleIndefinite,
                    )
                }
            }

            // Description & live status badge + Turn Off button
            Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                Text(
                    text = "Temporarily pause MAC access control so any device can connect without restriction.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.onSurfaceSecondary,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .weight(1f, fill = false)
                            .clip(CircleShape)
                            .background(
                                if (accessControl.allowAllMode) {
                                    c.successContainer
                                } else {
                                    c.surfaceContainerHigh
                                },
                            )
                            .padding(horizontal = s.md, vertical = 6.dp),
                    ) {
                        Text(
                            text = statusText,
                            style = MaterialTheme.typography.labelMedium,
                            color = if (accessControl.allowAllMode) {
                                c.onSuccessContainer
                            } else {
                                c.onSurfaceSecondary
                            },
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    if (accessControl.allowAllMode) {
                        Spacer(Modifier.width(s.sm))
                        OutlinedButton(
                            onClick = onTurnOff,
                            enabled = canTurnOff && !saving,
                            shape = CircleShape,
                            border = BorderStroke(
                                1.dp,
                                if (canTurnOff && !saving) c.danger.copy(alpha = 0.55f) else c.outlineSubtle,
                            ),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = if (canTurnOff && !saving) {
                                    c.dangerContainer.copy(alpha = if (c.isDark) 0.45f else 1f)
                                } else {
                                    c.surfaceContainerHigh
                                },
                                contentColor = c.onDangerContainer,
                                disabledContentColor = c.onSurfaceMuted,
                            ),
                            contentPadding = PaddingValues(horizontal = s.md, vertical = 0.dp),
                            modifier = Modifier.height(34.dp),
                        ) {
                            Text("Turn Off", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }

                if (accessControl.allowAllMode && !canTurnOff &&
                    accessControl.allowAllSetByRole != null && !accessControl.allowAllUntil.isNullOrBlank()
                ) {
                    Text(
                        text = "Set by ${Rbac.roleLabel(accessControl.allowAllSetByRole)} until ${Formatters.dateTime12h(accessControl.allowAllUntil)}.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.onSurfaceMuted,
                    )
                }
            }

            // Recessed tonal Auto-Expire section matching Stitch Settings PNG
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(r.md))
                    .background(c.surfaceContainerLow)
                    .padding(s.md),
                verticalArrangement = Arrangement.spacedBy(s.md),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Auto-Expire",
                        style = MaterialTheme.typography.labelLarge,
                        color = c.onSurface,
                    )
                    Text(
                        text = "Optional",
                        style = MaterialTheme.typography.labelMedium,
                        color = c.onSurfaceMuted,
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(s.sm),
                ) {
                    // Hours Dropdown
                    Box(modifier = Modifier.weight(1f)) {
                        ExpressiveSelectField(
                            valueText = selectedHours?.let { "$it ${if (it == 1) "hour" else "hours"}" } ?: "Duration",
                            active = selectedHours != null,
                            onClick = { hoursMenuOpen = true },
                        )
                        DropdownMenu(
                            expanded = hoursMenuOpen,
                            onDismissRequest = { hoursMenuOpen = false },
                            modifier = Modifier.background(c.surfaceContainerHigh),
                        ) {
                            listOf(1, 2, 3, 6, 8, 12).forEach { h ->
                                DropdownMenuItem(
                                    text = {
                                        Text(
                                            text = "$h ${if (h == 1) "hour" else "hours"}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = c.onSurface,
                                        )
                                    },
                                    onClick = {
                                        hoursMenuOpen = false
                                        selectedHours = h
                                        calendarOpen = false
                                    },
                                )
                            }
                        }
                    }

                    // Pick Date Toggle
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(44.dp)
                            .clip(RoundedCornerShape(r.sm))
                            .background(
                                if (calendarOpen) c.primaryContainer else c.surfaceContainerHigh,
                            )
                            .clickable {
                                val next = !calendarOpen
                                calendarOpen = next
                                if (next) {
                                    selectedHours = null
                                    if (pickedDate == null) pickedDate = today
                                }
                            }
                            .padding(horizontal = s.md),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.CalendarToday,
                            contentDescription = null,
                            tint = if (calendarOpen) c.onPrimaryContainer else c.onSurfaceSecondary,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = "Pick Date",
                            style = MaterialTheme.typography.labelLarge,
                            color = if (calendarOpen) c.onPrimaryContainer else c.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                if (calendarOpen) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(r.sm))
                            .background(c.surfaceContainer)
                            .padding(s.md),
                        verticalArrangement = Arrangement.spacedBy(s.md),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "Start: Today (${today.month.getDisplayName(TextStyle.SHORT, Locale.US)} ${today.dayOfMonth})",
                                style = MaterialTheme.typography.labelMedium,
                                color = c.onSurface,
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(s.xs),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(32.dp)
                                        .clip(CircleShape)
                                        .background(c.surfaceContainerHigh)
                                        .clickable {
                                            val prev = viewMonth.minusMonths(1)
                                            if (!prev.isBefore(YearMonth.from(today))) {
                                                viewMonth = prev
                                            }
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        Icons.Outlined.ChevronLeft,
                                        contentDescription = "Previous month",
                                        tint = c.onSurfaceSecondary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                                Text(
                                    text = "${viewMonth.month.getDisplayName(TextStyle.SHORT, Locale.US)} ${viewMonth.year}",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = c.onSurface,
                                )
                                Box(
                                    modifier = Modifier
                                        .size(32.dp)
                                        .clip(CircleShape)
                                        .background(c.surfaceContainerHigh)
                                        .clickable { viewMonth = viewMonth.plusMonths(1) },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        Icons.Outlined.ChevronRight,
                                        contentDescription = "Next month",
                                        tint = c.onSurfaceSecondary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        }

                        // Weekday headers
                        Row(modifier = Modifier.fillMaxWidth()) {
                            listOf("Su", "Mo", "Tu", "We", "Th", "Fr", "Sa").forEach { wd ->
                                Text(
                                    text = wd,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.onSurfaceMuted,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }

                        // Calendar Days Grid
                        val firstOfMonth = viewMonth.atDay(1)
                        val offset = firstOfMonth.dayOfWeek.value % 7 // Sunday = 0
                        val daysInMonth = viewMonth.lengthOfMonth()
                        val totalCells = offset + daysInMonth
                        val rows = (totalCells + 6) / 7

                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            for (row in 0 until rows) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    for (col in 0 until 7) {
                                        val cellIdx = row * 7 + col
                                        val dayNum = cellIdx - offset + 1
                                        if (dayNum < 1 || dayNum > daysInMonth) {
                                            Spacer(Modifier.weight(1f).height(34.dp))
                                        } else {
                                            val date = viewMonth.atDay(dayNum)
                                            val disabled = date.isBefore(today)
                                            val selected = pickedDate == date
                                            val inRange = pickedDate != null &&
                                                date.isAfter(today) &&
                                                date.isBefore(pickedDate)
                                            val isToday = date == today
                                            Box(
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .height(34.dp)
                                                    .clip(CircleShape)
                                                    .background(
                                                        when {
                                                            selected -> c.primary
                                                            inRange -> c.primaryContainer.copy(alpha = 0.5f)
                                                            else -> c.surfaceContainerHigh.copy(alpha = 0.45f)
                                                        }
                                                    )
                                                    .then(
                                                        if (isToday && !selected) {
                                                            Modifier.border(
                                                                1.dp,
                                                                c.primary,
                                                                CircleShape,
                                                            )
                                                        } else {
                                                            Modifier
                                                        }
                                                    )
                                                    .alpha(if (disabled) 0.3f else 1f)
                                                    .clickable(enabled = !disabled) { pickedDate = date },
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Text(
                                                    text = dayNum.toString(),
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = if (selected) c.onPrimary else c.onSurface,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        HorizontalDivider(color = c.outlineSubtle, thickness = 1.dp)

                        // 12-Hour AM/PM Time Picker
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "End time",
                                style = MaterialTheme.typography.labelMedium,
                                color = c.onSurfaceSecondary,
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(s.xs),
                            ) {
                                Box {
                                    ExpressiveTimePill(
                                        text = hour12.toString(),
                                        onClick = { hour12MenuOpen = true },
                                    )
                                    DropdownMenu(
                                        expanded = hour12MenuOpen,
                                        onDismissRequest = { hour12MenuOpen = false },
                                        modifier = Modifier.background(c.surfaceContainerHigh),
                                    ) {
                                        (1..12).forEach { h ->
                                            DropdownMenuItem(
                                                text = { Text(h.toString(), color = c.onSurface) },
                                                onClick = {
                                                    hour12 = h
                                                    hour12MenuOpen = false
                                                },
                                            )
                                        }
                                    }
                                }
                                Text(":", color = c.onSurfaceMuted)
                                Box {
                                    ExpressiveTimePill(
                                        text = minute.toString().padStart(2, '0'),
                                        onClick = { minuteMenuOpen = true },
                                    )
                                    DropdownMenu(
                                        expanded = minuteMenuOpen,
                                        onDismissRequest = { minuteMenuOpen = false },
                                        modifier = Modifier.background(c.surfaceContainerHigh),
                                    ) {
                                        (0..59).forEach { m ->
                                            DropdownMenuItem(
                                                text = { Text(m.toString().padStart(2, '0'), color = c.onSurface) },
                                                onClick = {
                                                    minute = m
                                                    minuteMenuOpen = false
                                                },
                                            )
                                        }
                                    }
                                }
                                Row(
                                    modifier = Modifier
                                        .clip(CircleShape)
                                        .background(c.surfaceContainerHigh)
                                        .padding(2.dp),
                                ) {
                                    listOf(Meridiem.AM, Meridiem.PM).forEach { period ->
                                        val active = meridiem == period
                                        Box(
                                            modifier = Modifier
                                                .clip(CircleShape)
                                                .background(if (active) c.primary else c.surfaceContainerHigh)
                                                .clickable { meridiem = period }
                                                .padding(horizontal = s.sm, vertical = 6.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                text = period.name,
                                                style = MaterialTheme.typography.labelMedium,
                                                color = if (active) c.onPrimary else c.onSurfaceSecondary,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (capError != null) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(r.md))
                        .background(c.dangerContainer.copy(alpha = if (c.isDark) 0.55f else 1f))
                        .padding(s.md),
                    verticalArrangement = Arrangement.spacedBy(s.sm),
                ) {
                    Text(
                        text = capError.second,
                        style = MaterialTheme.typography.bodySmall,
                        color = c.onDangerContainer,
                    )
                    if (capError.first && maxAllowedInstant != null) {
                        OutlinedButton(
                            onClick = {
                                val maxNow = Instant.now().plusSeconds(maxDays!!.toLong() * 86_400L)
                                val zdt = maxNow.atZone(zone)
                                pickedDate = zdt.toLocalDate()
                                viewMonth = YearMonth.from(zdt.toLocalDate())
                                val (h12, mer) = AllowAllScheduleValidator.from24Hour(zdt.hour)
                                hour12 = h12
                                minute = zdt.minute
                                meridiem = mer
                            },
                            shape = CircleShape,
                            border = BorderStroke(1.dp, c.onDangerContainer.copy(alpha = 0.5f)),
                            colors = ButtonDefaults.outlinedButtonColors(
                                contentColor = c.onDangerContainer,
                            ),
                            contentPadding = PaddingValues(horizontal = s.md, vertical = 0.dp),
                            modifier = Modifier.height(36.dp),
                        ) {
                            Text(
                                text = "Select max (${Formatters.dateTime12h(maxAllowedInstant.toString())})",
                                style = MaterialTheme.typography.labelMedium,
                            )
                        }
                    }
                }
            } else if (blockedByHigherWindow != null) {
                WarningBanner(message = blockedByHigherWindow)
            }

            // Preview copy + full-width pill Save to Draft button matching Stitch Settings PNG
            Column(verticalArrangement = Arrangement.spacedBy(s.sm)) {
                val previewCopy = when {
                    candidateInstant == null -> null
                    selectedHours != null ->
                        "Ends around ${Formatters.dateTime12h(candidateInstant.toString())} once published"
                    else -> "Until ${Formatters.dateTime12h(candidateInstant.toString())}"
                }
                if (previewCopy != null) {
                    Text(
                        text = previewCopy,
                        style = MaterialTheme.typography.bodySmall,
                        color = c.onSurfaceSecondary,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                Button(
                    onClick = {
                        when {
                            selectedHours != null -> {
                                onStageDuration(AllowAllDurationUnit.HOURS, selectedHours!!)
                                selectedHours = null
                            }
                            calendarOpen && pickedInstant != null && capError == null -> {
                                onStageUntil(pickedInstant.toString())
                                calendarOpen = false
                            }
                        }
                    },
                    enabled = canSaveDraft,
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = c.primaryContainer,
                        contentColor = c.onPrimaryContainer,
                        disabledContainerColor = c.surfaceContainerHighest.copy(alpha = 0.65f),
                        disabledContentColor = c.onSurfaceMuted,
                    ),
                    contentPadding = PaddingValues(horizontal = s.lg, vertical = 0.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Save,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(s.sm))
                    Text("Save to Draft", style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

@Composable
private fun ExpressiveSelectField(
    valueText: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(44.dp)
            .clip(RoundedCornerShape(r.sm))
            .background(if (active) c.primaryContainer else c.surfaceContainerHigh)
            .clickable(onClick = onClick)
            .padding(horizontal = s.md),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = valueText,
            style = MaterialTheme.typography.labelLarge,
            color = if (active) c.onPrimaryContainer else c.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Icon(
            imageVector = Icons.Outlined.KeyboardArrowDown,
            contentDescription = null,
            tint = if (active) c.onPrimaryContainer else c.onSurfaceSecondary,
            modifier = Modifier.size(18.dp),
        )
    }
}

@Composable
private fun ExpressiveTimePill(
    text: String,
    onClick: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(12.dp))
            .background(c.surfaceContainerHigh)
            .clickable(onClick = onClick)
            .padding(horizontal = s.md, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelLarge,
            color = c.onSurface,
        )
    }
}
