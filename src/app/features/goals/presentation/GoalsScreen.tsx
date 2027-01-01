import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LayoutAnimationConfig } from 'react-native-reanimated';
import type { GoalView } from '@/app/features/goals/application/goals';
import { goalPlan, mainGoal } from '@/app/features/goals/domain/goal';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { FirstTimeHint, TabHeader } from '@/app/main/session/shell-ui';
import { type LocalDate, type MonthKey, monthOf } from '@/app/shared/domain/calendar';
import { inMonths, nextDates } from '@/app/shared/domain/date-wheel';
import { newRequestId } from '@/app/shared/domain/request-id';
import { msg, t } from '@/app/shared/i18n';
import { CoinStack, GoalReachedCoins } from '@/app/shared/presentation/components/celebration';
import { DayRing } from '@/app/shared/presentation/components/day-ring';
import { ErrorText, LoadError, Notice, ProgressBar, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, TextField } from '@/app/shared/presentation/components/inputs';
import { DateField } from '@/app/shared/presentation/components/date-wheel';
import { AppText, Button, Icon, ListGroup, ListRow, Press, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatDate, formatMoney, longDate, monthInText } from '@/app/shared/presentation/format/format';
import { setPrefs, usePrefs, useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, motion, space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Dos ideas para empezar: ponen el nombre, el resto lo decide la persona. */
const IDEAS = [
  { icon: 'airplane', label: msg('Un viaje'), name: msg('Viaje') },
  { icon: 'laptop', label: msg('Una laptop'), name: msg('Laptop') },
] as const;

const EMPTY_ART = require('../../../../../assets/images/empty-goals.webp');

type Form = { id: number | null; name: string; targetCents: number | null; savedCents: number; deadline: LocalDate | null };
/** `requestId`: repetir el toque no aporta dos veces. */
type Move = { goal: GoalView; kind: 'APORTAR' | 'RETIRAR'; amountCents: number | null; requestId: string };

/** Cuándo llega, en una línea. La fecha exacta y las cuentas están en sus opciones. */
const whenText = (goal: GoalView, current: MonthKey): string => {
  const { plan, deadline, estimate } = goal;
  if (plan && deadline) {
    return plan.kind === 'VENCIDA'
      ? t('La fecha era el {date}', { date: formatDate(deadline) })
      : t('Llegas en {month} con {amount} por semana', { month: monthInText(monthOf(deadline), current), amount: formatMoney(plan.cents) });
  }
  if (estimate.kind === 'FECHA') return t('A este ritmo llegas en {month}', { month: monthInText(monthOf(estimate.date), current) });
  if (estimate.kind === 'MUY_LEJOS') return t('A este ritmo tardas más de 100 años');
  if (estimate.kind === 'SIN_RITMO') return t('Aporta para ver cuándo llegas');
  return t('Meta lograda');
};

const leftOf = (g: GoalView) => Math.max(0, g.targetCents - g.coveredCents);

/** La meta en curso: su aro, cuánto falta y un solo paso. */
const MainGoal = ({ goal, current, onContribute, onOpen }: { goal: GoalView; current: MonthKey; onContribute: () => void; onOpen: () => void }) => {
  const done = goal.estimate.kind === 'LOGRADA';
  const headline = done ? t('Ya juntaste {amount}', { amount: formatMoney(goal.coveredCents) }) : t('Te faltan {amount}', { amount: formatMoney(leftOf(goal)) });
  const when = whenText(goal, current);
  const reduce = useReduceMotion();
  // Sube desde donde está la lista; el aro no se vuelve a montar y pasa solo de un avance al otro.
  const rise = FadeInDown.duration(motion.enter).easing(easeOut).withInitialValues({ opacity: 0, transform: [{ translateY: motion.shift }] });
  return (
    <LayoutAnimationConfig skipEntering>
      <Press accessibilityLiveRegion="polite" accessibilityLabel={`${goal.name}, ${Math.floor(goal.progress * 100)} %. ${headline}. ${when}. ${t('Ver opciones')}`} onPress={onOpen} style={s.main}>
        <DayRing size={260} ratio={goal.progress}>
          <CoinStack height={164} />
        </DayRing>
        <Animated.View key={goal.id} entering={reduce ? FadeIn.duration(motion.fast) : rise} style={s.mainText}>
          <Row gap={space.xs}>
            <AppText variant="title" numberOfLines={2} style={s.center}>
              {goal.name}
            </AppText>
            <Icon name="dots-horizontal" size={20} />
          </Row>
          <AppText variant="hero" money numberOfLines={1} adjustsFontSizeToFit style={s.center}>
            {headline}
          </AppText>
          <AppText muted money style={s.center}>
            {when}
          </AppText>
        </Animated.View>
      </Press>
      {!done && <Button label={t('Aportar')} icon="plus" onPress={onContribute} />}
    </LayoutAnimationConfig>
  );
};

export const GoalsScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const profile = useProfile();
  const { goals, savings } = useContainer();
  const invalidate = useAppStore((st) => st.invalidate);
  const showToast = useAppStore((st) => st.showToast);
  const today = useToday();
  const chosen = usePrefs((p) => p.mainGoal[userId]);
  const choose = (id: number | undefined) => {
    const { [userId]: _old, ...others } = usePrefs.getState().mainGoal;
    setPrefs({ mainGoal: id === undefined ? others : { ...others, [userId]: id } });
  };
  const [form, setForm] = useState<Form | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [options, setOptions] = useState<GoalView | null>(null);
  /** Meta que acaba de llegar a su monto: se celebra al cerrar el formulario de aporte. */
  const [reached, setReached] = useState<{ name: string; savedCents: number; undo: () => Promise<void> } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    data,
    error: loadError,
    reload,
  } = useAsync(async () => {
    const [items, spendable] = await Promise.all([goals.list(userId, profile), savings.spendable(userId, profile)]);
    return { items, spendable };
  }, [userId, profile]);

  const close = () => {
    setForm(null);
    setMove(null);
    setOptions(null);
    setError(null);
  };
  const fail = (e: unknown) => setError(describeError(e));
  const startMove = (goal: GoalView, kind: Move['kind']) => {
    close();
    setMove({ goal, kind, amountCents: null, requestId: newRequestId() });
  };

  const apply = async ({ goal, kind, amountCents, requestId }: Move) => {
    const amount = amountCents ?? -1;
    if (kind === 'APORTAR') await goals.contribute(userId, profile, goal.id, amount, requestId);
    else await goals.withdraw(userId, goal.id, amount, requestId);
    invalidate();
    const vars = { amount: formatMoney(amount), name: goal.name };
    const saved = goal.savedCents + amount;
    const undo = () =>
      (kind === 'APORTAR' ? goals.withdraw(userId, goal.id, amount) : goals.contribute(userId, profile, goal.id, amount)).then(invalidate);
    if (kind === 'APORTAR' && goal.savedCents < goal.targetCents && saved >= goal.targetCents) {
      setReached({ name: goal.name, savedCents: saved, undo });
      choose(undefined); // ya se cumplió: sigue la próxima
      return;
    }
    showToast({
      ...(kind === 'APORTAR'
        ? { message: t('Apartaste {amount} para {name}', vars), detail: t('Cuenta desde mañana') }
        : { message: t('Retiraste {amount} de {name}.', vars) }),
      actionLabel: t('Deshacer'),
      onAction: undo,
    });
  };

  const remove = async (goal: GoalView) => {
    close();
    try {
      const removed = await goals.remove(userId, goal.id);
      invalidate();
      showToast({
        message: t('{name} eliminada', { name: goal.name }),
        detail: removed.savedCents > 0 ? t('{amount} vuelven a tu disponible', { amount: formatMoney(removed.savedCents) }) : undefined,
        tone: 'neutral',
        actionLabel: t('Deshacer'),
        onAction: () => goals.undoRemove(userId, removed).then(invalidate),
      });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };

  const newGoal = (name = '') => setForm({ id: null, name, targetCents: null, savedCents: 0, deadline: null });
  /** Lo que habría que apartar con esa fecha y lo escrito hasta ahora. */
  const weeklyFor = (f: Form, deadline: LocalDate | null): string | undefined => {
    const plan = f.targetCents !== null && f.targetCents > 0 && deadline ? goalPlan({ ...f, targetCents: f.targetCents, deadline }, today) : null;
    return plan?.kind === 'POR_SEMANA' ? t('Son {amount} por semana', { amount: formatMoney(plan.cents) }) : undefined;
  };
  const items = data?.items ?? [];
  /** Lo aportado que ya no está en el saldo. */
  const spent = items.reduce((sum, g) => sum + g.savedCents - g.coveredCents, 0);
  const main = mainGoal(items, chosen);
  const current = monthOf(today);

  return (
    <Screen header={<TabHeader title={t('Metas')} />} fab="bar" top={main?.id} add={items.length > 0 ? { label: t('Crear meta'), onPress: () => newGoal() } : undefined}>
      {loadError ? (
        <LoadError text={t('No pudimos cargar tus metas.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['ring', 'figure', 'button', 'item']} />
      ) : !main ? (
        <View style={s.empty}>
          <Image source={EMPTY_ART} style={s.art} accessibilityElementsHidden importantForAccessibility="no" />
          <View style={{ gap: space.sm }}>
            <AppText variant="headline" accessibilityRole="header" style={s.center}>
              {t('¿Para qué quieres juntar?')}
            </AppText>
            <AppText muted style={s.center}>
              {t('Te decimos cuánto apartar y cuándo llegas')}
            </AppText>
          </View>
          <Row style={{ alignSelf: 'stretch' }}>
            {IDEAS.map((idea) => (
              <Button key={idea.icon} label={t(idea.label)} icon={idea.icon} kind="secondary" onPress={() => newGoal(t(idea.name))} style={{ flex: 1 }} />
            ))}
          </Row>
          <Button label={t('Crear meta')} icon="plus" onPress={() => newGoal()} style={{ alignSelf: 'stretch' }} />
        </View>
      ) : (
        <>
          <MainGoal goal={main} current={current} onContribute={() => startMove(main, 'APORTAR')} onOpen={() => setOptions(main)} />
          {spent > 0 && <Notice tone="warn" icon="alert-outline" text={t('Ya gastaste {amount} de tus metas. Corrígelo en Inicio, en Tu ahorro', { amount: formatMoney(spent) })} />}
          <FirstTimeHint hintKey="metas" text={t('Lo que aportas se aparta. Puedes retirarlo cuando quieras.')} />
          {items.length > 1 && (
            <LayoutAnimationConfig skipEntering>
              <ListGroup>
                {items
                  .filter((g) => g !== main)
                  .map((g) => {
                    const done = g.estimate.kind === 'LOGRADA';
                    return (
                      <Animated.View key={g.id} entering={FadeIn.duration(motion.enter)}>
                        <ListRow
                          icon={done ? 'flag-checkered' : 'flag-outline'}
                          tone={done ? 'good' : undefined}
                          title={g.name}
                          detail={done ? t('Meta lograda') : t('Faltan {amount}', { amount: formatMoney(leftOf(g)) })}
                          right={
                            <View style={s.mini}>
                              <ProgressBar ratio={g.progress} color={done ? c.good : undefined} />
                            </View>
                          }
                          arrow={false}
                          label={`${g.name}, ${done ? t('Meta lograda') : t('Faltan {amount}', { amount: formatMoney(leftOf(g)) })}. ${t('Ver como principal')}`}
                          onPress={() => {
                            choose(g.id);
                            void Haptics.selectionAsync().catch(() => undefined);
                          }}
                        />
                      </Animated.View>
                    );
                  })}
              </ListGroup>
            </LayoutAnimationConfig>
          )}
          <AppText variant="note" muted money style={s.center}>
            {items.length === 1
              ? t('Llevas {amount} apartados', { amount: formatMoney(main.coveredCents) })
              : t('Llevas {amount} apartados en {n} metas', { amount: formatMoney(items.reduce((sum, g) => sum + g.coveredCents, 0)), n: items.length })}
          </AppText>
        </>
      )}

      <Sheet visible={options !== null} onClose={close} title={options?.name ?? ''}>
        {options && (
          <>
            <View style={{ gap: 2 }}>
              <AppText muted money>
                {t('{saved} de {target}', { saved: formatMoney(options.coveredCents), target: formatMoney(options.targetCents) })}
                {`, ${Math.floor(options.progress * 100)} %`}
              </AppText>
              {options.deadline && options.estimate.kind !== 'LOGRADA' && (
                <AppText variant="note" muted>
                  {t('La quieres para el {date}', { date: longDate(options.deadline, today, 'field') })}
                </AppText>
              )}
              {options.estimate.kind === 'FECHA' && (
                <AppText variant="note" muted>
                  {t('A este ritmo, el {date}', { date: longDate(options.estimate.date, today, 'field') })}
                </AppText>
              )}
            </View>
            {options.estimate.kind !== 'LOGRADA' && <Button label={t('Aportar')} icon="plus" onPress={() => startMove(options, 'APORTAR')} />}
            <Button label={options.savedCents > 0 ? t('Retirar') : t('Nada que retirar')} icon="minus" kind="neutral" disabled={options.savedCents <= 0} onPress={() => startMove(options, 'RETIRAR')} />
            <Button
              label={t('Editar')}
              icon="pencil-outline"
              kind="neutral"
              onPress={() => {
                close();
                setForm({ id: options.id, name: options.name, targetCents: options.targetCents, savedCents: options.savedCents, deadline: options.deadline });
              }}
            />
            <Button label={t('Eliminar meta')} kind="dangerGhost" onPress={() => void remove(options)} />
          </>
        )}
      </Sheet>

      <Sheet visible={form !== null} onClose={close} title={form?.id ? t('Editar meta') : t('Nueva meta')}>
        {form && (
          <>
            <TextField label={t('Nombre')} value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder={t('Ej.: Laptop')} maxLength={40} />
            <CentsInput label={t('¿Cuánto cuesta?')} cents={form.targetCents} onCents={(targetCents) => setForm({ ...form, targetCents })} />
            <DateField
              label={t('¿Para cuándo? (opcional)')}
              title={t('¿Para cuándo?')}
              today={today}
              {...nextDates(today)}
              value={form.deadline}
              optional
              shortcuts={[
                { label: t('En 3 meses'), date: inMonths(today, 3) },
                { label: t('En 6 meses'), date: inMonths(today, 6) },
                { label: t('En 1 año'), date: inMonths(today, 12) },
              ]}
              noteFor={(d) => weeklyFor(form, d)}
              onDate={(deadline) => setForm({ ...form, deadline })}
              hint={weeklyFor(form, form.deadline) ?? t('Te diremos cuánto apartar por semana')}
            />
            <ErrorText text={error} />
            <SaveButton
              label={t('Guardar meta')}
              icon="check"
              save={async () => {
                setError(null);
                await goals.save(userId, form.id, { name: form.name, targetCents: form.targetCents ?? -1, deadline: form.deadline });
                invalidate();
              }}
              onSaved={close}
              onError={fail}
            />
          </>
        )}
      </Sheet>

      <Sheet
        visible={move !== null}
        onClose={close}
        title={move ? (move.kind === 'RETIRAR' ? t('Retirar de {name}', { name: move.goal.name }) : t('Aportar a {name}', { name: move.goal.name })) : ''}
      >
        {move && data && (
          <>
            {move.goal.estimate.kind !== 'LOGRADA' && move.goal.savedCents > 0 && (
              <SegmentedControl
                options={[
                  { value: 'APORTAR', label: t('Aportar') },
                  { value: 'RETIRAR', label: t('Retirar') },
                ]}
                value={move.kind}
                onChange={(kind) => {
                  setError(null);
                  setMove({ ...move, kind });
                }}
              />
            )}
            <CentsInput
              label={t('Monto')}
              cents={move.amountCents}
              onCents={(amountCents) => setMove({ ...move, amountCents })}
              hint={
                move.kind === 'APORTAR'
                  ? t('Faltan {left}. Puedes apartar hasta {amount}', { left: formatMoney(leftOf(move.goal)), amount: formatMoney(Math.max(0, data.spendable)) })
                  : t('Tienes {amount} aquí', { amount: formatMoney(move.goal.savedCents) })
              }
            />
            <ErrorText text={error} />
            <SaveButton
              key={move.kind}
              label={
                (move.amountCents ?? 0) > 0
                  ? move.kind === 'APORTAR'
                    ? t('Apartar {amount}', { amount: formatMoney(move.amountCents ?? 0) })
                    : t('Retirar {amount}', { amount: formatMoney(move.amountCents ?? 0) })
                  : move.kind === 'APORTAR'
                    ? t('Apartar')
                    : t('Retirar')
              }
              savedLabel={move.kind === 'APORTAR' ? t('Apartado') : t('Retirado')}
              icon="check"
              save={async () => {
                setError(null);
                await apply(move);
              }}
              onSaved={close}
              onError={fail}
            />
          </>
        )}
      </Sheet>

      {/* Espera a que se cierre el formulario: no se superponen dos hojas. */}
      <Sheet visible={reached !== null && move === null} onClose={() => setReached(null)} title={reached ? t('Meta cumplida: {name}', { name: reached.name }) : ''}>
        {reached && (
          <>
            <View style={s.reached}>
              <GoalReachedCoins height={200} />
              <AppText variant="heading" money style={{ textAlign: 'center' }}>
                {t('Ahorraste {amount}', { amount: formatMoney(reached.savedCents) })}
              </AppText>
              <AppText variant="caption" muted>
                {t('Desliza las monedas para girarlas')}
              </AppText>
            </View>
            <Button label={t('Listo')} icon="check" onPress={() => setReached(null)} />
            <Button
              label={t('Deshacer')}
              kind="neutral"
              onPress={() => {
                setReached(null);
                reached.undo().catch((e: unknown) => showToast({ message: describeError(e), tone: 'bad' }));
              }}
            />
          </>
        )}
      </Sheet>
    </Screen>
  );
};

const s = StyleSheet.create({
  reached: { alignItems: 'center', gap: space.md },
  main: { alignItems: 'center', gap: space.lg },
  mainText: { alignItems: 'center', gap: space.xs, alignSelf: 'stretch' },
  center: { textAlign: 'center', flexShrink: 1 },
  mini: { width: 72 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  art: { width: 200, height: 200, resizeMode: 'contain' },
});
