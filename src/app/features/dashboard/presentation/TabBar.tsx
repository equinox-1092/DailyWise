import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { msg, t } from '@/app/shared/i18n';
import { AppText, Icon, type IconName, Press, useCardStyle } from '@/app/shared/presentation/components/primitives';
import { easeOut, layout, motion, radius, space, spring, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { iconCenter, type Slot, TAB, tabSlots } from './tab-slots';

const TABS: Record<string, { label: string; icon: IconName; activeIcon: IconName }> = {
  index: { label: msg('Inicio'), icon: 'home-outline', activeIcon: 'home' },
  movimientos: { label: msg('Movimientos'), icon: 'receipt-text-outline', activeIcon: 'receipt-text' },
  metas: { label: msg('Metas'), icon: 'flag-outline', activeIcon: 'flag' },
  resumen: { label: msg('Resumen'), icon: 'chart-box-outline', activeIcon: 'chart-box' },
  perfil: { label: msg('Perfil'), icon: 'account-outline', activeIcon: 'account' },
};

/** Punta redonda de la pastilla. */
const CAP = TOUCH / 2;
/** Lo que salta el icono al elegir su pestaña (dp). */
const HOP = 9;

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

/** Nombre de la pestaña. No crece con la letra del sistema: el más largo cabe justo entre los demás iconos. */
const TabName = ({ name, onWidth }: { name: string; onWidth?: (width: number) => void }) => (
  <AppText variant="label" numberOfLines={1} maxFontSizeMultiplier={1} onLayout={onWidth && (({ nativeEvent: { layout: l } }) => onWidth(l.width))} style={s.label}>
    {t(TABS[name].label)}
  </AppText>
);

/**
 * Pestaña: solo el icono; al elegirla, el icono salta, se rellena y se corre para dejarle sitio a su nombre. Lo que se ve
 * se mueve con transform; lo que se toca es una superficie aparte, ya en su sitio final.
 */
const Tab = ({ name, index, slots, selected, active, onPress }: { name: string; index: number; slots: Slot[][]; selected: SharedValue<number>; active: number; onPress: () => void }) => {
  const c = useTheme();
  const tab = TABS[name];
  const centers = slots.map((row, a) => iconCenter(row[index], a === index));
  const x = useSharedValue(centers[active]);
  const on = useSharedValue(active === index ? 1 : 0);
  const hop = useSharedValue(0);
  const pressed = useSharedValue(1);
  useAnimatedReaction(
    () => selected.get(),
    (now, before) => {
      if (before === null || now === before) return;
      x.set(withSpring(centers[now], spring.settle));
      if (now === index) {
        on.set(withSpring(1, spring.settle));
        hop.set(withSequence(withTiming(1, { duration: motion.fast, easing: easeOut }), withSpring(0, spring.hop)));
        // El nombre que se va es más rápido que el que llega: casi no se ven los dos a la vez.
      } else if (before === index) on.set(withTiming(0, { duration: motion.fast, easing: easeOut }));
    },
  );
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() - TAB.icon / 2 }, { scale: pressed.get() }] }));
  const icon = useAnimatedStyle(() => ({ transform: [{ translateY: -HOP * hop.get() }] }));
  const line = useAnimatedStyle(() => ({ opacity: 1 - on.get() }));
  const fill = useAnimatedStyle(() => ({ opacity: on.get() }));
  const text = useAnimatedStyle(() => ({ opacity: on.get(), transform: [{ translateX: (on.get() - 1) * space.sm }] }));
  const to = (scale: number, duration: number) => pressed.set(withTiming(scale, { duration, easing: easeOut }));
  return (
    <>
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.icon, place]}>
        <Animated.View style={icon}>
          <Animated.View style={line}>
            <Icon name={tab.icon} size={TAB.icon} color={c.textMuted} />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, fill]}>
            <Icon name={tab.activeIcon} size={TAB.icon} color={c.tabActive} />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[s.name, text]}>
          <TabName name={name} />
        </Animated.View>
      </Animated.View>
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: active === index }}
        accessibilityLabel={t(tab.label)}
        onPress={onPress}
        onPressIn={() => to(0.9, motion.press)}
        onPressOut={() => to(1, motion.release)}
        style={[s.touch, slots[active][index]]}
      />
    </>
  );
};

