import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { msg, t } from '@/app/shared/i18n';
import { AppText, Icon, type IconName, Press, useCardStyle } from '@/app/shared/presentation/components/primitives';
import { easeOut, font, layout, motion, radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';

const TABS: Record<string, { label: string; icon: IconName; activeIcon: IconName }> = {
  index: { label: msg('Inicio'), icon: 'home-outline', activeIcon: 'home' },
  movimientos: { label: msg('Movimientos'), icon: 'receipt-text-outline', activeIcon: 'receipt-text' },
  metas: { label: msg('Metas'), icon: 'flag-outline', activeIcon: 'flag' },
  resumen: { label: msg('Resumen'), icon: 'chart-box-outline', activeIcon: 'chart-box' },
  perfil: { label: msg('Perfil'), icon: 'account-outline', activeIcon: 'account' },
};

/**
 * Baja la barra y el "+" fuera de la pantalla mientras hay otra encima: la transición de Android deja ver
 * la de abajo. Solo se mueve con transform, así las secciones no cambian de tamaño.
 */
const useSlideAway = (hidden: boolean) => {
  const insets = useSafeAreaInsets();
  const distance = insets.bottom + layout.tabBarGap + layout.tabBar + space.lg + layout.fab + space.xl;
  const away = useSharedValue(hidden ? 1 : 0);
  useEffect(() => {
    away.set(withTiming(hidden ? 1 : 0, { duration: hidden ? motion.fast : motion.enter, easing: easeOut }));
  }, [hidden, away]);
  return useAnimatedStyle(() => ({ transform: [{ translateY: away.get() * distance }] }));
};

/** Barra inferior flotante: cinco pestañas con icono y texto. La pastilla se desliza hasta la activa. */
export const TabBar = ({ state, navigateToTab, hidden }: BottomTabBarProps & { hidden: boolean }) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const surface = useCardStyle();
  const slideAway = useSlideAway(hidden);
  const tabs = state.routes.filter((r) => TABS[r.name]);
  const active = tabs.findIndex((r) => r.key === state.routes[state.index]?.key);
  // Empieza en la pestaña activa: la primera vez no se desliza.
  const position = useSharedValue(active);
  useEffect(() => {
    position.set(withTiming(active, { duration: motion.enter, easing: easeOut }));
  }, [active, position]);
  // La pastilla mide lo mismo que una pestaña: 100 % es una pestaña de distancia.
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: `${position.get() * 100}%` }] }));

  return (
    <Animated.View style={[s.dock, { paddingBottom: insets.bottom + layout.tabBarGap }, slideAway]}>
      <View style={[s.bar, surface]}>
        <View accessibilityRole="tablist" style={s.tabs}>
          <Animated.View style={[s.pill, { width: `${100 / tabs.length}%`, backgroundColor: c.primarySoft }, pill]} />
          {tabs.map((route, i) => {
            const focused = i === active;
            const tab = TABS[route.name];
            const color = focused ? c.tabActive : c.textMuted;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={t(tab.label)}
                onPress={() => !focused && navigateToTab(route.key)}
                style={s.tab}
              >
                <Icon name={focused ? tab.activeIcon : tab.icon} size={20} color={color} />
                {/* Una línea que se ajusta al ancho: con texto grande, "Movimientos" no cabe en un quinto de pantalla. */}
                <AppText
                  variant="caption"
                  color={color}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1.2}
                  style={[s.label, focused && { fontFamily: font.semibold }]}
                >
                  {t(tab.label)}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Animated.View>
  );
};

/** Botón "+" flotante. Va fuera de la barra: Android no entrega toques fuera del contenedor. */
export const RegisterFab = ({ hidden }: { hidden: boolean }) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const slideAway = useSlideAway(hidden);
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[s.fabBox, { bottom: insets.bottom + layout.tabBarGap + layout.tabBar + space.lg }, slideAway]}
    >
      <Press
        accessibilityLabel={t('Registrar gasto o ingreso')}
        onPress={() => router.push('/registrar')}
        style={[s.fab, { backgroundColor: c.primary, boxShadow: c.floatShadow }]}
      >
        <Icon name="plus" size={28} color={c.onPrimary} />
      </Press>
    </Animated.View>
  );
};

const s = StyleSheet.create({
  dock: { paddingHorizontal: layout.tabBarGap },
  bar: { height: layout.tabBar, borderRadius: radius.sheet, borderWidth: 1, paddingHorizontal: 6 },
  tabs: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  pill: { position: 'absolute', left: 0, height: TOUCH, borderRadius: radius.pill },
  tab: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 10, lineHeight: 13, paddingHorizontal: space.xs },
  fabBox: { position: 'absolute', right: space.page },
  fab: { width: layout.fab, height: layout.fab, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
