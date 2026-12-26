import { requireOptionalNativeModule } from 'expo';

/** modules/app-icon. Solo existe en Android: iOS no deja cambiar el ícono sin que la app esté abierta. */
const native = requireOptionalNativeModule<{ opened(): void }>('AppIcon');

/** Limpia el ícono y vuelve a contar los días sin abrir la app. */
export const markAppOpened = () => native?.opened();
