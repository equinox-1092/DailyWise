import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Icon, type IconName } from '@/app/shared/presentation/components/primitives';
import { radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';

const TABS: Record<string, { label: string; icon: IconName; activeIcon: IconName }> = {
  index: { label: 'Inicio', icon: 'home-outline', activeIcon: 'home' },
  movimientos: { label: 'Movimientos', icon: 'format-list-bulleted', activeIcon: 'format-list-bulleted' },
  metas: { label: 'Metas', icon: 'flag-outline', activeIcon: 'flag' },
  resumen: { label: 'Resumen', icon: 'chart-donut', activeIcon: 'chart-donut' },
};

/** Barra inferior con el botón "+" de registro siempre visible en el centro. */
export const TabBar = ({ state, navigateToTab }: BottomTabBarProps) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const routes = state.routes.filter((r) => TABS[r.name]);
  const half = Math.ceil(routes.length / 2);

  const tab = (route: (typeof routes)[number]) => {
    const focused = state.routes[state.index]?.key === route.key;
    const t = TABS[route.name];
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={t.label}
        onPress={() => !focused && navigateToTab(route.key)}
        style={s.tab}
      >
        <Icon name={focused ? t.activeIcon : t.icon} color={focused ? c.primary : c.textMuted} />
        <AppText variant="caption" color={focused ? c.primary : c.textMuted} numberOfLines={1}>
          {t.label}
        </AppText>
      </Pressable>
    );
  };

  return (
    <View style={[s.bar, { backgroundColor: c.surface, borderTopColor: c.border, paddingBottom: insets.bottom }]}>
      {routes.slice(0, half).map(tab)}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Registrar gasto o ingreso"
        onPress={() => router.push('/registrar')}
        style={({ pressed }) => [s.add, { backgroundColor: c.primary }, pressed && { transform: [{ scale: 0.96 }] }]}
      >
        <Icon name="plus" size={30} color={c.onPrimary} />
      </Pressable>
      {routes.slice(half).map(tab)}
    </View>
  );
};

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.xs },
  tab: { flex: 1, minHeight: TOUCH + 8, alignItems: 'center', justifyContent: 'center', gap: 2 },
  add: { width: 60, height: 60, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginTop: -20 },
});
