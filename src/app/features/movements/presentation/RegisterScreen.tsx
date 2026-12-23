import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Category } from '@/app/features/categories/domain/category';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import type { MovementType, Necessity } from '@/app/features/movements/domain/movement';
import { t } from '@/app/shared/i18n';
import { monthOf } from '@/app/shared/domain/calendar';
import { isDomainError } from '@/app/shared/domain/errors';
import { parseAmountInput } from '@/app/shared/domain/money';
import { newRequestId } from '@/app/shared/domain/request-id';
import { AmountKeypad, applyKey } from '@/app/shared/presentation/components/amount-keypad';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { Choice } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Chip, IconButton, Row, Wrap } from '@/app/shared/presentation/components/primitives';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { centsToInput, formatMoney } from '@/app/shared/presentation/format/format';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useContainer, useToday } from '@/app/main/session/container-context';
import { motion, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { type Details, MovementDetails, necessityOptions } from './movement-details';
import { savedExpenseToast } from './saved-expense-toast';
import { useRepeat } from './use-repeat';

/**
 * Registro rápido: + (toque 1) → monto → categoría (toque 2, si no es la de siempre) → Guardar (toque 3).
 * Todo lo demás tiene valores por defecto. Con ?id= edita y permite eliminar con deshacer.
 */
export const RegisterScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const profile = useProfile();
  const { movements, categoryCatalog, budget } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  // monto: viene de "¿Me alcanza?" para registrar lo que se simuló.
  const { id, monto } = useLocalSearchParams<{ id?: string; monto?: string }>();
  const editingId = id ? Number(id) : null;
  const today = useToday();

  // Una clave por pantalla abierta: si "Guardar" se repite, es el mismo gasto.
  const [requestId] = useState(newRequestId);
  const [ready, setReady] = useState(false);
  const repeat = useRepeat();
  const [canRepeat, setCanRepeat] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [type, setType] = useState<MovementType>('GASTO');
  const [amount, setAmount] = useState(monto && parseAmountInput(monto) !== null ? monto : '');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [necessity, setNecessity] = useState<Necessity>('NECESARIO');
  const [details, setDetails] = useState<Details>({ date: today, paymentMethod: 'EFECTIVO', description: '', notes: '', cardId: null, installments: 1, receipt: null });
  const [showDetails, setShowDetails] = useState(false);
  // Si pasó la medianoche con la pantalla abierta, la fecha por defecto avanza; una elegida a mano se respeta.
  const [openedOn, setOpenedOn] = useState(today);
  if (today !== openedOn) {
    setOpenedOn(today);
    if (editingId === null && details.date === openedOn) setDetails({ ...details, date: today });
  }
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);

  useEffect(() => {
    const load = async () => {
      const cats = await categoryCatalog.listCategories(userId);
      setCategories(cats);
      if (editingId === null) {
        const d = await movements.defaults(userId);
        setCategoryId(d.categoryId && cats.some((x) => x.id === d.categoryId) ? d.categoryId : (cats[0]?.id ?? null));
        setDetails((x) => ({ ...x, paymentMethod: d.paymentMethod, cardId: d.cardId }));
      } else {
        const m = await movements.get(userId, editingId);
        setCanRepeat(m.fixedOccurrenceId === null);
        setType(m.type);
        setAmount(centsToInput(m.amountCents));
        setCategoryId(m.categoryId);
        setNecessity(m.necessity ?? 'NECESARIO');
        setDetails({ date: m.date, paymentMethod: m.paymentMethod, description: m.description, notes: m.notes, cardId: m.cardId, installments: m.installments, receipt: m.receipt });
      }
      setReady(true);
    };
    load().catch((e: unknown) => setError({ message: describeError(e) }));
  }, [categoryCatalog, editingId, movements, userId]);

  const cents = parseAmountInput(amount) ?? 0;
  /** Desde el widget no hay pantalla anterior. */
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  /** Cómo quedó el día. Si no se puede calcular, el aviso sale sin ese dato: el gasto ya está guardado. */
  const afterExpense = async () => {
    if (details.date !== today) return null;
    try {
      const [home, month] = await Promise.all([budget.home(userId, profile), movements.monthTotals(userId, monthOf(today))]);
      return {
        remainingCents: home.remainingCents,
        nearLimit: home.status.reason === 'CERCA_DEL_LIMITE',
        categorySpentCents: month.byCategory.find((x) => x.categoryId === categoryId)?.spentCents ?? 0,
      };
    } catch {
      return null;
    }
  };

  const save = async () => {
    setError(null);
    const draft = {
      ...details,
      type,
      amountCents: cents,
      categoryId: type === 'GASTO' ? categoryId : null,
      necessity: type === 'GASTO' ? necessity : null,
      fixedOccurrenceId: null,
    };
    if (editingId !== null) await movements.update(userId, editingId, draft);
    else {
      const created = await movements.add(userId, draft, requestId);
      const after = type === 'GASTO' ? await afterExpense() : null;
      showToast({
        ...(type === 'INGRESO'
          ? { message: t('Ingreso registrado'), detail: t('+ {amount}. Cuenta desde mañana.', { amount: formatMoney(cents) }), tone: 'primary' as const }
          : savedExpenseToast(cents, categories.find((x) => x.id === categoryId), after)),
        actionLabel: t('Deshacer'),
        onAction: () => movements.remove(userId, created.id).then(invalidate),
      });
    }
    invalidate();
  };

  const fail = (e: unknown) => {
    setError({ field: isDomainError(e) ? e.field : undefined, message: describeError(e) });
    if (isDomainError(e) && (e.field === 'fecha' || e.field === 'cuotas')) setShowDetails(true);
  };

  const remove = async () => {
    if (editingId === null) return;
    try {
      const removed = await movements.remove(userId, editingId);
      invalidate();
      close();
      showToast({
        message: t('Movimiento eliminado'),
        tone: 'neutral',
        actionLabel: t('Deshacer'),
        onAction: () => movements.undoRemove(userId, removed).then(invalidate),
      });
    } catch (e) {
      setError({ message: describeError(e) });
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <Row style={{ paddingHorizontal: space.sm, justifyContent: 'space-between' }}>
        <IconButton icon="close" label={t('Cerrar')} onPress={close} />
        <AppText variant="title" accessibilityRole="header">{editingId ? t('Editar movimiento') : t('Registrar')}</AppText>
        {editingId ? <IconButton icon="trash-can-outline" label={t('Eliminar')} color={c.bad} onPress={remove} /> : <View style={{ width: 48 }} />}
      </Row>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.page, paddingVertical: space.sm, gap: space.md }} keyboardShouldPersistTaps="handled">
        <SegmentedControl
          options={[
            { value: 'GASTO', label: t('Gasto') },
            { value: 'INGRESO', label: t('Ingreso') },
          ]}
          value={type}
          onChange={setType}
        />
        <AppText
          variant="display"
          money
          numberOfLines={1}
          adjustsFontSizeToFit
          accessibilityLabel={t('Monto {amount}', { amount: formatMoney(cents) })}
          color={amount ? c.text : c.textMuted}
          style={{ textAlign: 'center' }}
        >
          S/ {amount || '0.00'}
        </AppText>
        {error?.field === 'monto' && <ErrorText text={error.message} />}
        {ready && type === 'GASTO' && (
          <Animated.View entering={FadeIn.duration(motion.base)} style={{ gap: space.md }}>
            <FirstTimeHint hintKey="registrar" text={t('Usamos tu última categoría. Escribe el monto y guarda.')} />
            <Wrap>
              {categories.map((cat) => (
                <Chip key={cat.id} label={categoryLabel(cat.name)} icon={cat.icon} selected={categoryId === cat.id} onPress={() => setCategoryId(cat.id)} />
              ))}
            </Wrap>
            <AppText variant="label">{t('¿Era necesario?')}</AppText>
            <Choice options={necessityOptions()} value={necessity} onChange={setNecessity} />
          </Animated.View>
        )}
        <Button
          label={showDetails ? t('Menos detalles') : t('Más detalles')}
          kind="ghost"
          icon={showDetails ? 'chevron-up' : 'chevron-down'}
          onPress={() => setShowDetails(!showDetails)}
        />
        {canRepeat && editingId !== null && (
          <Button
            label={t('Repetir hoy')}
            icon="repeat"
            kind="secondary"
            onPress={() => void repeat(editingId, requestId).then((done) => done && close())}
          />
        )}
        {showDetails && (
          <MovementDetails
            value={details}
            onChange={(p) => setDetails((d) => ({ ...d, ...p }))}
            today={today}
            amountCents={cents}
            isExpense={type === 'GASTO'}
            dateError={error?.field === 'fecha' ? error.message : undefined}
          />
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: space.page, paddingVertical: space.sm, gap: space.sm }}>
        {error?.field !== 'monto' && <ErrorText text={error?.message} />}
        <AmountKeypad
          onKey={(k) => {
            setAmount((a) => applyKey(a, k));
            setError(null);
          }}
        />
        <SaveButton
          label={editingId ? t('Guardar cambios') : t('Guardar')}
          icon="check"
          disabled={!ready}
          save={save}
          onSaved={close}
          onError={fail}
        />
      </View>
    </SafeAreaView>
  );
};
