import { PlayOnce } from './sprite-frames';

/* Celebraciones: clips cortos que se ven una vez y quedan quietos en su último cuadro. */
const GOAL = { source: require('../../../../../assets/images/goal-reached.webp'), frames: 56, columns: 8, ratio: 222 / 440 } as const;
const STREAK = { source: require('../../../../../assets/images/streak-flame.webp'), frames: 48, columns: 8, ratio: 248 / 360 } as const;

/** Las monedas se apilan y aparece la bandera: una meta llegó a su monto. */
export const GoalReachedClip = ({ height }: { height: number }) => <PlayOnce sheet={GOAL} height={height} duration={3200} />;

/** La llama crece, brilla y se calma: la racha subió. `still`: llama quieta, cuando no hay nada que celebrar. */
export const StreakClip = ({ height, still }: { height: number; still?: boolean }) => <PlayOnce sheet={STREAK} height={height} duration={2400} still={still} />;
