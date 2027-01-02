import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Category } from '@/app/features/categories/domain/category';
import { CategoryDiscs } from '@/app/features/categories/presentation/CategoryDiscs';
import type { MovementType, Necessity } from '@/app/features/movements/domain/movement';
import { t } from '@/app/shared/i18n';
import { isDomainError } from '@/app/shared/domain/errors';
import { parseAmountInput } from '@/app/shared/domain/money';
import { newRequestId } from '@/app/shared/domain/request-id';
import { applyKey, KeypadPanel, TypedAmount, useKeypad } from '@/app/shared/presentation/components/amount-keypad';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { CloseHeader } from '@/app/shared/presentation/components/BackHeader';
import { AppText, IconButton, ListGroup, ListRow, Press, RowMark } from '@/app/shared/presentation/components/primitives';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { centsToInput } from '@/app/shared/presentation/format/format';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer, useToday } from '@/app/main/session/container-context';
import { motion, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';
import { type Details, hasExtras, MovementDetails, NecessityRow } from './movement-details';
import { TypeSwitch } from './type-switch';
import { useAddMovement } from './use-add-movement';
import { useDayNote } from './use-day-note';
import { useRepeat } from './use-repeat';

/**
 * Registro rápido: + (toque 1) → monto → categoría (toque 2, si no es la de siempre) → Guardar (toque 3).
 * Todo lo demás tiene valores por defecto. Con ?id= edita y permite eliminar con deshacer.
 */
export const RegisterScreen = () => {
  const close = useGoBack();
  const c = useTheme();
  const userId = useUserId();
  const { movements, categoryCatalog } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  // monto: lo que se simuló en "¿Me alcanza?". recibo: la foto que no se pudo leer al escanear.
  const { id, monto, recibo } = useLocalSearchParams<{ id?: string; monto?: string; recibo?: string }>();
  const { width } = useWindowDimensions();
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
  const [details, setDetails] = useState<Details>({ date: today, paymentMethod: 'EFECTIVO', description: '', place: '', notes: '', cardId: null, installments: 1, receipt: recibo ?? null });
  const [showDetails, setShowDetails] = useState(recibo !== undefined);
  const keypad = useKeypad();
  const openDetails = () => {
    // Con el monto puesto, el teclado les deja el sitio.
    if (amount) keypad.set(false);
    setShowDetails(true);
  };
  // Si pasó la medianoche con la pantalla abierta, la fecha por defecto avanza; una elegida a mano se respeta.
  const [openedOn, setOpenedOn] = useState(today);
  if (today !== openedOn) {
    setOpenedOn(today);
    if (editingId === null && details.date === openedOn) setDetails({ ...details, date: today });
  }
  /** null: aún no lo dijo. Se propone según el monto. */
  const [isSalary, setIsSalary] = useState<boolean | null>(null);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);

  useEffect(() => {
    const load = async () => {
      const cats = await categoryCatalog.listCategories(userId);
      setCategories(cats);
      if (editingId === null) {
        const d = await movements.defaults(userId);
        setCategoryId(d.categoryId && cats.some((x) => x.id === d.categoryId) ? d.categoryId : (cats[0]?.id ?? null));
        setDetails((x) => ({ ...x, paymentMethod: d.paymentMethod, cardId: d.cardId, accountId: d.accountId }));
      } else {
        const m = await movements.get(userId, editingId);
        setCanRepeat(m.fixedOccurrenceId === null);
        setType(m.type);
        setAmount(centsToInput(m.amountCents));
        setCategoryId(m.categoryId);
        setNecessity(m.necessity ?? 'NECESARIO');
        setIsSalary(m.isSalary);
        setShowDetails(hasExtras(m));
        setDetails({ date: m.date, paymentMethod: m.paymentMethod, description: m.description, place: m.place, placeAt: m.placeAt, notes: m.notes, cardId: m.cardId, accountId: m.accountId, installments: m.installments, receipt: m.receipt });
      }
      setReady(true);
    };
    load().catch((e: unknown) => setError({ message: describeError(e) }));
  }, [categoryCatalog, editingId, movements, userId]);

  const cents = parseAmountInput(amount) ?? 0;
  const addMovement = useAddMovement();
  const note = useDayNote({ ...details, type, amountCents: cents, isSalary });
  const askSalary = type === 'INGRESO' && (editingId === null ? note.salary !== undefined : isSalary !== null);
  const salaryChecked = isSalary ?? note.salary?.likely ?? false;

  const save = async () => {
    setError(null);
    const draft = {
      ...details,
      type,
      amountCents: cents,
      categoryId: type === 'GASTO' ? categoryId : null,
      necessity: type === 'GASTO' ? necessity : null,
      fixedOccurrenceId: null,
      isSalary: askSalary ? salaryChecked : null,
    };
    if (editingId !== null) await movements.update(userId, editingId, draft);
    else await addMovement(draft, requestId, categories);
    invalidate();
  };

  const fail = (e: unknown) => {
    setError({ field: isDomainError(e) ? e.field : undefined, message: describeError(e) });
    if (isDomainError(e) && e.field === 'monto') keypad.set(true);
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

  const isExpense = type === 'GASTO';
  const over = editingId === null && note.over;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        <CloseHeader
          title={
            <TypeSwitch
              value={type}
              onChange={(next) => {
                setType(next);
                setError(null);
              }}
            />
          }
          onClose={close}
          right={
            editingId === null ? (
              <Press accessibilityLabel={t('Escanear boleta o captura')} onPress={() => router.replace('/escanear')} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
                <RowMark on icon="line-scan" />
              </Press>
            ) : (
              <IconButton icon="trash-can-outline" label={t('Eliminar')} color={c.bad} onPress={remove} />
            )
          }
        />
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.page, paddingBottom: space.xl, gap: space.md }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', paddingVertical: space.sm, gap: space.xs }}>
            <TypedAmount typed={amount} width={width - 2 * space.page} keypad={keypad} />
            {/* Siempre ocupa su línea: al llegar el dato nada salta. Al editar no se dice: el monto anterior ya está descontado. */}
            <AppText variant="note" money muted={!over} color={over ? c.bad : undefined} style={{ textAlign: 'center' }}>
              {(editingId === null && note.text) || ' '}
            </AppText>
          </View>
          {error?.field === 'monto' && <ErrorText text={error.message} />}
          {ready && isExpense && (
            <Animated.View entering={FadeIn.duration(motion.base)} style={{ gap: space.sm }}>
              <FirstTimeHint hintKey="registrar" text={t('Usamos tu última categoría. Escribe el monto y guarda.')} />
              <CategoryDiscs categories={categories} value={categoryId} onChange={setCategoryId} />
            </Animated.View>
          )}
          {ready && (
            <MovementDetails
              value={details}
              onChange={(p) => setDetails((d) => ({ ...d, ...p }))}
              today={today}
              amountCents={cents}
              isExpense={isExpense}
              dateError={error?.field === 'fecha' ? error.message : undefined}
              lead={askSalary && <ToggleRow marked icon="briefcase-outline" title={t('Es mi sueldo')} value={salaryChecked} onChange={setIsSalary} />}
              necessity={isExpense && <NecessityRow marked value={necessity} onChange={setNecessity} />}
              open={showDetails}
              onOpen={openDetails}
            />
          )}
          {canRepeat && editingId !== null && (
            <ListGroup marked>
              <ListRow filled icon="repeat" title={t('Repetir hoy')} arrow={false} onPress={() => void repeat(editingId, requestId).then((done) => done && close())} />
            </ListGroup>
          )}
        </ScrollView>
        {/* Lo que sigue debajo se disuelve en vez de cortarse. */}
        <View pointerEvents="none" style={{ height: space.xl, marginTop: -space.xl, backgroundImage: `linear-gradient(to top, ${c.bg} 0%, ${c.bg}00 100%)` }} />
        <View style={{ paddingHorizontal: space.page, paddingVertical: space.sm, gap: space.md }}>
          {error?.field !== 'monto' && <ErrorText text={error?.message} />}
          {/* Con los detalles abiertos abajo queda solo Guardar; tocar el monto devuelve el teclado. */}
          {(keypad.open || !showDetails) && (
            <KeypadPanel
              keypad={keypad}
              onKey={(k) => {
                setAmount((a) => applyKey(a, k));
                setError(null);
              }}
            />
          )}
          <SaveButton label={editingId ? t('Guardar cambios') : t('Guardar')} icon="check" disabled={!ready} save={save} onSaved={close} onError={fail} />
        </View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
};
