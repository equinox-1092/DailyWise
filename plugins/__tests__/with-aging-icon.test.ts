import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const filter = (category: string) => ({ action: [{}], category: [{ $: { 'android:name': `android.intent.category.${category}` } }] });
const mockMain = { $: { 'android:name': '.MainActivity' }, 'intent-filter': [filter('LAUNCHER'), filter('BROWSABLE')] };

jest.mock('expo/config-plugins', () => ({
  withAndroidManifest: (config: unknown, mod: (c: unknown) => unknown) => {
    mod({ modResults: { manifest: { application: [{ activity: [mockMain] }] } } });
    return config;
  },
}));

it('quita solo la entrada del menú y se puede repetir', () => {
  require('../with-aging-icon')({});
  require('../with-aging-icon')({});
  expect(mockMain['intent-filter']).toEqual([filter('BROWSABLE')]);
});

it('siempre hay un ícono: solo el normal viene activo', () => {
  const xml = readFileSync(join(__dirname, '../../modules/app-icon/android/src/main/AndroidManifest.xml'), 'utf8');
  const aliases = [...xml.matchAll(/<activity-alias[\s\S]*?android:name="\.(\w+)"[\s\S]*?android:enabled="(\w+)"/g)].map((m) => [m[1], m[2]]);
  expect(aliases).toEqual([['IconoNormal', 'true'], ['IconoPolvo', 'false'], ['IconoFisuras', 'false'], ['IconoRoto', 'false']]);
});

it('los íconos envejecidos abren el puente: directo a MainActivity, Android cerraría la app al limpiar el ícono', () => {
  const xml = readFileSync(join(__dirname, '../../modules/app-icon/android/src/main/AndroidManifest.xml'), 'utf8');
  expect([...xml.matchAll(/android:targetActivity="([^"]+)"/g)].map((m) => m[1])).toEqual(['${applicationId}.MainActivity', '.WakeActivity', '.WakeActivity', '.WakeActivity']);
});
