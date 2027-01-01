// Une el mapa, MapLibre GL JS y la fuente en un solo archivo que viaja dentro de la app.
// Ejecutar al cambiar map.html o la versión de maplibre-gl: node scripts/build-map.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dir = new URL('../src/app/features/movements/presentation/place-map/', import.meta.url);
const read = (path) => readFileSync(path, 'utf8');
const parts = {
  '/*MAPLIBRE_CSS*/': read(require.resolve('maplibre-gl/dist/maplibre-gl.css')),
  '/*MAPLIBRE_JS*/': read(require.resolve('maplibre-gl/dist/maplibre-gl.js')).replaceAll('</script', '<\\/script').replace(/\n\/\/# sourceMappingURL=.*/, ''),
  '/*FONT*/': `data:font/ttf;base64,${readFileSync(require.resolve('@expo-google-fonts/poppins/500Medium/Poppins_500Medium.ttf')).toString('base64')}`,
};
let html = read(new URL('map.html', dir));
// Con función: el código de MapLibre trae `$&`, que `replace` interpretaría.
for (const [mark, value] of Object.entries(parts)) html = html.replace(mark, () => value);
writeFileSync(new URL('map-page.json', dir), JSON.stringify({ html }));
console.log(`map-page.json: ${Math.round(html.length / 1024)} KB`);
