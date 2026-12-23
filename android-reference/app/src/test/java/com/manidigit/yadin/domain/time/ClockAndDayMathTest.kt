package com.manidigit.yadin.domain.time

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ClockAndDayMathTest {

    @Test
    fun testAddDays() {
        val today = "2026-10-05"
        val nextWeek = ClockAndDayMath.addDays(today, 7)
        assertEquals("2026-10-12", nextWeek)

        val yesterday = ClockAndDayMath.addDays(today, -1)
        assertEquals("2026-10-04", yesterday)
    }

    @Test
    fun testIsDue() {
        val today = "2026-10-05"
        assertTrue(ClockAndDayMath.isDue("2026-10-04", today))
        assertTrue(ClockAndDayMath.isDue("2026-10-05", today))
        assertFalse(ClockAndDayMath.isDue("2026-10-06", today))
        assertFalse(ClockAndDayMath.isDue(null, today))
        assertFalse(ClockAndDayMath.isDue("", today))
    }

    @Test
    fun testDaysBetween() {
        val day1 = "2026-10-01"
        val day2 = "2026-10-05"
        assertEquals(4, ClockAndDayMath.daysBetween(day1, day2))
    }

    @Test
    fun testCalculateStreakDays() {
        val today = "2026-10-05"
        val consecutiveDays = listOf("2026-10-05", "2026-10-04", "2026-10-03")
        assertEquals(3, ClockAndDayMath.calculateStreakDays(consecutiveDays, today))

        val brokenStreak = listOf("2026-10-05", "2026-10-03")
        assertEquals(1, ClockAndDayMath.calculateStreakDays(brokenStreak, today))

        val emptyDays = emptyList<String>()
        assertEquals(0, ClockAndDayMath.calculateStreakDays(emptyDays, today))
    }

    @Test
    fun testCalculateBestStreakDaysAndCountDistinctActiveDays() {
        val today = "2026-10-10"
        val historical45 = (1..45).map { idx ->
            ClockAndDayMath.addDays("2026-07-01", idx - 1)
        }
        val currentRun = listOf("2026-10-08", "2026-10-09")

        // Before today's practice: yesterday was active so active streak continues at 2, best = 45
        val beforeToday = historical45 + currentRun + currentRun // includes duplicate same-day attempts
        assertEquals(2, ClockAndDayMath.calculateStreakDays(beforeToday, today))
        assertEquals(45, ClockAndDayMath.calculateBestStreakDays(beforeToday, today))
        assertEquals(47, ClockAndDayMath.countDistinctActiveDays(beforeToday, today))

        // After today's practice: current streak rises 2 -> 3 and repeated same-day attempts keep it 3
        val afterToday = beforeToday + listOf(today, today)
        assertEquals(3, ClockAndDayMath.calculateStreakDays(afterToday, today))
        assertEquals(45, ClockAndDayMath.calculateBestStreakDays(afterToday, today))
        assertEquals(48, ClockAndDayMath.countDistinctActiveDays(afterToday, today))

        // Future dates never inflate best streak or active days
        val withFuture = afterToday + listOf("2026-10-11", "2026-10-12")
        assertEquals(45, ClockAndDayMath.calculateBestStreakDays(withFuture, today))
        assertEquals(48, ClockAndDayMath.countDistinctActiveDays(withFuture, today))
    }

    @Test
    fun testStreakContinuesFrom45YesterdayTo46TodayAndResetsAfterGap() {
        val today = "2026-10-05"
        val yesterday = ClockAndDayMath.addDays(today, -1)
        val fortyFiveEndingYesterday = (0 until 45).map { offset ->
            ClockAndDayMath.addDays(yesterday, -offset)
        }

        // App opened before practicing today: streak is 45 from yesterday
        assertEquals(45, ClockAndDayMath.calculateStreakDays(fortyFiveEndingYesterday, today))

        // Practice today -> 46; second session today -> remains 46
        val withTodayOnce = fortyFiveEndingYesterday + today
        assertEquals(46, ClockAndDayMath.calculateStreakDays(withTodayOnce, today))
        assertEquals(46, ClockAndDayMath.calculateStreakDays(withTodayOnce + today, today))
        assertEquals(46, ClockAndDayMath.calculateBestStreakDays(withTodayOnce + today, today))

        // Two days later without intermediate day -> current streak drops to 0 before practicing, 1 after, best stays 46
        val twoDaysLater = ClockAndDayMath.addDays(today, 2)
        assertEquals(0, ClockAndDayMath.calculateStreakDays(withTodayOnce, twoDaysLater))
        assertEquals(1, ClockAndDayMath.calculateStreakDays(withTodayOnce + twoDaysLater, twoDaysLater))
        assertEquals(46, ClockAndDayMath.calculateBestStreakDays(withTodayOnce + twoDaysLater, twoDaysLater))
    }
}
