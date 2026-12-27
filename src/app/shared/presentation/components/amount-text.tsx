import { type ComponentProps, useEffect, useRef } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, motion } from '@/app/shared/presentation/theme/tokens';
import { AppText } from './primitives';

/** Al cambiar `text`, sube a su sitio. La primera vez aparece quieto. */
export const useBump = (text: string) => {
  const reduce = useReduceMotion();
  const p = useSharedValue(1);
  const last = useRef(text);
  useEffect(() => {
    if (last.current === text) return;
    last.current = text;
    if (reduce) return;
    p.set(0);
    p.set(withTiming(1, { duration: motion.enter, easing: easeOut }));
  }, [text, p, reduce]);
  return useAnimatedStyle(() => ({ opacity: 0.3 + 0.7 * p.get(), transform: [{ translateY: (1 - p.get()) * 8 }] }));
};

/** Monto que se actualiza. */
export const AmountText = ({ text, ...rest }: Omit<ComponentProps<typeof AppText>, 'children' | 'money'> & { text: string }) => (
  <Animated.View style={useBump(text)}>
    <AppText money numberOfLines={1} adjustsFontSizeToFit {...rest}>
      {text}
    </AppText>
  </Animated.View>
);
