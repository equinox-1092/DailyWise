const FREE_ATTEMPTS = 5;

/**
 * Espera antes de probar otra vez, según los fallos seguidos. El tope es un minuto a propósito: frena a quien
 * adivina a mano sin que otra persona pueda dejar fuera al dueño por mucho rato.
 */
export const waitAfter = (fails: number): number => {
  if (fails < FREE_ATTEMPTS) return 0;
  return fails === FREE_ATTEMPTS ? 30_000 : 60_000;
};
