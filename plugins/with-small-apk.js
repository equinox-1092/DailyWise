const { withGradleProperties } = require('expo/config-plugins');

/** Ajustes de tamaño del APK. `android/` se genera con prebuild: aquí no se pierden. */
const PROPERTIES = {
  // R8 quita el código y los recursos que nadie usa (Metro protege los de la app en raw/keep.xml).
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enableShrinkResourcesInReleaseBuilds': 'true',
  // Bibliotecas nativas comprimidas: el APK pesa menos de la mitad; a cambio, Android las extrae al instalar.
  'expo.useLegacyPackaging': 'true',
  // La app no muestra GIF. Android ya lee WebP sin la biblioteca extra.
  'expo.gif.enabled': 'false',
  'expo.webp.enabled': 'false',
};

module.exports = (config) =>
  withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => p.type !== 'property' || !(p.key in PROPERTIES));
    for (const [key, value] of Object.entries(PROPERTIES)) c.modResults.push({ type: 'property', key, value });
    return c;
  });
