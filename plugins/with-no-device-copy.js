const fs = require('node:fs');
const path = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

/**
 * Nada se copia a la nube ni al pasar los datos a otro teléfono. Desde Android 12, `allowBackup: false` no cubre
 * lo segundo: hacen falta estas reglas. Para cambiar de teléfono está el respaldo de la app.
 * Reemplazan a las de expo-secure-store (`configureAndroidBackup: false`): si se quita este plugin, hay que reactivarlas
 * o la base se copiaría entera.
 */
const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external', 'device_root', 'device_file', 'device_database', 'device_sharedpref'];
const excluded = DOMAINS.map((d) => `    <exclude domain="${d}" path="."/>`).join('\n');
const RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
${excluded}
  </cloud-backup>
  <device-transfer>
${excluded}
  </device-transfer>
</data-extraction-rules>
`;

module.exports = (config) => {
  const withRules = withDangerousMod(config, [
    'android',
    (c) => {
      const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'no_device_copy.xml'), RULES);
      return c;
    },
  ]);
  return withAndroidManifest(withRules, (c) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults).$['android:dataExtractionRules'] = '@xml/no_device_copy';
    return c;
  });
};
