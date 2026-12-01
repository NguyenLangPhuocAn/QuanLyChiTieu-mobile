package com.mobile.reminders

import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

class LoanReminderPlannerTest {
  private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
  private val due = LocalDate.parse("2026-12-10")
  private fun loan(id: String = "42", day: LocalDate = due) = ReminderBill(id, day, "ONCE")
  private fun at(day: LocalDate, hour: Int = 10, minute: Int = 0) = day.atTime(hour, minute).atZone(zone).toInstant().toEpochMilli()
  @Test fun onceHasExactlyThreeLeadsAndNeverRecurs() {
    val entries = BillReminderPlanner.entries(listOf(loan()), emptySet(), due.minusYears(1), due.plusYears(5))
    assertEquals(3, entries.size)
    assertEquals(setOf(due.minusDays(3), due.minusDays(1), due), entries.map { it.day }.toSet())
    assertTrue(entries.all { it.due == due })
  }
  @Test fun usesTheSelectedHourAndMinute() {
    val day = due.minusDays(3)
    val next = BillReminderPlanner.next(listOf(loan()), emptySet(), emptySet(), at(day), zone, 20, 17)!!
    assertEquals(at(day, 20, 17), next.at)
  }
  @Test fun durableSentKeysSkipTheSameLeadAfterRestart() {
    val now = at(due.minusDays(3), 21)
    val first = BillReminderPlanner.next(listOf(loan()), emptySet(), emptySet(), now, zone, 20, 0)!!
    assertEquals(now + 1000, first.at)
    val second = BillReminderPlanner.next(listOf(loan()), emptySet(), first.entries.map { it.key }.toSet(), now, zone, 20, 0)!!
    assertEquals(due.minusDays(1), second.day)
  }
  @Test fun neverReplaysMissedDaysOrOverdueLoansAfterBoot() {
    val next = BillReminderPlanner.next(listOf(loan()), emptySet(), emptySet(), at(due.minusDays(2)), zone, 20, 0)!!
    assertEquals(due.minusDays(1), next.day)
    assertNull(BillReminderPlanner.next(listOf(loan()), emptySet(), emptySet(), at(due.plusDays(1)), zone, 20, 0))
  }
  @Test fun paymentOrDeletionAndAllSentEntriesCancelTheAlarm() {
    assertNull(BillReminderPlanner.next(emptyList(), emptySet(), emptySet(), at(due), zone, 20, 0))
    assertNull(BillReminderPlanner.next(listOf(loan()), setOf("42|$due"), emptySet(), at(due), zone, 20, 0))
    assertNull(BillReminderPlanner.next(listOf(loan()), emptySet(), setOf("42|$due|0"), at(due), zone, 20, 0))
  }
  @Test fun groupsBorrowedAndLentWithoutCountingOneLoanTwice() {
    val day = due.minusDays(3)
    val batch = BillReminderPlanner.next(listOf(loan("borrowed"), loan("lent", day.plusDays(1)), loan("today", day)), emptySet(), emptySet(), at(day), zone, 20, 0)!!
    assertEquals(3, batch.entries.size)
    assertEquals(3, batch.entries.map { it.billId }.toSet().size)
  }
  @Test fun schedulesAFarFutureOneTimeLoanWithoutChangingBillHorizon() {
    val future = due.plusYears(5)
    val batch = BillReminderPlanner.next(listOf(loan(day = future)), emptySet(), emptySet(), at(due), zone, 20, 0)!!
    assertEquals(future.minusDays(3), batch.day)
  }
}
