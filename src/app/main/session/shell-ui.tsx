import { router, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@/app/shared/i18n';
import { BrandLogo } from '@/app/shared/presentation/components/brand-mark';
import { AppText, Card, Icon, Press, Row, TextLink } from '@/app/shared/presentation/components/primitives';
import { daysText } from '@/app/shared/presentation/format/format';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, layout, motion, radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useAppStore } from './app-store';
import { useContainer } from './container-context';

/** Racha al día. Se toca para abrir Rachas. */
export const StreakPill = () => {
  const c = useTheme();
  const streak = useAppStore((st) => st.streak);
  if (!streak) return null;
  const days = daysText(streak.current);
  return (
    <Press accessibilityLabel={t('Racha: {days}. Ver rachas', { days })} onPress={() => router.push('/rachas')} hitSlop={8} style={[s.pill, { backgroundColor: c.accentSoft }]}>
      <Icon name="fire" size={16} color={c.accent} />
      <AppText variant="caption" color={c.onAccentSoft}>
        {days}
      </AppText>
    </Press>
  );
};

/** Cabecera de las pestañas: logo, título y racha. */
export const TabHeader = ({ title }: { title: string }) => {
  const c = useTheme();
  return (
    <Row style={s.header}>
      <BrandLogo size={32} color={c.primary} hole={c.bg} />
      <AppText variant="title" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>
        {title}
      </AppText>
      <StreakPill />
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
      <Card tone="primary" style={s.hint}>
        <Icon name="lightbulb-on-outline" size={20} color={c.onPrimarySoft} />
        <AppText color={c.onPrimarySoft} style={{ flex: 1 }}>
          {text}
        </AppText>
        <TextLink label={t('Entendido')} onPress={dismiss} />
      </Card>
    </Animated.View>
  );
};

const TOAST_MS = 5000;

/** Aviso inferior con acción opcional ("Deshacer"). Sube al entrar, baja al salir y desaparece a los 5 s. */
export const ToastHost = () => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const toast = useAppStore((st) => st.toast);
  const hide = useAppStore((st) => st.hideToast);
  // En las pestañas deja libre el botón "+".
  const inTabs = useSegments()[0] === '(tabs)';

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(hide, TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, hide]);

  return (
    <View
      pointerEvents="box-none"
      style={[s.toastBox, { bottom: insets.bottom + (inTabs ? layout.tabBar + layout.tabBarGap : 0) + space.lg, right: space.page + (inTabs ? layout.fab + space.md : 0) }]}
    >
      {toast && (
        <Animated.View
          key={toast.id}
          accessibilityLiveRegion="polite"
          entering={
            reduce
              ? FadeIn.duration(motion.fast)
              : FadeInDown.duration(motion.enter).easing(easeOut).withInitialValues({ opacity: 0, transform: [{ translateY: 24 }] })
          }
          exiting={reduce ? FadeOut.duration(motion.fast) : FadeOutDown.duration(motion.fast)}
          style={[s.toast, { backgroundColor: c.toast, boxShadow: c.floatShadow }]}
        >
          <AppText color={c.onToast} style={s.toastText}>
            {toast.message}
          </AppText>
          {toast.actionLabel && (
            <Press
              onPress={() => {
                // Un segundo toque durante la salida no repite la acción.
                if (useAppStore.getState().toast?.id !== toast.id) return;
                hide();
                toast.onAction?.();
              }}
              style={s.toastAction}
            >
              <AppText variant="label" color={c.toastAction}>
                {toast.actionLabel}
              </AppText>
            </Press>
          )}
        </Animated.View>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  header: { minHeight: 56, paddingHorizontal: space.page },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 32, paddingHorizontal: space.md, borderRadius: radius.pill },
  hint: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md },
  toastBox: { position: 'absolute', left: space.page },
  toast: { borderRadius: radius.md, paddingLeft: space.lg, minHeight: TOUCH + 8, flexDirection: 'row', alignItems: 'center' },
  toastText: { flex: 1, paddingVertical: space.sm, paddingRight: space.md },
  toastAction: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: space.lg, justifyContent: 'center' },
});
