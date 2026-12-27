import { readFileSync } from 'fs';

const read = (path: string) => readFileSync(`modules/app-icon/android/${path}`, 'utf8');

// Los nombres de los íconos van escritos en Kotlin: si no coinciden con el manifiesto, el release se cierra al abrir.
test('cada ícono del código existe en el manifiesto, con el paquete del módulo', () => {
  const code = read('src/main/java/expo/modules/appicon/AgingIcon.kt');
  const inCode = [...code.matchAll(/L to "(\w+)"/g)].map((m) => m[1]);
  const inManifest = [...read('src/main/AndroidManifest.xml').matchAll(/<activity-alias\s+android:name="\.(\w+)"/g)].map((m) => m[1]);
  expect(inCode).toHaveLength(4);
  expect(inCode).toEqual(inManifest);
  expect(code).toContain(`ALIASES = "${/namespace\s*=?\s*["']([\w.]+)["']/.exec(read('build.gradle'))![1]}"`);
});
