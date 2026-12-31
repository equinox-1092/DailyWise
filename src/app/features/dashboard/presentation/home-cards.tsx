import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { HomeData } from '@/app/features/budget/application/budget';
import type { FixedOccurrence, FixedPayment } from '@/app/features/fixed-payments/domain/fixed-payment';
import type { Category } from '@/app/features/categories/domain/category';
import type { Movement, PaymentMethod } from '@/app/features/movements/domain/movement';
import { MethodPicker } from '@/app/features/movements/presentation/method-picker';
import { MovementRow } from '@/app/features/movements/presentation/MovementRow';
import type { Due } from '@/app/shared/domain/due';
import { t } from '@/app/shared/i18n';
import { AmountSheet } from '@/app/shared/presentation/components/amount-sheet';
import { ErrorText, Notice, ProgressBar, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, IconTile, ListGroup, Press, Row, SmallButton, TextLink, type Tone } from '@/app/shared/presentation/components/primitives';
import { Robot } from '@/app/shared/presentation/components/robot';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, longDate, together } from '@/app/shared/presentation/format/format';
import { radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { DOTS, useHomeMoney } from './hidden-amounts';
import { Money } from './money';
import type { Reaction } from './robot-mood';

/** Título de una sección de Inicio. */
const Section = ({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) => (
  <View style={{ gap: space.md, marginTop: space.sm }}>
    <Row>
      <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
        {title}
      </AppText>
      {right}
    </Row>
    {children}
  </View>
);

/** Fila de Inicio: icono en un disco, qué es, su detalle y su botón. */
export const HomeRow = ({ icon, tone = 'neutral', title, detail, children, right }: { icon: string; tone?: Tone; title: string; detail?: string; children?: ReactNode; right: ReactNode }) => (
  <Row gap={space.md} style={s.row}>
    <IconTile icon={icon} tone={tone} size={44} round />
    <View style={{ flex: 1 }}>
      <AppText variant="row">{title}</AppText>
      {children}
      {detail && (
        <AppText variant="note" muted money>
          {detail}
        </AppText>
      )}
    </View>
    {right}
  </Row>
);

/** El robot dice cómo vas y qué te espera mañana. Con `action`, lo que toca hacer ahora. */
export const RobotBanner = ({ mood, text, detail, action }: Reaction & { action?: { label: string; spoken: string; onPress: () => void } }) => {
  const c = useTheme();
  const robot = action ? 124 : 96;
  return (
    // Cabe entero, también cuando salta.
    <View style={[s.banner, { minHeight: robot + space.md, backgroundColor: c.banner }]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.bannerClip]}>
        <View style={s.glow} />
      </View>
      <View style={s.robot}>
        <Robot mood={mood} height={robot} />
      </View>
      <View accessible accessibilityLiveRegion="polite">
        <AppText variant="title" color={c.onBanner}>
          {together(text)}
        </AppText>
        {detail && (
          <AppText variant="note" color={c.bannerMuted} money>
            {together(detail)}
          </AppText>
        )}
      </View>
      {action && (
        <Press accessibilityLabel={action.spoken} onPress={action.onPress} style={[s.bannerButton, { backgroundColor: c.bannerButton }]}>
          <AppText variant="label" color={c.onBanner}>
            {action.label}
          </AppText>
        </Press>
      )}
    </View>
  );
};

/** Gastos de hoy. */
export const TodayExpenses = ({ items, categories, onAll, onOpen }: { items: Movement[]; categories: Map<number, Category>; onAll: () => void; onOpen: (id: number) => void }) => {
  const { hidden } = useHomeMoney();
  return (
    <Section title={t('Hoy')} right={<TextLink label={t('Ver todo')} onPress={onAll} />}>
      <ListGroup>
        {items.map((m) => (
          <MovementRow key={m.id} movement={m} category={categories.get(m.categoryId ?? -1)} onPress={onOpen} disc masked={hidden ? { text: DOTS, spoken: t('Monto oculto') } : undefined} />
        ))}
      </ListGroup>
    </Section>
  );
};

const COINS = require('../../../../../assets/images/savings-coins.webp') as number;

/** Lo ahorrado, lo que va del mes y lo que falta apartar. */
export const SavingsCard = ({
  data,
  onSetAside,
  onWithdraw,
  onSkip,
  onRelease,
}: {
  data: HomeData;
  onSetAside: (cents: number) => Promise<unknown>;
  /** `toSpend`: lo apartado este mes no se vuelve a pedir. */
  onWithdraw: (cents: number, toSpend: boolean) => Promise<unknown>;
  /** No apartar lo que faltó en meses anteriores. */
  onSkip: () => Promise<unknown>;
  /** Bajar lo ahorrado a lo que hay de verdad. */
  onRelease: () => Promise<unknown>;
}) => {
  const [taking, setTaking] = useState(false);
  /** Monto a retirar que toca lo apartado este mes: hay que saber si se vuelve a reservar. */
  const [asking, setAsking] = useState<number | null>(null);
  const { hidden, money } = useHomeMoney();
  const { savings: v } = data;
  const answer = (toSpend: boolean) => {
    if (asking !== null) void onWithdraw(asking, toSpend);
    setAsking(null);
  };
  return (
    <Section title={t('Tu ahorro')} right={v.generalCents > 0 && <TextLink label={t('Retirar')} onPress={() => setTaking(true)} />}>
      <Card style={{ gap: space.lg }}>
        <Row>
          <View style={{ flex: 1 }}>
            <AppText variant="note" muted>
              {t('Ahorrado')}
            </AppText>
            <Money cents={v.totalSavedCents} hidden={hidden} variant="headline" />
          </View>
          <Image source={COINS} accessibilityElementsHidden importantForAccessibility="no" style={s.coins} />
        </Row>
        {v.monthTargetCents > 0 && (
          <View style={{ gap: space.sm }}>
            <ProgressBar ratio={v.setAsideThisMonthCents / v.monthTargetCents} />
            <AppText variant="note" muted money>
              {t('Este mes, {saved} de {target}', { saved: money(v.setAsideThisMonthCents), target: money(v.monthTargetCents) })}
            </AppText>
          </View>
        )}
        {v.pendingNowCents > 0 && (
          <SaveButton
            label={t('Apartar {amount}', { amount: money(v.pendingNowCents) })}
            savedLabel={t('Apartado')}
            icon="piggy-bank-outline"
            kind="secondary"
            save={() => onSetAside(v.pendingNowCents)}
          />
        )}
        {v.carriedCents > 0 && (
          <View style={{ gap: space.xs }}>
            <AppText variant="note" muted money style={{ textAlign: 'center' }}>
              {t('{amount} son de meses anteriores y siguen reservados', { amount: money(v.carriedCents) })}
            </AppText>
            <Button kind="ghost" label={t('Ya no reservar eso')} onPress={() => void onSkip()} />
          </View>
        )}
        {v.uncoveredCents > 0 && (
          <View style={{ gap: space.sm }}>
            <Notice tone="warn" icon="alert-outline" text={t('Ya gastaste {amount} de lo que tenías ahorrado', { amount: money(v.uncoveredCents) })} />
            <Button kind="secondary" label={t('Corregir mi ahorro')} onPress={() => void onRelease()} />
          </View>
        )}
      </Card>
      <AmountSheet
        visible={taking}
        title={t('¿Cuánto quieres retirar?')}
        value={null}
        max={v.generalCents}
        onClose={() => setTaking(false)}
        onPick={(cents) => {
          setTaking(false);
          if (v.monthTargetCents > 0 && cents > v.olderCents) setAsking(cents);
          else void onWithdraw(cents, false);
        }}
      />
      <Sheet visible={asking !== null} title={t('¿Lo vas a gastar?')} onClose={() => setAsking(null)}>
        <AppText muted>{t('Es parte del ahorro de este mes. Si lo gastas, no te lo volvemos a pedir este mes')}</AppText>
        <Button label={t('Sí, lo voy a gastar')} onPress={() => answer(true)} />
        <Button kind="secondary" label={t('No, sigue reservándolo')} onPress={() => answer(false)} />
      </Sheet>
    </Section>
  );
};

/** Vencen antes del próximo cobro: pagos fijos, tarjetas y deudas. */
export const UpcomingPayments = ({ items, dues, today, onPay, right }: { items: FixedOccurrence[]; dues: Due[]; today: string; onPay: (o: FixedOccurrence) => void; right?: ReactNode }) => {
  const { hidden } = useHomeMoney();
  const row = (key: string, icon: string, name: string, cents: number, date: string, pay: () => void) => {
    const overdue = date < today;
    const day = longDate(date, today, 'short');
    return (
      <HomeRow
        key={key}
        icon={overdue ? 'alert-circle-outline' : icon}
        tone={overdue ? 'bad' : 'neutral'}
        title={name}
        detail={overdue ? t('Venció el {date}', { date: day }) : t('Vence el {date}', { date: day })}
        right={<SmallButton label={t('Pagar')} accessibilityLabel={t('Pagar {name}', { name })} kind="soft" onPress={pay} />}
      >
        <Money cents={cents} hidden={hidden} variant="label" />
      </HomeRow>
    );
  };
  return (
    <Section title={t('Por pagar')} right={right}>
      <ListGroup>
        {items.map((o) => row(`f${o.id}`, 'calendar-clock-outline', o.name, o.amountCents, o.dueDate, () => onPay(o)))}
        {dues.map((d) =>
          row(`${d.kind}-${d.id}-${d.dueDate}`, d.kind === 'TARJETA' ? 'credit-card-outline' : 'hand-coin-outline', d.name, d.amountCents, d.dueDate, () =>
            router.push({ pathname: d.kind === 'TARJETA' ? '/tarjetas' : '/deudas', params: { pagar: String(d.id) } }),
          ),
        )}
      </ListGroup>
    </Section>
  );
};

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
        cents={amount}
        onCents={setAmount}
        hint={t('Si pagas más, el resto cuenta como gasto de hoy')}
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
      <Button label={t('Ya lo pagué, sin registrar gasto')} kind="ghost" onPress={onSettle} />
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

const s = StyleSheet.create({
  row: { minHeight: 68, paddingHorizontal: space.lg, paddingVertical: space.sm + 2 },
  // A la derecha queda el sitio del robot y su burbuja: el texto no la toca.
  banner: { justifyContent: 'center', borderRadius: radius.xl, paddingVertical: space.lg, paddingLeft: space.page, paddingRight: 132 },
  bannerClip: { borderRadius: radius.xl, overflow: 'hidden' },
  // Llega a 120 del borde y se sale por la derecha: así cubre también las esquinas de las tarjetas altas.
  glow: { position: 'absolute', right: -160, top: '50%', width: 280, height: 280, marginTop: -140, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.10)' },
  robot: { position: 'absolute', right: space.page, bottom: 0 },
  bannerButton: { alignSelf: 'flex-start', minHeight: TOUCH, marginTop: space.md, paddingHorizontal: space.page, borderRadius: radius.pill, justifyContent: 'center' },
  coins: { width: 51, height: 92, marginVertical: -space.xs, marginRight: space.sm },
});
