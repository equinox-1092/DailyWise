import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { type ImageSourcePropType, PixelRatio, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useDerivedValue, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { rubberband } from '@/app/shared/presentation/gesture';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, spring } from '@/app/shared/presentation/theme/tokens';
import { blendAt, poseFrameAt } from './robot-frames';
import { type FrameSheet, SpriteFrames } from './sprite-frames';

export type RobotMood = 'feliz' | 'tranquilo' | 'duda' | 'celebra' | 'desesperado' | 'triste' | 'dormido' | 'saluda';
/** La hoja que se ve: la de una pose o la de la mirada. */
type Layer = RobotMood | 'look';

/** Cuadro completo del robot, en píxeles de las hojas. Ninguna hoja pasa de 2048 px de lado: Android la reduciría a la mitad. Cada una guarda solo su recorte (`box`): x, y, ancho y alto. */
const FULL = { w: 240, h: 294 };
const RATIO = FULL.w / FULL.h;
type RobotSheet = FrameSheet & { box: [number, number, number, number] };
const sheet = (source: ImageSourcePropType, frames: number, columns: number, box: RobotSheet['box']): RobotSheet => ({
  source, frames, columns, box, ratio: box[2] / box[3],
});

const YAW = { max: 42, step: 3.5, count: 25 };
const PITCH = { max: 8, step: 8, count: 3 };
/** Mira hacia 25 lados × 3 alturas, con la pantalla apagada: los ojos se dibujan encima. */
const LOOK = sheet(require('../../../../../assets/images/robot-look.webp'), YAW.count * PITCH.count, 11, [28, 11, 184, 266]);

/**
 * Poses de cuerpo entero (`ms` por vuelta); los demás ánimos solo mueven la mirada. Cada una tiene su hoja, para
 * cargar solo la que se ve. Las rápidas van a 60 cuadros por segundo; las lentas, a 30: avanzan menos de un píxel por cuadro.
 */
const POSE: Partial<Record<RobotMood, { sheet: RobotSheet; ms: number; mirrored: boolean }>> = {
  celebra: { sheet: sheet(require('../../../../../assets/images/robot-celebrate.webp'), 25, 5, [10, 1, 220, 275]), ms: 800, mirrored: true },
  desesperado: { sheet: sheet(require('../../../../../assets/images/robot-despair.webp'), 23, 6, [22, 14, 196, 262]), ms: 700, mirrored: true },
  triste: { sheet: sheet(require('../../../../../assets/images/robot-sad.webp'), 48, 8, [28, 26, 184, 250]), ms: 1600, mirrored: false },
  dormido: { sheet: sheet(require('../../../../../assets/images/robot-asleep.webp'), 41, 7, [28, 24, 184, 252]), ms: 2600, mirrored: true },
  saluda: { sheet: sheet(require('../../../../../assets/images/robot-wave.webp'), 29, 6, [28, 12, 207, 264]), ms: 900, mirrored: true },
};
/** La pose se repite unas vueltas y se queda quieta: no distrae ni gasta batería. */
const LOOPS = 4;
// 17.5 es un ángulo exacto de la hoja: en reposo no hay mezcla de dos cuadros.
const REST: Partial<Record<RobotMood, { yaw: number; pitch: number }>> = { duda: { yaw: 17.5, pitch: -8 } };

const BLINK_MS = 130;
const SHUT = 0.12;
const EYE = '#A8F0E4';

const toStep = (deg: number, { max, step, count }: typeof PITCH): number => {
  'worklet';
  return Math.min(count - 1, Math.max(0, Math.round((deg + max) / step)));
};

/** Fuera del rango sigue al dedo cada vez menos. Fuera del componente: el compilador de React le quitaría el 'worklet'. */
const soft = (v: number, max: number): number => {
  'worklet';
  return Math.abs(v) <= max ? v : Math.sign(v) * (max + rubberband(Math.abs(v) - max, max / 2));
};

type EyeProps = { side: -1 | 1; height: number; yaw: SharedValue<number>; pitch: SharedValue<number>; blink: SharedValue<number>; mood: RobotMood; shy: boolean };

