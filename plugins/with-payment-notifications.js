const { withAndroidManifest } = require('expo/config-plugins');

const SERVICE = 'expo.modules.paymentnotifications.PaymentListenerService';

/**
 * El módulo payment-notifications declara el servicio que lee notificaciones. Google Play Protect bloquea los APK que lo
 * declaran si se instalan desde el navegador, un chat o el gestor de archivos. Con SIN_DETECCION=1 se quita del APK:
 * la app funciona igual y la función no se muestra.
 */
module.exports = (config) =>
  withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    const [app] = manifest.application;
    // `android/` se reutiliza entre compilaciones: primero se quita lo que dejó la anterior.
    const services = (app.service ?? []).filter((s) => s.$['android:name'] !== SERVICE);
    if (process.env.SIN_DETECCION === '1') {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
      services.push({ $: { 'android:name': SERVICE, 'tools:node': 'remove' } });
    }
    app.service = services;
    return c;
  });
