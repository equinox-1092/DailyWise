package expo.modules.appicon

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * Puente invisible de los íconos envejecidos. Android cierra la tarea que se abrió desde una entrada cuando esa entrada
 * se desactiva: si abrieran MainActivity directamente, limpiar el ícono cerraría la app recién abierta.
 */
class WakeActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // Copia el intent: un aviso tocado trae sus datos en los extras.
    startActivity(Intent(intent).setClassName(packageName, "$packageName.MainActivity").setFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    finish()
  }
}
