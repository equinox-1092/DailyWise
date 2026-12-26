import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { GoalView } from '@/app/features/goals/application/goals';
import { type GoalEstimate, type GoalPlan, goalPlan } from '@/app/features/goals/domain/goal';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { FirstTimeHint, TabHeader } from '@/app/main/session/shell-ui';
import { isValidLocalDate, type LocalDate } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { AmountText } from '@/app/shared/presentation/components/amount-text';
import { ProgressRing } from '@/app/shared/presentation/components/charts';
import { GoalReachedCoins } from '@/app/shared/presentation/components/celebration';
import { EmptyState, ErrorText, LoadError, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, DateInput, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, Icon, Press, Row, Screen, SmallButton } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatDate, formatMoney, plural } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

const EMPTY_ART = require('../../../../../assets/images/empty-goals.webp');

type Form = { id: number | null; name: string; targetCents: number | null; savedCents: number; deadline: LocalDate | null };
type Move = { goal: GoalView; kind: 'APORTAR' | 'RETIRAR'; amountCents: number | null };

const estimateText = (e: GoalEstimate): string => {
  if (e.kind === 'FECHA') return t('A este ritmo: {date}', { date: formatDate(e.date) });
  if (e.kind === 'MUY_LEJOS') return t('A este ritmo: más de 100 años');
  if (e.kind === 'SIN_RITMO') return t('Aporta para ver tu fecha');
  return t('Meta lograda');
};

const planText = (plan: GoalPlan, deadline: LocalDate): string =>
  plan.kind === 'VENCIDA'
    ? t('La fecha era el {date}', { date: formatDate(deadline) })
    : t('Aparta {amount} por semana hasta el {date}', { amount: formatMoney(plan.cents), date: formatDate(deadline) });

const GoalCard = ({ goal, onContribute, onOpen }: { goal: GoalView; onContribute: () => void; onOpen: () => void }) => {
  const c = useTheme();
  const done = goal.estimate.kind === 'LOGRADA';
  const percent = Math.floor(goal.progress * 100);
  const amounts = `${formatMoney(goal.savedCents)} / ${formatMoney(goal.targetCents)}`;
  const color = done ? c.good : c.primary;
  return (
    <Card>
      <Row gap={space.md}>
        <Press accessibilityLabel={`${goal.name}, ${percent} %, ${amounts}. ${t('Ver opciones')}`} onPress={onOpen} style={s.info}>
          <ProgressRing ratio={goal.progress} color={color}>
            <Icon name={done ? 'flag-checkered' : 'flag-outline'} size={22} color={color} />
          </ProgressRing>
          <View style={{ flex: 1 }}>
            <AppText variant="heading" numberOfLines={2}>
              {goal.name}{' '}
              <AppText variant="caption" color={color}>
                {percent} %
              </AppText>
            </AppText>
            <AppText variant="caption" money>
              {amounts}
            </AppText>
            {goal.plan && goal.deadline && (
              <AppText variant="caption" money>
                {planText(goal.plan, goal.deadline)}
              </AppText>
            )}
            {/* Con plan ya se sabe cuánto falta: invitar a aportar para ver una fecha sobra. */}
            {!(goal.plan && goal.estimate.kind === 'SIN_RITMO') && (
              <AppText variant="caption" muted>
                {estimateText(goal.estimate)}
              </AppText>
            )}
          </View>
        </Press>
        {!done && <SmallButton label={t('Aportar')} accessibilityLabel={t('Aportar a {name}', { name: goal.name })} onPress={onContribute} />}
      </Row>
    </Card>
  );
};

