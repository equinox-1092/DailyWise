const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Firma el release con la clave propia. La plantilla usa debug.keystore, que es pública: con ella cualquiera puede
 * firmar una "actualización" que Android instala encima y que lee todos los datos de la app.
 * La clave y sus contraseñas van en ~/.gradle/gradle.properties, nunca en el repositorio:
 *   DAILYWISE_STORE_FILE, DAILYWISE_STORE_PASSWORD, DAILYWISE_KEY_ALIAS, DAILYWISE_KEY_PASSWORD
 * Sin ellas se sigue firmando con debug (sirve para medir en el propio teléfono) y la compilación lo avisa.
 */
const SIGNING = `signingConfigs {
        release {
            if (findProperty('DAILYWISE_STORE_FILE')) {
                storeFile file(findProperty('DAILYWISE_STORE_FILE'))
                storePassword findProperty('DAILYWISE_STORE_PASSWORD')
                keyAlias findProperty('DAILYWISE_KEY_ALIAS')
                keyPassword findProperty('DAILYWISE_KEY_PASSWORD')
            } else {
                logger.warn('DailyWise: release firmado con la clave PUBLICA de debug. No compartas este APK.')
            }
        }`;

const signRelease = (gradle) => {
  // prebuild --no-clean parte del archivo ya modificado.
  if (gradle.includes('DAILYWISE_STORE_FILE')) return gradle;
  const signed = gradle
    .replace(/(release \{[^}]*?signingConfig )signingConfigs\.debug/, "$1(findProperty('DAILYWISE_STORE_FILE') ? signingConfigs.release : signingConfigs.debug)")
    .replace('signingConfigs {', () => SIGNING);
  if (!signed.includes('? signingConfigs.release') || !signed.includes('storeFile file(findProperty')) {
    throw new Error('with-release-signing: build.gradle cambió y no se pudo configurar la firma');
  }
  return signed;
};

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    c.modResults.contents = signRelease(c.modResults.contents);
    return c;
  });
module.exports.signRelease = signRelease;
