import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Category } from '@/app/features/categories/domain/category';
import type { MovementType, Necessity } from '@/app/features/movements/domain/movement';
import { isDomainError } from '@/app/shared/domain/errors';
import { parseAmountInput } from '@/app/shared/domain/money';
import { AmountKeypad, applyKey } from '@/app/shared/presentation/components/amount-keypad';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { Choice } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Chip, IconButton, Row, Wrap } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { centsToInput, formatMoney } from '@/app/shared/presentation/format/format';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { type Details, MovementDetails, NECESSITY_OPTIONS } from './movement-details';

/**
 * Registro rápido: + (toque 1) → monto → categoría (toque 2, si no es la de siempre) → Guardar (toque 3).
 * Todo lo demás tiene valores por defecto. Con ?id= edita y permite eliminar con deshacer.
 */
export const RegisterScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const { movements, categoryCatalog, budget } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  // monto: viene de "¿Me alcanza?" para registrar lo que se simuló.
  const { id, monto } = useLocalSearchParams<{ id?: string; monto?: string }>();
  const editingId = id ? Number(id) : null;
  const today = budget.today();

  const [ready, setReady] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [type, setType] = useState<MovementType>('GASTO');
  const [amount, setAmount] = useState(monto && parseAmountInput(monto) !== null ? monto : '');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [necessity, setNecessity] = useState<Necessity>('NECESARIO');
  const [details, setDetails] = useState<Details>({ date: today, paymentMethod: 'EFECTIVO', description: '', notes: '' });
  const [showDetails, setShowDetails] = useState(false);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      const cats = await categoryCatalog.listCategories(userId);
      setCategories(cats);
      if (editingId === null) {
        const d = await movements.defaults(userId);
        setCategoryId(d.categoryId && cats.some((x) => x.id === d.categoryId) ? d.categoryId : (cats[0]?.id ?? null));
        setDetails((x) => ({ ...x, paymentMethod: d.paymentMethod }));
      } else {
        const m = await movements.get(userId, editingId);
        setType(m.type);
        setAmount(centsToInput(m.amountCents));
        setCategoryId(m.categoryId);
        setNecessity(m.necessity ?? 'NECESARIO');
        setDetails({ date: m.date, paymentMethod: m.paymentMethod, description: m.description, notes: m.notes });
      }
      setReady(true);
    };
    load().catch((e: unknown) => setError({ message: describeError(e) }));
  }, [categoryCatalog, editingId, movements, userId]);

  const cents = parseAmountInput(amount) ?? 0;

  const save = async () => {
    setSaving(true);
    setError(null);
    const draft = {
      type,
      amountCents: cents,
      date: details.date,
      categoryId: type === 'GASTO' ? categoryId : null,
      description: details.description,
      paymentMethod: details.paymentMethod,
      necessity: type === 'GASTO' ? necessity : null,
      notes: details.notes,
      fixedOccurrenceId: null,
    };
    try {
      if (editingId !== null) await movements.update(userId, editingId, draft);
      else {
        const created = await movements.add(userId, draft);
        const undo = () => void movements.remove(userId, created.id).then(invalidate);
        showToast({
          message:
            type === 'INGRESO'
              ? `Ingreso de ${formatMoney(cents)} registrado. Se reflejará en tu presupuesto desde mañana.`
              : `Gasto de ${formatMoney(cents)} registrado.`,
          actionLabel: 'Deshacer',
          onAction: undo,
        });
      }
      invalidate();
      router.back();
    } catch (e) {
      setError({ field: isDomainError(e) ? e.field : undefined, message: describeError(e) });
      if (isDomainError(e) && e.field === 'fecha') setShowDetails(true);
      setSaving(false);
    }
  };

  const remove = async () => {
    if (editingId === null) return;
    try {
      const removed = await movements.remove(userId, editingId);
      invalidate();
      router.back();
      showToast({
        message: 'Movimiento eliminado.',
        actionLabel: 'Deshacer',
        onAction: () =>
          void movements.undoRemove(userId, removed).then(invalidate),
      });
    } catch (e) {
      setError({ message: describeError(e) });
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <Row style={{ paddingHorizontal: space.sm, justifyContent: 'space-between' }}>
        <IconButton icon="close" label="Cerrar" onPress={() => router.back()} />
        <AppText variant="heading">{editingId ? 'Editar movimiento' : 'Registrar'}</AppText>
        {editingId ? <IconButton icon="trash-can-outline" label="Eliminar" color={c.bad} onPress={remove} /> : <View style={{ width: 48 }} />}
      </Row>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }} keyboardShouldPersistTaps="handled">
        <Choice
          options={[{ value: 'GASTO', label: 'Gasto', icon: 'arrow-up-circle-outline' }, { value: 'INGRESO', label: 'Ingreso', icon: 'arrow-down-circle-outline' }] as const}
          value={type}
          onChange={setType}
        />
        <AppText variant="display" money accessibilityLabel={`Monto ${formatMoney(cents)}`} color={amount ? c.text : c.textMuted}>
          S/ {amount || '0'}
        </AppText>
        {ready && type === 'GASTO' && (
          <>
            <FirstTimeHint hintKey="registrar" text="Elegimos la categoría y el método que usaste la última vez. Si están bien, solo escribe el monto y toca Guardar." />
            <Wrap>
              {categories.map((cat) => (
                <Chip key={cat.id} label={cat.name} icon={cat.icon} selected={categoryId === cat.id} onPress={() => setCategoryId(cat.id)} />
              ))}
            </Wrap>
            <Choice options={NECESSITY_OPTIONS} value={necessity} onChange={setNecessity} />
          </>
        )}
        <Button
          label={showDetails ? 'Ocultar detalles' : 'Fecha, método, descripción y notas'}
          kind="ghost"
          icon={showDetails ? 'chevron-up' : 'chevron-down'}
          onPress={() => setShowDetails(!showDetails)}
        />
        {showDetails && (
          <MovementDetails
            value={details}
            onChange={(p) => setDetails((d) => ({ ...d, ...p }))}
            today={today}
            dateError={error?.field === 'fecha' ? error.message : undefined}
          />
        )}
      </ScrollView>
      <View style={{ padding: space.lg, paddingTop: space.sm, gap: space.sm }}>
        {error && (
          <AppText color={c.bad} accessibilityLiveRegion="polite">
            {error.message}
          </AppText>
        )}
        <AmountKeypad onKey={(k) => setAmount((a) => applyKey(a, k))} />
        <Button label={editingId ? 'Guardar cambios' : 'Guardar'} icon="check" onPress={save} loading={saving} disabled={!ready || cents <= 0} />
      </View>
    </SafeAreaView>
  );
};