export const GoalsScreen = () => {
  const userId = useUserId();
  const profile = useProfile();
  const { goals, savings } = useContainer();
  const invalidate = useAppStore((st) => st.invalidate);
  const showToast = useAppStore((st) => st.showToast);
  const today = useToday();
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
    const [items, spendable] = await Promise.all([goals.list(userId), savings.spendable(userId, profile)]);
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
    setMove({ goal, kind, amountCents: null });
  };

  const apply = async ({ goal, kind, amountCents }: Move) => {
    const amount = amountCents ?? -1;
    if (kind === 'APORTAR') await goals.contribute(userId, profile, goal.id, amount);
    else await goals.withdraw(userId, goal.id, amount);
    invalidate();
    const vars = { amount: formatMoney(amount), name: goal.name };
    const saved = goal.savedCents + amount;
    const undo = () =>
      (kind === 'APORTAR' ? goals.withdraw(userId, goal.id, amount) : goals.contribute(userId, profile, goal.id, amount)).then(invalidate);
    if (kind === 'APORTAR' && goal.savedCents < goal.targetCents && saved >= goal.targetCents) {
      setReached({ name: goal.name, savedCents: saved, undo });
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

  const newGoal = () => setForm({ id: null, name: '', targetCents: null, savedCents: 0, deadline: null });
  /** Lo que habría que apartar con lo escrito hasta ahora. */
  const formHint = (f: Form): string => {
    const plan = f.targetCents !== null && f.targetCents > 0 && f.deadline && isValidLocalDate(f.deadline) ? goalPlan({ ...f, targetCents: f.targetCents }, today) : null;
    return plan?.kind === 'POR_SEMANA' ? t('Son {amount} por semana.', { amount: formatMoney(plan.cents) }) : t('Te diremos cuánto apartar por semana.');
  };
  const items = data?.items ?? [];
  const active = items.filter((g) => g.estimate.kind !== 'LOGRADA').length;

  return (
    <Screen header={<TabHeader title={t('Metas')} />} fab>
      {loadError ? (
        <LoadError text={t('No pudimos cargar tus metas.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['progress', 'progress', 'progress']} />
      ) : (
        <>
          <FirstTimeHint hintKey="metas" text={t('Lo que aportas se aparta. Puedes retirarlo cuando quieras.')} />
          {items.length === 0 ? (
            <EmptyState
              icon="flag-outline"
              art={EMPTY_ART}
              title={t('Crea tu primera meta')}
              body={t('Ponle nombre y cuánto quieres juntar.')}
              action={{ label: t('Crear meta'), onPress: newGoal }}
            />
          ) : (
            <>
              <Card>
                <View>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <AppText variant="heading">{t('Total apartado')}</AppText>
                    <AppText variant="caption" muted>
                      {plural(active, t('activa'), t('activas'))}
                    </AppText>
                  </Row>
                  <AmountText variant="display" text={formatMoney(items.reduce((sum, g) => sum + g.savedCents, 0))} />
                </View>
                <Button label={t('Nueva meta')} icon="plus-circle-outline" onPress={newGoal} />
              </Card>
              {items.map((g) => (
                <GoalCard key={g.id} goal={g} onContribute={() => startMove(g, 'APORTAR')} onOpen={() => setOptions(g)} />
              ))}
            </>
          )}
        </>
      )}

      <Sheet visible={options !== null} onClose={close} title={options?.name ?? ''}>
        {options && (
          <>
            {options.estimate.kind !== 'LOGRADA' && <Button label={t('Aportar')} icon="plus" onPress={() => startMove(options, 'APORTAR')} />}
            <Button label={options.savedCents > 0 ? t('Retirar') : t('Nada que retirar')} icon="minus" kind="secondary" disabled={options.savedCents <= 0} onPress={() => startMove(options, 'RETIRAR')} />
            <Button
              label={t('Editar')}
              icon="pencil-outline"
              kind="neutral"
              onPress={() => {
                close();
                setForm({ id: options.id, name: options.name, targetCents: options.targetCents, savedCents: options.savedCents, deadline: options.deadline });
              }}
            />
            <Button label={t('Eliminar meta')} icon="trash-can-outline" kind="dangerSoft" onPress={() => void remove(options)} />
          </>
        )}
      </Sheet>

      <Sheet visible={form !== null} onClose={close} title={form?.id ? t('Editar meta') : t('Nueva meta')}>
        {form && (
          <>
            <TextField label={t('Nombre')} value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder={t('Ej.: Laptop')} maxLength={40} />
            <CentsInput label={t('Monto a juntar')} cents={form.targetCents} onCents={(targetCents) => setForm({ ...form, targetCents })} />
            <DateInput label={t('Fecha límite (opcional)')} value={form.deadline} onDate={(deadline) => setForm({ ...form, deadline })} hint={formHint(form)} />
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
            {move.kind === 'APORTAR' && (
              <AppText variant="caption" muted money>
                {t('Faltan {amount}', { amount: formatMoney(Math.max(0, move.goal.targetCents - move.goal.savedCents)) })}
              </AppText>
            )}
            <CentsInput
              label={t('Monto')}
              cents={move.amountCents}
              onCents={(amountCents) => setMove({ ...move, amountCents })}
              hint={
                move.kind === 'APORTAR'
                  ? t('Puedes apartar hasta {amount}.', { amount: formatMoney(Math.max(0, data.spendable)) })
                  : t('Tienes {amount} aquí.', { amount: formatMoney(move.goal.savedCents) })
              }
            />
            <ErrorText text={error} />
            <SaveButton
              key={move.kind}
              label={move.kind === 'APORTAR' ? t('Aportar') : t('Retirar')}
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
      <Sheet visible={reached !== null && move === null} onClose={() => setReached(null)} title={reached ? t('¡Meta cumplida: {name}!', { name: reached.name }) : ''}>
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
  info: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
});
