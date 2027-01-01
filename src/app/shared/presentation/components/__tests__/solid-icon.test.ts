import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import glyphs from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/MaterialCommunityIcons.json';
import { solidIcon } from '../solid-icon';

const src = join(__dirname, '../../../../');
// Donde un icono puede pasar de contorno a relleno: las categorías, también las que elige el usuario, y las filas del registro.
const files = ['features/categories/domain/category.ts', 'features/categories/presentation/CategoriesScreen.tsx', ...['movement-details', 'method-picker', 'place-field', 'receipt-field', 'RegisterScreen'].map((x) => `features/movements/presentation/${x}.tsx`)];
const icons = [...new Set(files.flatMap((f) => [...readFileSync(join(src, f), 'utf8').matchAll(/['"]([a-z0-9-]+-outline)['"]/g)].map((m) => m[1] as string)))];

it('cada icono de contorno tiene su versión rellena', () => {
  expect(icons.length).toBeGreaterThan(20);
  expect(icons.filter((x) => !(solidIcon(x) in glyphs))).toEqual([]);
});

it('uno sin versión de contorno queda igual', () => {
  expect(solidIcon('bus')).toBe('bus');
});
