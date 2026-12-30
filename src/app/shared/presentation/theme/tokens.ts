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

/** La medalla del mes: oro y la cinta de la marca. No cambia con el tema. */
export const medal = {
  gold: ['#FFD98A', brand.flame],
  edge: '#B86A00',
  star: '#FFFFFF',
  ribbon: [brand.tealBright, brand.teal],
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, page: 20, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, control: 16, lg: 20, xl: 24, sheet: 28, hero: 32, pill: 999 } as const;

/** Área táctil mínima (Material: 48 dp). */
export const TOUCH = 48;

/** Anchos y alturas de pantalla que no son espaciado. */
export const layout = {
  formMax: 440,
  field: 56, // campos y botón principal
  secondary: 52, // botón que acompaña al principal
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
  ring: 900, // el aro del día
  fill: 500, // barras, anillos y gráficos: dibujan un dato, no bloquean nada
  shift: 12, // desplazamiento de entrada (dp)
  shake: 8, // amplitud de la sacudida (dp)
  shakeStep: 50,
  pressScale: 0.97,
  toast: 5000, // lo que dura una tarjeta de aviso
  savedHold: 600, // lo que se ve "Guardado" antes de salir de la pantalla
} as const;

/**
 * Resortes, para lo que se toca o se arrastra: si cambia de destino a mitad de camino, siguen con la velocidad
 * que traían. Solo rebota lo que el dedo lanzó (`fling`) y el icono de la pestaña elegida (`hop`).
 */
export const spring = {
  settle: { duration: 300, dampingRatio: 1 },
  follow: { duration: 150, dampingRatio: 1 }, // sigue al dedo de cerca sin pegarse a él
  fling: { duration: 300, dampingRatio: 0.8 },
  hop: { duration: 360, dampingRatio: 0.5 }, // el salto del icono al elegir una pestaña
  dismiss: { duration: 200, dampingRatio: 1, overshootClamping: true },
} as const;

/**
 * Introducción (ms). Total: hold + exitMs = 2.5 s (tocar la salta).
 * El splash nativo muestra el logo apagado a markSize × startScale (imageWidth en app.json = 96),
 * así el primer cuadro de la intro coincide con él y no hay salto.
 */
export const intro = {
  markSize: 120,
  startScale: 0.8,
  wordY: 80, // del centro del logo al del nombre
  flameAt: 100,
  flameMs: 800,
  coverAt: 850, // el verde de la marca crece desde el logo
  coverMs: 500,
  textAt: 1150,
  wiseAt: 1330,
  total: 1850,
  hold: 2050,
  exitMs: 450, // el círculo se abre sobre la app
  reducedHold: 900,
} as const;

/** Bienvenida al ingresar o crear la cuenta (ms). Total: hold + exitMs = 1.7 s (tocar la salta). */
export const entry = {
  markHeight: 96, // alto de la D
  coverMs: 180, // el verde tapa el formulario
  markAt: 100,
  markMs: 420,
  flameAt: 380,
  flameMs: 400,
  hold: 1050,
  exitMs: 650, // se entra por el hueco de la D
} as const;

/** Al abrir Racha (ms), una cosa detrás de otra: los días, el número y, si se acaba de ganar, la medalla. */
export const streakIntro = {
  daysAt: 150,
  dayStep: 60,
  countAt: 570, // con el último día
  medalAt: 1100, // el número ya llegó
  flipMs: 520,
  shineMs: 700,
} as const;

/** Animación de carga (ms). */
export const loader = {
  size: 112,
  loopMs: 2900, // una vuelta de la llama
  showAfter: 300, // las esperas más cortas no la muestran
  skeletonAfter: 120, // antes que la llama: tiene la forma de lo que viene y no distrae
  pulseAfter: 1000, // el esqueleto late solo en esperas largas
  pulseMs: 800, // medio latido del esqueleto
} as const;

/** En Android cada peso de una fuente propia es una familia: nunca se usa `fontWeight`. */
export const font = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
} as const;

/** El espacio entre letras depende del tamaño: se cierra en lo grande y se abre un poco en lo chico. */
export const type = {
  wordmark: { fontSize: 36, lineHeight: 46, fontFamily: font.bold, letterSpacing: -0.5 },
  display: { fontSize: 40, lineHeight: 46, fontFamily: font.bold, letterSpacing: -1.2 },
  hero: { fontSize: 32, lineHeight: 39, fontFamily: font.bold, letterSpacing: -0.8 },
  headline: { fontSize: 28, lineHeight: 35, fontFamily: font.bold, letterSpacing: -0.6 },
  title: { fontSize: 20, lineHeight: 27, fontFamily: font.semibold, letterSpacing: -0.35 },
  heading: { fontSize: 16, lineHeight: 24, fontFamily: font.semibold, letterSpacing: -0.15 },
  body: { fontSize: 16, lineHeight: 24, fontFamily: font.regular, letterSpacing: 0 },
  row: { fontSize: 16, lineHeight: 24, fontFamily: font.medium, letterSpacing: 0 },
  label: { fontSize: 14, lineHeight: 20, fontFamily: font.semibold, letterSpacing: 0 },
  note: { fontSize: 14, lineHeight: 20, fontFamily: font.regular, letterSpacing: 0 },
  caption: { fontSize: 13, lineHeight: 18, fontFamily: font.medium, letterSpacing: 0 },
};
