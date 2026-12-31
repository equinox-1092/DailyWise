import { StatusBar } from 'expo-status-bar';
import { router, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import type { HomeData } from '@/app/features/budget/application/budget';
import { useAppStore } from '@/app/main/session/app-store';
import { Bell, StreakPill } from '@/app/main/session/shell-ui';
import { t } from '@/app/shared/i18n';
import { BrandLogo } from '@/app/shared/presentation/components/brand-mark';
import { DayRing, fitFigure } from '@/app/shared/presentation/components/day-ring';
import { AppText, Card, Icon, type IconName, Press, Row } from '@/app/shared/presentation/components/primitives';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { easeOut, motion, radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useHomeMoney } from './hidden-amounts';
import { Money } from './money';
import { ProfilePhoto } from './profile-photo';

/** Lo que las acciones se meten en la cabecera verde. */
export const OVERLAP = 44;
const FIGURE = 46;
/** Desplazado esto, la cifra ya no se ve y aparece la barra compacta. */
const COMPACT_AT = 180;

/** La cifra del día: qué es, cuánto y su color sobre la escena. */
const today = (data: HomeData | undefined) => {
  const over = data !== undefined && data.remainingCents < 0;
  return { over, label: over ? t('Hoy te pasaste por') : t('Te queda hoy'), cents: Math.abs(data?.remainingCents ?? 0) };
};

const TodayArc = ({ data, onExplain }: { data: HomeData | undefined; onExplain: () => void }) => {
  const c = useTheme();
  const { hidden, toggle, money, say } = useHomeMoney();
  const size = Math.min(302, useWindowDimensions().width - 2 * 36);
  const { over, label, cents } = today(data);
  const limit = data?.budget.budgetCents ?? 0;
  const note = (amount: (n: number) => string) =>
    data?.limitedByMoney ? t('Es todo lo que tienes libre') : data && data.fromSurplusCents > 0 && !over ? t('Usaste {amount} del sobrante', { amount: amount(data.fromSurplusCents) }) : over ? t('Tu límite era {amount}', { amount: amount(limit) }) : data?.spentTodayCents === 0 ? t('Aún no gastas nada') : t('de {amount}', { amount: amount(limit) });
  return (
    <DayRing half size={size} ticks={45} tick={15} ratio={data && limit > 0 ? data.remainingCents / limit : 0} color={c.sceneLight} track={c.sceneTrack}>
      <Press accessibilityLabel={hidden ? t('Mostrar montos') : t('Ocultar montos')} onPress={toggle} style={s.eye}>
        <AppText variant="row" color={c.sceneMuted} numberOfLines={1} maxFontSizeMultiplier={1.15}>
          {label}
        </AppText>
        <Icon name={hidden ? 'eye-off-outline' : 'eye-outline'} size={22} color={c.sceneMuted} />
      </Press>
      {data ? (
        <Press accessibilityLabel={`${label} ${say(cents)}, ${note(say)}. ${t('Ver cómo se calcula')}`} accessibilityLiveRegion="polite" onPress={onExplain} style={s.figure}>
          <Money
            cents={cents}
            hidden={hidden}
            variant="display"
            size={hidden ? FIGURE : fitFigure(formatMoney(cents), '', FIGURE, size - 72)}
            color={over ? c.sceneBad : c.onScene}
            soft={over ? c.sceneBad : c.sceneMuted}
          />
          <AppText variant="note" color={c.sceneMuted} money numberOfLines={1} maxFontSizeMultiplier={1.15}>
            {note(money)}
          </AppText>
        </Press>
      ) : (
        <View style={s.waiting} />
      )}
    </DayRing>
  );
};

/** Cabecera verde de Inicio: quién eres, la cifra del día en su medio aro y el saldo. Sin datos ocupa lo mismo. */
export const HomeScene = ({ data, onExplain }: { data: HomeData | undefined; onExplain: () => void }) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const username = useAppStore((st) => st.user?.username) ?? '';
  const { hidden } = useHomeMoney();
  return (
    <View style={[s.scene, { backgroundColor: c.scene, paddingTop: insets.top + space.sm }]}>
      <Row gap={space.md}>
        <ProfilePhoto size={TOUCH} background={c.sceneTrack}>
          <BrandLogo size={34} color={c.onScene} />
        </ProfilePhoto>
        <View style={{ flex: 1 }} accessible accessibilityRole="header" accessibilityLabel={`${t('Inicio')}. ${t('Hola')} ${username}`}>
          <AppText variant="note" color={c.sceneMuted} maxFontSizeMultiplier={1.3}>
            {t('Hola')}
          </AppText>
          <AppText variant="title" color={c.onScene} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {username}
          </AppText>
        </View>
        <StreakPill />
        <Bell />
      </Row>
      <View style={{ marginTop: space.md }}>
        <TodayArc data={data} onExplain={onExplain} />
      </View>
      <View style={[s.balance, { borderColor: c.sceneTrack }]}>
        {data && (
          <>
            <View style={[s.tile, { backgroundColor: c.sceneTrack }]}>
              <Icon name="bank-outline" size={22} color={c.sceneLight} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="note" color={c.sceneMuted}>
                {t('Saldo')}
              </AppText>
              <Money cents={data.balanceCents} hidden={hidden} variant="title" color={c.onScene} soft={c.sceneMuted} />
            </View>
            <Press accessibilityLabel={`${t('Ver cuentas')}. ${t('Ver cómo se calcula')}`} onPress={onExplain} style={[s.explain, { backgroundColor: c.sceneTrack }]}>
              <AppText variant="label" color={c.onScene} maxFontSizeMultiplier={1.3}>
                {t('Ver cuentas')}
              </AppText>
            </Press>
          </>
        )}
      </View>
    </View>
  );
};

