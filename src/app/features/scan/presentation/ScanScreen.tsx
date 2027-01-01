import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Category } from '@/app/features/categories/domain/category';
import { CategoryChips } from '@/app/features/categories/presentation/CategoryChips';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import { SOURCE } from '@/app/features/detections/presentation/labels';
import { DESCRIPTION_MAX, type Movement, type MovementDraft } from '@/app/features/movements/domain/movement';
import { METHOD_LABEL } from '@/app/features/movements/presentation/labels';
import { MethodPicker } from '@/app/features/movements/presentation/method-picker';
import { NecessityRow } from '@/app/features/movements/presentation/movement-details';
import { PlaceField } from '@/app/features/movements/presentation/place-field';
import { SimilarSheet } from '@/app/features/movements/presentation/SimilarSheet';
import { useAddMovement } from '@/app/features/movements/presentation/use-add-movement';
import { useDayNote } from '@/app/features/movements/presentation/use-day-note';
import type { Doubt, Scan } from '@/app/features/scan/application/scan';
import type { AmountKind } from '@/app/features/scan/domain/receipt-parser';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { addDays } from '@/app/shared/domain/calendar';
import { pastDates } from '@/app/shared/domain/date-wheel';
import { newRequestId } from '@/app/shared/domain/request-id';
import { msg, t } from '@/app/shared/i18n';
import { AmountSheet } from '@/app/shared/presentation/components/amount-sheet';
import { CloseHeader } from '@/app/shared/presentation/components/BackHeader';
import { DateSheet } from '@/app/shared/presentation/components/date-wheel';
import { BigAmount } from '@/app/shared/presentation/components/day-ring';
import { ErrorText, Sheet } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Icon, ListGroup, ListRow, Press, Row } from '@/app/shared/presentation/components/primitives';
import { Robot } from '@/app/shared/presentation/components/robot';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, longDate } from '@/app/shared/presentation/format/format';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, layout, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';
import { ReceiptPhoto, SamplePaper, Viewfinder } from './scan-art';

type Step = 'inicio' | 'leyendo' | 'elegir' | 'revisar' | 'falla';
type Editing = 'monto' | 'descripcion' | Doubt | null;

const KIND: Record<AmountKind, string> = { TOTAL: 'Total', SUBTOTAL: 'Subtotal', IGV: msg('IGV'), OTRO: msg('Otro monto') };
/** Lo que se ven los datos cayendo en su fila antes de pasar a revisar. */
const SHOW_MS = 1100;

