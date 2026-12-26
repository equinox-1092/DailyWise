import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { HomeData } from '@/app/features/budget/application/budget';
import type { FixedOccurrence, FixedPayment } from '@/app/features/fixed-payments/domain/fixed-payment';
import type { PaymentMethod } from '@/app/features/movements/domain/movement';
import { MethodPicker } from '@/app/features/movements/presentation/method-picker';
import type { StreakSummary } from '@/app/features/streaks/application/streaks';
import type { Due } from '@/app/shared/domain/due';
import { t } from '@/app/shared/i18n';
import { AmountText } from '@/app/shared/presentation/components/amount-text';
import { ErrorText, Notice, ProgressBar, Sheet, StatusPill } from '@/app/shared/presentation/components/feedback';
import { CentsInput } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, IconButton, IconTile, ListGroup, ListRow, PressCard, Row, SmallButton, type Tone } from '@/app/shared/presentation/components/primitives';
import { Robot } from '@/app/shared/presentation/components/robot';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { daysText, formatDate, formatMoney, plural } from '@/app/shared/presentation/format/format';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import type { Reaction } from './robot-mood';

/** El robot dice cómo vas; la etiqueta de la tarjeta de hoy, solo el estado. */
export const RobotCard = ({ mood, text }: Reaction) => {
  const c = useTheme();
  return (
    <Row gap={space.md}>
      <Robot mood={mood} height={112} />
      <View style={{ flex: 1, backgroundColor: c.surface, borderRadius: radius.lg, padding: space.md }} accessibilityLiveRegion="polite">
        <AppText variant="heading">{text}</AppText>
      </View>
    </Row>
  );
};

export const TodayCard = ({ data, onExplain }: { data: HomeData; onExplain: () => void }) => {
  const c = useTheme();
  const { budget, remainingCents, spentTodayCents, status } = data;
  const over = remainingCents < 0;
  return (
    <Card>
      <View>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={0} style={{ flexShrink: 1 }}>
            <AppText variant="heading" style={{ flexShrink: 1 }}>
              {over ? t('Te pasaste hoy por') : t('Disponible hoy')}
            </AppText>
            <IconButton icon="information-outline" label={t('Cómo se calcula')} color={c.textMuted} onPress={onExplain} />
          </Row>
          {/* Una palabra: con letra grande cede el título, no ella. */}
          <View style={{ flexShrink: 0 }}>
            <StatusPill light={status.light} />
          </View>
        </Row>
        <AmountText variant="display" color={over ? c.bad : c.text} accessibilityLiveRegion="polite" text={formatMoney(Math.abs(remainingCents))} />
      </View>
      <View style={{ gap: space.sm }}>
        {/* Con montos largos y letra grande, el límite baja a otra línea. */}
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 0 }}>
          <AppText variant="caption" muted money>
            {t('Gastado: {amount}', { amount: formatMoney(spentTodayCents) })}
          </AppText>
          <AppText variant="caption" muted money>
            {t('Límite: {amount}', { amount: formatMoney(budget.budgetCents) })}
          </AppText>
        </Row>
        <ProgressBar ratio={budget.budgetCents > 0 ? spentTodayCents / budget.budgetCents : spentTodayCents > 0 ? 1 : 0} light={status.light} />
      </View>
      {data.tomorrowBudgetCents !== null && (
        <Notice icon="information-outline" text={t('Desde mañana: unos {amount} por día', { amount: formatMoney(data.tomorrowBudgetCents) })} />
      )}
      <Button label={t('Registrar gasto')} icon="square-edit-outline" onPress={() => router.push('/registrar')} />
      <Button label={t('¿Me alcanza?')} icon="scale-balance" kind="secondary" onPress={() => router.push('/me-alcanza')} />
    </Card>
  );
};

const StreakTile = ({ icon, tone, value, label }: { icon: string; tone: Tone; value: string; label: string }) => (
  <PressCard accessibilityLabel={`${label}: ${value}`} onPress={() => router.push('/rachas')} style={{ flex: 1, gap: space.sm }}>
    <IconTile icon={icon} tone={tone} round />
    <View>
      <AppText variant="title" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      <AppText variant="caption" muted>
        {label}
      </AppText>
    </View>
  </PressCard>
);

export const StreakTiles = ({ streak }: { streak: StreakSummary }) => (
  <Row gap={space.md} style={{ alignItems: 'stretch' }}>
    <StreakTile icon="fire" tone="accent" value={daysText(streak.current)} label={t('Racha diaria')} />
    <StreakTile icon="medal-outline" tone="primary" value={plural(streak.monthly.current, t('mes'), t('meses'))} label={t('Racha mensual')} />
  </Row>
);

export const MoneyCard = ({ data, onSetAside }: { data: HomeData; onSetAside: (cents: number) => Promise<unknown> }) => {
  const { savings: s, balanceCents } = data;
  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" muted>
            {t('Saldo')}
          </AppText>
          <AmountText variant="title" text={formatMoney(balanceCents)} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" muted>
            {t('Ahorrado')}
          </AppText>
          <AmountText variant="title" text={formatMoney(s.totalSavedCents)} />
        </View>
      </Row>
      {s.monthTargetCents > 0 && (
        <View style={{ gap: space.sm }}>
          <AppText variant="caption" muted money>
            {t('Este mes: {saved} de {target}', { saved: formatMoney(s.setAsideThisMonthCents), target: formatMoney(s.monthTargetCents) })}
          </AppText>
          <ProgressBar ratio={s.setAsideThisMonthCents / s.monthTargetCents} />
        </View>
      )}
      {s.pendingNowCents > 0 && (
        <SaveButton
          label={t('Apartar {amount}', { amount: formatMoney(s.pendingNowCents) })}
          savedLabel={t('Apartado')}
          icon="piggy-bank-outline"
          kind="secondary"
          save={() => onSetAside(s.pendingNowCents)}
        />
      )}
    </Card>
  );
};

