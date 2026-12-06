import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TrafficLight } from '@/app/shared/domain/traffic-light';
import { radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Button, Icon, type IconName, Row } from './primitives';

const LIGHT_LOOK: Record<TrafficLight, { icon: IconName; label: string }> = {
  VERDE: { icon: 'check-circle-outline', label: 'Vas bien' },
  AMARILLO: { icon: 'alert-outline', label: 'Excesivo' },
  ROJO: { icon: 'alert-octagon-outline', label: 'Crítico' },
};

/** Estado siempre con color + icono + texto (no depende solo del color). */
export const StatusPill = ({ light, text }: { light: TrafficLight; text?: string }) => {
  const c = useTheme();
  const fg = { VERDE: c.good, AMARILLO: c.warn, ROJO: c.bad }[light];
  const bg = { VERDE: c.goodSoft, AMARILLO: c.warnSoft, ROJO: c.badSoft }[light];
  return (
    <Row gap={6} style={{ ...s.pill, backgroundColor: bg }}>
      <Icon name={LIGHT_LOOK[light].icon} size={18} color={fg} />
      <AppText variant="label" color={fg}>
        {text ?? LIGHT_LOOK[light].label}
      </AppText>
    </Row>
  );
};

export const EmptyState = ({
  icon,
  title,
  body,
  action,
}: {
  icon: IconName;
  title: string;
  body: string;
  action?: { label: string; onPress: () => void };
}) => {
  const c = useTheme();
  return (
    <View style={s.empty}>
      <Icon name={icon} size={40} color={c.textMuted} />
      <AppText variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </AppText>
      <AppText muted style={{ textAlign: 'center' }}>
        {body}
      </AppText>
      {action && <Button label={action.label} onPress={action.onPress} kind="secondary" />}
    </View>
  );
};

/** Hoja inferior simple (modal). */
export const Sheet = ({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose} accessibilityLabel="Cerrar" />
      <View style={[s.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + space.lg }]}>
        <Row style={{ justifyContent: 'space-between' }}>
          <AppText variant="title" style={{ flex: 1 }}>
            {title}
          </AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={s.close}>
            <Icon name="close" />
          </Pressable>
        </Row>
        {children}
      </View>
    </Modal>
  );
};

export const ProgressBar = ({ ratio, light }: { ratio: number; light: TrafficLight }) => {
  const c = useTheme();
  const fg = { VERDE: c.good, AMARILLO: c.warn, ROJO: c.bad }[light];
  return (
    <View style={[s.track, { backgroundColor: c.surfaceAlt }]}>
      <View style={[s.fill, { backgroundColor: fg, width: `${Math.min(100, Math.max(0, ratio * 100))}%` }]} />
    </View>
  );
};

const s = StyleSheet.create({
  pill: { alignSelf: 'flex-start', paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.pill },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xxl, paddingHorizontal: space.lg },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '90%',
    borderTopLeftRadius: radius.lg + 4,
    borderTopRightRadius: radius.lg + 4,
    padding: space.lg,
    gap: space.md,
  },
  close: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: 8, borderRadius: radius.pill },
});