/** Las cinco pestañas y su pastilla, cuando ya se sabe cuánto mide cada nombre. */
const Rail = ({ names, slots, active, onSelect }: { names: string[]; slots: Slot[][]; active: number; onSelect: (index: number) => void }) => {
  const c = useTheme();
  const selected = useSharedValue(active);
  const x = useSharedValue(slots[active][active].left);
  const width = useSharedValue(slots[active][active].width);
  const aimed = useRef(active);
  const aim = (i: number) => {
    if (aimed.current === i) return;
    aimed.current = i;
    selected.set(i);
    x.set(withSpring(slots[i][i].left, spring.settle));
    width.set(withSpring(slots[i][i].width, spring.settle));
  };
  const follow = useEffectEvent(aim);
  useEffect(() => follow(active), [active]);
  // Dos puntas y un centro que se estira: animar `width` recalcularía la pantalla en cada cuadro.
  const start = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const middle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() + CAP - 1 }, { scaleX: (width.get() - 2 * CAP + 2) / TOUCH }] }));
  const end = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() + width.get() - CAP }] }));
  const soft = { backgroundColor: c.primarySoft };
  return (
    <>
      <Animated.View style={[s.pill, s.pillStart, soft, start]} />
      <Animated.View style={[s.pill, s.pillMiddle, soft, middle]} />
      <Animated.View style={[s.pill, s.pillEnd, soft, end]} />
      {names.map((name, i) => (
        <Tab
          key={name}
          name={name}
          index={i}
          slots={slots}
          selected={selected}
          active={active}
          onPress={() => {
            if (i === active) return;
            // Se mueve ya, sin esperar a que cargue la sección.
            aim(i);
            onSelect(i);
          }}
        />
      ))}
    </>
  );
};

/** Barra inferior flotante: iconos sobre el contenido y, en la activa, también su nombre. */
export const TabBar = ({ state, navigateToTab, hidden }: BottomTabBarProps & { hidden: boolean }) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const surface = useCardStyle();
  const slideAway = useSlideAway(hidden);
  const tabs = state.routes.filter((r) => TABS[r.name]);
  const names = tabs.map((r) => r.name);
  const active = Math.max(0, tabs.findIndex((r) => r.key === state.routes[state.index]?.key));
  const [width, setWidth] = useState(0);
  const [labels, setLabels] = useState<Record<string, number>>({});
  const measured = width > 0 && names.every((name) => labels[name] !== undefined);

  return (
    <Animated.View pointerEvents="box-none" style={[s.dock, { paddingBottom: insets.bottom + layout.tabBarGap }, slideAway]}>
      {/* El contenido pasa por debajo y se disuelve en el fondo, en vez de cortarse. */}
      <View pointerEvents="none" style={[s.fade, { backgroundImage: `linear-gradient(to bottom, ${c.bg}00 0%, ${c.bg} 60%)` }]} />
      <View style={[s.bar, surface]}>
        <View accessibilityRole="tablist" onLayout={({ nativeEvent: { layout: l } }) => setWidth(l.width)} style={s.tabs}>
          {measured ? (
            // Otro ancho (al girar o plegar el teléfono) la vuelve a colocar, sin animación.
            <Rail key={width} names={names} slots={tabSlots(width, names.map((name) => labels[name]))} active={active} onSelect={(i) => navigateToTab(tabs[i].key)} />
          ) : (
            names.map((name) => (
              <View key={name} pointerEvents="none" style={s.measure}>
                <TabName name={name} onWidth={(w) => setLabels((prev) => ({ ...prev, [name]: Math.ceil(w) }))} />
              </View>
            ))
          )}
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
  bar: { height: layout.tabBar, borderRadius: radius.sheet, borderWidth: 1, paddingHorizontal: space.xs },
  tabs: { flex: 1 },
  pill: { position: 'absolute', left: 0, top: (layout.tabBar - 2 - TOUCH) / 2, width: CAP, height: TOUCH },
  pillStart: { borderTopLeftRadius: CAP, borderBottomLeftRadius: CAP },
  pillMiddle: { width: TOUCH, transformOrigin: 'left' },
  pillEnd: { borderTopRightRadius: CAP, borderBottomRightRadius: CAP },
  touch: { position: 'absolute', top: 0, bottom: 0 },
  icon: { position: 'absolute', left: 0, top: (layout.tabBar - 2 - TAB.icon) / 2, width: TAB.icon, height: TAB.icon },
  // Ancho de sobra: el nombre se sale de la caja del icono y no se corta.
  name: { position: 'absolute', left: TAB.icon + TAB.gap, top: 0, width: 160, height: TAB.icon, flexDirection: 'row', alignItems: 'center' },
  label: { fontSize: 13, lineHeight: 18 },
  measure: { position: 'absolute', opacity: 0, width: 160, flexDirection: 'row' },
  fabBox: { position: 'absolute', right: space.page },
  fab: { width: layout.fab, height: layout.fab, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
});