/** Foto de una boleta o captura de un pago → movimiento listo para revisar. Nada se guarda sin tocar "Guardar". */
export const ScanScreen = () => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduce = useReduceMotion();
  const close = useGoBack();
  const userId = useUserId();
  const today = useToday();
  const { scan: scanner, receipts, categoryCatalog } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const addMovement = useAddMovement();
  const categories = useAsync<Category[]>(() => categoryCatalog.listCategories(userId), [categoryCatalog, userId]).data ?? [];

  const [step, setStep] = useState<Step>('inicio');
  const [photo, setPhoto] = useState<string | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [draft, setDraft] = useState<MovementDraft | null>(null);
  const [doubts, setDoubts] = useState<Doubt[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [similar, setSimilar] = useState<Movement | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Una clave por foto: si "Guardar" se repite, es el mismo movimiento.
  const [requestId, setRequestId] = useState(newRequestId);
  /** Cancelar deja sin efecto la lectura en curso. */
  const attempt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    attempt.current += 1;
    if (timer.current) clearTimeout(timer.current);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  useEffect(() => {
    if (!draft) return;
    let alive = true;
    scanner.similar(userId, draft).then(
      (found) => alive && setSimilar(found),
      () => alive && setSimilar(null),
    );
    return () => {
      alive = false;
    };
  }, [scanner, userId, draft]);

  const restart = () => {
    stop();
    setStep('inicio');
    setPhoto(null);
    setScan(null);
    setDraft(null);
    setError(null);
    setRequestId(newRequestId());
  };

  const take = async (from: 'camara' | 'galeria') => {
    stop();
    const mine = attempt.current;
    const current = () => attempt.current === mine;
    setBusy(true);
    try {
      const result = await scanner.take(userId, from, (name) => {
        if (!current()) return;
        setPhoto(name);
        setScan(null);
        setDraft(null);
        setError(null);
        setRequestId(newRequestId());
        setStep('leyendo');
      });
      if (!current() || !result) return;
      if (!result.scan) {
        setStep('falla');
        return;
      }
      setScan(result.scan);
      setDraft(result.scan.draft);
      setDoubts(result.scan.doubts);
      if (result.scan.data.amountCents === null) setStep('elegir');
      else if (reduce) setStep('revisar');
      else timer.current = setTimeout(() => current() && setStep('revisar'), SHOW_MS);
    } catch (e) {
      if (current()) showToast({ message: describeError(e), tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };

  const patch = (p: Partial<MovementDraft>, sure?: Doubt) => {
    setDraft((d) => d && { ...d, ...p });
    if (sure) setDoubts((x) => x.filter((d) => d !== sure));
    setError(null);
  };
  const setAmount = (amountCents: number) => {
    patch({ amountCents });
    setEditing(null);
    setStep('revisar');
  };

  const reviewing = step === 'revisar' && draft !== null;
  const box = reviewing ? { width: 110, height: 124 } : { width: Math.min(284, width - 2 * space.xxl), height: Math.min(324, height * 0.36) };
  const inner = { width: box.width - 2 * (reviewing ? space.sm : space.lg), height: box.height - 2 * (reviewing ? space.sm : space.lg) };
  const isExpense = draft?.type !== 'INGRESO';

  const save = async () => {
    if (!draft) return;
    await addMovement(isExpense ? draft : { ...draft, categoryId: null, necessity: null }, requestId, categories);
    setAsking(false);
    invalidate();
  };
  const fail = (e: unknown) => {
    setAsking(false);
    setError(describeError(e));
  };

  const camera = (kind: 'primary' | 'ghost', label: string) => <Button label={label} icon={kind === 'primary' ? 'camera-outline' : undefined} kind={kind} loading={busy && kind === 'primary'} disabled={busy && kind !== 'primary'} onPress={() => void take('camara')} />;

  let body: ReactNode;
  let actions: ReactNode;
  if (reviewing) {
    body = <Review draft={draft} doubts={doubts} scan={scan} categories={categories} today={today} onEdit={setEditing} onNecessity={(necessity) => patch({ necessity })} />;
    actions = (
      <>
        <ErrorText text={error} />
        {similar ? <Button label={t('Guardar')} icon="check" onPress={() => setAsking(true)} /> : <SaveButton label={t('Guardar')} icon="check" save={save} onSaved={close} onError={fail} />}
        <Row>
          <Button label={t('Escanear otra')} kind="ghost" onPress={restart} style={{ flex: 1 }} />
          <Button label={isExpense ? t('Es un ingreso') : t('Es un gasto')} kind="ghost" onPress={() => patch({ type: isExpense ? 'INGRESO' : 'GASTO' })} style={{ flex: 1 }} />
        </Row>
      </>
    );
  } else if (step === 'leyendo') {
    body = <Reading draft={draft} scan={scan} categories={categories} today={today} />;
    actions = <Button label={t('Cancelar')} kind="ghost" onPress={restart} />;
  } else if (step === 'elegir') {
    body = (
      <>
        <AppText variant="title" accessibilityRole="header">
          {t('¿Cuál es el total?')}
        </AppText>
        <Row>
          {scan?.data.amounts.map((a) => (
            <Press key={a.cents} accessibilityLabel={`${formatMoney(a.cents)}, ${t(KIND[a.kind])}`} onPress={() => setAmount(a.cents)} style={[s.option, { backgroundColor: c.surfaceAlt }]}>
              <AppText variant="heading" money numberOfLines={1} adjustsFontSizeToFit>
                {formatMoney(a.cents)}
              </AppText>
              <AppText variant="caption" muted numberOfLines={1}>
                {t(KIND[a.kind])}
              </AppText>
            </Press>
          ))}
        </Row>
      </>
    );
    actions = (
      <>
        <Button label={t('Escribir otro monto')} icon="pencil-outline" kind="neutral" onPress={() => setEditing('monto')} />
        {camera('ghost', t('Tomar otra foto'))}
      </>
    );
  } else if (step === 'falla') {
    body = <Heading title={t('No se lee bien')} text={t('Prueba con más luz y la boleta estirada')} />;
    actions = (
      <>
        {camera('primary', t('Tomar otra foto'))}
        <Button label={t('Escribir el monto')} icon="pencil-outline" kind="neutral" disabled={busy} onPress={() => router.replace({ pathname: '/registrar', params: photo ? { recibo: photo } : {} })} />
        <AppText variant="note" muted style={s.foot}>
          {t('La foto queda guardada con tu gasto')}
        </AppText>
      </>
    );
  } else {
    body = <Heading title={t('Tu boleta se anota sola')} text={t('Leemos el monto, el lugar y la fecha')} />;
    actions = (
      <>
        {camera('primary', t('Tomar foto'))}
        <Button label={t('Elegir captura')} icon="image-outline" kind="neutral" disabled={busy} onPress={() => void take('galeria')} />
        <Row style={s.private}>
          <Icon name="cellphone-lock" size={20} color={c.textMuted} />
          <AppText variant="note" muted>
            {t('Se lee en tu teléfono, sin internet')}
          </AppText>
        </Row>
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.scene, paddingTop: insets.top }}>
      <StatusBar style="light" />
      <CloseHeader title={reviewing ? t('Revisa y guarda') : t('Escanear')} color={c.onScene} onClose={close} />
      <View style={[s.art, { paddingBottom: reviewing ? space.lg : space.xxl }]}>
        <Viewfinder key={reviewing ? 'chica' : step === 'falla' ? 'robot' : 'grande'} {...box}>
          {step === 'falla' ? (
            <Robot mood="triste" height={inner.height * 0.9} />
          ) : photo ? (
            <ReceiptPhoto uri={receipts.uri(photo)} {...inner} marks={scan?.data.marks} reading={step === 'leyendo' && !scan} />
          ) : (
            <SamplePaper width={Math.min(232, inner.width)} today={today} />
          )}
        </Viewfinder>
      </View>
      <Animated.View
        layout={reduce ? undefined : LinearTransition.duration(motion.enter).easing(easeOut)}
        style={[s.sheet, { backgroundColor: c.sheet, paddingBottom: insets.bottom + space.lg }]}
      >
        <Animated.View key={step} entering={FadeIn.duration(motion.base)} style={s.column}>
          <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
            {body}
          </ScrollView>
          <View style={s.actions}>{actions}</View>
        </Animated.View>
      </Animated.View>

      <AmountSheet visible={editing === 'monto'} value={draft?.amountCents || null} onClose={() => setEditing(null)} onPick={setAmount} />
      <Sheet visible={editing === 'lugar'} onClose={() => setEditing(null)} title={isExpense ? t('¿Dónde fue?') : t('¿Quién te pagó?')}>
        {isExpense ? (
          <PlaceField label={t('Lugar')} place={draft?.place ?? ''} at={draft?.placeAt ?? null} receipt={draft?.receipt} onChange={(p) => patch(p, 'lugar')} autoFocus />
        ) : (
          <TextField label={t('Nombre')} value={draft?.place ?? ''} onChangeText={(place) => patch({ place }, 'lugar')} maxLength={DESCRIPTION_MAX} autoFocus />
        )}
        <Button label={t('Listo')} onPress={() => setEditing(null)} />
      </Sheet>
      <Sheet visible={editing === 'descripcion'} onClose={() => setEditing(null)} title={t('¿Qué compraste?')}>
        <TextField label={t('Descripción (opcional)')} value={draft?.description ?? ''} onChangeText={(description) => patch({ description })} maxLength={DESCRIPTION_MAX} autoFocus />
        <Button label={t('Listo')} onPress={() => setEditing(null)} />
      </Sheet>
      <Sheet visible={editing === 'categoria'} onClose={() => setEditing(null)} title={t('¿En qué lo gastaste?')}>
        <CategoryChips
          categories={categories}
          value={draft?.categoryId ?? null}
          onChange={(categoryId) => {
            patch({ categoryId }, 'categoria');
            setEditing(null);
          }}
        />
      </Sheet>
      <Sheet visible={editing === 'metodo'} onClose={() => setEditing(null)} title={isExpense ? t('¿Cómo pagaste?') : t('¿Cómo lo recibiste?')}>
        {draft && <MethodPicker hideLabel method={draft.paymentMethod} cardId={draft.cardId ?? null} isExpense={isExpense} onChange={(paymentMethod, cardId) => patch({ paymentMethod, cardId }, 'metodo')} />}
        <Button label={t('Listo')} onPress={() => setEditing(null)} />
      </Sheet>
      <DateSheet
        visible={editing === 'fecha'}
        title={t('¿Qué día fue?')}
        today={today}
        {...pastDates(today)}
        value={draft?.date ?? today}
        onPick={(date) => {
          patch({ date }, 'fecha');
          setEditing(null);
        }}
        onClose={() => setEditing(null)}
      />
      <SimilarSheet
        visible={asking}
        similar={similar}
        category={categories.find((x) => x.id === similar?.categoryId)}
        today={today}
        sameLabel={t('Es el mismo, no guardar')}
        onSame={() => {
          setAsking(false);
          close();
        }}
        other={<SaveButton label={t('Es otro, guardar')} icon="check" save={save} onSaved={close} onError={fail} />}
        onClose={() => setAsking(false)}
      />
    </View>
  );
};

const Heading = ({ title, text }: { title: string; text: string }) => (
  <View style={{ gap: space.xs }}>
    <AppText variant="title" accessibilityRole="header">
      {title}
    </AppText>
    <AppText muted>{text}</AppText>
  </View>
);

const dayText = (date: string, today: string) => (date === today ? t('Hoy') : date === addDays(today, -1) ? t('Ayer') : longDate(date, today, 'short'));
const categoryOf = (categories: readonly Category[], id: number | null) => categories.find((x) => x.id === id);

/** Cada dato cae en su fila cuando se encuentra. */
const Reading = ({ draft, scan, categories, today }: { draft: MovementDraft | null; scan: Scan | null; categories: Category[]; today: string }) => {
  const c = useTheme();
  const none = t('No sale');
  const category = categoryOf(categories, draft?.categoryId ?? null);
  const rows: [string, string][] = [
    [t('Lugar'), draft?.place || none],
    [t('Fecha'), scan?.data.date ? dayText(scan.data.date, today) : none],
    [t('Total'), draft ? formatMoney(draft.amountCents) : ''],
    ...(draft?.type === 'INGRESO' ? [] : [[t('Categoría'), category ? categoryLabel(category.name) : none] as [string, string]]),
  ];
  return (
    <View accessibilityLiveRegion="polite">
      <AppText variant="title" accessibilityRole="header">
        {t('Leyendo tu boleta')}
      </AppText>
      <View style={{ marginTop: space.sm }}>
        {rows.map(([name, value], i) => (
          <Row key={name} style={[s.reading, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
            <AppText muted>{name}</AppText>
            {draft ? (
              <Animated.View entering={FadeInUp.duration(motion.enter).delay(i * 110).easing(easeOut).withInitialValues({ opacity: 0, transform: [{ translateY: -8 }] })} style={{ flexShrink: 1 }}>
                <AppText variant="heading" money numberOfLines={1}>
                  {value}
                </AppText>
              </Animated.View>
            ) : (
              <View style={{ width: 128 - i * 16, height: 14, borderRadius: radius.pill, backgroundColor: c.surfaceAlt }} />
            )}
          </Row>
        ))}
      </View>
    </View>
  );
};

/** Lo leído, listo para guardar. Solo se marca lo que no salió en la foto. */
const Review = ({
  draft,
  doubts,
  scan,
  categories,
  today,
  onEdit,
  onNecessity,
}: {
  draft: MovementDraft;
  doubts: readonly Doubt[];
  scan: Scan | null;
  categories: Category[];
  today: string;
  onEdit: (what: Editing) => void;
  onNecessity: (value: NonNullable<MovementDraft['necessity']>) => void;
}) => {
  const c = useTheme();
  const { width } = useWindowDimensions();
  const note = useDayNote(draft);
  const isExpense = draft.type === 'GASTO';
  const category = categoryOf(categories, draft.categoryId);
  const source = scan?.data.source ?? null;
  const row = (what: Doubt, icon: string, title: string, detail: string, asked: string) => {
    const doubt = doubts.includes(what);
    return (
      <ListRow
        key={what}
        icon={doubt ? 'alert-circle-outline' : icon}
        tone={doubt ? 'warn' : undefined}
        title={title}
        detail={doubt ? asked : detail}
        label={[title, doubt ? asked : detail, t('Toca para cambiarlo')].join(', ')}
        right={<Icon name="pencil-outline" size={20} color={c.textMuted} />}
        arrow={false}
        onPress={() => onEdit(what)}
      />
    );
  };
  return (
    <>
      <Press accessibilityLabel={`${isExpense ? t('Gasto') : t('Ingreso')}, ${formatMoney(draft.amountCents)}. ${t('Toca para cambiar el monto')}`} onPress={() => onEdit('monto')} style={{ alignItems: 'center', gap: space.xs }}>
        <AppText muted>{isExpense ? t('Gasto') : t('Ingreso')}</AppText>
        <BigAmount text={formatMoney(draft.amountCents)} width={width - 2 * space.page} />
        <AppText variant="note" muted={!note.over} color={note.over ? c.bad : undefined} money>
          {note.text || ' '}
        </AppText>
      </Press>
      <ListGroup>
        {row(
          'lugar',
          isExpense ? 'storefront-outline' : 'account-outline',
          draft.place || t('Sin nombre'),
          isExpense ? t('Lugar') : source ? t('Te pagó por {app}', { app: t(SOURCE[source].label) }) : t('Quién te pagó'),
          t('No sale en la foto, puedes escribirlo'),
        )}
        {isExpense && (
          <ListRow
            icon="text-short"
            title={draft.description || t('¿Qué compraste?')}
            detail={draft.description ? t('Descripción') : t('Opcional')}
            label={[draft.description || t('¿Qué compraste?'), t('Opcional'), t('Toca para cambiarlo')].join(', ')}
            right={<Icon name="pencil-outline" size={20} color={c.textMuted} />}
            arrow={false}
            onPress={() => onEdit('descripcion')}
          />
        )}
        {isExpense && row('categoria', category?.icon ?? 'shape-outline', category ? categoryLabel(category.name) : t('Categoría'), scan?.known ? t('La misma de la última vez') : t('Categoría'), t('Es la última que usaste, confírmala'))}
        {isExpense && <NecessityRow value={draft.necessity} onChange={onNecessity} />}
        {row('fecha', 'calendar-blank-outline', dayText(draft.date, today), t('Fecha'), t('No sale en la foto, confírmala'))}
        {row('metodo', 'cash', t(METHOD_LABEL[draft.paymentMethod]), isExpense ? t('Cómo pagaste') : t('Cómo lo recibiste'), t('No sale en la foto, confírmalo'))}
      </ListGroup>
      {source !== null && (
        <AppText variant="note" muted style={{ textAlign: 'center' }}>
          {t('Si ya lo tenías anotado, te avisamos antes de guardar')}
        </AppText>
      )}
    </>
  );
};

const s = StyleSheet.create({
  art: { alignItems: 'center', justifyContent: 'center', paddingTop: space.sm },
  sheet: { flex: 1, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, paddingTop: space.xl },
  column: { flex: 1, width: '100%', maxWidth: layout.formMax, alignSelf: 'center' },
  body: { flexGrow: 1, paddingHorizontal: space.page, paddingBottom: space.md, gap: space.lg },
  actions: { paddingHorizontal: space.page, gap: space.xs + 2 },
  option: { flex: 1, minHeight: 64, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  reading: { minHeight: 48, justifyContent: 'space-between', gap: space.lg },
  foot: { textAlign: 'center', paddingTop: space.xs },
  private: { justifyContent: 'center', paddingTop: space.xs },
});
