const { withAndroidManifest } = require('expo/config-plugins');

const LAUNCHER = 'android.intent.category.LAUNCHER';

/**
 * El ícono del menú lo ponen las entradas de modules/app-icon, que cambian según los días sin abrir la app.
 * Sin quitar la de MainActivity saldrían dos íconos.
 */
module.exports = (config) =>
  withAndroidManifest(config, (c) => {
    const main = c.modResults.manifest.application[0].activity.find((a) => a.$['android:name'] === '.MainActivity');
    main['intent-filter'] = main['intent-filter'].filter((f) => !f.category?.some((x) => x.$['android:name'] === LAUNCHER));
    return c;
  });
