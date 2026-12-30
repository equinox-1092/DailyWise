import { useState } from 'react';
import { CategoryChips } from '@/app/features/categories/presentation/CategoryChips';
import { type FixedFrequency, type FixedPayment, monthlyCents, nextDueDate } from '@/app/features/fixed-payments/domain/fixed-payment';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { type LocalDate, monthOf, startOfWeek } from '@/app/shared/domain/calendar';
import { anyDate } from '@/app/shared/domain/date-wheel';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { EmptyState, ErrorText, LoadError, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, NumberField, TextField } from '@/app/shared/presentation/components/inputs';
import { DateField, DayField } from '@/app/shared/presentation/components/date-wheel';
import { Figure } from '@/app/shared/presentation/components/day-ring';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { AppText, Button, Card, Icon, IconButton, ListGroup, ListRow, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, longDate, monthInText } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';

interface Form {
  id: number | null;
  name: string;
  amount: number | null;
  frequency: FixedFrequency;
  dueDay: number | null;
  anchorDate: LocalDate | null;
  endDate: LocalDate | null;
  categoryId: number | null;
  remindDaysBefore: string;
  paidThisMonth: boolean;
}

type Status = 'VENCIDO' | 'PROXIMO' | 'PAGADO' | 'TERMINADO';
type State = { date: LocalDate | null; status: Status };

const FREQUENCY_LABEL: Record<FixedFrequency, string> = { SEMANAL: msg('Semana'), MENSUAL: msg('Mes'), ANUAL: msg('Año') };
const REPEATS: Record<FixedFrequency, string> = { SEMANAL: msg('cada semana'), MENSUAL: '', ANUAL: msg('cada año') };
const WHEN: Record<Status, string> = { VENCIDO: msg('Venció el {date}'), PROXIMO: msg('Vence el {date}'), PAGADO: msg('Pagado el {date}'), TERMINADO: msg('Terminó el {date}') };
/** Lo que falta resolver va primero. */
const ORDER: Status[] = ['VENCIDO', 'PROXIMO', 'PAGADO', 'TERMINADO'];
const FREQUENCIES: FixedFrequency[] = ['SEMANAL', 'MENSUAL', 'ANUAL'];

