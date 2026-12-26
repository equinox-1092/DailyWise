import { router, useNavigation } from 'expo-router';
import { useCallback, useRef } from 'react';

/**
 * Cierra la pantalla que lo usa, una sola vez: un segundo toque, o un guardado que termina cuando ya se salió,
 * no cierra también la de abajo. Si no hay pantalla anterior (widget, enlace), va a Inicio.
 */
export const useGoBack = () => {
  const navigation = useNavigation();
  const left = useRef(false);
  return useCallback(() => {
    if (left.current || !navigation.isFocused()) return;
    left.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [navigation]);
};