export const SalaryDueCard = ({ due, onRegister }: { due: NonNullable<HomeData['salaryDue']>; onRegister: () => Promise<unknown> }) => {
  const c = useTheme();
  return (
    <Card tone="primary">
      <AppText variant="heading" color={c.onPrimarySoft}>
        {t('¿Ya cobraste tu sueldo del {date}?', { date: formatDate(due.date) })}
      </AppText>
      <SaveButton label={t('Registrar {amount}', { amount: formatMoney(due.amountCents) })} icon="cash-plus" save={onRegister} />
    </Card>
  );
};

const dueText = (cents: number, date: string, overdue: boolean) => {
  const vars = { amount: formatMoney(cents), date };
  return overdue ? t('{amount}, venció el {date}', vars) : t('{amount}, vence el {date}', vars);
};

/** Pagos fijos, tarjetas y deudas que vencen antes del próximo cobro. */
export const UpcomingPayments = ({
  items,
  dues,
  today,
  onPay,
}: {
  items: FixedOccurrence[];
  dues: Due[];
  today: string;
  onPay: (o: FixedOccurrence) => void;
}) => (
  <ListGroup>
    {items.map((o) => {
      const overdue = o.dueDate < today;
      const date = formatDate(o.dueDate);
      return (
        <ListRow
          key={o.id}
          icon={overdue ? 'alert-circle-outline' : 'calendar-clock'}
          tone={overdue ? 'bad' : 'neutral'}
          title={o.name}
          detail={dueText(o.amountCents, date, overdue)}
          right={<SmallButton label={t('Pagar')} accessibilityLabel={t('Pagar {name}', { name: o.name })} onPress={() => onPay(o)} />}
        />
      );
    })}
    {dues.map((d) => {
      const overdue = d.dueDate < today;
      const date = formatDate(d.dueDate);
      return (
        <ListRow
          key={`${d.kind}-${d.id}-${d.dueDate}`}
          icon={d.kind === 'TARJETA' ? 'credit-card-clock-outline' : 'account-cash-outline'}
          tone={overdue ? 'bad' : 'neutral'}
          title={d.name}
          detail={dueText(d.amountCents, date, overdue)}
          onPress={() => router.push(d.kind === 'TARJETA' ? '/tarjetas' : '/deudas')}
        />
      );
    })}
  </ListGroup>
);

const PayForm = ({
  occurrence,
  onClose,
  onPay,
  onSettle,
}: {
  occurrence: FixedOccurrence;
  onClose: () => void;
  onPay: (amountCents: number, method: PaymentMethod, cardId: number | null) => Promise<unknown>;
  onSettle: () => void;
}) => {
  const [amount, setAmount] = useState<number | null>(occurrence.amountCents);
  const [paid, setPaid] = useState<{ method: PaymentMethod; cardId: number | null }>({ method: 'YAPE_PLIN', cardId: null });
  const [error, setError] = useState<string | null>(null);
  const value = amount ?? 0;
  return (
    <>
      <CentsInput
        label={t('Monto pagado')}
        cents={occurrence.amountCents}
        onCents={setAmount}
        hint={t('Reservado: {amount}. El exceso cuenta como gasto de hoy.', { amount: formatMoney(occurrence.amountCents) })}
      />
      <ErrorText text={error} />
      <MethodPicker {...paid} onChange={(method, cardId) => setPaid({ method, cardId })} />
      <SaveButton
        label={t('Pagar {amount}', { amount: formatMoney(Math.max(0, value)) })}
        savedLabel={t('Pagado')}
        icon="check"
        save={() => {
          setError(null);
          return onPay(value, paid.method, paid.cardId);
        }}
        onSaved={onClose}
        onError={(e) => setError(describeError(e))}
      />
      <Button label={t('Ya lo pagué (sin registrar gasto)')} kind="ghost" onPress={onSettle} />
    </>
  );
};

/** Pagar un vencimiento: monto reservado por defecto; el exceso cuenta como gasto del día. */
export const PaySheet = ({
  occurrence,
  payment,
  onClose,
  onPay,
  onSettle,
}: {
  occurrence: FixedOccurrence | null;
  payment: FixedPayment | undefined;
  onClose: () => void;
  onPay: (o: FixedOccurrence, p: FixedPayment, amountCents: number, method: PaymentMethod, cardId: number | null) => Promise<unknown>;
  onSettle: (o: FixedOccurrence) => void;
}) => (
  <Sheet visible={occurrence !== null && payment !== undefined} title={occurrence ? t('Pagar {name}', { name: occurrence.name }) : ''} onClose={onClose}>
    {occurrence && payment && (
      <PayForm
        key={occurrence.id}
        occurrence={occurrence}
        onClose={onClose}
        onPay={(cents, method, cardId) => onPay(occurrence, payment, cents, method, cardId)}
        onSettle={() => onSettle(occurrence)}
      />
    )}
  </Sheet>
);
