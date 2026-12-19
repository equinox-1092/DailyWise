import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useAppStore } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { msg, t } from '@/app/shared/i18n';
import { BrandLogo } from '@/app/shared/presentation/components/brand-mark';
import { ProgressRing } from '@/app/shared/presentation/components/charts';
import { ProgressBar } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Icon, IconTile, Row, Screen, TextLink } from '@/app/shared/presentation/components/primitives';
import { daysText, formatMoney } from '@/app/shared/presentation/format/format';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

const BARS = [48, 80, 64, 104, 72];

const GrowBar = ({ height, index }: { height: number; index: number }) => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const p = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (!reduce) p.set(withDelay(index * motion.stagger, withTiming(1, { duration: motion.fill, easing: easeOut })));
  }, [index, p, reduce]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - p.get()) * height }] }));
  return (
    <View style={{ height, width: 18, overflow: 'hidden' }}>
      <Animated.View style={[{ height, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: index === 3 ? c.accent : c.primary }, style]} />
    </View>
  );
};

const MoneyArt = () => {
  const c = useTheme();
  return (
    <View style={[s.disc, { backgroundColor: c.primarySoft }]}>
      <Row gap={space.sm} style={{ alignItems: 'flex-end' }}>
        {BARS.map((h, i) => (
          <GrowBar key={i} height={h} index={i} />
        ))}
      </Row>
    </View>
  );
};

const BudgetArt = () => (
  <Card style={s.card}>
    <AppText variant="caption" muted>
      {t('Ejemplo')}
    </AppText>
    <View>
      <AppText variant="heading">{t('Disponible hoy')}</AppText>
      <AppText variant="display" money>
        {formatMoney(5_000)}
      </AppText>
    </View>
    <ProgressBar ratio={0.4} light="VERDE" />
    <AppText variant="caption" muted money>
      {t('{amount} libres entre {days}', { amount: formatMoney(75_000), days: daysText(15) })}
    </AppText>
  </Card>
);

const StreakArt = () => {
  const c = useTheme();
  return (
    <Card style={s.card}>
      <Row gap={space.md}>
        <IconTile icon="fire" tone="accent" size={56} round />
        <View>
          <AppText variant="caption" muted>
            {t('Ejemplo')}
          </AppText>
          <AppText variant="headline">{daysText(5)}</AppText>
        </View>
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        {Array.from({ length: 7 }, (_, i) => (
          <View key={i} style={[s.day, { backgroundColor: i < 5 ? c.goodSoft : c.surfaceAlt }]}>
            {i < 5 && <Icon name="check" size={16} color={c.onGoodSoft} />}
          </View>
        ))}
      </Row>
    </Card>
  );
};

const GoalArt = () => {
  const c = useTheme();
  return (
    <ProgressRing ratio={0.68} size={200} stroke={18}>
      <Icon name="flag-checkered" size={36} color={c.primary} />
      <AppText variant="headline">68 %</AppText>
    </ProgressRing>
  );
};

const PAGES = [
  { art: MoneyArt, title: msg('Controla tu dinero'), body: msg('Registra gastos en segundos. Todo queda en tu celular.') },
  { art: BudgetArt, title: msg('Gasta con límite'), body: msg('Cada mañana te damos un monto. Lo que sobra pasa a los días siguientes.') },
  { art: StreakArt, title: msg('Mantén tu racha'), body: msg('Cada día dentro de tu presupuesto suma. Tienes 2 protectores al mes.') },
  { art: GoalArt, title: msg('Cumple tus metas'), body: msg('Ahorra para algo y prueba una compra con "¿Me alcanza?" antes de hacerla.') },
];

/** Tutorial breve: cuatro pantallas, con avance, Atrás y Omitir. */
export const TutorialScreen = () => {
  const c = useTheme();
  const { onboarding } = useContainer();
  const userId = useAppStore((st) => st.user?.id);
  const hasProfile = useAppStore((st) => st.profile !== null);
  const setTutorialSeen = useAppStore((st) => st.setTutorialSeen);
  const [{ index, forward }, setPage] = useState({ index: 0, forward: true });
  const goTo = (next: number) => setPage({ index: next, forward: next > index });
  const { art: Art, title, body } = PAGES[index];
  const isLast = index === PAGES.length - 1;

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (index === 0) return false;
      setPage({ index: index - 1, forward: false });
      return true;
    });
    return () => sub.remove();
  }, [index]);

  // Omitir salta la explicación, no la configuración inicial (el guardia de rutas lleva a ella).
  const finish = async () => {
    if (userId) await onboarding.setTutorialSeen(userId, true).catch(() => undefined);
    setTutorialSeen(true);
    if (hasProfile && router.canGoBack()) router.back();
  };

  return (
    <Screen
      page={{ id: index, forward }}
      edges={['top', 'bottom']}
      header={
        <Row style={{ minHeight: 56, paddingHorizontal: space.page, justifyContent: 'space-between' }}>
          <BrandLogo size={32} color={c.primary} hole={c.bg} />
          {!isLast && <TextLink label={hasProfile ? t('Cerrar') : t('Omitir')} onPress={() => void finish()} />}
        </Row>
      }
      footer={
        <>
          <View accessible accessibilityLabel={t('{n} de {total}', { n: index + 1, total: PAGES.length })} style={s.dots}>
            {PAGES.map((p, i) => (
              <View key={p.title} style={[s.dot, { backgroundColor: i === index ? c.primary : c.borderStrong, width: i === index ? 24 : 8 }]} />
            ))}
          </View>
          <Row>
            {index > 0 && <Button label={t('Atrás')} kind="neutral" onPress={() => goTo(index - 1)} style={{ flex: 1 }} />}
            <Button
              label={isLast ? (hasProfile ? t('Terminar') : t('Empezar')) : t('Siguiente')}
              trailing={isLast ? undefined : 'arrow-right'}
              onPress={() => (isLast ? void finish() : goTo(index + 1))}
              style={{ flex: 2 }}
            />
          </Row>
        </>
      }
    >
      <View style={s.page}>
        <View style={s.art} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Art />
        </View>
        <AppText variant="headline" accessibilityRole="header" style={s.center}>
          {t(title)}
        </AppText>
        <AppText muted style={s.center}>
          {t(body)}
        </AppText>
      </View>
    </Screen>
  );
};

const s = StyleSheet.create({
  page: { gap: space.md, paddingTop: space.xl },
  art: { minHeight: 260, alignItems: 'center', justifyContent: 'center' },
  disc: { width: 220, height: 220, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  card: { alignSelf: 'stretch', marginHorizontal: space.lg },
  day: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', paddingBottom: space.md },
  dot: { height: 8, borderRadius: radius.pill },
});
