/** Distancia que recorrería un objeto lanzado a esta velocidad (dp/s) hasta frenar: la misma caída que el desplazamiento. */
export const project = (velocity: number, deceleration = 0.998): number => {
  'worklet';
  return ((velocity / 1000) * deceleration) / (1 - deceleration);
};

/** Resistencia pasado un borde: cuanto más se estira, menos avanza. Nunca llega a `limit`. */
export const rubberband = (overshoot: number, limit: number): number => {
  'worklet';
  return (overshoot * limit * 0.55) / (limit + 0.55 * Math.abs(overshoot));
};
