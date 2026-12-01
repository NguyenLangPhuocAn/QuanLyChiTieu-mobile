package com.mobile.reminders

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class LoanReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action == LoanReminderScheduler.action) LoanReminderScheduler.receive(context)
    else LoanReminderScheduler.rebuild(context)
  }
}
