import { Tabs, useIsFocused, usePathname } from 'expo-router';
import type { BottomTabNavigationOptions } from 'expo-router/tabs';
import { Easing, View } from 'react-native';
import { RegisterFab, TabBar } from '@/app/features/dashboard/presentation/TabBar';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOutPoints, motion } from '@/app/shared/presentation/theme/tokens';

type SceneStyle = NonNullable<BottomTabNavigationOptions['sceneStyleInterpolator']>;

/**
 * Cambio de sección: la que sale se desvanece y la nueva aparece con un desplazamiento corto desde el lado
 * de su pestaña. `progress` vale 0 en la sección activa, -1 en las de la izquierda y 1 en las de la derecha.
 * La opacidad llega a 0 antes del final (0.7) para que los textos de las dos casi no se encimen.
 */
const sceneStyle =
  (shift: number): SceneStyle =>
  ({ current: { progress } }) => ({
    sceneStyle: {
      opacity: progress.interpolate({ inputRange: [-0.7, 0, 0.7], outputRange: [0, 1, 0], extrapolate: 'clamp' }),
      transform: [{ translateX: progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-shift, 0, shift] }) }],
    },
  });
const slide = sceneStyle(motion.shift * 2);
const fadeOnly = sceneStyle(0);

// El navegador anima con Animated de React Native, que no acepta la curva de Reanimated.
const transitionSpec: BottomTabNavigationOptions['transitionSpec'] = {
  animation: 'timing',
  config: { duration: motion.enter, easing: Easing.bezier(...easeOutPoints) },
};

export default function TabsLayout() {
  const reduce = useReduceMotion();
  // Sin foco hay una pantalla encima (registrar, tarjetas…): ahí la barra no se ve.
  const hidden = !useIsFocused();
  const adds = usePathname() === '/movimientos';
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{ headerShown: false, transitionSpec, sceneStyleInterpolator: reduce ? fadeOnly : slide }}
        tabBar={(props) => <TabBar {...props} hidden={hidden} />}
      >
        <Tabs.Screen name="index" />
        <Tabs.Screen name="movimientos" />
        <Tabs.Screen name="metas" />
        <Tabs.Screen name="resumen" />
        <Tabs.Screen name="perfil" />
      </Tabs>
      {/* Solo en Movimientos: Inicio ya tiene "Registrar gasto" y las demás tienen su propia acción. */}
      <RegisterFab hidden={hidden || !adds} />
    </View>
  );
}
