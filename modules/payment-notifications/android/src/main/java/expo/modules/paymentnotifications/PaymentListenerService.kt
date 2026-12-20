package expo.modules.paymentnotifications

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/** Apps que el usuario permitió. Se guarda en el teléfono para que valga aunque JavaScript no esté corriendo. */
internal object AllowedApps {
  private const val FILE = "payment_notifications"
  private const val KEY = "packages"

  fun get(context: Context): Set<String> =
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getStringSet(KEY, null) ?: emptySet()

  fun set(context: Context, packages: Set<String>) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putStringSet(KEY, packages).apply()
  }
}

/**
 * Recibe los avisos del sistema y entrega a JavaScript solo los de las apps permitidas.
 * No escribe nada en el registro (Log) ni en disco.
 */
class PaymentListenerService : NotificationListenerService() {
  companion object {
    @Volatile
    var connected: PaymentListenerService? = null
      private set

    fun component(context: Context) = ComponentName(context, PaymentListenerService::class.java)

    /** null si no interesa. El nombre de la app se mira antes de abrir el contenido. */
    fun read(context: Context, sbn: StatusBarNotification): Bundle? {
      if (sbn.packageName !in AllowedApps.get(context)) return null
      val notification = sbn.notification
      // El resumen de un grupo repite lo que ya dicen sus avisos.
      if (sbn.isOngoing || notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return null
      val extras = notification.extras
      val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT) ?: return null
      return Bundle().apply {
        putString("packageName", sbn.packageName)
        putString("title", extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty())
        putString("text", text.toString())
        // Lo demás que muestra el aviso: solo lo mira el filtro de seguridad.
        putString(
          "rest",
          listOf(Notification.EXTRA_TEXT, Notification.EXTRA_SUB_TEXT, Notification.EXTRA_SUMMARY_TEXT, Notification.EXTRA_TITLE_BIG)
            .mapNotNull { extras.getCharSequence(it) }
            .plus(extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES).orEmpty())
            .joinToString("\n"),
        )
        // `when` no cambia si la app vuelve a publicar el mismo aviso; `postTime` sí.
        putDouble("postedAt", (if (notification.`when` in 1..sbn.postTime) notification.`when` else sbn.postTime).toDouble())
      }
    }
  }

  override fun onListenerConnected() {
    connected = this
  }

  override fun onListenerDisconnected() {
    connected = null
  }

  override fun onDestroy() {
    connected = null
    super.onDestroy()
  }

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    val data = read(this, sbn) ?: return
    try {
      startService(Intent(this, PaymentTaskService::class.java).putExtras(data))
    } catch (_: IllegalStateException) {
      // Android no permitió arrancar en segundo plano: al abrir la app se relee lo que siga en la barra.
    }
  }
}