const Action = ({ icon, label, spoken, strong, onPress }: { icon: IconName; label: string; spoken?: string; strong?: boolean; onPress: () => void }) => {
  const c = useTheme();
  return (
    <Press accessibilityLabel={spoken ?? label} onPress={onPress} style={s.action}>
      <View style={[s.disc, { backgroundColor: strong ? c.primary : c.primarySoft }]}>
        <Icon name={icon} size={strong ? 28 : 26} color={strong ? c.onPrimary : c.onPrimarySoft} />
      </View>
      <AppText variant="label" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
        {label}
      </AppText>
    </Press>
  );
};

/** Lo que más se hace. Solo "Registrar" va relleno: es la acción principal. */
export const HomeActions = () => (
  <Card style={s.actions}>
    <Action icon="line-scan" label={t('Escanear')} onPress={() => router.push('/escanear')} />
    <Action icon="plus" label={t('Registrar')} spoken={t('Registrar gasto')} strong onPress={() => router.push('/registrar')} />
    <Action icon="scale-balance" label={t('¿Me alcanza?')} onPress={() => router.push('/me-alcanza')} />
  </Card>
);

/** Con la cifra del día fuera de la vista, baja esta barra: la misma cifra y "Registrar". */
export const CompactBar = ({ y, data }: { y: SharedValue<number>; data: HomeData }) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { hidden } = useHomeMoney();
  const [shown, setShown] = useState(false);
  const p = useSharedValue(0);
  useAnimatedReaction(
    () => y.get() > COMPACT_AT,
    (now, before) => {
      if (now === before) return;
      p.set(withTiming(now ? 1 : 0, { duration: now ? motion.enter : motion.fast, easing: easeOut }));
      scheduleOnRN(setShown, now);
    },
  );
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: `${(p.get() - 1) * 100}%` }] }));
  const { over, label, cents } = today(data);
  return (
    <Animated.View
      pointerEvents={shown ? 'box-none' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      style={[s.compact, { backgroundColor: c.scene, paddingTop: insets.top + space.sm }, slide]}
    >
      <View style={{ flex: 1 }}>
        <AppText variant="caption" color={c.sceneMuted} maxFontSizeMultiplier={1.3}>
          {label}
        </AppText>
        <Money cents={cents} hidden={hidden} variant="title" color={over ? c.sceneBad : c.onScene} soft={over ? c.sceneBad : c.sceneMuted} />
      </View>
      <Press accessibilityLabel={t('Registrar gasto')} onPress={() => router.push('/registrar')} style={[s.register, { backgroundColor: c.sceneLight }]}>
        <Icon name="plus" size={22} color={c.onSceneLight} />
        <AppText variant="label" color={c.onSceneLight} maxFontSizeMultiplier={1.3}>
          {t('Registrar')}
        </AppText>
      </Press>
    </Animated.View>
  );
};

/** Hora y batería en blanco sobre la cabecera verde, solo mientras Inicio es lo que se ve. */
export const SceneStatusBar = () => {
  const introDone = useAppStore((st) => st.introDone);
  return useIsFocused() && introDone ? <StatusBar style="light" /> : null;
};

const s = StyleSheet.create({
  scene: { paddingHorizontal: space.page, paddingBottom: OVERLAP + space.sm, borderBottomLeftRadius: 36, borderBottomRightRadius: 36 },
  eye: { minHeight: TOUCH, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  figure: { alignItems: 'center', marginTop: -space.sm },
  // Lo que miden la cifra y su línea: al llegar los datos nada salta.
  waiting: { height: 70 },
  balance: {
    minHeight: 68,
    marginTop: space.sm,
    paddingVertical: space.xs,
    paddingHorizontal: space.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  tile: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  explain: { minHeight: TOUCH, paddingHorizontal: space.lg, borderRadius: radius.md, justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 0, paddingHorizontal: space.sm, borderRadius: radius.xl },
  action: { flex: 1, alignItems: 'center', gap: space.sm },
  disc: { width: 60, height: 60, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  compact: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingHorizontal: space.page,
    paddingBottom: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderBottomLeftRadius: radius.sheet,
    borderBottomRightRadius: radius.sheet,
  },
  register: { minHeight: TOUCH, paddingLeft: space.md, paddingRight: space.lg, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
});
