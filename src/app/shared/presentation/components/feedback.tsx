import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Image, type ImageSourcePropType, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import type { TrafficLight } from '@/app/shared/domain/traffic-light';
import { t } from '@/app/shared/i18n';
import { project, rubberband } from '@/app/shared/presentation/gesture';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, motion, radius, space, spring, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Button, Card, Icon, IconButton, type IconName, IconTile, Row, type Tone, toneOf } from './primitives';

/** Etiqueta teñida con icono y texto. */
export const Pill = ({ tone, icon, text }: { tone: Tone; icon?: IconName; text: string }) => {
  const look = toneOf(useTheme(), tone);
  return (
    <Row gap={space.xs} style={[s.pill, { backgroundColor: look.bg }]}>
      {icon && <Icon name={icon} size={16} color={look.icon} />}
      <AppText variant="caption" color={look.fg} style={{ flexShrink: 1 }}>
        {text}
      </AppText>
    </Row>
  );
};

/** Aviso en una tarjeta teñida. */
export const Notice = ({ tone = 'neutral', icon, text }: { tone?: Tone; icon: IconName; text: string }) => {
  const look = toneOf(useTheme(), tone);
  return (
    <Row style={[s.notice, { backgroundColor: look.bg }]}>
      <Icon name={icon} size={18} color={look.icon} />
      <AppText variant="note" color={look.fg} style={{ flex: 1 }}>
        {text}
      </AppText>
    </Row>
  );
};

/** Error bajo un formulario: se anuncia y lleva icono. */
export const ErrorText = ({ text }: { text: string | null | undefined }) => {
  const c = useTheme();
  if (!text) return null;
  return (
    <Row gap={space.xs} style={{ alignItems: 'flex-start' }}>
      <Icon name="alert-circle-outline" size={18} color={c.bad} />
      <AppText color={c.bad} accessibilityLiveRegion="polite" style={{ flex: 1 }}>
        {text}
      </AppText>
    </Row>
  );
};

export const EmptyState = ({
  icon,
  art,
  title,
  body,
  action,
}: {
  icon: IconName;
  /** Ilustración en lugar del icono, para las listas que aún no tienen nada. */
  art?: ImageSourcePropType;
  title: string;
  body: string;
  action?: { label: string; onPress: () => void };
}) => {
  return (
    <Card style={s.empty}>
      {art ? <Image source={art} style={s.art} accessibilityElementsHidden importantForAccessibility="no" /> : <IconTile icon={icon} tone="neutral" size={48} round />}
      <AppText variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </AppText>
      <AppText muted style={{ textAlign: 'center' }}>
        {body}
      </AppText>
      {action && <Button label={action.label} icon="plus" kind="secondary" onPress={action.onPress} style={{ alignSelf: 'stretch', marginTop: space.sm }} />}
    </Card>
  );
};

/** Carga fallida: qué pasó y cómo seguir. */
export const LoadError = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <Card>
    <ErrorText text={text} />
    <Button label={t('Reintentar')} kind="secondary" icon="refresh" onPress={onRetry} />
  </Card>
);

/**
 * Hoja inferior. Sube desde abajo y se cierra tocando fuera, con Atrás, con la X o lanzando la cabecera hacia abajo.
 * Sigue montada, con su último contenido, hasta que termina la salida.
 */
