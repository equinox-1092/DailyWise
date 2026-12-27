import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { t } from '@/app/shared/i18n';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, motion, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Button, buttonColors, type ButtonKind, buttonSize, Icon, type IconName, Press, styles } from './primitives';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK = 'M5 12.5 L10 17.5 L19.5 7.5';
const CHECK_LENGTH = 21;

/** Palomita que se dibuja sola al montarse. */
export const DrawnCheck = ({ size = 22, color, delay = 0 }: { size?: number; color: string; delay?: number }) => {
  const reduce = useReduceMotion();
  const draw = useSharedValue(reduce ? 0 : CHECK_LENGTH);
  useEffect(() => {
    draw.set(withDelay(delay, withTiming(0, { duration: 280, easing: easeOut })));
  }, [draw, delay]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: draw.get() }));
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <AnimatedPath
        d={CHECK}
        stroke={color}
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeDasharray={CHECK_LENGTH}
        animatedProps={props}
      />
    </Svg>
  );
};

/** Sacudida corta de error, con vibración. Con animaciones reducidas solo vibra. */
export const useShake = () => {
  const reduce = useReduceMotion();
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const shake = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
    if (reduce) return;
    const step = (v: number) => withTiming(v, { duration: motion.shakeStep });
    x.set(withSequence(step(-motion.shake), step(motion.shake), step(-motion.shake / 2), step(0)));
  };
  return { style, shake };
};

/**
 * Botón de guardar con respuesta completa: gira, se vuelve verde con la palomita dibujándose y vibra.
 * - `save` devuelve false si la validación falló (el botón se sacude) y lanza si hubo un error (`onError`).
 * - `onSaved` llega cuando el éxito ya se vio: ahí se cierra la pantalla.
 * El dato se guarda al instante; solo la salida espera.
 * Los toques repetidos se ignoran desde el primero, sin esperar a que React vuelva a dibujar.
 */
export const SaveButton = ({
  label,
  savedLabel = t('Guardado'),
  icon,
  kind = 'primary',
  disabled,
  save,
  onSaved,
  onError,
  style,
}: {
  label: string;
  savedLabel?: string;
  icon?: IconName;
  kind?: ButtonKind;
  disabled?: boolean;
  save: () => Promise<unknown>;
  onSaved?: () => void;
  onError?: (e: unknown) => void;
  style?: StyleProp<ViewStyle>;
}) => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const { style: shakeStyle, shake } = useShake();
  const pop = useSharedValue(1);
  const green = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const release = () => {
    busy.current = false;
    setState('idle');
  };

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    setState('saving');
    try {
      if ((await save()) === false) {
        release();
        shake();
        return;
      }
    } catch (e) {
      release();
      shake();
      onError?.(e);
      return;
    }
    if (!alive.current) return;
    setState('saved');
    green.set(withTiming(1, { duration: motion.base, easing: easeOut }));
    if (!reduce) {
      pop.set(withSequence(withTiming(motion.pressScale, { duration: 90, easing: easeOut }), withSpring(1, { duration: 400, dampingRatio: 0.6 })));
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    AccessibilityInfo.announceForAccessibility(savedLabel);
    timer.current = setTimeout(() => {
      onSaved?.();
      // Si la pantalla sigue abierta (ajustes), el botón vuelve a estar listo.
      green.set(withTiming(0, { duration: motion.base, easing: easeOut }));
      release();
    }, motion.savedHold);
  };

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  const fill = useAnimatedStyle(() => ({ opacity: green.get() }));

  if (disabled && state === 'idle') return <Button label={label} icon={icon} kind={kind} disabled onPress={() => undefined} style={style} />;

  const { bg, fg } = buttonColors(c, kind);
  const enter = reduce
    ? FadeIn.duration(motion.fast)
    : FadeInDown.duration(motion.base).easing(easeOut).withInitialValues({ opacity: 0, transform: [{ translateY: 10 }] });
  return (
    <Animated.View style={[style, shakeStyle]}>
      <Animated.View style={popStyle}>
        <Press
          accessibilityLabel={state === 'saved' ? savedLabel : label}
          accessibilityState={{ busy: state === 'saving', disabled: state !== 'idle' }}
          disabled={state !== 'idle'}
          onPress={() => void run()}
          style={[styles.button, buttonSize(kind), s.clip, { backgroundColor: bg }]}
        >
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.good }, fill]} />
          {state === 'saved' ? (
            <Animated.View key="saved" entering={enter} style={s.content}>
              <DrawnCheck color={c.onGood} delay={60} />
              <AppText variant="heading" color={c.onGood}>
                {savedLabel}
              </AppText>
            </Animated.View>
          ) : (
            <Animated.View key="idle" style={s.content}>
              {/* El giro ocupa el lugar del icono: el texto no salta. */}
              {state === 'saving' ? <ActivityIndicator size={20} color={fg} /> : icon ? <Icon name={icon} size={20} color={fg} /> : null}
              <AppText variant="heading" color={fg} style={styles.buttonLabel}>
                {label}
              </AppText>
            </Animated.View>
          )}
        </Press>
      </Animated.View>
    </Animated.View>
  );
};

const s = StyleSheet.create({
  clip: { overflow: 'hidden' },
  content: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 },
});
