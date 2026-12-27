import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withDecay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { motion } from '@/app/shared/presentation/theme/tokens';
import { type FrameSheet, PlayOnce, SpriteFrames } from './sprite-frames';

/* Celebraciones: clips cortos que se ven una vez y quedan quietos en su último cuadro. Ninguna hoja pasa de 2048 px. */
const GOAL = { source: require('../../../../../assets/images/goal-reached.webp'), frames: 56, columns: 11, ratio: 222 / 440 } as const;
export const STREAK = { source: require('../../../../../assets/images/streak-flame.webp'), frames: 48, columns: 8, ratio: 248 / 360 } as const;
/** Las mismas monedas en 60 ángulos; el cuadro 0 es la pose en la que termina GOAL. */
export const SPIN: FrameSheet = { source: require('../../../../../assets/images/goal-spin.webp'), frames: 60, columns: 10, ratio: 264 / 440 };
const GOAL_MS = 3200;
/** Corrimiento de GOAL dentro de SPIN, sobre 440 de alto, para que las dos pilas coincidan. */
const GOAL_SHIFT = 29 / 440;
/** Grados que gira la pila por cada dp que avanza el dedo. */
const DEG_PER_DP = 0.9;

const tick = () => void Haptics.selectionAsync().catch(() => undefined);

/** Las monedas se apilan, aparece la bandera y la pila da una vuelta: una meta llegó a su monto. Después se gira con el dedo. */
export const GoalReachedCoins = ({ height }: { height: number }) => {
  const reduce = useReduceMotion();
  const [landed, setLanded] = useState(reduce);
  const angle = useSharedValue(0);
  const shown = useSharedValue(reduce ? 1 : 0);
  const touched = useSharedValue(false);

  useEffect(() => {
    if (!landed || reduce) return;
    shown.set(withTiming(1, { duration: motion.fast }));
    // Una vuelta sola: enseña que la pila se puede girar.
    angle.set(withTiming(360, { duration: 1800, easing: Easing.inOut(Easing.cubic) }));
  }, [landed, reduce, shown, angle]);

  const pan = Gesture.Pan()
    .enabled(landed)
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onBegin(() => cancelAnimation(angle))
    .onStart(() => touched.set(true))
    .onChange((e) => angle.set(angle.get() + e.changeX * DEG_PER_DP))
    .onEnd((e) => angle.set(withDecay({ velocity: e.velocityX * DEG_PER_DP, deceleration: 0.998 })));

  // Un toque leve por cada vuelta completa que da la persona.
  useAnimatedReaction(
    () => Math.floor(angle.get() / 360),
    (turn, before) => {
      if (before !== null && turn !== before && touched.get()) scheduleOnRN(tick);
    },
  );

  const progress = useDerivedValue(() => {
    const frame = Math.round(angle.get() / (360 / SPIN.frames)) % SPIN.frames;
    return ((frame + SPIN.frames) % SPIN.frames + 0.5) / SPIN.frames;
  });
  const spin = useAnimatedStyle(() => ({ opacity: shown.get() }));
  // La pila que cayó sigue debajo hasta que la otra la cubre del todo: el cambio no parpadea.
  const fall = useAnimatedStyle(() => ({ opacity: shown.get() < 1 ? 1 : 0 }));
  return (
    <GestureDetector gesture={pan}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: PixelRatio.roundToNearestPixel(height * SPIN.ratio), height }}>
        <Animated.View style={[StyleSheet.absoluteFill, { left: height * GOAL_SHIFT }, fall]}>
          <PlayOnce sheet={GOAL} height={height} duration={GOAL_MS} onEnd={() => setLanded(true)} />
        </Animated.View>
        <Animated.View style={spin}>
          <SpriteFrames sheet={SPIN} height={height} progress={progress} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
};

/** Las monedas se apilan una vez y quedan quietas. Para la meta en curso. */
export const CoinStack = ({ height }: { height: number }) => <PlayOnce sheet={GOAL} height={height} duration={GOAL_MS} />;

/** La llama crece, brilla y se calma: la racha subió. `still`: llama quieta, cuando no hay nada que celebrar. */
export const StreakClip = ({ height, still }: { height: number; still?: boolean }) => <PlayOnce sheet={STREAK} height={height} duration={2400} still={still} />;
