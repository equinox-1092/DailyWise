import { useColorScheme } from 'react-native';
import { Easing } from 'react-native-reanimated';

/** Paleta sobria: un acento (verde azulado) y colores de estado con contraste AA en ambos modos. */
const light = {
  bg: '#F6F6F3',
  surface: '#FFFFFF',
  surfaceAlt: '#EEEEEA',
  text: '#16181A',
  textMuted: '#5E6267',
  border: '#E2E2DD',
  // Contorno de controles (chips, opciones): 3:1 sobre la superficie para que se vean tocables.
  borderStrong: '#8F938D',
  primary: '#0F6E66',
  onPrimary: '#FFFFFF',
  primarySoft: '#DDEFEC',
  good: '#17733A',
  goodSoft: '#E1F2E6',
  warn: '#9A5B00',
  warnSoft: '#FBEFD9',
  bad: '#B42318',
  badSoft: '#FBE4E1',
  income: '#17733A',
  expense: '#16181A',
  scrim: 'rgba(0,0,0,0.4)',
  // "Daily" del logotipo: el verde de marca en claro; en oscuro, el acento claro para que se lea.
  wordmark: '#0F766E',
};

const dark: typeof light = {
  bg: '#0E0F10',
  surface: '#18191B',
  surfaceAlt: '#232528',
  text: '#F1F1EE',
  textMuted: '#A3A7AC',
  border: '#2C2E31',
  borderStrong: '#6B7075',
  primary: '#3CC4B5',
  onPrimary: '#06201D',
  primarySoft: '#123430',
  good: '#5BD38A',
  goodSoft: '#12301E',
  warn: '#F2B84B',
  warnSoft: '#36280E',
  bad: '#FF8A7E',
  badSoft: '#3A1714',
  income: '#5BD38A',
  expense: '#F1F1EE',
  scrim: 'rgba(0,0,0,0.6)',
  wordmark: '#3CC4B5',
};

export type Palette = typeof light;

/** Colores fijos del logo: no cambian con el tema (el símbolo es una pieza de marca). */
export const brand = {
  teal: '#0F766E',
  tealDeep: '#0A524C',
  flame: '#F59E0B',
  glow: '#FCD34D',
  paper: '#FFFFFF',
  // Degradado de marca: cabecera y botón principal de acceso. Texto blanco encima: 5.5:1 o más.
  gradient: 'linear-gradient(135deg, #0F766E 0%, #0A524C 100%)',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Radios concéntricos: tarjeta (16) = contenido (8) + padding (8)… ajustado por superficie. */
export const radius = { sm: 8, md: 12, lg: 16, sheet: 28, pill: 999 } as const;

/** Área táctil mínima (Material: 48 dp). */
export const TOUCH = 48;

/** Anchos y alturas de pantalla que no son espaciado. */
export const layout = {
  formMax: 440,
  mark: TOUCH + 8,
  // Cabecera de acceso: ~30-35 % del alto, acotada para pantallas pequeñas y en horizontal.
  headerRatio: 0.32,
  headerMin: 168,
  headerMax: 300,
  sheetOverlap: 28,
  field: 56,
} as const;

/** Movimiento compartido (ms). Curva ease-out fuerte: arranca rápido, frena suave. */
export const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
export const motion = {
  press: 100, // al presionar
  release: 160, // al soltar
  fast: 160, // foco, errores
  base: 220, // cambio de modo
  enter: 320, // entrada de pantalla
  stagger: 60, // desfase entre piezas de la entrada
  shift: 12, // desplazamiento de entrada (dp)
  shake: 8, // amplitud de la sacudida (dp)
  shakeStep: 50,
  pressScale: 0.97,
} as const;

/**
 * Introducción (ms). Total: hold + exitMs = 3 s, para que se alcance a ver (tocar la salta).
 * El splash nativo muestra el símbolo a markSize × startScale (imageWidth en app.json = 77),
 * así el primer cuadro de la intro coincide con él y no hay salto.
 */
export const intro = {
  markSize: 96,
  startScale: 0.8,
  springMs: 700,
  flameAt: 600,
  flameMs: 600,
  flamePeak: 1.12,
  textAt: 900,
  wiseDelay: 150,
  textMs: 450,
  hold: 2600,
  exitMs: 400,
  reducedHold: 900,
} as const;

export const type = {
  wordmark: { fontSize: 36, lineHeight: 42, fontWeight: '800' as const, letterSpacing: -0.5 },
  display: { fontSize: 40, lineHeight: 46, fontWeight: '700' as const, letterSpacing: -0.5 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '600' as const },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' as const },
  label: { fontSize: 14, lineHeight: 18, fontWeight: '500' as const },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
};

export const useTheme = (): Palette => (useColorScheme() === 'dark' ? dark : light);
export const palettes = { light, dark };
