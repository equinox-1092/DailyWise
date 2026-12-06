import { useState } from 'react';
import type { GoalView } from '@/app/features/goals/application/goals';
import type { GoalEstimate } from '@/app/features/goals/domain/goal';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { EmptyState, ProgressBar, Sheet, StatusPill } from '@/app/shared/presentation/components/feedback';
import { CentsInput, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, IconButton, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatDate, formatMoney } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';

type Form = { id: number | null; name: string; targetCents: number | null };
type Move = { goal: GoalView; kind: 'APORTAR' | 'RETIRAR'; amountCents: number | null };

const estimateText = (e: GoalEstimate): string => {
  if (e.kind === 'FECHA') return `A tu ritmo de aportes, la logras el ${formatDate(e.date)}.`;
  if (e.kind === 'SIN_RITMO') return 'Aporta para ver cuándo la lograrás.';
  return 'Meta lograda.';
};

const GoalCard = ({ goal, onMove, onEdit, onRemove }: {
  goal: GoalView;
  onMove: (kind: Move['kind']) => void;
  onEdit: () => void;
  onRemove: () => void;
}) => {
  const c = useTheme();
  const done = goal.estimate.kind === 'LOGRADA';
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <AppText variant="heading" style={{ flex: 1 }} numberOfLines={2}>
          {goal.name}
        </AppText>
        <IconButton icon="pencil-outline" label={`Editar ${goal.name}`} onPress={onEdit} />
        <IconButton icon="trash-can-outline" label={`Eliminar ${goal.name}`} color={c.bad} onPress={onRemove} />
      </Row>
      <AppText money>
        {formatMoney(goal.savedCents)} de {formatMoney(goal.targetCents)}
      </AppText>
      <ProgressBar ratio={goal.progress} light="VERDE" />
      {done ? <StatusPill light="VERDE" text="Meta lograda" /> : <AppText variant="caption" muted>{estimateText(goal.estimate)}</AppText>}
      <Row>
        <Button label="Aportar" icon="plus" kind="secondary" onPress={() => onMove('APORTAR')} style={{ flex: 1 }} />
        <Button label="Retirar" icon="minus" kind="ghost" onPress={() => onMove('RETIRAR')} disabled={goal.savedCents <= 0} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
};

export const GoalsScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const profile = useProfile();
  const { goals, savings } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [form, setForm] = useState<Form | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, error: loadError } = useAsync(async () => {
    const [items, spendable] = await Promise.all([goals.list(userId), savings.spendable(userId, profile)]);
    return { items, spendable };
  }, [userId, profile]);

  const closeSheets = () => {
    setForm(null);
    setMove(null);
    setError(null);
  };

  const saveForm = async () => {
    if (!form) return;
    try {
      await goals.save(userId, form.id, { name: form.name, targetCents: form.targetCents ?? -1 });
      closeSheets();
      invalidate();
    } catch (e) {
      setError(describeError(e));
    }
  };

  const saveMove = async () => {
    if (!move) return;
    const amount = move.amountCents ?? -1;
    try {
      if (move.kind === 'APORTAR') await goals.contribute(userId, profile, move.goal.id, amount);
      else await goals.withdraw(userId, move.goal.id, amount);
      const { goal, kind } = move;
      closeSheets();
      invalidate();
      showToast({
        message:
          kind === 'APORTAR'
            ? `Apartaste ${formatMoney(amount)} para ${goal.name}. Tu presupuesto lo descontará desde mañana.`
            : `Retiraste ${formatMoney(amount)} de ${goal.name}.`,
        actionLabel: 'Deshacer',
        onAction: () =>
          void (kind === 'APORTAR' ? goals.withdraw(userId, goal.id, amount) : goals.contribute(userId, profile, goal.id, amount))
            .then(invalidate, (e: unknown) => showToast({ message: describeError(e) })),
      });
    } catch (e) {
      setError(describeError(e));
    }
  };

  const remove = async (goal: GoalView) => {
    try {
      const removed = await goals.remove(userId, goal.id);
      invalidate();
      showToast({
        message: removed.savedCents > 0 ? `Eliminaste ${goal.name}. ${formatMoney(removed.savedCents)} vuelven a tu disponible.` : `Eliminaste ${goal.name}.`,
        actionLabel: 'Deshacer',
        onAction: () => void goals.undoRemove(userId, removed).then(invalidate),
      });
    } catch (e) {
      showToast({ message: describeError(e) });
    }
  };

  const newGoal = () => setForm({ id: null, name: '', targetCents: null });

  return (
    <Screen>
      <AppText variant="title">Metas</AppText>
      {loadError ? (
        <AppText>{describeError(loadError)}</AppText>
      ) : data === undefined ? (
        <AppText muted>Cargando tus metas…</AppText>
      ) : (
        <>
          <FirstTimeHint
            hintKey="metas"
            text="Lo que aportas a una meta se aparta: deja de estar disponible para gastar desde mañana. Puedes retirarlo cuando quieras."
          />
          {data.items.length === 0 ? (
            <EmptyState
              icon="flag-outline"
              title="Crea tu primera meta"
              body="Ponle nombre y monto, por ejemplo: laptop, S/ 2,500. Te mostraremos cuándo llegarás según tus aportes."
              action={{ label: 'Crear meta', onPress: newGoal }}
            />
          ) : (
            <>
              {data.items.map((g) => (
                <GoalCard
                  key={g.id}
                  goal={g}
                  onMove={(kind) => setMove({ goal: g, kind, amountCents: null })}
                  onEdit={() => setForm({ id: g.id, name: g.name, targetCents: g.targetCents })}
                  onRemove={() => void remove(g)}
                />
              ))}
              <Button label="Nueva meta" icon="plus" kind="secondary" onPress={newGoal} />
            </>
          )}
        </>
      )}

      <Sheet visible={form !== null} onClose={closeSheets} title={form?.id ? 'Editar meta' : 'Nueva meta'}>
        {form && (
          <>
            <TextField label="Nombre" value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder="Ej.: Laptop" maxLength={40} />
            <CentsInput label="Monto que quieres juntar" cents={form.targetCents} onCents={(targetCents) => setForm({ ...form, targetCents })} />
            {error && <AppText accessibilityLiveRegion="polite" color={c.bad}>{error}</AppText>}
            <Button label="Guardar meta" icon="check" onPress={saveForm} />
          </>
        )}
      </Sheet>

      <Sheet
        visible={move !== null}
        onClose={closeSheets}
        title={move?.kind === 'RETIRAR' ? `Retirar de ${move.goal.name}` : `Aportar a ${move?.goal.name ?? ''}`}
      >
        {move && data && (
          <>
            <CentsInput
              label="Monto"
              cents={move.amountCents}
              onCents={(amountCents) => setMove({ ...move, amountCents })}
              hint={
                move.kind === 'APORTAR'
                  ? `Puedes apartar hasta ${formatMoney(Math.max(0, data.spendable))}.`
                  : `En esta meta tienes ${formatMoney(move.goal.savedCents)}. Vuelve a tu disponible.`
              }
            />
            {error && <AppText accessibilityLiveRegion="polite" color={c.bad}>{error}</AppText>}
            <Button label={move.kind === 'APORTAR' ? 'Aportar' : 'Retirar'} icon="check" onPress={saveMove} />
          </>
        )}
      </Sheet>
    </Screen>
  );
};
