const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * SQLCipher (la base cifrada de expo-sqlite) usa OpenSSL, pero expo-sqlite no lo incluye en el APK. Sin esta línea falta
 * libcrypto.so y la app no abre. La versión es la misma con la que expo-sqlite se compila.
 */
const OPENSSL = "implementation 'io.github.ronickg:openssl:3.3.2-1'";

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes(OPENSSL)) c.modResults.contents = c.modResults.contents.replace(/\ndependencies \{\n/, `\ndependencies {\n    ${OPENSSL}\n`);
    if (!c.modResults.contents.includes(OPENSSL)) throw new Error('with-database-encryption: no se encontró "dependencies" en app/build.gradle');
    return c;
  });
