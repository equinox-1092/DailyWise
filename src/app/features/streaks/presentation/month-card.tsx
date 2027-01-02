import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { monthOutcome } from '@/app/features/streaks/domain/monthly-streak';
import type { MonthKey } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { ErrorText, Notice, ProgressBar } from '@/app/shared/presentation/components/feedback';
import { AppText, Card, ListRow, Row, SmallButton } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { formatMoney, monthNames, plural, together } from '@/app/shared/presentation/format/format';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { Medal } from './medal';

const PARTS = 4;

/** La medalla del mes: se abre cuando lo ahorrado llega a la meta, con la misma regla con la que se cierra el mes. */
export const MonthCard = ({
  userId,
  month,
  first,
  incomeCents,
  savedCents,
  targetCents,
  counted,
  streak,
  last,
  completing,
}: {
  userId: number;
  month: MonthKey;
  /** Primer mes que cuenta para la racha mensual. */
  first: MonthKey;
  incomeCents: number;
  savedCents: number;
  targetCents: number;
  /** Parte de la meta se cubre con lo ahorrado antes. */
  counted: boolean;
  streak: number;
  /** Cómo terminó el último mes. */
  last: string;
  /** El mes que acaba de terminar, mientras aún se puede completar. */
  completing?: { month: MonthKey; missingCents: number; onSave: () => Promise<unknown>; onError: (e: unknown) => void; error: string | null };
}) => {
  const c = useTheme();
  const name = (m: MonthKey) => monthNames()[Number(m.slice(5)) - 1];
  const open = targetCents > 0 && monthOutcome({ incomeCents, savedCents, targetCents }) === 'CUMPLIDO';
  // Se decide al llegar: marcarla como vista no debe cortar la animación que está empezando.
  const [celebrate] = useState(() => usePrefs.getState().medalSeen[userId] !== month);
  useEffect(() => {
    if (open && celebrate) setPrefs({ medalSeen: { ...usePrefs.getState().medalSeen, [userId]: month } });
  }, [open, celebrate, userId, month]);
  const ratio = targetCents > 0 ? Math.max(0, savedCents) / targetCents : 0;
  const detail = open
    ? t('Cumpliste tu meta de ahorro')
    : targetCents <= 0
      ? counted
        ? t('Este mes te basta con lo que ya tenías ahorrado')
        : t('Pon una meta de ahorro para ganarla')
      : t('Aparta {amount} más para abrirla', { amount: formatMoney(targetCents - savedCents) });
  return (
    <Card style={{ gap: space.sm }}>
      <Row gap={space.lg}>
        <Medal width={96} open={open} celebrate={celebrate} />
        <View style={{ flex: 1, gap: space.sm }}>
          <View accessible>
            <AppText variant="title" accessibilityRole="header" maxFontSizeMultiplier={1.3}>
              {t('Medalla de {month}', { month: name(month) })}
            </AppText>
            <AppText variant="note" muted money>
              {together(detail)}
            </AppText>
          </View>
          {targetCents > 0 ? (
            <>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: space.xs }}>
                {Array.from({ length: PARTS }, (_, i) => (
                  <View key={i} style={{ flex: 1 }}>
                    <ProgressBar ratio={ratio * PARTS - i} color={c.accent} height={6} />
                  </View>
                ))}
              </View>
              <AppText variant="note" money>
                {together(t('{saved} de {target}', { saved: formatMoney(Math.max(0, savedCents)), target: formatMoney(targetCents) }))}
              </AppText>
            </>
          ) : (
            <View style={{ alignSelf: 'flex-start' }}>
              <SmallButton label={t('Poner meta')} kind="soft" onPress={() => router.push('/meta-ahorro')} />
            </View>
          )}
        </View>
      </Row>
      {completing && (
        <View style={{ gap: space.sm }}>
          <Notice tone="warn" icon="calendar-clock-outline" text={t('Hasta el día 2 puedes completar {month}. Te faltan {amount}.', { month: name(completing.month), amount: formatMoney(completing.missingCents) })} />
          <SaveButton label={t('Apartar para {month}', { month: name(completing.month) })} icon="piggy-bank-outline" save={completing.onSave} onError={completing.onError} />
          <ErrorText text={completing.error} />
        </View>
      )}
      <ListRow flush title={t('Racha mensual')} detail={month < first ? t('Empieza en {month}, tu primer mes completo', { month: name(first) }) : last} value={plural(streak, t('mes'), t('meses'))} />
    </Card>
  );
};
