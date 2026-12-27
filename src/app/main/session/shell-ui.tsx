import { router } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInUp,
  FadeOut,
  FadeOutUp,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { t } from '@/app/shared/i18n';
import { StreakClip } from '@/app/shared/presentation/components/celebration';
import { AppText, Card, Icon, IconButton, IconTile, Press, Row, TextLink } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { daysText, plural } from '@/app/shared/presentation/format/format';
import { project, rubberband } from '@/app/shared/presentation/gesture';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, layout, motion, radius, space, spring, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { type Toast, type ToastTone, useAppStore } from './app-store';
import { useContainer } from './container-context';
import { useNotices } from './notices';

/** Racha al día. Se toca para abrir Rachas. */
export const StreakPill = () => {
  const c = useTheme();
  const streak = useAppStore((st) => st.streak);
  // Sin nada que mostrar todavía no ocupa sitio.
  if (!streak || (streak.current === 0 && streak.best === 0 && !streak.canConfirmToday)) return null;
  const days = daysText(streak.current);
  return (
    <Press accessibilityLabel={t('Racha: {days}. Ver rachas', { days })} onPress={() => router.push('/rachas')} hitSlop={8} style={[s.pill, { backgroundColor: c.accentSoft }]}>
      <Icon name="fire" size={16} color={c.accent} />
      <AppText variant="label" color={c.onAccentSoft}>
        {streak.current}
      </AppText>
    </Press>
  );
};

/** Abre Avisos. El punto dice que hay algo sin leer. Va en un disco sobre la cabecera verde de Inicio. */
export const Bell = () => {
  const c = useTheme();
  const { unread } = useNotices();
  const label = unread.size > 0 ? `${t('Avisos')}, ${plural(unread.size, t('nuevo'), t('nuevos'))}` : t('Avisos');
  return (
    <Press accessibilityLabel={label} onPress={() => router.push('/avisos')} style={[s.bell, { backgroundColor: c.sceneTrack }]}>
      <Icon name="bell-outline" size={24} color={c.onScene} />
      {unread.size > 0 && <View style={[s.bellDot, { backgroundColor: c.sceneBad }]} />}
    </Press>
  );
};

/** Cabecera de las demás pestañas: el título y sus acciones. Con `onTitle`, el título se toca y lleva flecha. */
export const TabHeader = ({ title, right, onTitle, titleHint }: { title: string; right?: ReactNode; onTitle?: () => void; titleHint?: string }) => {
  const text = (
    <AppText variant="headline" accessibilityRole={onTitle ? undefined : 'header'} numberOfLines={1} style={{ flexShrink: 1 }}>
      {title}
    </AppText>
  );
  return (
    <Row style={s.header}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {onTitle ? (
          <Press accessibilityLabel={`${title}. ${titleHint ?? ''}`} onPress={onTitle} style={s.title}>
            {text}
            <Icon name="chevron-down" size={26} />
          </Press>
        ) : (
          text
        )}
      </View>
      {right && <View style={s.headerRight}>{right}</View>}
    </Row>
  );
};

/**
 * Ayuda corta que aparece solo la primera vez que se usa una función.
 * Se recuerda por usuario (tabla help_seen).
 */
export const FirstTimeHint = ({ hintKey, text }: { hintKey: string; text: string }) => {
  const c = useTheme();
  const { onboarding } = useContainer();
  const userId = useAppStore((st) => st.user?.id);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!userId) return;
    onboarding.helpSeen(userId).then((seen) => setVisible(!seen.has(hintKey)));
  }, [hintKey, onboarding, userId]);

  if (!visible || !userId) return null;
  const dismiss = () => {
    setVisible(false);
    void onboarding.markHelpSeen(userId, hintKey);
  };
  return (
    <Animated.View entering={FadeIn.duration(motion.base)} exiting={FadeOut.duration(motion.fast)}>
      {/* Gris: es ayuda, no una acción, y no compite con los botones. */}
      <Card tone="neutral" style={s.hint}>
        <Icon name="lightbulb-on-outline" size={20} color={c.primary} />
        <AppText variant="caption" style={{ flex: 1 }}>
          {text}
        </AppText>
        <TextLink label={t('Entendido')} onPress={dismiss} />
      </Card>
    </Animated.View>
  );
};

const TOAST_ICON: Record<ToastTone, string> = {
  good: 'check-circle-outline',
  primary: 'trending-up',
  accent: 'fire',
  warn: 'alert-outline',
  bad: 'alert-circle-outline',
  neutral: 'trash-can-outline',
};
const SWIPE_DISTANCE = 36;
const TOAST_AWAY = 180; // sale del todo por arriba