/** Ojo sobre la pantalla del robot: la misma proyección con la que se dibujó la hoja, en el ángulo del cuadro visible. */
const Eye = ({ side, height, yaw, pitch, blink, mood, shy }: EyeProps) => {
  const k = height / 330;
  const happy = !shy && (mood === 'feliz' || mood === 'celebra');
  const w = (happy ? 21 : 15) * k;
  const h = (happy ? 14 : mood === 'duda' && side === 1 ? 14 : 26) * k;
  const style = useAnimatedStyle(() => {
    const ya = (Math.min(YAW.max, Math.max(-YAW.max, yaw.get())) * Math.PI) / 180;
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

/** Una hoja en su sitio dentro del cuadro completo. */
const RobotFrames = ({ of, height, progress, onReady }: { of: RobotSheet; height: number; progress: SharedValue<number>; onReady?: () => void }) => {
  const k = height / FULL.h;
  const [x, y, , h] = of.box;
  return (
    <View style={[s.layer, { left: PixelRatio.roundToNearestPixel(x * k), top: PixelRatio.roundToNearestPixel(y * k) }]}>
      <SpriteFrames sheet={of} height={h * k} progress={progress} onReady={onReady} />
    </View>
  );
};

const PoseLayer = ({ mood, height, clock, onReady }: { mood: RobotMood; height: number; clock: SharedValue<number>; onReady: () => void }) => {
  const pose = POSE[mood];
  const frames = pose?.sheet.frames ?? 1;
  const mirrored = pose?.mirrored ?? false;
  const progress = useDerivedValue(() => (poseFrameAt(clock.get(), frames, mirrored) + 0.5) / frames);
  return pose && <RobotFrames of={pose.sheet} height={height} progress={progress} onReady={onReady} />;
};

/**
 * Robot 3D que dice con el cuerpo cómo va tu dinero. Al arrastrar de lado mira el dedo; al tocarlo, salta y repite su gesto.
 * Es un dibujo de apoyo: el texto que lo acompaña siempre dice lo mismo, y es lo que lee TalkBack.
 */
export const Robot = (props: RobotProps) => <RobotBody {...props} focused={useIsFocused()} />;

interface RobotProps {
  mood: RobotMood;
  height: number;
  /** Hacia dónde mira por su cuenta (grados, negativo a la izquierda). Sin esto, de frente. */
  yaw?: number;
  /** Cierra los ojos: no mira lo que se escribe. */
  shy?: boolean;
}

/** El mismo robot donde no hay navegación (el bloqueo). `focused`: se ve la pantalla que lo lleva. */
export const RobotBody = ({ mood, height, yaw: gaze, shy = false, focused }: RobotProps & { focused: boolean }) => {
  const reduce = useReduceMotion();
  const pose = POSE[mood];
  const [plays, setPlays] = useState(0);
  // La hoja de la mirada pesa unos 15 MB en memoria: con una pose encima, solo se carga al tocar el robot.
  const [touched, setTouched] = useState(false);
  const [lookReady, setLookReady] = useState(false);
  // Lo último que terminó de cargar. Sigue a la vista hasta que carga lo nuevo: sin él, el robot parpadearía.
  const [shown, setShown] = useState<Layer>();
  const want: Layer = pose ? mood : 'look';
  if (want === 'look' && touched && lookReady && shown !== 'look') setShown('look');
  const ready = shown === want;
  const layers: Layer[] = ready || !shown ? [want] : [shown, want];
  const clock = useSharedValue(0);
  const yaw = useSharedValue(0);
  const pitch = useSharedValue(0);
  const hop = useSharedValue(0);
  const blink = useSharedValue(1);
  const looking = useSharedValue(0);
  const rest = gaze === undefined ? (REST[mood] ?? { yaw: 0, pitch: 0 }) : { yaw: gaze, pitch: 0 };

  // Al volver a la pantalla reacciona otra vez: el ánimo suele cambiar mientras se registra un gasto en otra.
  useEffect(() => {
    // Espera a la hoja: si no, la primera vuelta pasaría sin verse.
    if (!focused || !ready) return;
    const ms = POSE[mood]?.ms;
    clock.set(0);
    if (reduce) return;
    if (ms) clock.set(withTiming(LOOPS, { duration: ms * LOOPS, easing: Easing.linear }));
    else if (mood === 'feliz' || plays > 0) hop.set(withSequence(withTiming(-1, { duration: 150, easing: easeOut }), withSpring(0, spring.fling)));
  }, [focused, ready, mood, plays, reduce, clock, hop]);

  useEffect(() => {
    yaw.set(withSpring(rest.yaw, spring.settle));
    pitch.set(withSpring(rest.pitch, spring.settle));
  }, [rest.yaw, rest.pitch, yaw, pitch]);

  useEffect(() => {
    blink.set(withTiming(shy ? SHUT : 1, { duration: BLINK_MS }));
    if (reduce || !focused || shy) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        blink.set(withSequence(withTiming(SHUT, { duration: BLINK_MS / 2 }), withTiming(1, { duration: BLINK_MS / 2 })));
        next();
      }, 2200 + Math.random() * 2600);
    };
    next();
    return () => clearTimeout(timer);
  }, [reduce, focused, shy, blink]);

  const poke = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    setPlays((n) => n + 1);
  };
  const lookAt = (x: number, y: number) => {
    'worklet';
    // Con resorte: gira hacia el dedo en vez de saltar a él.
    yaw.set(withSpring(soft(((x - (height * RATIO) / 2) / height) * 60, YAW.max), spring.follow));
    pitch.set(withSpring(soft(((y - height * 0.35) / height) * 40, PITCH.max), spring.follow));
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

  // Dos cuadros vecinos, uno encima del otro: la cabeza gira de corrido y no de ángulo en ángulo.
  const lookRow = useDerivedValue(() => toStep(pitch.get(), PITCH) * YAW.count + 0.5);
  const lookFrom = useDerivedValue(() => (lookRow.get() + blendAt(yaw.get(), YAW).from) / LOOK.frames);
  const lookTo = useDerivedValue(() => (lookRow.get() + blendAt(yaw.get(), YAW).to) / LOOK.frames);
  const lookMix = useAnimatedStyle(() => ({ opacity: blendAt(yaw.get(), YAW).mix }));
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: hop.get() * height * 0.07 }] }));
  // La mirada tapa la pose solo mientras el dedo la mueve.
  const lookLayer = useAnimatedStyle(() => ({ opacity: shown !== 'look' && !(looking.get() && lookReady) ? 0 : 1 }));
  const poseLayer = useAnimatedStyle(() => ({ opacity: looking.get() && lookReady ? 0 : 1 }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: height * RATIO, height }, body]}>
        {(layers.includes('look') || touched) && (
          <Animated.View style={[StyleSheet.absoluteFill, lookLayer]}>
            <RobotFrames
              of={LOOK}
              height={height}
              progress={lookFrom}
              onReady={() => {
                setLookReady(true);
                if (!pose) setShown('look');
              }}
            />
            <Animated.View style={[StyleSheet.absoluteFill, lookMix]}>
              <RobotFrames of={LOOK} height={height} progress={lookTo} />
            </Animated.View>
            <Eye side={-1} {...{ height, yaw, pitch, blink, mood, shy }} />
            <Eye side={1} {...{ height, yaw, pitch, blink, mood, shy }} />
          </Animated.View>
        )}
        {layers.map(
          (layer) =>
            layer !== 'look' && (
              <Animated.View key={layer} style={[StyleSheet.absoluteFill, poseLayer]}>
                <PoseLayer mood={layer} height={height} clock={clock} onReady={() => setShown(layer)} />
              </Animated.View>
            ),
        )}
      </Animated.View>
    </GestureDetector>
  );
};

const s = StyleSheet.create({ eye: { position: 'absolute', left: 0, top: 0 }, layer: { position: 'absolute' } });
