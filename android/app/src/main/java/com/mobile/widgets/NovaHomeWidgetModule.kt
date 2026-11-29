package com.mobile.widgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.modules.network.OkHttpClientProvider
import org.json.JSONObject
import org.json.JSONArray
import android.net.Uri
import android.widget.Toast
import android.content.Intent
import com.mobile.MainActivity

class NovaHomeWidgetModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
  private var registered = false
  private var renderedForProcess = false
  // Khi mạng đổi (tắt/bật Wi-Fi, chuyển 4G), các kết nối HTTP giữ sẵn vẫn gắn
  // với mạng cũ nên yêu cầu đầu tiên bị treo tới hết thời gian chờ. Đóng chúng
  // để yêu cầu sau mở kết nối mới trên mạng hiện tại.
  private var lastNetwork: Network? = null
  private fun resetHttpConnections() {
    try { OkHttpClientProvider.getOkHttpClient().connectionPool.evictAll() } catch (_: Throwable) { }
  }
  private val callback = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) {
      if (network != lastNetwork) { lastNetwork = network; resetHttpConnections() }
    }
    override fun onLost(network: Network) {
      if (network == lastNetwork) lastNetwork = null
      resetHttpConnections()
    }
    override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
      if (capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) && context.hasActiveReactInstance())
        context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("NovaNetworkAvailable", null)
    }
  }
  override fun getName() = "NovaHomeWidget"
  override fun initialize() {
    super.initialize()
    if (Build.VERSION.SDK_INT >= 24) { connectivity.registerDefaultNetworkCallback(callback); registered = true }
  }
  override fun invalidate() { if (registered) connectivity.unregisterNetworkCallback(callback); registered=false; super.invalidate() }
  @ReactMethod fun addListener(name: String) { }
  @ReactMethod fun removeListeners(count: Double) { }
  @ReactMethod fun isConnected(promise: Promise) {
    val caps = connectivity.getNetworkCapabilities(connectivity.activeNetwork)
    promise.resolve(caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
  }
  @ReactMethod fun activate(scope: String?, promise: Promise) {
    val p = NovaWidgetProvider.prefs(context)
    val changed = scope != p.getString("scope", null)
    if (changed) {
      p.edit().clear().putString("scope", scope).commit()
    }
    // Package replacement can retain prefs but discard launcher RemoteViews.
    if (changed || !renderedForProcess) {
      NovaWidgetProvider.render(context)
      renderedForProcess = true
    }
    promise.resolve(null)
  }
  @ReactMethod fun update(scope: String, json: String, promise: Promise) {
    try {
      val p = NovaWidgetProvider.prefs(context)
      if (scope == p.getString("scope", null)) {
        val value = JSONObject(json)
        // Display totals and category choices only, never tokens, notes or wallet names.
        val categories = JSONArray()
        val input = value.optJSONArray("categories") ?: JSONArray()
        for (i in 0 until input.length()) {
          val category = input.optJSONObject(i) ?: continue
          val id = category.optLong("id")
          val name = category.optString("name").trim().take(80)
          val type = category.optString("type")
          if (id != 0L && name.isNotEmpty() && type in listOf("EXPENSE", "INCOME"))
            categories.put(JSONObject().put("id", id).put("name", name).put("type", type))
        }
        val safe = JSONObject().put("day", value.getString("day")).put("expense", value.getString("expense").take(80))
          .put("income", value.getString("income").take(80)).put("pending", value.getInt("pending"))
          .put("hasData", value.optBoolean("hasData")).put("categories", categories)
        val snapshot = safe.toString()
        if (snapshot != p.getString("snapshot", null)) {
          p.edit().putString("snapshot", snapshot).commit()
          NovaWidgetProvider.render(context)
        }
      }
      promise.resolve(null)
    } catch (_: Exception) { promise.reject("WIDGET", "Chưa cập nhật được widget.") }
  }
  @ReactMethod fun requestPin(kind: String, promise: Promise) {
    val manager = AppWidgetManager.getInstance(context)
    promise.resolve(Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported &&
      manager.requestPinAppWidget(ComponentName(context,
        if (kind == "mini") NovaMiniWidgetProvider::class.java else NovaWidgetProvider::class.java),null,null))
  }
  @ReactMethod fun validateLink(scope: String, url: String, promise: Promise) {
    promise.resolve(scope == NovaWidgetProvider.prefs(context).getString("scope", null) && NovaWidgetProvider.validEntry(context, url))
  }
  @ReactMethod fun selectCategory(scope: String, url: String, categoryId: Double?, promise: Promise) {
    val p = NovaWidgetProvider.prefs(context)
    if (scope != p.getString("scope", null) || !NovaWidgetProvider.validEntry(context, url)) {
      promise.resolve(false)
      return
    }
    val uri = Uri.parse(url)
    val widgetId = uri.getQueryParameter("widget")?.toIntOrNull() ?: -1
    val type = uri.getQueryParameter("type") ?: ""
    val id = categoryId?.toLong()
    if (uri.getQueryParameter("action") != "CATEGORY" || type !in listOf("EXPENSE", "INCOME") ||
      (id != null && (categoryId != id.toDouble() || NovaWidgetProvider.categories(context, type).none { it.id == id }))) {
      promise.resolve(false)
      return
    }
    val key = "category_${widgetId}_$type"
    val edit = p.edit()
    if (id == null) edit.remove(key) else edit.putLong(key, id)
    val saved = edit.commit()
    if (saved) NovaWidgetProvider.render(context)
    promise.resolve(saved)
  }
  @ReactMethod fun remapCategory(scope: String, fromId: Double, toId: Double, promise: Promise) {
    val p = NovaWidgetProvider.prefs(context)
    val from = fromId.toLong()
    val to = toId.toLong()
    if (scope != p.getString("scope", null) || from >= -1 || to <= 0 ||
      from.toDouble() != fromId || to.toDouble() != toId) {
      promise.resolve(false)
      return
    }
    val edit = p.edit()
    var changed = false
    var selected = false
    val ids = AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, NovaWidgetProvider::class.java))
    for (widgetId in ids) for (type in listOf("EXPENSE", "INCOME")) {
      val key = "category_${widgetId}_$type"
      val current = p.getLong(key, -1)
      if (current == from) {
        edit.putLong(key, to)
        changed = true
        selected = true
      } else if (current == to) {
        selected = true
      }
    }
    if (changed && edit.commit()) NovaWidgetProvider.render(context)
    promise.resolve(selected)
  }
  @ReactMethod fun entryReady(promise: Promise) {
    NovaWidgetEntryActivity.showContent()
    promise.resolve(null)
  }
  @ReactMethod fun closeQuickEntry(result: String, promise: Promise) {
    val activity = context.currentActivity
    if (activity !is NovaWidgetEntryActivity) { promise.resolve(false); return }
    activity.runOnUiThread {
      val message = when (result) { "SAVED" -> "Đã lưu giao dịch"; "PENDING" -> "Đã giữ trên máy, chờ đồng bộ"; else -> null }
      if (message != null) Toast.makeText(activity, message, Toast.LENGTH_LONG).show()
      if (result == "OPEN") activity.startActivity(Intent(activity, MainActivity::class.java))
      activity.finish()
      promise.resolve(true)
    }
  }
}
