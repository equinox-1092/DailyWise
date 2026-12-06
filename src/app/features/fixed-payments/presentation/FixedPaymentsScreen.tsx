import { useState } from 'react';
import type { FixedPayment } from '@/app/features/fixed-payments/domain/fixed-payment';
import { CentsInput, Choice, TextField } from '@/app/shared/presentation/components/inputs';
import { EmptyState, Sheet } from '@/app/shared/presentation/components/feedback';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { AppText, Button, Card, Chip, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatDate, formatMoney } from '@/app/shared/presentation/format/format';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';

interface Form {
  id: number | null;
  name: string;
  amount: number | null;
  dueDay: string;
  categoryId: number | null;
  remindDaysBefore: string;
  paidThisMonth: boolean;
}

const emptyForm = (categoryId: number | null): Form => ({
  id: null, name: '', amount: null, dueDay: '', categoryId, remindDaysBefore: '1', paidThisMonth: false,
});

/** Pagos fijos con vencimiento y recordatorio local. */
export const FixedPaymentsScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const { categoryCatalog, fixedPayments, notifier } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data } = useAsync(async () => {
    const [payments, occurrences, categories] = await Promise.all([
      fixedPayments.listFixedPayments(userId),
      fixedPayments.upcomingOccurrences(userId),
      categoryCatalog.listCategories(userId),
    ]);
    return { payments: payments.filter((p) => p.active), occurrences, categories };
  }, [userId]);

  const nextFor = (p: FixedPayment) => data?.occurrences.find((o) => o.fixedPaymentId === p.id && !o.paidDate);

  const open = (p?: FixedPayment) => {
    setError(null);
    const fallback = data?.categories.find((x) => x.name === 'Servicios')?.id ?? data?.categories[0]?.id ?? null;
    setForm(
      p
        ? { id: p.id, name: p.name, amount: p.amountCents, dueDay: String(p.dueDay), categoryId: p.categoryId, remindDaysBefore: String(p.remindDaysBefore), paidThisMonth: false }
        : emptyForm(fallback),
    );
  };

  const save = async () => {
    if (!form || form.categoryId === null) return;
    try {
      await fixedPayments.saveFixedPayment(
        userId,
        form.id,
        {
          name: form.name,
          amountCents: form.amount ?? -1,
          categoryId: form.categoryId,
          dueDay: Number(form.dueDay),
          remindDaysBefore: Number(form.remindDaysBefore),
        },
        form.paidThisMonth,
      );
      setForm(null);
      // El permiso se pide al crear el primer pago fijo, no al abrir la app. invalidate() reprograma los avisos.
      await notifier.ensurePermission().catch(() => false);
      invalidate();
    } catch (e) {
      setError(describeError(e));
    }
  };

  const remove = async (p: FixedPayment) => {
    await fixedPayments.deactivateFixedPayment(userId, p.id);
    invalidate();
    showToast({ message: `${p.name} eliminado. Sus pagos pasados se conservan.` });
  };

  return (
    <Screen>
      <BackHeader title="Pagos fijos" />
      <FirstTimeHint hintKey="pagos-fijos" text="Reservamos el dinero de cada pago hasta su vencimiento. Al pagarlo desde Inicio, no cuenta contra tu gasto del día." />
      {data && data.payments.length === 0 && (
        <EmptyState icon="calendar-sync-outline" title="Sin pagos fijos" body="Agrega alquiler, luz, internet o cuotas para que tu presupuesto los reserve." />
      )}
      {data?.payments.map((p) => {
        const next = nextFor(p);
        return (
          <Card key={p.id}>
            <Row style={{ justifyContent: 'space-between' }}>
              <AppText variant="heading" style={{ flex: 1 }}>{p.name}</AppText>
              <AppText variant="heading" money>{formatMoney(p.amountCents)}</AppText>
            </Row>
            <AppText muted>
              Vence el día {p.dueDay === 31 ? 'fin de mes' : p.dueDay} de cada mes
              {next ? ` · próximo: ${formatDate(next.dueDate)}` : ''}
            </AppText>
            <Row>
              <Button label="Editar" kind="secondary" onPress={() => open(p)} style={{ flex: 1 }} />
              <Button label="Eliminar" kind="ghost" onPress={() => remove(p)} style={{ flex: 1 }} />
            </Row>
          </Card>
        );
      })}
      <Button label="Agregar pago fijo" icon="plus" onPress={() => open()} />
      <Sheet visible={form !== null} onClose={() => setForm(null)} title={form?.id ? 'Editar pago fijo' : 'Nuevo pago fijo'}>
        {form && (
          <>
            <TextField label="Nombre" value={form.name} onChangeText={(name) => setForm({ ...form, name })} maxLength={40} />
            <CentsInput key={form.id ?? 'nuevo'} label="Monto" cents={form.amount} onCents={(amount) => setForm({ ...form, amount })} />
            <TextField label="Vence el día (1 a 31; 31 = fin de mes)" keyboardType="number-pad" value={form.dueDay} onChangeText={(dueDay) => setForm({ ...form, dueDay })} />
            <TextField label="Avisarme cuántos días antes (0 a 15)" keyboardType="number-pad" value={form.remindDaysBefore} onChangeText={(remindDaysBefore) => setForm({ ...form, remindDaysBefore })} />
            <Choice
              options={(data?.categories ?? []).map((x) => ({ value: String(x.id), label: x.name, icon: x.icon }))}
              value={form.categoryId === null ? null : String(form.categoryId)}
              onChange={(v) => setForm({ ...form, categoryId: Number(v) })}
            />
            {form.id === null && (
              <Chip
                label="Ya lo pagué este mes"
                icon={form.paidThisMonth ? 'checkbox-marked' : 'checkbox-blank-outline'}
                selected={form.paidThisMonth}
                onPress={() => setForm({ ...form, paidThisMonth: !form.paidThisMonth })}
              />
            )}
            {error && <AppText color={c.bad}>{error}</AppText>}
            <Button label="Guardar" onPress={save} />
          </>
        )}
      </Sheet>
    </Screen>
  );
};
