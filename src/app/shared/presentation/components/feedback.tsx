import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Image, type ImageSourcePropType, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import type { TrafficLight } from '@/app/shared/domain/traffic-light';
import { msg, t } from '@/app/shared/i18n';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Button, Card, Icon, IconButton, type IconName, IconTile, Row, type Tone, toneOf } from './primitives';

const LIGHT_LOOK: Record<TrafficLight, { icon: IconName; label: string; tone: Tone }> = {
  VERDE: { icon: 'check-circle-outline', label: msg('Bien'), tone: 'good' },
  AMARILLO: { icon: 'alert-outline', label: msg('Cuidado'), tone: 'warn' },
  ROJO: { icon: 'alert-octagon-outline', label: msg('Crítico'), tone: 'bad' },
};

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

/** Estado siempre con color + icono + texto (no depende solo del color). */
export const StatusPill = ({ light, text }: { light: TrafficLight; text?: string }) => {
  const look = LIGHT_LOOK[light];
  return <Pill tone={look.tone} icon={look.icon} text={text ?? t(look.label)} />;
};

/** Aviso en una tarjeta teñida. */
export const Notice = ({ tone = 'neutral', icon, text }: { tone?: Tone; icon: IconName; text: string }) => {
  const look = toneOf(useTheme(), tone);
  return (
    <Row style={[s.notice, { backgroundColor: look.bg }]}>
      <Icon name={icon} size={18} color={look.icon} />
      <AppText variant="caption" color={look.fg} style={{ flex: 1 }}>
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
  const c = useTheme();
  return (
    <Card style={[s.empty, { borderColor: c.borderStrong }]}>
      {art ? <Image source={art} style={s.art} accessibilityElementsHidden importantForAccessibility="no" /> : <IconTile icon={icon} tone="neutral" size={48} round />}
      <AppText variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </AppText>
      <AppText muted style={{ textAlign: 'center' }}>
        {body}
      </AppText>
      {action && <Button label={action.label} icon="plus" kind="secondary" onPress={action.onPress} style={{ alignSelf: 'stretch' }} />}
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

/** Hueco con la forma de la tarjeta mientras cargan los datos: nada salta al llegar. */
const DISMISS_DISTANCE = 90;
const DISMISS_VELOCITY = 800;

/**
 * Hoja inferior. Sube desde abajo y se cierra tocando fuera, con Atrás, con la X o arrastrando la cabecera.
 * Sigue montada, con su último contenido, hasta que termina la salida.
 */
export const Sheet = ({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduce = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  const [last, setLast] = useState({ title, children });
  if (visible && (last.title !== title || last.children !== children)) setLast({ title, children });
  const shown = visible ? { title, children } : last;

  const open = useSharedValue(0);
  const drag = useSharedValue(0);
  const finish = useCallback(() => setMounted(false), []);
  useEffect(() => {
    if (!mounted) return;
    if (visible) drag.set(0);
    open.set(
      withTiming(visible ? 1 : 0, { duration: visible ? motion.enter : motion.fast, easing: easeOut }, (ended) => {
        if (ended && !visible) scheduleOnRN(finish);
      }),
    );
  }, [visible, mounted, open, drag, finish]);

  const pan = Gesture.Pan()
    .onUpdate((e) => {
      // Hacia arriba ofrece resistencia en vez de detenerse en seco.
      drag.set(e.translationY > 0 ? e.translationY : e.translationY * 0.15);
    })
    .onEnd((e) => {
      if (e.translationY > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) scheduleOnRN(onClose);
      // Siempre vuelve a su sitio: si la pantalla no permite cerrar (está guardando), la hoja no queda a medias.
      drag.set(withTiming(0, { duration: motion.base, easing: easeOut }));
    });

  const backdrop = useAnimatedStyle(() => ({ opacity: open.get() }));
  const sheet = useAnimatedStyle(() => ({
    opacity: reduce ? open.get() : 1,
    transform: [{ translateY: drag.get() + (reduce ? 0 : (1 - open.get()) * height) }],
  }));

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
            style={[s.sheet, { backgroundColor: c.surface, maxHeight: height * 0.9, paddingBottom: insets.bottom + space.md }, sheet]}
          >
            <GestureDetector gesture={pan}>
              <View style={s.sheetHead}>
                <View style={[s.grabber, { backgroundColor: c.border }]} />
                <Row style={{ justifyContent: 'space-between' }}>
                  <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
                    {shown.title}
                  </AppText>
                  <IconButton icon="close" label={t('Cerrar')} filled onPress={onClose} />
                </Row>
              </View>
            </GestureDetector>
            <ScrollView style={s.sheetScroll} contentContainerStyle={s.sheetBody} keyboardShouldPersistTaps="handled">
              {shown.children}
            </ScrollView>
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
      style={[s.track, { height, backgroundColor: c.surfaceAlt }]}
    >
      <Animated.View style={[{ height, borderRadius: radius.pill, backgroundColor: fg }, fill]} />
    </View>
  );
};

const s = StyleSheet.create({
  pill: { alignSelf: 'flex-start', flexShrink: 1, paddingHorizontal: space.sm + 2, paddingVertical: space.xs, borderRadius: radius.pill },
  notice: { borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm + 2 },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl, borderStyle: 'dashed', boxShadow: 'none' },
  art: { width: 120, height: 120, resizeMode: 'contain' },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  sheetHead: { paddingHorizontal: space.page, paddingTop: space.sm, gap: space.xs },
  grabber: { width: 36, height: 4, borderRadius: radius.pill, alignSelf: 'center' },
  sheetScroll: { flexGrow: 0 },
  sheetBody: { paddingHorizontal: space.page, paddingTop: space.sm, paddingBottom: space.sm, gap: space.md },
  track: { borderRadius: radius.pill, overflow: 'hidden' },
});