const ToastCard = ({ toast }: { toast: Toast }) => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const tone = toast.tone ?? 'good';
  const color = tone === 'neutral' ? c.primary : c[tone];
  const left = useSharedValue(1);
  const drag = useSharedValue(0);

  /** Cierra solo si sigue siendo esta tarjeta, y dice si la cerró: un segundo toque no repite la acción. */
  const close = useCallback(() => {
    if (useAppStore.getState().toast?.id !== toast.id) return false;
    useAppStore.getState().hideToast();
    return true;
  }, [toast.id]);

  // La barra es el reloj: si se detiene, la tarjeta espera. Mide tiempo, así que no se salta con animaciones reducidas.
  const run = useCallback(() => {
    'worklet';
    left.set(
      withTiming(0, { duration: left.get() * motion.toast, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (ended) => {
        if (ended) scheduleOnRN(close);
      }),
    );
  }, [left, close]);
  useEffect(() => run(), [run]);

  const pan = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .failOffsetX([-24, 24])
    .onBegin(() => cancelAnimation(left))
    .onUpdate((e) => {
      // Hacia abajo ofrece resistencia: la tarjeta solo se va por donde vino.
      drag.set(e.translationY < 0 ? e.translationY : rubberband(e.translationY, TOAST_AWAY / 4));
    })
    .onFinalize((e) => {
      if (drag.get() < 0 && drag.get() + project(e.velocityY) < -SWIPE_DISTANCE) {
        // Sale con la velocidad del dedo.
        drag.set(withSpring(-TOAST_AWAY, { ...spring.dismiss, velocity: e.velocityY }, (ended) => ended && scheduleOnRN(close)));
        return;
      }
      drag.set(withSpring(0, { ...spring.fling, velocity: e.velocityY }));
      run();
    });

  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.get() }] }));
  const barStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: left.get() }] }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[s.toast, { backgroundColor: c.surface, borderColor: c.cardBorder, boxShadow: c.floatShadow }, dragStyle]}>
        {tone === 'accent' ? <StreakClip height={56} /> : <IconTile icon={TOAST_ICON[tone]} tone={tone} size={36} round />}
        <View accessible accessibilityLiveRegion="polite" style={s.toastText}>
          <AppText variant={toast.detail ? 'heading' : 'label'}>{toast.message}</AppText>
          {toast.detail && (
            <AppText variant="caption" muted money>
              {toast.detail}
            </AppText>
          )}
        </View>
        {toast.actionLabel ? (
          <Press
            onPress={() => {
              if (close()) toast.onAction?.().catch((e: unknown) => useAppStore.getState().showToast({ message: describeError(e), tone: 'bad' }));
            }}
            style={s.toastAction}
          >
            <AppText variant="label" color={color}>
              {toast.actionLabel}
            </AppText>
          </Press>
        ) : (
          <IconButton icon="close" label={t('Cerrar')} color={c.textMuted} onPress={close} />
        )}
        {!reduce && <Animated.View style={[s.toastBar, { backgroundColor: color }, barStyle]} />}
      </Animated.View>
    </GestureDetector>
  );
};

/** Tarjeta de aviso: baja desde arriba y se va sola a los 5 s o al deslizarla hacia arriba. Tocarla la pausa. */
export const ToastHost = () => {
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const toast = useAppStore((st) => st.toast);
  return (
    <View pointerEvents="box-none" style={[s.toastBox, { top: insets.top + space.sm }]}>
      {toast && (
        <Animated.View
          key={toast.id}
          style={s.toastSlot}
          entering={
            reduce
              ? FadeIn.duration(motion.fast)
              : FadeInUp.duration(motion.enter).easing(easeOut).withInitialValues({ opacity: 0, transform: [{ translateY: -72 }] })
          }
          exiting={reduce ? FadeOut.duration(motion.fast) : FadeOutUp.duration(motion.fast)}
        >
          <ToastCard toast={toast} />
        </Animated.View>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  header: { minHeight: 56, paddingHorizontal: space.page },
  title: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: TOUCH, flexShrink: 1 },
  headerRight: { flexDirection: 'row', marginRight: -space.md },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 32, paddingHorizontal: space.md, borderRadius: radius.pill },
  hint: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md },
  bell: { width: TOUCH, height: TOUCH, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  bellDot: { position: 'absolute', top: 11, right: 12, width: 9, height: 9, borderRadius: radius.pill },
  // Alto real para que Android entregue los toques: los hijos absolutos fuera del padre no los reciben.
  toastBox: { position: 'absolute', left: space.md, right: space.md, height: 160, alignItems: 'center' },
  // La que entra y la que sale comparten el sitio: no se empujan.
  toastSlot: { position: 'absolute', top: 0, width: '100%', maxWidth: layout.formMax },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    paddingLeft: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  toastText: { flex: 1, padding: space.md },
  toastAction: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center' },
  toastBar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, transformOrigin: 'left' },
});
