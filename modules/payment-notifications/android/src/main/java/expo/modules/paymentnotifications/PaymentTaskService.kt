package expo.modules.paymentnotifications

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Corre la tarea `DetectarMovimiento` (index.ts) con un aviso, aunque la app esté cerrada. */
class PaymentTaskService : HeadlessJsTaskService() {
  // Sin reentrega: Android no conserva el aviso si el sistema detiene la tarea.
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    super.onStartCommand(intent, flags, startId)
    return START_NOT_STICKY
  }

  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
    val extras = intent?.extras ?: return null
    return HeadlessJsTaskConfig("DetectarMovimiento", Arguments.fromBundle(extras), 30_000, true)
  }
}
