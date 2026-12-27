/**
 * Cuadro de una pose para `clock`, en vueltas. Las poses que van y vuelven (`mirrored`) guardan solo la ida, de un
 * extremo al otro: así caben el doble de cuadros en la misma memoria. La vuelta empieza y termina en el cuadro del medio.
 */
export const poseFrameAt = (clock: number, frames: number, mirrored: boolean): number => {
  'worklet';
  const lap = clock % 1;
  if (!mirrored) return Math.min(frames - 1, Math.floor(lap * frames));
  const t = (lap + 0.75) % 1;
  return Math.round((t < 0.5 ? 2 * t : 2 - 2 * t) * (frames - 1));
};

/** Los dos cuadros vecinos de un ángulo y cuánto se ve el segundo (0 a 1): entre los dos no se nota el salto. */
export const blendAt = (deg: number, { max, step, count }: { max: number; step: number; count: number }) => {
  'worklet';
  const at = Math.min(count - 1, Math.max(0, (deg + max) / step));
  const from = Math.floor(at);
  return { from, to: Math.min(count - 1, from + 1), mix: at - from };
};
