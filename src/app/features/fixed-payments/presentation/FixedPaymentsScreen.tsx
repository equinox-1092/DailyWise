import { useState } from 'react';
import { View } from 'react-native';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import { type FixedFrequency, type FixedPayment, monthlyCents, nextDueDate } from '@/app/features/fixed-payments/domain/fixed-payment';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { type LocalDate, monthOf, startOfWeek } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { EmptyState, ErrorText, LoadError, Pill, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, Checkbox, Choice, DateInput, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, IconTile, PressCard, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatDate, formatMoney, plural } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

interface Form {
  id: number | null;
  name: string;
  amount: number | null;
  frequency: FixedFrequency;
  dueDay: string;
  anchorDate: LocalDate | null;
  endDate: LocalDate | null;
  categoryId: number | null;
  remindDaysBefore: string;
  paidThisMonth: boolean;
}

type State = { date: LocalDate | null; status: 'PAGADO' | 'PROXIMO' | 'VENCIDO' | 'TERMINADO' };

const FREQUENCY_LABEL: Record<FixedFrequency, string> = { SEMANAL: msg('Semanal'), MENSUAL: msg('Mensual'), ANUAL: msg('Anual') };
const FREQUENCIES: FixedFrequency[] = ['SEMANAL', 'MENSUAL', 'ANUAL'];

