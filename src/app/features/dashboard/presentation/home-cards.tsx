import { useState } from 'react';
import type { HomeData } from '@/app/features/budget/application/budget';
import { formatDate, formatMoney } from '@/app/shared/presentation/format/format';
import { ProgressBar, Sheet, StatusPill } from '@/app/shared/presentation/components/feedback';
import { CentsInput, Choice } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, Icon, Row } from '@/app/shared/presentation/components/primitives';
import type { FixedOccurrence, FixedPayment } from '@/app/features/fixed-payments/domain/fixed-payment';
import { PAYMENT_METHODS, type PaymentMethod } from '@/app/features/movements/domain/movement';
import type { StatusReason } from '@/app/features/budget/domain/traffic-light';
import { METHOD_LABEL } from '@/app/features/movements/presentation/labels';
import { useTheme } from '@/app/shared/presentation/theme/tokens';

export const REASON_TEXT: Record<StatusReason, string> = {
  FALTA_DINERO: 'No alcanza para tus compromisos',
  SUPERO_PRESUPUESTO: 'Te pasaste del límite de hoy',
  INNECESARIO_ALTO: 'Mucho gasto innecesario este mes',
  CERCA_DEL_LIMITE: 'Cerca del límite de hoy',
  INNECESARIO_MODERADO: 'Cuida los gastos innecesarios',
  VAS_BIEN: 'Vas bien',
};


export const TodayCard = ({ data, onExplain }: { data: HomeData; onExplain: () => void }) => {
  const c = useTheme();
  const { budget, remainingCents, spentTodayCents, status } = data;
  const over = remainingCents < 0;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <AppText variant="label" muted>
          {over ? 'Te pasaste hoy por' : 'Puedes gastar hoy'}
        </AppText>
        <Button label="?" kind="ghost" onPress={onExplain} style={{ minHeight: 48, minWidth: 48 }} />
      </Row>
      <AppText variant="display" money color={over ? c.bad : c.text} accessibilityLiveRegion="polite">
        {formatMoney(Math.abs(remainingCents))}
      </AppText>
      <AppText muted money>
        Gastado {formatMoney(spentTodayCents)} de {formatMoney(budget.budgetCents)}
      </AppText>
      <ProgressBar ratio={budget.budgetCents > 0 ? spentTodayCents / budget.budgetCents : spentTodayCents > 0 ? 1 : 0} light={status.light} />
      <StatusPill light={status.light} text={REASON_TEXT[status.reason]} />
      {budget.shortfallCents > 0 && (
        <AppText color={c.bad}>
          Te faltan {formatMoney(budget.shortfallCents)} para cubrir tus pagos, tu ahorro y tu colchón. Toca &quot;?&quot; para ver el detalle.
        </AppText>
      )}
      {data.tomorrowBudgetCents !== null && (
        <Row style={{ alignItems: 'flex-start' }}>
          <Icon name="information-outline" size={18} color={c.primary} />
          <AppText variant="caption" style={{ flex: 1 }}>
            Registraste un ingreso hoy. Tu presupuesto de hoy no cambia; desde mañana será de unos{' '}
            {formatMoney(data.tomorrowBudgetCents)} por día.
          </AppText>
        </Row>
      )}
    </Card>
  );
};

export const MoneyCard = ({ data, onSetAside }: { data: HomeData; onSetAside: (cents: number) => void }) => {
  const s = data.savings;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <AppText muted>Saldo</AppText>
        <AppText variant="heading" money>
          {formatMoney(data.balanceCents)}
        </AppText>
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <AppText muted>Ahorrado (apartado)</AppText>
        <AppText variant="heading" money>
          {formatMoney(s.totalSavedCents)}
        </AppText>
      </Row>
      <AppText variant="caption" muted money>
        Ahorro del mes: {formatMoney(s.setAsideThisMonthCents)} de {formatMoney(s.monthTargetCents)}
      </AppText>
      {s.pendingNowCents > 0 && (
        <Button label={`Apartar ${formatMoney(s.pendingNowCents)}`} icon="piggy-bank-outline" kind="secondary" onPress={() => onSetAside(s.pendingNowCents)} />
      )}
    </Card>
  );
};

export const SalaryDueCard = ({ due, onRegister }: { due: NonNullable<HomeData['salaryDue']>; onRegister: () => void }) => {
  const c = useTheme();
  return (
    <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
      <AppText variant="heading">¿Ya cobraste tu sueldo del {formatDate(due.date)}?</AppText>
      <AppText muted>Regístralo para que tu presupuesto lo incluya desde mañana.</AppText>
      <Button label={`Registrar ${formatMoney(due.amountCents)}`} icon="cash-plus" onPress={onRegister} />
    </Card>
  );
};

export const UpcomingPayments = ({
  items,
  today,
  onPay,
}: {
  items: FixedOccurrence[];
  today: string;
  onPay: (o: FixedOccurrence) => void;
}) => {
  const c = useTheme();
  if (!items.length) return null;
  return (
    <Card>
      <AppText variant="heading">Pagos fijos pendientes</AppText>
      {items.map((o) => {
        const overdue = o.dueDate < today;
        return (
          <Row key={o.id} style={{ justifyContent: 'space-between' }}>
            <Icon name={overdue ? 'alert-circle-outline' : 'calendar-clock'} size={20} color={overdue ? c.bad : c.textMuted} />
            <AppText style={{ flex: 1 }}>
              {o.name}
              <AppText variant="caption" color={overdue ? c.bad : c.textMuted}>
                {'  '}
                {overdue ? 'Venció' : 'Vence'} {formatDate(o.dueDate)}
              </AppText>
            </AppText>
            <AppText money>{formatMoney(o.amountCents)}</AppText>
            <Button label="Pagar" kind="ghost" onPress={() => onPay(o)} />
          </Row>
        );
      })}
    </Card>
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
  onPay: (amountCents: number, method: PaymentMethod) => void;
  onSettle: () => void;
}) => {
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('YAPE_PLIN');
  if (!occurrence || !payment) return null;
  const value = amount ?? occurrence.amountCents;
  return (
    <Sheet visible title={`Pagar ${occurrence.name}`} onClose={onClose}>
      <CentsInput
        label="Monto pagado"
        cents={occurrence.amountCents}
        onCents={setAmount}
        hint={`Reservado: ${formatMoney(occurrence.amountCents)}. Si pagas más, la diferencia cuenta en tu gasto de hoy.`}
      />
      <Choice options={PAYMENT_METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] }))} value={method} onChange={setMethod} />
      <Button label={`Registrar pago de ${formatMoney(Math.max(0, value))}`} onPress={() => onPay(value, method)} disabled={value <= 0} />
      <Button label="Ya lo pagué antes (no registrar gasto)" kind="ghost" onPress={onSettle} />
    </Sheet>
  );
};