export const Sheet = ({
  visible,
  onClose,
  title,
  scroll = true,
  full,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** false: el contenido trae su propio desplazamiento (la rueda de fechas) y siempre cabe. */
  scroll?: boolean;
  /** Un formulario largo ocupa toda la pantalla, con su flecha para volver. */
  full?: boolean;
  children: ReactNode;
}) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduce = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  const [last, setLast] = useState({ title, children });
  if (visible && (last.title !== title || last.children !== children)) setLast({ title, children });
  const shown = visible ? { title, children } : last;

  // Un solo valor para abrir, arrastrar y cerrar: se puede tomar en pleno vuelo y sigue desde donde está.
  const y = useSharedValue(height);
  const sheetHeight = useSharedValue(height);
  const grabbedAt = useSharedValue(0);
  // Con animaciones reducidas no se desliza: aparece y se va con un fundido.
  const fade = useSharedValue(0);
  const thrown = useSharedValue(false);
  const [attempt, setAttempt] = useState(0);
  const finish = useCallback(() => setMounted(false), []);
  useEffect(() => {
    if (!mounted) return;
    const done = (ended?: boolean) => {
      'worklet';
      if (ended && !visible) scheduleOnRN(finish);
    };
    const wasThrown = thrown.get();
    thrown.set(false);
    if (reduce) {
      if (visible) y.set(0);
      fade.set(withTiming(visible ? 1 : 0, { duration: motion.fast, easing: easeOut, reduceMotion: ReduceMotion.Never }, done));
      return;
    }
    fade.set(1);
    // Si la pantalla no permite cerrar (está guardando), `visible` sigue igual y la hoja vuelve a su sitio.
    if (visible) y.set(withSpring(0, spring.settle));
    // Lanzada con el dedo ya va en camino, con su velocidad.
    else if (!wasThrown) y.set(withTiming(height, { duration: motion.base, easing: easeOut }, done));
  }, [visible, mounted, attempt, reduce, height, y, fade, thrown, finish]);

  const throwAway = useCallback(() => {
    onClose();
    setAttempt((n) => n + 1);
  }, [onClose]);

  const pan = Gesture.Pan()
    .enabled(!full)
    .onStart(() => grabbedAt.set(y.get()))
    .onUpdate((e) => {
      const to = grabbedAt.get() + e.translationY;
      y.set(to > 0 ? to : rubberband(to, height));
    })
    .onEnd((e) => {
      // Decide a dónde iba, no dónde se soltó: un gesto corto y rápido basta para cerrarla.
      if (y.get() + project(e.velocityY) > sheetHeight.get() / 2) {
        if (!reduce) y.set(withSpring(height, { ...spring.dismiss, velocity: e.velocityY }, (ended) => ended && scheduleOnRN(finish)));
        thrown.set(true);
        scheduleOnRN(throwAway);
        return;
      }
      y.set(withSpring(0, { ...spring.fling, velocity: e.velocityY }));
    });

  const backdrop = useAnimatedStyle(() => ({ opacity: fade.get() * Math.min(1, Math.max(0, 1 - y.get() / sheetHeight.get())) }));
  const sheet = useAnimatedStyle(() => ({ opacity: fade.get(), transform: [{ translateY: y.get() }] }));

  if (!mounted) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior="padding">
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }, backdrop]}>
            <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('Cerrar')} />
          </Animated.View>
          <Animated.View
            accessibilityViewIsModal
            onLayout={(e) => sheetHeight.set(e.nativeEvent.layout.height)}
            style={[
              full ? { flex: 1, paddingTop: insets.top } : s.sheet,
              { backgroundColor: full ? c.bg : c.sheet, maxHeight: full ? undefined : height * 0.9, paddingBottom: insets.bottom + space.md },
              sheet,
            ]}
          >
            {/* Sigue la hoja hacia abajo: al estirarla no se ve el fondo por debajo. */}
            <View style={[s.skirt, { height: height / 2, backgroundColor: full ? c.bg : c.sheet }]} />
            {/* Una vista propia: el gesto le pone `collapsable={false}`, y Row no lo pasaría. */}
            <GestureDetector gesture={pan}>
              <View>
                {full ? (
                  <Row gap={space.xs} style={s.fullHead}>
                    <IconButton icon="arrow-left" label={t('Atrás')} onPress={onClose} />
                    <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
                      {shown.title}
                    </AppText>
                  </Row>
                ) : (
                  <View style={s.sheetHead}>
                    <View style={[s.grabber, { backgroundColor: c.borderStrong }]} />
                    <Row style={{ justifyContent: 'space-between' }}>
                      <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
                        {shown.title}
                      </AppText>
                      <IconButton icon="close" label={t('Cerrar')} filled onPress={onClose} />
                    </Row>
                  </View>
                )}
              </View>
            </GestureDetector>
            {scroll ? (
              <ScrollView style={full ? { flex: 1 } : s.sheetScroll} contentContainerStyle={[s.sheetBody, full && { flexGrow: 1 }]} keyboardShouldPersistTaps="handled">
                {shown.children}
              </ScrollView>
            ) : (
              <View style={s.sheetBody}>{shown.children}</View>
            )}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
};

/** Barra de avance: la parte llena entra deslizándose, sin animar el ancho. */
export const ProgressBar = ({ ratio, light, color, height = 8 }: { ratio: number; light?: TrafficLight; color?: string; height?: number }) => {
  const c = useTheme();
  const fg = color ?? (light === 'ROJO' ? c.bad : light === 'AMARILLO' ? c.warn : c.primary);
  const value = Math.min(1, Math.max(0, ratio));
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(value, { duration: motion.fill, easing: easeOut }));
  }, [p, value]);
  const fill = useAnimatedStyle(() => ({ transform: [{ translateX: `${(p.get() - 1) * 100}%` }] }));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={[s.track, { height, backgroundColor: c.track }]}
    >
      <Animated.View style={[{ height, borderRadius: radius.pill, backgroundColor: fg }, fill]} />
    </View>
  );
};

const s = StyleSheet.create({
  pill: { alignSelf: 'flex-start', flexShrink: 1, paddingHorizontal: space.sm + 2, paddingVertical: space.xs, borderRadius: radius.pill },
  notice: { borderRadius: radius.control, paddingHorizontal: space.lg, paddingVertical: space.sm + 2 },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  art: { width: 136, height: 136, resizeMode: 'contain' },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  skirt: { position: 'absolute', left: 0, right: 0, top: '100%' },
  sheetHead: { paddingHorizontal: space.page, paddingTop: space.sm, gap: space.xs },
  fullHead: { paddingLeft: space.sm, paddingRight: space.page, minHeight: 56 },
  grabber: { width: 36, height: 4, borderRadius: radius.pill, alignSelf: 'center' },
  sheetScroll: { flexGrow: 0 },
  sheetBody: { paddingHorizontal: space.page, paddingTop: space.sm, paddingBottom: space.sm, gap: space.lg },
  track: { borderRadius: radius.pill, overflow: 'hidden' },
});
