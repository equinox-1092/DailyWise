import type { ComponentType } from 'react';

// En producción `__DEV__` es false y Metro elimina la rama entera: la pantalla no entra en el APK.
const Simulator: ComponentType = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/app/features/detections/presentation/SimulatorScreen') as typeof import('@/app/features/detections/presentation/SimulatorScreen')).SimulatorScreen
  : () => null;

export default Simulator;
