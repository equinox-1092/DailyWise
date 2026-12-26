import { light } from './palette';

/**
 * Símbolo de DailyWise en vectores: una D con la llama dentro.
 * Los PNG de los íconos se generan con estas mismas formas (assets/brand/generate-icons.py).
 */
export const OUTER = 'M140,98.5 H256 A154,157.5 0 0 1 256,413.5 H140 A38,38 0 0 1 102,375.5 V136.5 A38,38 0 0 1 140,98.5 Z';
export const HOLE = 'M157,154.6 H256 A98.7,101.4 0 0 1 256,357.4 H157 Z';
export const FLAME =
  'M234.7,188.5 C251,193 268.3,211 268.3,232 C268.3,240 265.3,245 265.3,250 C265.3,254 267.5,256.6 271,256.6 C278,256.6 285,247 284.5,231 C296,241 303.7,257 303.7,274 C303.7,302 280,324.1 251.2,324.1 C222,324.1 199,301 199,272.5 C199,239 235,232 236.2,203 C236.2,198 235.7,193 234.7,188.5 Z';

/** El mismo logo como texto SVG, para documentos (PDF). */
export const brandLogoSvg = (size: number, color: string): string =>
  `<svg width="${size}" height="${size}" viewBox="96 96 320 320"><path d="${OUTER} ${HOLE}" fill="${color}" fill-rule="evenodd"/><path d="${FLAME}" fill="${light.accent}"/></svg>`;
