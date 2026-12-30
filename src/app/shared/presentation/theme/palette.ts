/** Paleta (docs/DESIGN.md): un acento teal, un acento cálido y estados. Los grises llevan un poco de teal. TypeScript puro para poder probar el contraste. */
export const light = {
  bg: '#F3F6F5',
  surface: '#FFFFFF',
  sheet: '#FFFFFF', // hojas que suben desde abajo
  surfaceAlt: '#E9EFED',
  text: '#14201E',
  textMuted: '#55625F',
  border: '#DBE3E0',
  // Contorno de controles: 3:1 sobre la superficie para que se vean tocables.
  borderStrong: '#7A8784',
  track: '#CBD6D3', // lo que falta de un aro o una barra
  primary: '#0F766E',
  onPrimary: '#FFFFFF',
  primarySoft: '#D9F2EE',
  onPrimarySoft: '#003733',
  tabActive: '#0F766E', // pestaña activa, sobre primarySoft
  accent: '#F59E0B',
  onAccent: '#472A00',
  accentSoft: '#FFEEDE',
  onAccentSoft: '#472A00',
  good: '#137333',
  onGood: '#FFFFFF',
  goodSoft: '#E6F4EA',
  onGoodSoft: '#0D5224',
  warn: '#8F4E00',
  warnSoft: '#FEF7E0',
  onWarnSoft: '#653E00',
  bad: '#B3261E',
  onBad: '#FFFFFF',
  badSoft: '#FCE8E6',
  onBadSoft: '#690005',
  // Escena verde del acceso, el bloqueo y el escaneo: en los dos temas es oscura.
  scene: '#0A524C',
  onScene: '#FFFFFF',
  sceneMuted: '#CFE9E4',
  sceneTrack: 'rgba(255,255,255,0.18)',
  sceneLight: '#9CF2E8',
  sceneEdge: '#A9CFC8', // canto del logo en relieve
  onSceneLight: '#00201D',
  sceneBad: '#FFB4AB', // aviso o exceso sobre la escena
  // Mensaje del robot en Inicio.
  banner: '#0F766E',
  onBanner: '#FFFFFF',
  bannerMuted: '#E3F5F2',
  bannerButton: '#0A524C',
  scrim: 'rgba(0,0,0,0.4)',
  // Elevación: sombra en claro, borde en oscuro. Nunca las dos.
  cardBorder: 'transparent',
  // Dos capas, como la luz real: una pegada que dibuja el borde y otra amplia que la levanta.
  cardShadow: '0 1px 2px rgba(15,50,45,0.05), 0 6px 20px rgba(15,50,45,0.06)',
  floatShadow: '0 2px 6px rgba(15,50,45,0.10), 0 10px 28px rgba(15,50,45,0.18)',
};

export type Palette = typeof light;

export const dark: Palette = {
  bg: '#0F1413',
  surface: '#19201F',
  sheet: '#1F2827',
  // Más clara que la hoja: un botón secundario sobre ella tiene que verse.
  surfaceAlt: '#2E3B39',
  text: '#ECF2F0',
  textMuted: '#A3B0AD',
  border: '#2C3735',
  // 3:1 también sobre la hoja, que es la superficie más clara.
  borderStrong: '#74827F',
  track: '#34413F',
  primary: '#5DBDB2',
  onPrimary: '#00201D',
  primarySoft: '#00504A',
  onPrimarySoft: '#9CF2E8',
  tabActive: '#9CF2E8',
  accent: '#FFB95F',
  onAccent: '#472A00',
  accentSoft: '#472A00',
  onAccentSoft: '#FFDDB8',
  good: '#81C995',
  onGood: '#00210B',
  goodSoft: '#0F381E',
  onGoodSoft: '#B8F2C6',
  // Amarillo y no ámbar: el ámbar es solo de la racha y de la marca del aro.
  warn: '#E6CC5C',
  warnSoft: '#332A00',
  onWarnSoft: '#F5E6A3',
  bad: '#F28B82',
  onBad: '#3B0A06',
  badSoft: '#4A1A16',
  onBadSoft: '#FFDAD6',
  scene: '#07332F',
  onScene: '#ECF2F0',
  sceneMuted: '#A9CFC8',
  sceneTrack: 'rgba(255,255,255,0.14)',
  sceneLight: '#5DBDB2',
  sceneEdge: '#74827F',
  onSceneLight: '#00201D',
  sceneBad: '#FFB4AB',
  banner: '#00504A',
  onBanner: '#FFFFFF',
  bannerMuted: '#CFE9E4',
  bannerButton: '#002B27',
  scrim: 'rgba(0,0,0,0.6)',
  cardBorder: '#2C3735',
  cardShadow: 'none',
  floatShadow: 'none',
};
