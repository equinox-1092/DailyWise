import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useDerivedValue, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { rubberband } from '@/app/shared/presentation/gesture';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, spring } from '@/app/shared/presentation/theme/tokens';
import { type FrameSheet, SpriteFrames } from './sprite-frames';

export type RobotMood = 'feliz' | 'tranquilo' | 'duda' | 'celebra' | 'desesperado' | 'triste' | 'dormido' | 'saluda';

const RATIO = 240 / 294;
/** Mira hacia 15 lados × 3 alturas, con la pantalla apagada: los ojos se dibujan encima. */
const LOOK: FrameSheet = { source: require('../../../../../assets/images/robot-look.webp'), frames: 45, columns: 9, ratio: RATIO };
/** Una pose por fila, en 10 cuadros que se repiten sin salto. */
const MOODS: FrameSheet = { source: require('../../../../../assets/images/robot-moods.webp'), frames: 50, columns: 10, ratio: RATIO };
const POSE_FRAMES = 10;

const YAW = { max: 42, step: 6, count: 15 };
const PITCH = { max: 14, step: 14, count: 3 };

/** Poses de cuerpo entero (`row` en MOODS, `ms` por vuelta) o solo la mirada (`yaw`, `pitch`). */
const POSE: Partial<Record<RobotMood, { row: number; ms: number }>> = {
  celebra: { row: 0, ms: 800 },
  desesperado: { row: 1, ms: 700 },
  triste: { row: 2, ms: 1600 },
  dormido: { row: 3, ms: 2600 },
  saluda: { row: 4, ms: 900 },
};
/** La pose se repite unas vueltas y se queda quieta: no distrae ni gasta batería. */
const LOOPS = 4;
const REST: Partial<Record<RobotMood, { yaw: number; pitch: number }>> = { duda: { yaw: 18, pitch: -14 } };

const BLINK_MS = 130;
const EYE = '#A8F0E4';

const toStep = (deg: number, { max, step, count }: typeof YAW): number => {
  'worklet';
  return Math.min(count - 1, Math.max(0, Math.round((deg + max) / step)));
};

/** Fuera del rango sigue al dedo cada vez menos. Fuera del componente: el compilador de React le quitaría el 'worklet'. */
const soft = (v: number, max: number): number => {
  'worklet';
  return Math.abs(v) <= max ? v : Math.sign(v) * (max + rubberband(Math.abs(v) - max, max / 2));
};

type EyeProps = { side: -1 | 1; height: number; yaw: SharedValue<number>; pitch: SharedValue<number>; blink: SharedValue<number>; mood: RobotMood };

/** Ojo sobre la pantalla del robot: la misma proyección con la que se dibujó la hoja, en el ángulo del cuadro visible. */
const Eye = ({ side, height, yaw, pitch, blink, mood }: EyeProps) => {
  const k = height / 330;
  const happy = mood === 'feliz' || mood === 'celebra';
  const w = (happy ? 21 : 15) * k;
  const h = (happy ? 14 : mood === 'duda' && side === 1 ? 14 : 26) * k;
  const style = useAnimatedStyle(() => {
    const ya = ((toStep(yaw.get(), YAW) * YAW.step - YAW.max) * Math.PI) / 180;
    const pi = ((toStep(pitch.get(), PITCH) * PITCH.step - PITCH.max) * Math.PI) / 180;
    const tilt = (8 * Math.PI) / 180;
    const x = side * 0.33;
    const y1 = 0.02 * Math.cos(pi) - 0.765 * Math.sin(pi);
    const z1 = 0.02 * Math.sin(pi) + 0.765 * Math.cos(pi);
    const across = x * Math.cos(ya) + z1 * Math.sin(ya);
    const depth = z1 * Math.cos(ya) - x * Math.sin(ya);
    const up = (0.47 + y1) * Math.cos(tilt) - depth * Math.sin(tilt);
    return {
      transform: [
        { translateX: (330 * RATIO * k) / 2 + across * 88 * k - w / 2 },
        { translateY: height / 2 - up * 88 * k - h / 2 },
        { scaleX: Math.cos(ya) },
        { scaleY: happy ? 1 : blink.get() },
      ],
    };
  });
  const shape = happy
    ? { borderWidth: 6 * k, borderBottomWidth: 0, borderColor: EYE, borderTopLeftRadius: 11 * k, borderTopRightRadius: 11 * k }
    : { backgroundColor: EYE, borderRadius: 8 * k };
  return <Animated.View style={[s.eye, { width: w, height: h }, shape, style]} />;
};

/**
 * Robot 3D que dice con el cuerpo cómo va tu dinero. Al arrastrar de lado mira el dedo; al tocarlo, salta y repite su gesto.
 * Es un dibujo de apoyo: el texto que lo acompaña siempre dice lo mismo, y es lo que lee TalkBack.
 */
