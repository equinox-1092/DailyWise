package expo.modules.dailywidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import org.json.JSONException
import org.json.JSONObject

/** "Disponible hoy" y un "+". No calcula nada: muestra el texto que la app dejó listo para la fecha de hoy. */
class DailyWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    manager.updateAppWidget(ids, build(context))
  }

  companion object {
    private const val PREFS = "daily_widget"
    private const val KEY = "data"

    fun save(context: Context, json: String?) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
      val manager = AppWidgetManager.getInstance(context) ?: return // teléfonos sin widgets
      val ids = manager.getAppWidgetIds(ComponentName(context, DailyWidgetProvider::class.java))
      if (ids.isNotEmpty()) manager.updateAppWidget(ids, build(context))
    }

    private fun build(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.daily_widget)
      val data = read(context)
      val today = data?.let { today(it) }
      views.setTextViewText(R.id.daily_widget_label, today?.getString("label") ?: context.getString(R.string.daily_widget_name))
      views.setTextViewText(R.id.daily_widget_amount, today?.getString("amount") ?: context.getString(R.string.daily_widget_open))
      views.setViewVisibility(R.id.daily_widget_add, if (data == null) View.GONE else View.VISIBLE)
      data?.let { views.setContentDescription(R.id.daily_widget_add, it.getString("addLabel")) }

      // Directo a la pantalla principal: la entrada del menú cambia con el ícono (modules/app-icon).
      val open = Intent(Intent.ACTION_MAIN).setClassName(context.packageName, "${context.packageName}.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      views.setOnClickPendingIntent(R.id.daily_widget_root, activity(context, 0, open))
      val register = Intent(Intent.ACTION_VIEW, Uri.parse("dailywise://registrar")).setPackage(context.packageName)
      views.setOnClickPendingIntent(R.id.daily_widget_add, activity(context, 1, register))
      return views
    }

    private fun activity(context: Context, code: Int, intent: Intent): PendingIntent =
      PendingIntent.getActivity(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    private fun read(context: Context): JSONObject? {
      val json = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
      return try {
        JSONObject(json)
      } catch (_: JSONException) {
        null
      }
    }

    /** null si la app no se abre hace más días de los que dejó listos. */
    private fun today(data: JSONObject): JSONObject? {
      // La app cuenta los días en Lima, esté donde esté el teléfono.
      val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("America/Lima") }
      val date = format.format(Date())
      val days = data.getJSONArray("days")
      return (0 until days.length()).map { days.getJSONObject(it) }.firstOrNull { it.getString("date") == date }
    }
  }
}
