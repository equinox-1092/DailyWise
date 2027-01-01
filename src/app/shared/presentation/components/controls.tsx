import * as Haptics from 'expo-haptics';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, interpolateColor, LinearTransition, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, motion, radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Icon, RowMark, type Tone } from './primitives';

const TRACK = 52;
const THUMB = 24;
const KNOB = 24;

/** Interruptor: el botón viaja con un rebote leve y el fondo acompaña. Solo el dibujo; lo toca su fila. */
const Switch = ({ on }: { on: boolean }) => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    const to = on ? 1 : 0;
    p.set(reduce ? withTiming(to, { duration: motion.fast }) : withSpring(to, { duration: 380, dampingRatio: 0.75 }));
  }, [on, p, reduce]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.get(), [0, 1], [c.borderStrong, c.primary]) }));
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: p.get() * (TRACK - THUMB - 8) }],
  }));
  return (
    <Animated.View style={[s.track, track]}>
      <Animated.View style={[s.thumb, { backgroundColor: c.surface }, thumb]} />
    </Animated.View>
  );
};

/** Fila con interruptor: toda la fila se toca. */
export const ToggleRow = ({
  icon,
  tone,
  title,
  detail,
  value,
  onChange,
  flush,
  marked,
}: {
  icon: string;
  tone?: Tone;
  title: string;
  detail?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  /** Sin margen propio, cuando la tarjeta ya lo pone. */
  flush?: boolean;
  /** Con el icono en su círculo, relleno cuando está encendido. */
  marked?: boolean;
}) => {
  const c = useTheme();
  return (
  <Pressable
    accessibilityRole="switch"
    accessibilityLabel={title}
    accessibilityHint={detail}
    accessibilityState={{ checked: value }}
    onPress={() => {
      void Haptics.selectionAsync().catch(() => undefined);
      onChange(!value);
    }}
    style={[s.row, flush && { paddingHorizontal: 0, paddingVertical: 0 }]}
  >
    {marked ? <RowMark icon={icon} on={value} /> : <Icon name={icon} size={24} color={tone && tone !== 'surface' && tone !== 'primary' && tone !== 'neutral' ? c[tone] : c.textMuted} />}
    <View style={{ flex: 1 }}>
      <AppText variant="row">{title}</AppText>
      {detail && (
        <AppText variant="note" muted>
          {detail}
        </AppText>
      )}
    </View>
    <Switch on={value} />
  </Pressable>
  );
};

/** Pregunta que se abre: la flecha gira y el resto de la lista se acomoda. */
export const Accordion = ({ title, children }: { title: string; children: ReactNode }) => {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.set(withTiming(open ? 1 : 0, { duration: motion.base, easing: easeOut }));
  }, [open, turn]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }));
  return (
    <Animated.View layout={LinearTransition.duration(motion.base).easing(easeOut)} style={{ overflow: 'hidden' }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={s.question}>
        <AppText variant="row" style={{ flex: 1 }}>{title}</AppText>
        <Animated.View style={chevron}>
          <Icon name="chevron-down" size={20} color={c.textMuted} />
        </Animated.View>
      </Pressable>
      {open && (
        <Animated.View entering={FadeIn.duration(motion.base)} style={s.answer}>
          {children}
        </Animated.View>
      )}
    </Animated.View>
  );
};

/** Deslizador: se arrastra o se toca la barra; con lector de pantalla sube y baja de `step` en `step`. */
export const Slider = ({
  label,
  value,
  max,
  step,
  valueText,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  step: number;
  valueText: string;
  onChange: (v: number) => void;
}) => {
  const c = useTheme();
  const [width, setWidth] = useState(0);
  const clamp = (v: number) => Math.min(max, Math.max(0, Math.round(v / step) * step));
  const at = (x: number) => {
    const next = clamp((x / (width || 1)) * max);
    if (next !== value) onChange(next);
  };
  // Solo reacciona en horizontal: el desplazamiento vertical de la pantalla sigue funcionando.
  const gesture = Gesture.Race(
    Gesture.Pan()
      .activeOffsetX([-4, 4])
      .failOffsetY([-12, 12])
      .onUpdate((e) => scheduleOnRN(at, e.x)),
    Gesture.Tap().onEnd((e) => scheduleOnRN(at, e.x)),
  );
  const x = max > 0 ? (Math.min(value, max) / max) * width : 0;
  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: valueText }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onChange(clamp(value + (e.nativeEvent.actionName === 'increment' ? step : -step)))}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={s.slider}
      >
        <View style={[s.rail, { backgroundColor: c.track, borderColor: 'transparent' }]} />
        <View style={[s.railFill, { backgroundColor: c.primary, width: x }]} />
        <View style={[s.knob, { backgroundColor: c.primary, borderColor: c.surface, transform: [{ translateX: x - KNOB / 2 }] }]} />
      </View>
    </GestureDetector>
  );
};

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  track: { width: TRACK, height: 32, borderRadius: radius.pill, justifyContent: 'center', paddingHorizontal: 4 },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.pill },
  question: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 60,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  answer: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.sm },
  slider: { height: TOUCH, justifyContent: 'center' },
  rail: { height: 8, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  railFill: { position: 'absolute', height: 8, borderRadius: radius.pill },
  knob: { position: 'absolute', left: 0, width: KNOB, height: KNOB, borderRadius: radius.pill, borderWidth: 3 },
});