export const Robot = ({ mood, height }: { mood: RobotMood; height: number }) => {
  const reduce = useReduceMotion();
  const focused = useIsFocused();
  const pose = POSE[mood];
  const [plays, setPlays] = useState(0);
  // La hoja de la mirada pesa unos 12 MB en memoria: con una pose encima, solo se carga al tocar el robot.
  const [touched, setTouched] = useState(false);
  const lookReady = useSharedValue(0);
  const clock = useSharedValue(0);
  const yaw = useSharedValue(0);
  const pitch = useSharedValue(0);
  const hop = useSharedValue(0);
  const blink = useSharedValue(1);
  const looking = useSharedValue(0);
  const row = pose?.row ?? 0;
  const rest = REST[mood] ?? { yaw: 0, pitch: 0 };

  // Al volver a la pantalla reacciona otra vez: el ánimo suele cambiar mientras se registra un gasto en otra.
  useEffect(() => {
    if (!focused) return;
    const ms = POSE[mood]?.ms;
    clock.set(0);
    if (reduce) return;
    if (ms) clock.set(withTiming(LOOPS, { duration: ms * LOOPS, easing: Easing.linear }));
    else if (mood === 'feliz' || plays > 0) hop.set(withSequence(withTiming(-1, { duration: 150, easing: easeOut }), withSpring(0, spring.fling)));
  }, [focused, mood, plays, reduce, clock, hop]);

  useEffect(() => {
    yaw.set(withSpring(rest.yaw, spring.settle));
    pitch.set(withSpring(rest.pitch, spring.settle));
  }, [rest.yaw, rest.pitch, yaw, pitch]);

  useEffect(() => {
    if (reduce || !focused) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        blink.set(withSequence(withTiming(0.12, { duration: BLINK_MS / 2 }), withTiming(1, { duration: BLINK_MS / 2 })));
        next();
      }, 2200 + Math.random() * 2600);
    };
    next();
    return () => clearTimeout(timer);
  }, [reduce, focused, blink]);

  const poke = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    setPlays((n) => n + 1);
  };
  const lookAt = (x: number, y: number) => {
    'worklet';
    yaw.set(soft(((x - (height * RATIO) / 2) / height) * 60, YAW.max));
    pitch.set(soft(((y - height * 0.35) / height) * 40, PITCH.max));
  };
  const gesture = Gesture.Race(
    // Solo de lado: hacia arriba o abajo se desplaza la pantalla.
    Gesture.Pan()
      .activeOffsetX([-8, 8])
      .failOffsetY([-12, 12])
      .onBegin(() => scheduleOnRN(setTouched, true))
      .onStart((e) => {
        looking.set(1);
        lookAt(e.x, e.y);
      })
      .onUpdate((e) => lookAt(e.x, e.y))
      .onFinalize((_e, moved) => {
        if (!moved) return;
        yaw.set(withSpring(rest.yaw, spring.settle));
        pitch.set(withSpring(rest.pitch, spring.settle));
        looking.set(withDelay(spring.settle.duration, withTiming(0, { duration: 0 })));
      }),
    Gesture.Tap().onEnd(() => scheduleOnRN(poke)),
  );

  const lookFrame = useDerivedValue(() => (toStep(pitch.get(), PITCH) * YAW.count + toStep(yaw.get(), YAW) + 0.5) / LOOK.frames);
  const poseFrame = useDerivedValue(() => (row * POSE_FRAMES + Math.floor((clock.get() % 1) * POSE_FRAMES) + 0.5) / MOODS.frames);
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: hop.get() * height * 0.07 }] }));
  // La mirada tapa la pose solo mientras el dedo la mueve.
  const lookLayer = useAnimatedStyle(() => ({ opacity: pose && looking.get() * lookReady.get() === 0 ? 0 : 1 }));
  const poseLayer = useAnimatedStyle(() => ({ opacity: looking.get() * lookReady.get() === 0 ? 1 : 0 }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: height * RATIO, height }, body]}>
        {(!pose || touched) && (
          <Animated.View style={lookLayer}>
            <SpriteFrames sheet={LOOK} height={height} progress={lookFrame} onReady={() => lookReady.set(1)} />
            <Eye side={-1} {...{ height, yaw, pitch, blink, mood }} />
            <Eye side={1} {...{ height, yaw, pitch, blink, mood }} />
          </Animated.View>
        )}
        {pose && (
          <Animated.View style={[StyleSheet.absoluteFill, poseLayer]}>
            <SpriteFrames sheet={MOODS} height={height} progress={poseFrame} />
          </Animated.View>
        )}
      </Animated.View>
    </GestureDetector>
  );
};

const s = StyleSheet.create({ eye: { position: 'absolute', left: 0, top: 0 } });
