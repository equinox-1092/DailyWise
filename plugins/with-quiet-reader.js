const { withAndroidManifest } = require('expo/config-plugins');

const SERVICE = 'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery';

/**
 * El lector de boletas (ML Kit) lee en el teléfono, pero además le envía a Google datos de uso de la biblioteca.
 * Sin este servicio no encuentra a dónde enviarlos y los descarta: nada sale del teléfono.
 */
module.exports = (config) =>
  withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const [app] = manifest.application;
    app.service = [...(app.service ?? []).filter((s) => s.$['android:name'] !== SERVICE), { $: { 'android:name': SERVICE, 'tools:node': 'remove' } }];
    return c;
  });
