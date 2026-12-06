import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, Card, Icon, Row } from '@/app/shared/presentation/components/primitives';
import { radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useAppStore } from './app-store';
import { useContainer } from './container-context';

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
    <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
      <Row style={{ alignItems: 'flex-start' }}>
        <Icon name="lightbulb-on-outline" color={c.primary} />
        <AppText style={{ flex: 1 }}>{text}</AppText>
      </Row>
      <Button label="Entendido" kind="ghost" onPress={dismiss} style={{ alignSelf: 'flex-end', minHeight: TOUCH }} />
    </Card>
  );
};

/** Aviso inferior con acción opcional ("Deshacer"). Desaparece a los 5 s. */
export const ToastHost = () => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useAppStore((st) => st.toast);
  const hide = useAppStore((st) => st.hideToast);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(hide, 5000);
    return () => clearTimeout(timer);
  }, [toast, hide]);

  if (!toast) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[s.toast, { backgroundColor: c.text, bottom: insets.bottom + 88 }]}
    >
      <AppText color={c.bg} style={{ flex: 1 }}>
        {toast.message}
      </AppText>
      {toast.actionLabel && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            toast.onAction?.();
            hide();
          }}
          style={s.toastAction}
        >
          <AppText variant="heading" color={c.bg}>
            {toast.actionLabel}
          </AppText>
        </Pressable>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    borderRadius: radius.md,
    paddingLeft: space.lg,
    minHeight: TOUCH + 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  toastAction: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: space.lg, justifyContent: 'center' },
});
