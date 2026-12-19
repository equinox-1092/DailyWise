import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { msg, t } from '@/app/shared/i18n';
import { AppText, Icon, type IconName, Press } from '@/app/shared/presentation/components/primitives';
import { layout, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

const TABS: Record<string, { label: string; icon: IconName; activeIcon: IconName }> = {
  index: { label: msg('Inicio'), icon: 'home-outline', activeIcon: 'home' },
  movimientos: { label: msg('Movimientos'), icon: 'receipt-text-outline', activeIcon: 'receipt-text' },
  metas: { label: msg('Metas'), icon: 'flag-outline', activeIcon: 'flag' },
  resumen: { label: msg('Resumen'), icon: 'chart-box-outline', activeIcon: 'chart-box' },
  perfil: { label: msg('Perfil'), icon: 'account-outline', activeIcon: 'account' },
};

/** Barra inferior: cinco pestañas con icono y texto. La activa lleva el icono relleno. */
export const TabBar = ({ state, navigateToTab }: BottomTabBarProps) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={[s.bar, { backgroundColor: c.surface, borderTopColor: c.border, paddingBottom: insets.bottom }]}>
      {state.routes
        .filter((r) => TABS[r.name])
        .map((route) => {
          const focused = state.routes[state.index]?.key === route.key;
          const tab = TABS[route.name];
          const color = focused ? c.primary : c.textMuted;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={t(tab.label)}
              onPress={() => !focused && navigateToTab(route.key)}
              style={s.tab}
            >
              <Icon name={focused ? tab.activeIcon : tab.icon} size={24} color={color} />
              {/* Una línea que se ajusta al ancho: con texto grande, "Movimientos" no cabe en un quinto de pantalla. */}
              <AppText variant="caption" color={color} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={s.label}>
                {t(tab.label)}
              </AppText>
            </Pressable>
          );
        })}
    </View>
  );
};

/** Botón "+" flotante. Va fuera de la barra: Android no entrega toques fuera del contenedor. */
export const RegisterFab = () => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[s.fabBox, { bottom: insets.bottom + layout.tabBar + space.lg }]}>
      <Press
        accessibilityLabel={t('Registrar gasto o ingreso')}
        onPress={() => router.push('/registrar')}
        style={[s.fab, { backgroundColor: c.primary, boxShadow: c.floatShadow }]}
      >
        <Icon name="plus" size={28} color={c.onPrimary} />
      </Press>
    </View>
  );
};

const s = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, height: layout.tabBar, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 11, paddingHorizontal: 2 },
  fabBox: { position: 'absolute', right: space.page },
  fab: { width: layout.fab, height: layout.fab, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
