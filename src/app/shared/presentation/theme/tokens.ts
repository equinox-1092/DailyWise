import { useColorScheme } from 'react-native';
import { Easing } from 'react-native-reanimated';
import { dark, light, type Palette } from './palette';

export type { Palette };
export const palettes = { light, dark };
/** Sigue `Appearance`: la preferencia Claro/Oscuro/Sistema se aplica ahí (ver prefs.ts). */
export const useTheme = (): Palette => (useColorScheme() === 'dark' ? dark : light);

/** Colores fijos del logo: no cambian con el tema (el símbolo es una pieza de marca). */
export const brand = {
  teal: '#0F766E',
  tealDeep: '#0A524C',
  tealBright: '#11847B', // extremo claro del botón de acceso: 4.5:1 con blanco
  flame: '#F59E0B',
  paper: '#FFFFFF',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, page: 20, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, sheet: 24, hero: 32, pill: 999 } as const;

/** Área táctil mínima (Material: 48 dp). */
export const TOUCH = 48;

/** Anchos y alturas de pantalla que no son espaciado. */
export const layout = {
  formMax: 440,
  // Ilustración de acceso: ~18 % del alto, acotada para pantallas pequeñas y en horizontal.
  artRatio: 0.18,
  artMin: 88,
  artMax: 168,
  field: 56, // campos y botón de acceso
  tabBar: 64,
  tabBarGap: 12, // margen de la barra flotante a los lados y abajo
  fab: 56,
} as const;

/** Movimiento compartido (ms). Una sola curva de salida: arranca rápido, frena suave. */
export const easeOutPoints = [0.23, 1, 0.32, 1] as const;
export const easeOut = Easing.bezier(...easeOutPoints);
export const motion = {
  press: 100, // al presionar
  release: 160, // al soltar
  fast: 160, // foco, errores, salidas
  base: 220, // cambio de estado
  enter: 240, // entrada de superficies
  stagger: 45, // desfase entre piezas de la entrada
  fill: 500, // barras, anillos y gráficos: dibujan un dato, no bloquean nada
  shift: 12, // desplazamiento de entrada (dp)
  shake: 8, // amplitud de la sacudida (dp)
  shakeStep: 50,
  pressScale: 0.97,
  toast: 5000, // lo que dura una tarjeta de aviso
  savedHold: 600, // lo que se ve "Guardado" antes de salir de la pantalla
} as const;

/**
 * Introducción (ms). Total: hold + exitMs = 3 s, para que se alcance a ver (tocar la salta).
 * El splash nativo muestra el logo apagado a markSize × startScale (imageWidth en app.json = 96),
 * así el primer cuadro de la intro coincide con él y no hay salto.
 */
export const intro = {
  markSize: 120,
  startScale: 0.8,
  lockupScale: 0.46, // tamaño del símbolo junto al nombre
  lockupGap: 12,
  wordWidth: 185, // "DailyWise" en type.wordmark, sin escalar
  flameAt: 200,
  flameMs: 1100,
  slideAt: 1150,
  textAt: 1350,
  wiseAt: 1650,
  total: 2550,
  hold: 2600,
  exitMs: 400,
  reducedHold: 900,
} as const;

/** Animación de carga (ms). */
export const loader = {
  size: 112,
  loopMs: 2900, // una vuelta de la llama
  igniteMs: 1300, // la llama se enciende
  showAfter: 300, // las esperas más cortas no la muestran
} as const;

/** En Android cada peso de una fuente propia es una familia: nunca se usa `fontWeight`. */
export const font = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
} as const;

export const type = {
  wordmark: { fontSize: 36, lineHeight: 46, fontFamily: font.bold, letterSpacing: -0.5 },
  display: { fontSize: 36, lineHeight: 46, fontFamily: font.bold, letterSpacing: -0.5 },
  hero: { fontSize: 30, lineHeight: 38, fontFamily: font.bold, letterSpacing: -0.5 },
  headline: { fontSize: 24, lineHeight: 32, fontFamily: font.semibold },
  title: { fontSize: 20, lineHeight: 28, fontFamily: font.semibold },
  heading: { fontSize: 16, lineHeight: 22, fontFamily: font.semibold },
  body: { fontSize: 14, lineHeight: 21, fontFamily: font.regular },
  label: { fontSize: 14, lineHeight: 20, fontFamily: font.semibold },
  caption: { fontSize: 12, lineHeight: 17, fontFamily: font.medium },
};
