package expo.modules.appicon

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import java.util.concurrent.TimeUnit

/** El ícono envejece si la app no se abre: polvo, fisuras y, al final, roto. Al abrirla vuelve a ser el de siempre. */
internal object AgingIcon {
  private const val PREFS = "app_icon"
  private const val LAST_OPENED = "last_opened"

  /** Escrito y no leído de la clase: en el release, R8 la renombra y la deja sin paquete. */
  private const val ALIASES = "expo.modules.appicon"

  /** Días sin abrir la app desde los que se ve cada ícono. */
  private val PHASES = listOf(0L to "IconoNormal", 3L to "IconoPolvo", 7L to "IconoFisuras", 14L to "IconoRoto")

  fun opened(context: Context) {
    prefs(context).edit().putLong(LAST_OPENED, System.currentTimeMillis()).apply()
    refresh(context)
  }

  fun refresh(context: Context) {
    val now = System.currentTimeMillis()
    val last = prefs(context).getLong(LAST_OPENED, now)
    val days = TimeUnit.MILLISECONDS.toDays(now - last)
    // Con el reloj atrasado `days` es negativo: cuenta como recién abierta.
    show(context, PHASES.lastOrNull { days >= it.first } ?: PHASES.first())
    PHASES.firstOrNull { it.first > maxOf(days, 0) }?.let { schedule(context, last + TimeUnit.DAYS.toMillis(it.first)) }
  }

  private fun show(context: Context, phase: Pair<Long, String>) {
    val pm = context.packageManager
    val changes = PHASES.mapNotNull { (_, name) ->
      val component = ComponentName(context.packageName, "$ALIASES.$name")
      val current = pm.getComponentEnabledSetting(component)
      val enabled = current == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
        (current == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && name == PHASES.first().second)
      val wanted = name == phase.second
      if (enabled == wanted) null
      else component to if (wanted) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED
    }
    if (changes.isEmpty()) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      pm.setComponentEnabledSettings(changes.map { (c, state) -> PackageManager.ComponentEnabledSetting(c, state, PackageManager.DONT_KILL_APP) })
    } else {
      // Primero se activa el nuevo: nunca hay un momento sin ícono.
      changes.sortedByDescending { it.second == PackageManager.COMPONENT_ENABLED_STATE_ENABLED }
        .forEach { (c, state) -> pm.setComponentEnabledSetting(c, state, PackageManager.DONT_KILL_APP) }
    }
  }

  /** Sin hora exacta: Android lo agrupa con otros avisos y no gasta batería. */
  private fun schedule(context: Context, at: Long) {
    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val intent = PendingIntent.getBroadcast(
      context, 0, Intent(context, IconReceiver::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    alarms.set(AlarmManager.RTC, at, intent)
  }

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}

/** Alarma de la siguiente fase. Reiniciar el teléfono o actualizar la app borra las alarmas: se programa otra vez. */
class IconReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = AgingIcon.refresh(context)
}
