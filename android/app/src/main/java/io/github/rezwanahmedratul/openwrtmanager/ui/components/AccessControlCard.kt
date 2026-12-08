package io.github.rezwanahmedratul.openwrtmanager.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.rezwanahmedratul.openwrtmanager.domain.*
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

private enum class Meridiem { AM, PM }

private fun to24Hour(hour12: Int, meridiem: Meridiem): Int = when (meridiem) {
    Meridiem.AM -> if (hour12 == 12) 0 else hour12
    Meridiem.PM -> if (hour12 == 12) 12 else hour12 + 12
}

private fun from24Hour(hour24: Int): Pair<Int, Meridiem> = when {
    hour24 == 0 -> 12 to Meridiem.AM
    hour24 < 12 -> hour24 to Meridiem.AM
    hour24 == 12 -> 12 to Meridiem.PM
    else -> (hour24 - 12) to Meridiem.PM
}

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
    val dropdownMaxDays = Rbac.getAllowAllDropdownMaxDays(currentAccount.role)
    val zone = remember { ZoneId.systemDefault() }

    var selectedHours by remember { mutableStateOf<Int?>(null) }
    var selectedDays by remember { mutableStateOf<Int?>(null) }
    var calendarOpen by remember { mutableStateOf(false) }

    var hoursMenuOpen by remember { mutableStateOf(false) }
    var daysMenuOpen by remember { mutableStateOf(false) }
    var hour12MenuOpen by remember { mutableStateOf(false) }
    var minuteMenuOpen by remember { mutableStateOf(false) }

    val today = remember { LocalDate.now(zone) }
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
                to24Hour(hour12, meridiem),
                minute,
                0,
            )
            ldt.atZone(zone).toInstant()
        }
    }

    val capError: Pair<Boolean, String>? = remember(pickedInstant, maxAllowedInstant, calendarOpen) {
        if (!calendarOpen || pickedInstant == null) return@remember null
        val now = Instant.now()
        if (!pickedInstant.isAfter(now)) {
            return@remember false to "Pick a future date and time."
        }
        if (maxAllowedInstant != null && pickedInstant.isAfter(maxAllowedInstant)) {
            return@remember true to "You can only choose up to ${Formatters.dateTime12h(maxAllowedInstant.toString())}."
        }
        null
    }

    val candidateInstant: Instant? = remember(selectedHours, selectedDays, pickedInstant, capError, calendarOpen) {
        val now = Instant.now()
        when {
            selectedHours != null -> now.plusSeconds(selectedHours!!.toLong() * 3_600L)
            selectedDays != null -> now.plusSeconds(selectedDays!!.toLong() * 86_400L)
            calendarOpen && pickedInstant != null && capError == null -> pickedInstant
            else -> null
        }
    }

    val blockedByHigherWindow: String? = remember(
        isAdmin,
        accessControl.allowAllMode,
        accessControl.allowAllUntil,
        candidateInstant,
    ) {
        if (isAdmin || !accessControl.allowAllMode) return@remember null
        if (accessControl.allowAllUntil.isNullOrBlank()) {
            return@remember "Unlimited access is active. Only an Admin can change it."
        }
        if (candidateInstant != null) {
            val liveInstant = runCatching { Instant.parse(accessControl.allowAllUntil) }.getOrNull()
            if (liveInstant != null && candidateInstant.isBefore(liveInstant)) {
                return@remember "Already paused until ${Formatters.dateTime12h(accessControl.allowAllUntil)}. Choose a later time or ask an Admin."
            }
        }
        null
    }

    val canTurnOff = Rbac.canTurnOffAllowAll(
        actorRole = currentAccount.role,
        activeAllowAllMode = accessControl.allowAllMode,
        activeSetByRole = accessControl.allowAllSetByRole,
        activeUntil = accessControl.allowAllUntil,
    )

    val statusText = remember(accessControl, pendingDuration) {
        when {
            !accessControl.allowAllMode -> "Off"
            pendingDuration != null -> {
                val unitText = if (pendingDuration.unit == AllowAllDurationUnit.HOURS) {
                    if (pendingDuration.value == 1) "hour" else "hours"
                } else {
                    if (pendingDuration.value == 1) "day" else "days"
                }
                "Staged · ${pendingDuration.value} $unitText from Publish"
            }
            !accessControl.allowAllUntil.isNullOrBlank() ->
                "On · Until ${Formatters.dateTime12h(accessControl.allowAllUntil)}"
            else -> "On · Until turned off"
        }
    }

    val canSaveDraft = !saving &&
        blockedByHigherWindow == null &&
        capError == null &&
        (selectedHours != null || selectedDays != null || (calendarOpen && pickedInstant != null))

    StitchCard {
        Column(verticalArrangement = Arrangement.spacedBy(s.md)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = s.md),
                    verticalArrangement = Arrangement.spacedBy(s.xs),
                ) {
                    Text(
                        text = "Allow All Mode",
                        style = MaterialTheme.typography.titleMedium,
                        color = c.onSurface,
                    )
                    Text(
                        text = "Pause MAC access control so any device can connect.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.onSurfaceSecondary,
                    )
                    Text(
                        text = statusText,
                        style = MaterialTheme.typography.labelMedium,
                        color = c.onSurface,
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(s.sm),
                ) {
                    if (accessControl.allowAllMode) {
                        OutlinedButton(
                            onClick = onTurnOff,
                            enabled = canTurnOff && !saving,
                            shape = RoundedCornerShape(r.md),
                            border = BorderStroke(1.dp, c.outlineStrong),
                            colors = ButtonDefaults.outlinedButtonColors(
                                contentColor = c.onSurface,
                                disabledContentColor = c.onSurfaceMuted,
                            ),
                            contentPadding = PaddingValues(horizontal = s.md, vertical = 0.dp),
                            modifier = Modifier.height(34.dp),
                        ) {
                            Text("Turn Off", style = MaterialTheme.typography.labelMedium)
                        }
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

            HorizontalDivider(color = c.outline, thickness = 1.dp)

            // Hours & Days Dropdowns
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(s.sm),
            ) {
                Box(modifier = Modifier.weight(1f)) {
                    MonochromeSelectField(
                        label = "Hours",
                        valueText = selectedHours?.let { "$it ${if (it == 1) "hour" else "hours"}" } ?: "Select",
                        onClick = { hoursMenuOpen = true },
                    )
                    DropdownMenu(
                        expanded = hoursMenuOpen,
                        onDismissRequest = { hoursMenuOpen = false },
                        modifier = Modifier.background(c.surface),
                    ) {
                        (1..12).forEach { h ->
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        "$h ${if (h == 1) "hour" else "hours"}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = c.onSurface,
                                    )
                                },
                                onClick = {
                                    hoursMenuOpen = false
                                    selectedHours = h
                                    selectedDays = null
                                    calendarOpen = false
                                },
                            )
                        }
                    }
                }

                Box(modifier = Modifier.weight(1f)) {
                    MonochromeSelectField(
                        label = if (maxDays != null) "Days (max $maxDays)" else "Days",
                        valueText = selectedDays?.let { "$it ${if (it == 1) "day" else "days"}" } ?: "Select",
                        onClick = { daysMenuOpen = true },
                    )
                    DropdownMenu(
                        expanded = daysMenuOpen,
                        onDismissRequest = { daysMenuOpen = false },
                        modifier = Modifier.background(c.surface),
                    ) {
                        (1..dropdownMaxDays).forEach { d ->
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        "$d ${if (d == 1) "day" else "days"}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = c.onSurface,
                                    )
                                },
                                onClick = {
                                    daysMenuOpen = false
                                    selectedDays = d
                                    selectedHours = null
                                    calendarOpen = false
                                },
                            )
                        }
                    }
                }
            }

            // Pick a date and time toggle
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(42.dp)
                    .clip(RoundedCornerShape(r.md))
                    .background(if (calendarOpen) c.surfaceElevated else c.canvas)
                    .border(
                        1.dp,
                        if (calendarOpen) c.onSurface else c.outlineStrong,
                        RoundedCornerShape(r.md),
                    )
                    .clickable {
                        val next = !calendarOpen
                        calendarOpen = next
                        if (next) {
                            selectedHours = null
                            selectedDays = null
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
                    tint = c.onSurfaceSecondary,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(Modifier.width(s.sm))
                Text(
                    text = "Pick a date and time",
                    style = MaterialTheme.typography.labelLarge,
                    color = c.onSurface,
                )
            }

            if (calendarOpen) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(r.md))
                        .background(c.canvas)
                        .border(1.dp, c.outline, RoundedCornerShape(r.md))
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
                                    .size(30.dp)
                                    .clip(RoundedCornerShape(r.sm))
                                    .border(1.dp, c.outline, RoundedCornerShape(r.sm))
                                    .clickable {
                                        val prev = viewMonth.minusMonths(1)
                                        if (!prev.isBefore(YearMonth.from(today))) {
                                            viewMonth = prev
                                        }
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Outlined.ChevronLeft, contentDescription = "Previous month", tint = c.onSurfaceSecondary, modifier = Modifier.size(16.dp))
                            }
                            Text(
                                text = "${viewMonth.month.getDisplayName(TextStyle.SHORT, Locale.US)} ${viewMonth.year}",
                                style = MaterialTheme.typography.labelMedium,
                                color = c.onSurface,
                            )
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(RoundedCornerShape(r.sm))
                                    .border(1.dp, c.outline, RoundedCornerShape(r.sm))
                                    .clickable { viewMonth = viewMonth.plusMonths(1) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Outlined.ChevronRight, contentDescription = "Next month", tint = c.onSurfaceSecondary, modifier = Modifier.size(16.dp))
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
                                        val inRange = pickedDate != null && date.isAfter(today) && date.isBefore(pickedDate)
                                        val isToday = date == today
                                        Box(
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(34.dp)
                                                .clip(RoundedCornerShape(r.sm))
                                                .background(
                                                    when {
                                                        selected -> c.primary
                                                        inRange -> c.surfaceElevated
                                                        else -> c.canvas
                                                    }
                                                )
                                                .then(
                                                    if (isToday && !selected) {
                                                        Modifier.border(1.dp, c.outlineStrong, RoundedCornerShape(r.sm))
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

                    HorizontalDivider(color = c.outline, thickness = 1.dp)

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
                                MonochromePillButton(
                                    text = hour12.toString(),
                                    onClick = { hour12MenuOpen = true },
                                )
                                DropdownMenu(
                                    expanded = hour12MenuOpen,
                                    onDismissRequest = { hour12MenuOpen = false },
                                    modifier = Modifier.background(c.surface),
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
                                MonochromePillButton(
                                    text = minute.toString().padStart(2, '0'),
                                    onClick = { minuteMenuOpen = true },
                                )
                                DropdownMenu(
                                    expanded = minuteMenuOpen,
                                    onDismissRequest = { minuteMenuOpen = false },
                                    modifier = Modifier.background(c.surface),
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
                                    .clip(RoundedCornerShape(r.sm))
                                    .border(1.dp, c.outlineStrong, RoundedCornerShape(r.sm)),
                            ) {
                                listOf(Meridiem.AM, Meridiem.PM).forEach { period ->
                                    val active = meridiem == period
                                    Box(
                                        modifier = Modifier
                                            .background(if (active) c.primary else c.surface)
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

            if (capError != null) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(r.md))
                        .background(c.canvas)
                        .border(1.dp, c.outline, RoundedCornerShape(r.md))
                        .padding(s.md),
                    verticalArrangement = Arrangement.spacedBy(s.sm),
                ) {
                    Text(
                        text = capError.second,
                        style = MaterialTheme.typography.bodySmall,
                        color = c.onSurface,
                    )
                    if (capError.first && maxAllowedInstant != null) {
                        OutlinedButton(
                            onClick = {
                                val maxNow = Instant.now().plusSeconds(maxDays!!.toLong() * 86_400L)
                                val zdt = maxNow.atZone(zone)
                                pickedDate = zdt.toLocalDate()
                                viewMonth = YearMonth.from(zdt.toLocalDate())
                                val (h12, mer) = from24Hour(zdt.hour)
                                hour12 = h12
                                minute = zdt.minute
                                meridiem = mer
                            },
                            shape = RoundedCornerShape(r.md),
                            border = BorderStroke(1.dp, c.outlineStrong),
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = c.onSurface),
                            contentPadding = PaddingValues(horizontal = s.md, vertical = 0.dp),
                            modifier = Modifier.height(34.dp),
                        ) {
                            Text(
                                text = "Select max (${Formatters.dateTime12h(maxAllowedInstant.toString())})",
                                style = MaterialTheme.typography.labelMedium,
                            )
                        }
                    }
                }
            } else if (blockedByHigherWindow != null) {
                Text(
                    text = blockedByHigherWindow,
                    style = MaterialTheme.typography.bodySmall,
                    color = c.onSurfaceMuted,
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val previewCopy = when {
                    candidateInstant == null -> ""
                    selectedHours != null || selectedDays != null ->
                        "Ends around ${Formatters.dateTime12h(candidateInstant.toString())} once published"
                    else -> "Until ${Formatters.dateTime12h(candidateInstant.toString())}"
                }
                Text(
                    text = previewCopy,
                    style = MaterialTheme.typography.bodySmall,
                    color = c.onSurfaceMuted,
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = s.sm),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Button(
                    onClick = {
                        when {
                            selectedHours != null -> {
                                onStageDuration(AllowAllDurationUnit.HOURS, selectedHours!!)
                                selectedHours = null
                            }
                            selectedDays != null -> {
                                onStageDuration(AllowAllDurationUnit.DAYS, selectedDays!!)
                                selectedDays = null
                            }
                            calendarOpen && pickedInstant != null && capError == null -> {
                                onStageUntil(pickedInstant.toString())
                                calendarOpen = false
                            }
                        }
                    },
                    enabled = canSaveDraft,
                    shape = RoundedCornerShape(r.md),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = c.primary,
                        contentColor = c.onPrimary,
                        disabledContainerColor = c.surfaceElevated,
                        disabledContentColor = c.onSurfaceMuted,
                    ),
                    contentPadding = PaddingValues(horizontal = s.lg, vertical = 0.dp),
                    modifier = Modifier.height(38.dp),
                ) {
                    Text("Save to Draft", style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

@Composable
private fun MonochromeSelectField(
    label: String,
    valueText: String,
    onClick: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = c.onSurfaceMuted,
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(40.dp)
                .clip(RoundedCornerShape(r.md))
                .background(c.canvas)
                .border(1.dp, c.outlineStrong, RoundedCornerShape(r.md))
                .clickable(onClick = onClick)
                .padding(horizontal = s.md),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = valueText,
                style = MaterialTheme.typography.bodySmall,
                color = c.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Icon(
                imageVector = Icons.Outlined.KeyboardArrowDown,
                contentDescription = null,
                tint = c.onSurfaceMuted,
                modifier = Modifier.size(16.dp),
            )
        }
    }
}

@Composable
private fun MonochromePillButton(
    text: String,
    onClick: () -> Unit,
) {
    val c = LocalStitchColors.current
    val s = LocalStitchSpacing.current
    val r = LocalStitchRadii.current
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(r.sm))
            .background(c.surface)
            .border(1.dp, c.outlineStrong, RoundedCornerShape(r.sm))
            .clickable(onClick = onClick)
            .padding(horizontal = s.md, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelMedium,
            color = c.onSurface,
        )
    }
}