/** Pagos fijos con vencimiento y recordatorio local. */
export const FixedPaymentsScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const { categoryCatalog, fixedPayments, notifier } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = useToday();

  const {
    data,
    error: loadError,
    reload,
  } = useAsync(async () => {
    const [payments, occurrences, categories] = await Promise.all([
      fixedPayments.listFixedPayments(userId),
      fixedPayments.upcomingOccurrences(userId),
      categoryCatalog.listCategories(userId),
    ]);
    return { payments: payments.filter((p) => p.active), occurrences, categories };
  }, [userId]);

  /** Un vencido sin pagar manda; después, el de este mes (o esta semana) si ya se pagó; si no, el próximo. */
  const stateOf = (p: FixedPayment): State => {
    const own = data?.occurrences.filter((o) => o.fixedPaymentId === p.id) ?? [];
    const overdue = own.find((o) => !o.paidDate && o.dueDate < today);
    if (overdue) return { date: overdue.dueDate, status: 'VENCIDO' };
    const period = p.frequency === 'SEMANAL' ? startOfWeek : monthOf;
    const current = own.find((o) => period(o.dueDate) === period(today));
    if (current?.paidDate) return { date: current.paidDate, status: 'PAGADO' };
    // Los vencimientos se crean 45 días antes: uno anual aún no tiene el suyo.
    const next = own.find((o) => !o.paidDate)?.dueDate ?? nextDueDate(p, today);
    return next ? { date: next, status: 'PROXIMO' } : { date: p.endDate, status: 'TERMINADO' };
  };

  /** Cuándo tocaría la próxima vez con ese día. */
  const nextFor = (dueDay: number): string | undefined => {
    const next = nextDueDate({ frequency: 'MENSUAL', dueDay, startMonth: monthOf(today), anchorDate: null, endDate: null }, today);
    return next ? t('Próximo, {date}', { date: longDate(next, today, 'short') }) : undefined;
  };

  const open = (p?: FixedPayment) => {
    setError(null);
    const fallback = data?.categories.find((x) => x.name === 'Servicios')?.id ?? data?.categories[0]?.id ?? null;
    setForm({
      id: p?.id ?? null,
      name: p?.name ?? '',
      amount: p?.amountCents ?? null,
      frequency: p?.frequency ?? 'MENSUAL',
      dueDay: p?.dueDay ?? null,
      anchorDate: p?.anchorDate ?? null,
      endDate: p?.endDate ?? null,
      categoryId: p?.categoryId ?? fallback,
      remindDaysBefore: String(p?.remindDaysBefore ?? 1),
      paidThisMonth: false,
    });
  };

  const remove = async (id: number, name: string) => {
    setForm(null);
    try {
      await fixedPayments.deactivateFixedPayment(userId, id);
      invalidate();
      showToast({ message: t('{name} eliminado.', { name }), tone: 'neutral' });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };

  const current = data?.payments.filter((p) => nextDueDate(p, today) !== null) ?? [];
  const total = current.reduce((sum, p) => sum + monthlyCents(p), 0);

  const rows = (data?.payments ?? []).map((p) => ({ p, state: stateOf(p) })).sort((a, b) => ORDER.indexOf(a.state.status) - ORDER.indexOf(b.state.status));
  const paid = current.length > 0 && rows.every(({ state }) => state.status === 'PAGADO' || state.status === 'TERMINADO');

  return (
    <Screen
      header={<BackHeader title={t('Pagos fijos')} right={data && data.payments.length > 0 && <IconButton icon="plus" label={t('Agregar pago fijo')} onPress={() => open()} />} />}
      edges={['top', 'bottom']}
    >
      {loadError ? (
        <LoadError text={t('No pudimos cargar tus pagos fijos.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['figure', 'group']} />
      ) : data.payments.length === 0 ? (
        <EmptyState
          icon="calendar-sync-outline"
          title={t('Sin pagos fijos')}
          body={t('Alquiler, luz, internet, cuotas.')}
          action={{ label: t('Agregar pago fijo'), onPress: () => open() }}
        />
      ) : (
        <>
          <Figure
            label={current.every((p) => p.frequency === 'MENSUAL') ? t('Separado cada mes') : t('Separado cada mes, en promedio')}
            text={formatMoney(total)}
            detail={t('Ya no cuenta en lo que puedes gastar')}
          />
          <ListGroup>
            {rows.map(({ p, state }) => {
              const category = data.categories.find((x) => x.id === p.categoryId);
              const when = t(WHEN[state.status], { date: state.date ? longDate(state.date, today, 'short') : '' });
              const detail = p.frequency === 'MENSUAL' ? when : `${when}, ${t(REPEATS[p.frequency])}`;
              return (
                <ListRow
                  key={p.id}
                  icon={state.status === 'VENCIDO' ? 'alert-circle-outline' : (category?.icon ?? 'calendar-sync-outline')}
                  tone={state.status === 'VENCIDO' ? 'bad' : undefined}
                  title={p.name}
                  detail={detail}
                  label={[p.name, formatMoney(p.amountCents), detail, t('Editar')].join(', ')}
                  right={
                    <AppText variant="heading" money>
                      {formatMoney(p.amountCents)}
                    </AppText>
                  }
                  onPress={() => open(p)}
                />
              );
            })}
          </ListGroup>
          {paid ? (
            <Row style={{ justifyContent: 'center' }}>
              <Icon name="check-circle" size={22} color={c.good} />
              <AppText variant="note" muted>
                {t('Todo pagado en {month}', { month: monthInText(monthOf(today), monthOf(today)) })}
              </AppText>
            </Row>
          ) : (
            <FirstTimeHint hintKey="pagos-fijos" text={t('Cuando llegue la fecha, págalos desde Inicio')} />
          )}
        </>
      )}
      <Sheet full visible={form !== null} onClose={() => setForm(null)} title={form?.id ? t('Editar pago fijo') : t('Nuevo pago fijo')}>
        {form && (
          <>
            <TextField icon="pencil-outline" label={t('Nombre')} value={form.name} onChangeText={(name) => setForm({ ...form, name })} maxLength={40} />
            <CentsInput key={form.id ?? 'nuevo'} label={t('Monto')} cents={form.amount} onCents={(amount) => setForm({ ...form, amount })} />
            <AppText variant="label">{t('Se repite cada')}</AppText>
            <SegmentedControl
              options={FREQUENCIES.map((value) => ({ value, label: t(FREQUENCY_LABEL[value]) }))}
              value={form.frequency}
              onChange={(frequency) => setForm({ ...form, frequency })}
            />
            {form.frequency === 'MENSUAL' ? (
              <DayField label={t('¿Qué día se paga?')} title={t('¿Qué día se paga?')} noteFor={nextFor} value={form.dueDay} onDay={(dueDay) => setForm({ ...form, dueDay })} />
            ) : (
              <DateField
                label={t('Primer vencimiento')}
                title={t('¿Cuándo vence la primera vez?')}
                today={today}
                {...anyDate(today)}
                hint={form.frequency === 'SEMANAL' ? t('Se repite cada semana, el mismo día') : t('Se repite cada año, en la misma fecha')}
                value={form.anchorDate}
                onDate={(anchorDate) => setForm({ ...form, anchorDate })}
              />
            )}
            <DateField
              label={t('Termina el (opcional)')}
              title={t('¿Cuándo termina?')}
              today={today}
              {...anyDate(today)}
              optional
              clearLabel={t('No termina')}
              value={form.endDate}
              onDate={(endDate) => setForm({ ...form, endDate })}
            />
            <NumberField
              unit="n"
              max={15}
              icon="bell-outline"
              label={t('Avisarme, días antes')}
              hint={t('De 0 a 15')}
              value={Number(form.remindDaysBefore)}
              onValue={(n) => setForm({ ...form, remindDaysBefore: String(n ?? 0) })}
            />
            <AppText variant="label">{t('Categoría')}</AppText>
            <CategoryChips short categories={data?.categories ?? []} value={form.categoryId} onChange={(categoryId) => setForm({ ...form, categoryId })} />
            {form.id === null && form.frequency === 'MENSUAL' && (
              <Card style={{ padding: 0 }}>
                <ToggleRow icon="check-circle-outline" title={t('Ya lo pagué este mes')} value={form.paidThisMonth} onChange={(paidThisMonth) => setForm({ ...form, paidThisMonth })} />
              </Card>
            )}
            <ErrorText text={error} />
            <SaveButton
              label={t('Guardar')}
              icon="check"
              disabled={form.categoryId === null}
              save={async () => {
                setError(null);
                await fixedPayments.saveFixedPayment(
                  userId,
                  form.id,
                  {
                    name: form.name,
                    amountCents: form.amount ?? -1,
                    categoryId: form.categoryId!,
                    frequency: form.frequency,
                    dueDay: form.dueDay ?? 0,
                    anchorDate: form.anchorDate,
                    endDate: form.endDate,
                    remindDaysBefore: Number(form.remindDaysBefore),
                  },
                  form.paidThisMonth && form.frequency === 'MENSUAL',
                );
                invalidate();
              }}
              onSaved={async () => {
                setForm(null);
                // El permiso se pide al crear el primer pago fijo, no al abrir la app. invalidate() reprograma los avisos.
                await notifier.ensurePermission().catch(() => false);
                invalidate();
              }}
              onError={(e) => setError(describeError(e))}
            />
            {form.id !== null && (
              <Button label={t('Eliminar pago fijo')} kind="dangerGhost" onPress={() => void remove(form.id!, form.name)} />
            )}
          </>
        )}
      </Sheet>
    </Screen>
  );
};
