export {}; // módulo: el plugin es CommonJS y se carga con require

jest.mock('expo/config-plugins', () => ({ withAppBuildGradle: (config: unknown) => config }));

const { signRelease } = require('../with-release-signing') as { signRelease: (gradle: string) => string };

/** Las partes de build.gradle que toca el plugin, como las genera Expo. */
const GRADLE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            signingConfig signingConfigs.debug
            minifyEnabled true
        }
    }
}
`;

it('el release usa la clave propia si está configurada; debug no cambia', () => {
  const out = signRelease(GRADLE);
  expect(out).toContain("signingConfig (findProperty('DAILYWISE_STORE_FILE') ? signingConfigs.release : signingConfigs.debug)");
  expect(out).toMatch(/debug \{\s+signingConfig signingConfigs\.debug\s/);
  expect(out.match(/storeFile file\(findProperty/g)).toHaveLength(1);
});

it('aplicarlo dos veces no cambia nada más', () => {
  expect(signRelease(signRelease(GRADLE))).toBe(signRelease(GRADLE));
});

it('si la plantilla cambia, la compilación se detiene en vez de firmar mal en silencio', () => {
  expect(() => signRelease('android { }')).toThrow('with-release-signing');
});
