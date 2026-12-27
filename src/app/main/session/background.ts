import { makeBackgroundQueue } from '@/app/shared/application/background-queue';

/** Aunque la app no quede libre, se hace a más tardar en este tiempo. */
const MAX_WAIT_MS = 2000;

/** Cola de la app: ver makeBackgroundQueue. */
export const background = makeBackgroundQueue((run) => void requestIdleCallback(run, { timeout: MAX_WAIT_MS }));
