import { requireOptionalNativeModule } from 'expo';

/** modules/app-icon. Solo existe en Android: iOS no deja cambiar el ícono sin que la app esté abierta. */
const native = requireOptionalNativeModule<{ opened(): void }>('AppIcon');

/** Limpia el ícono y vuelve a contar los días sin abrir la app. */
export const markAppOpened = () => {
  try {
    native?.opened();
  } catch (e) {
    // Es un adorno: si falla, la app se abre igual.
    console.warn('No se pudo actualizar el ícono', e);
  }
};
