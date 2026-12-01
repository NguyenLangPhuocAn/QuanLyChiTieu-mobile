package com.mobile.reminders

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class LoanReminderModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "LoanReminder"
  private fun complete(promise: Promise, operation: () -> Any?) {
    try { promise.resolve(operation()) }
    catch (_: Exception) { promise.reject("LOAN_REMINDER", "Chưa cập nhật được lời nhắc. Kiểm tra quyền thông báo và thử lại.") }
  }
  @ReactMethod fun activate(scope: String?, promise: Promise) = complete(promise) { LoanReminderScheduler.activate(context, scope); null }
  @ReactMethod fun sync(scope: String, json: String, promise: Promise) = complete(promise) { LoanReminderScheduler.sync(context, scope, json); null }
  @ReactMethod fun invalidate(scope: String, promise: Promise) = complete(promise) { LoanReminderScheduler.invalidate(context, scope); null }
  @ReactMethod fun getState(scope: String, promise: Promise) = complete(promise) { LoanReminderScheduler.state(context, scope).toString() }
  @ReactMethod fun save(scope: String, enabled: Boolean, hour: Double, minute: Double, promise: Promise) = complete(promise) {
    LoanReminderScheduler.save(context, scope, enabled, hour.toInt(), minute.toInt())
    LoanReminderScheduler.state(context, scope).toString()
  }
  @ReactMethod fun validatedLink(scope: String, url: String, promise: Promise) = complete(promise) { LoanReminderScheduler.validatedLink(context, scope, url) }
}
