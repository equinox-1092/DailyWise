import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { msg, t } from '@/app/shared/i18n';
import { AppText, Icon, type IconName, Press, useCardStyle } from '@/app/shared/presentation/components/primitives';
import { easeOut, layout, motion, radius, space, spring, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';

const TABS: Record<string, { label: string; icon: IconName; activeIcon: IconName }> = {
  index: { label: msg('Inicio'), icon: 'home-outline', activeIcon: 'home' },
  movimientos: { label: msg('Movimientos'), icon: 'receipt-text-outline', activeIcon: 'receipt-text' },
  metas: { label: msg('Metas'), icon: 'flag-outline', activeIcon: 'flag' },
  resumen: { label: msg('Resumen'), icon: 'chart-box-outline', activeIcon: 'chart-box' },
  perfil: { label: msg('Perfil'), icon: 'account-outline', activeIcon: 'account' },
};

/** Centro de una pestaña en la barra y ancho de la pastilla con su nombre. */
type Slot = { center: number; width: number };
const PILL_MIN = 56;
const ICON = 24;
/** Punta redonda de la pastilla. */
const CAP = TOUCH / 2;
/** Lo que sube el icono para dejarle sitio al nombre (dp). */
const LIFT = 8;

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

/**
 * Pestaña: solo el icono; al activarse, el icono sube y se rellena, y aparece su nombre debajo. El nombre siempre
 * está montado: así se mide para la pastilla y puede irse mientras entra el otro. TalkBack lee el nombre en todas.
 */
const Tab = ({ name, index, selected, focused, onPress, onSlot }: { name: string; index: number; selected: SharedValue<number>; focused: boolean; onPress: () => void; onSlot: (s: Slot) => void }) => {
  const c = useTheme();
  const tab = TABS[name];
  const [box, setBox] = useState<{ x: number; width: number }>();
  const [label, setLabel] = useState<number>();
  const report = useEffectEvent(onSlot);
  useEffect(() => {
    if (!box || label === undefined) return;
    // En pantallas angostas la pastilla se queda a 2 dp de los iconos vecinos.
    const max = 2 * (box.width - ICON / 2 - 2);
    report({ center: box.x + box.width / 2, width: Math.min(max, Math.max(PILL_MIN, label + 2 * space.md)) });
  }, [box, label]);
  const on = useSharedValue(focused ? 1 : 0);
  useAnimatedReaction(
    () => selected.get() === index,
    (now, before) => {
      if (before === null || now === before) return;
      // El nombre que se va es más rápido que el que llega: casi no se ven los dos a la vez.
      on.set(now ? withSpring(1, spring.settle) : withTiming(0, { duration: motion.fast, easing: easeOut }));
    },
  );
  const icon = useAnimatedStyle(() => ({ transform: [{ translateY: -LIFT * on.get() }] }));
  const line = useAnimatedStyle(() => ({ opacity: 1 - on.get() }));
  const fill = useAnimatedStyle(() => ({ opacity: on.get() }));
  const text = useAnimatedStyle(() => ({ opacity: on.get(), transform: [{ translateY: (1 - on.get()) * space.sm }, { scale: 0.9 + 0.1 * on.get() }] }));
  return (
    <Press
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={t(tab.label)}
      onPress={onPress}
      onLayout={({ nativeEvent: { layout: l } }) => setBox({ x: l.x, width: l.width })}
      style={s.tab}
    >
      <Animated.View style={icon}>
        <Animated.View style={line}>
          <Icon name={tab.icon} size={ICON} color={c.textMuted} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, fill]}>
          <Icon name={tab.activeIcon} size={ICON} color={c.tabActive} />
        </Animated.View>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[s.labelBox, text]}>
        {/* No crece con la letra del sistema: el nombre más largo cabe justo entre los iconos vecinos en 320 dp. */}
        <AppText
          variant="caption"
          color={c.tabActive}
          numberOfLines={1}
          maxFontSizeMultiplier={1}
          onLayout={({ nativeEvent: { layout: l } }) => setLabel(l.width)}
          style={s.label}
        >
          {t(tab.label)}
        </AppText>
      </Animated.View>
    </Press>
  );
};

