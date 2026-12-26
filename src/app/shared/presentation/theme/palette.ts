/** Paleta (docs/DESIGN.md): un acento teal, un acento cálido y estados. Los grises llevan un poco de teal. TypeScript puro para poder probar el contraste. */
export const light = {
  bg: '#F3F6F5',
  surface: '#FFFFFF',
  sheet: '#FFFFFF', // hoja del formulario de acceso
  surfaceAlt: '#E9EFED',
  text: '#14201E',
  textMuted: '#55625F',
  border: '#DBE3E0',
  // Contorno de controles: 3:1 sobre la superficie para que se vean tocables.
  borderStrong: '#7A8784',
  primary: '#0F766E',
  onPrimary: '#FFFFFF',
  primarySoft: '#D9F2EE',
  onPrimarySoft: '#003733',
  tabActive: '#0F766E', // pestaña activa, sobre primarySoft
  accent: '#F59E0B',
  accentSoft: '#FFEEDE',
  onAccentSoft: '#472A00',
  good: '#137333',
  onGood: '#FFFFFF',
  goodSoft: '#E6F4EA',
  onGoodSoft: '#0D5224',
  warn: '#B06000',
  warnSoft: '#FEF7E0',
  onWarnSoft: '#653E00',
  bad: '#B3261E',
  onBad: '#FFFFFF',
  badSoft: '#FCE8E6',
  onBadSoft: '#690005',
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
  surfaceAlt: '#263130',
  text: '#ECF2F0',
  textMuted: '#A3B0AD',
  border: '#2C3735',
  // 3:1 también sobre la hoja, que es la superficie más clara.
  borderStrong: '#74827F',
  primary: '#5DBDB2',
  onPrimary: '#00201D',
  primarySoft: '#00504A',
  onPrimarySoft: '#9CF2E8',
  tabActive: '#9CF2E8',
  accent: '#FFB95F',
  accentSoft: '#472A00',
  onAccentSoft: '#FFDDB8',
  good: '#81C995',
  onGood: '#00210B',
  goodSoft: '#0F381E',
  onGoodSoft: '#B8F2C6',
  warn: '#FFB95F',
  warnSoft: '#3B2500',
  onWarnSoft: '#FFDDB8',
  bad: '#FFB4AB',
  onBad: '#690005',
  badSoft: '#410002',
  onBadSoft: '#FFDAD6',
  scrim: 'rgba(0,0,0,0.6)',
  cardBorder: '#2C3735',
  cardShadow: 'none',
  floatShadow: 'none',
};