const StateBadge = ({ status }: { status: State['status'] }) =>
  status === 'PAGADO' ? (
    <Pill tone="good" icon="check-circle-outline" text={t('Pagado')} />
  ) : status === 'VENCIDO' ? (
    <Pill tone="bad" icon="alert-circle-outline" text={t('Vencido')} />
  ) : status === 'TERMINADO' ? (
    <Pill tone="neutral" icon="flag-checkered" text={t('Terminado')} />
  ) : (
    <Pill tone="neutral" icon="clock-outline" text={t('Próximo')} />
  );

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
    if (current?.paidDate) return { date: current.dueDate, status: 'PAGADO' };
    // Los vencimientos se crean 45 días antes: uno anual aún no tiene el suyo.
    const next = own.find((o) => !o.paidDate)?.dueDate ?? nextDueDate(p, today);
    return next ? { date: next, status: 'PROXIMO' } : { date: p.endDate, status: 'TERMINADO' };
  };

  const open = (p?: FixedPayment) => {
    setError(null);
    const fallback = data?.categories.find((x) => x.name === 'Servicios')?.id ?? data?.categories[0]?.id ?? null;
    setForm({
      id: p?.id ?? null,
      name: p?.name ?? '',
      amount: p?.amountCents ?? null,
      frequency: p?.frequency ?? 'MENSUAL',
      dueDay: p ? String(p.dueDay) : '',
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

  return (
    <Screen header={<BackHeader title={t('Pagos fijos')} />} edges={['top', 'bottom']}>
      {loadError ? (
        <LoadError text={t('No pudimos cargar tus pagos fijos.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['total', 'button', 'item', 'item']} />
      ) : (
        <>
          <FirstTimeHint hintKey="pagos-fijos" text={t('Los descontamos de tu disponible hasta que venzan. Págalos desde Inicio.')} />
          {data.payments.length === 0 ? (
            <EmptyState
              icon="calendar-sync-outline"
              title={t('Sin pagos fijos')}
              body={t('Alquiler, luz, internet, cuotas.')}
              action={{ label: t('Agregar pago fijo'), onPress: () => open() }}
            />
          ) : (
            <>
              <Card tone="primary">
                <Row style={{ justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <AppText color={c.onPrimarySoft}>{current.every((p) => p.frequency === 'MENSUAL') ? t('Total al mes') : t('Promedio al mes')}</AppText>
                    <AppText variant="headline" money color={c.onPrimarySoft}>
                      {formatMoney(total)}
                    </AppText>
                  </View>
                  <AppText variant="caption" color={c.onPrimarySoft}>
                    {plural(current.length, t('pago'), t('pagos'))}
                  </AppText>
                </Row>
              </Card>
              <Button label={t('Agregar pago fijo')} icon="plus" onPress={() => open()} />
              {data.payments.map((p) => {
                const state = stateOf(p);
                const category = data.categories.find((x) => x.id === p.categoryId);
                const vars = { date: state.date ? formatDate(state.date) : '' };
                const when =
                  state.status === 'VENCIDO' ? t('Venció el {date}', vars) : state.status === 'TERMINADO' ? t('Terminó el {date}', vars) : t('Vence el {date}', vars);
                return (
                  <PressCard key={p.id} onPress={() => open(p)}>
                    <Row gap={space.md}>
                      <IconTile icon={category?.icon ?? 'calendar-sync-outline'} tone={state.status === 'VENCIDO' ? 'bad' : 'primary'} round />
                      <View style={{ flex: 1 }}>
                        <AppText variant="heading" numberOfLines={2}>
                          {p.name}
                        </AppText>
                        <AppText variant="caption" muted>
                          {p.frequency === 'MENSUAL' ? when : `${when}, ${t(FREQUENCY_LABEL[p.frequency]).toLowerCase()}`}
                        </AppText>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: space.xs }}>
                        <AppText variant="heading" money>
                          {formatMoney(p.amountCents)}
                        </AppText>
                        <StateBadge status={state.status} />
                      </View>
                    </Row>
                  </PressCard>
                );
              })}
            </>
          )}
        </>
      )}
      <Sheet visible={form !== null} onClose={() => setForm(null)} title={form?.id ? t('Editar pago fijo') : t('Nuevo pago fijo')}>
        {form && (
          <>
            <TextField label={t('Nombre')} value={form.name} onChangeText={(name) => setForm({ ...form, name })} maxLength={40} />
            <CentsInput key={form.id ?? 'nuevo'} label={t('Monto')} cents={form.amount} onCents={(amount) => setForm({ ...form, amount })} />
            <AppText variant="label">{t('Cada cuánto')}</AppText>
            <Choice
              options={FREQUENCIES.map((value) => ({ value, label: t(FREQUENCY_LABEL[value]) }))}
              value={form.frequency}
              onChange={(frequency) => setForm({ ...form, frequency })}
            />
            {form.frequency === 'MENSUAL' ? (
              <TextField
                label={t('Día de vencimiento')}
                hint={t('Del 1 al 31. Usa 31 para fin de mes.')}
                keyboardType="number-pad"
                value={form.dueDay}
                onChangeText={(dueDay) => setForm({ ...form, dueDay })}
              />
            ) : (
              <DateInput
                label={t('Primer vencimiento')}
                hint={form.frequency === 'SEMANAL' ? t('Se repite cada semana, el mismo día.') : t('Se repite cada año, en la misma fecha.')}
                value={form.anchorDate}
                onDate={(anchorDate) => setForm({ ...form, anchorDate })}
              />
            )}
            <DateInput
              label={t('Termina el (opcional)')}
              hint={t('Vacío si no tiene fin.')}
              value={form.endDate}
              onDate={(endDate) => setForm({ ...form, endDate })}
            />
            <TextField
              label={t('Avisarme días antes')}
              hint={t('0 a 15.')}
              keyboardType="number-pad"
              value={form.remindDaysBefore}
              onChangeText={(remindDaysBefore) => setForm({ ...form, remindDaysBefore })}
            />
            <AppText variant="label">{t('Categoría')}</AppText>
            <Choice
              options={(data?.categories ?? []).map((x) => ({ value: String(x.id), label: categoryLabel(x.name), icon: x.icon }))}
              value={form.categoryId === null ? null : String(form.categoryId)}
              onChange={(v) => setForm({ ...form, categoryId: Number(v) })}
            />
            {form.id === null && form.frequency === 'MENSUAL' && (
              <Checkbox label={t('Ya lo pagué este mes')} checked={form.paidThisMonth} onChange={(paidThisMonth) => setForm({ ...form, paidThisMonth })} />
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
                    dueDay: Number(form.dueDay),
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
              <Button label={t('Eliminar pago fijo')} icon="trash-can-outline" kind="dangerSoft" onPress={() => void remove(form.id!, form.name)} />
            )}
          </>
        )}
      </Sheet>
    </Screen>
  );
};