/** Barra inferior flotante: cinco iconos sobre el contenido y el nombre de la activa. La pastilla se desliza hasta ella. */
export const TabBar = ({ state, navigateToTab, hidden }: BottomTabBarProps & { hidden: boolean }) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const surface = useCardStyle();
  const slideAway = useSlideAway(hidden);
  const tabs = state.routes.filter((r) => TABS[r.name]);
  const active = tabs.findIndex((r) => r.key === state.routes[state.index]?.key);
  // Las pestañas miden lo mismo y no se mueven; la pastilla toma el centro de la activa y el ancho de su nombre.
  const [slots, setSlots] = useState<Record<string, Slot>>({});
  const slot = slots[tabs[active]?.key];
  const selected = useSharedValue(active);
  const x = useSharedValue(0);
  const width = useSharedValue(PILL_MIN);
  const aimed = useRef<Slot>(undefined);
  const aim = (i: number, to: Slot | undefined) => {
    selected.set(i);
    if (!to || to === aimed.current) return;
    const left = to.center - to.width / 2;
    // La primera vez se coloca sin deslizarse.
    x.set(aimed.current ? withSpring(left, spring.settle) : left);
    width.set(aimed.current ? withSpring(to.width, spring.settle) : to.width);
    aimed.current = to;
  };
  const follow = useEffectEvent(aim);
  useEffect(() => follow(active, slot), [active, slot]);
  // Dos puntas y un centro que se estira: animar `width` recalcularía la pantalla en cada cuadro.
  const start = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const middle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() + CAP - 1 }, { scaleX: (width.get() - 2 * CAP + 2) / PILL_MIN }] }));
  const end = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() + width.get() - CAP }] }));
  const soft = { backgroundColor: c.primarySoft };

  return (
    <Animated.View pointerEvents="box-none" style={[s.dock, { paddingBottom: insets.bottom + layout.tabBarGap }, slideAway]}>
      {/* El contenido pasa por debajo y se disuelve en el fondo, en vez de cortarse. */}
      <View pointerEvents="none" style={[s.fade, { backgroundImage: `linear-gradient(to bottom, ${c.bg}00 0%, ${c.bg} 60%)` }]} />
      <View style={[s.bar, surface]}>
        <View accessibilityRole="tablist" style={s.tabs}>
          <Animated.View style={[s.pill, s.pillStart, soft, start]} />
          <Animated.View style={[s.pill, s.pillMiddle, soft, middle]} />
          <Animated.View style={[s.pill, s.pillEnd, soft, end]} />
          {tabs.map((route, i) => (
            <Tab
              key={route.key}
              name={route.name}
              index={i}
              selected={selected}
              focused={i === active}
              onPress={() => {
                if (i === active) return;
                // Se mueve ya, sin esperar a que cargue la sección.
                aim(i, slots[route.key]);
                navigateToTab(route.key);
              }}
              onSlot={(next) => setSlots((prev) => ({ ...prev, [route.key]: next }))}
            />
          ))}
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
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: layout.tabBarGap },
  fade: { position: 'absolute', left: 0, right: 0, top: -space.xl, bottom: 0 },
  bar: { height: layout.tabBar, borderRadius: radius.sheet, borderWidth: 1, paddingHorizontal: 6 },
  tabs: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  pill: { position: 'absolute', left: 0, width: CAP, height: TOUCH },
  pillStart: { borderTopLeftRadius: CAP, borderBottomLeftRadius: CAP },
  pillMiddle: { width: PILL_MIN, transformOrigin: 'left' },
  pillEnd: { borderTopRightRadius: CAP, borderBottomRightRadius: CAP },
  tab: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  // Sobresale a los lados: un nombre largo puede ser más ancho que su pestaña.
  labelBox: { position: 'absolute', top: '50%', left: -space.xl, right: -space.xl, marginTop: LIFT - 3, alignItems: 'center' },
  label: { fontSize: 11, lineHeight: 14 },
  fabBox: { position: 'absolute', right: space.page },
  fab: { width: layout.fab, height: layout.fab, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
