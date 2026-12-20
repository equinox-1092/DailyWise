package expo.modules.paymentnotifications

import android.app.ActivityManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.service.notification.NotificationListenerService
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PaymentNotificationsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("PaymentNotifications")

    Function("isAvailable") { isAvailable() }

    Function("isGranted") { isGranted() }

    Function("openPermission") { openPermission() }

    Function("setAllowedPackages") { packages: List<String> ->
      if (isAvailable()) {
        AllowedApps.set(context, packages.toSet())
        // Sin nada que leer, el servicio se desconecta: el sistema deja de entregarle avisos.
        if (packages.isEmpty()) {
          PaymentListenerService.connected?.requestUnbind()
        } else if (isGranted() && PaymentListenerService.connected == null) {
          NotificationListenerService.requestRebind(PaymentListenerService.component(context))
        }
      }
    }

    AsyncFunction("getActive") {
      val service = PaymentListenerService.connected
      val active = try {
        service?.activeNotifications
      } catch (_: SecurityException) {
        null // se desconectó entre una línea y la otra
      }
      active.orEmpty().mapNotNull { PaymentListenerService.read(context, it)?.toMap() }
    }
  }

  private fun Bundle.toMap(): Map<String, Any?> = mapOf(
    "packageName" to getString("packageName"),
    "title" to getString("title"),
    "text" to getString("text"),
    "rest" to getString("rest"),
    "postedAt" to getDouble("postedAt"),
  )

  /** false en el APK sin detección y donde Android no entrega avisos (poca memoria, hasta Android 10). */
  private fun isAvailable(): Boolean {
    val declared = try {
      context.packageManager.getServiceInfo(PaymentListenerService.component(context), 0)
      true
    } catch (_: PackageManager.NameNotFoundException) {
      false
    }
    val lowRam = (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).isLowRamDevice
    return declared && !(lowRam && Build.VERSION.SDK_INT <= Build.VERSION_CODES.Q)
  }

  private fun isGranted(): Boolean =
    Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
      .orEmpty()
      .split(":")
      .any { ComponentName.unflattenFromString(it) == PaymentListenerService.component(context) }

  private fun openPermission() {
    val list = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return context.startActivity(list)
    // Desde Android 11 hay una pantalla propia de cada app; algunos fabricantes no la incluyen.
    val detail = Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
      .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, PaymentListenerService.component(context).flattenToString())
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      context.startActivity(detail)
    } catch (_: ActivityNotFoundException) {
      context.startActivity(list)
    }
  }
}
