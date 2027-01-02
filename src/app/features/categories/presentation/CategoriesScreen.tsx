import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Category } from '@/app/features/categories/domain/category';
import { type BudgetSummary, budgetSummary, limitRows, maxLimit } from '@/app/features/categories/domain/limits';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { AmountLine } from '@/app/shared/presentation/components/amount-line';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ErrorText, LoadError, ProgressBar, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, Chip, Icon, ListGroup, ListRow, Row, Screen, SmallButton, Wrap } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { CategoryChips } from './CategoryChips';
import { categoryLabel } from './category-label';

/** Icono y su nombre para el lector de pantalla. */
const ICONS: Record<string, string> = {
  'food-apple-outline': msg('Manzana'),
  'lightning-bolt-outline': msg('Rayo'),
  bus: msg('Bus'),
  'gamepad-variant-outline': msg('Juegos'),
  'heart-pulse': msg('Salud'),
  'school-outline': msg('Estudio'),
  'tshirt-crew-outline': msg('Ropa'),
  'dots-horizontal-circle-outline': msg('Otros'),
  'home-outline': msg('Casa'),
  paw: msg('Mascota'),
  'gift-outline': msg('Regalo'),
  cellphone: msg('Celular'),
  'car-outline': msg('Auto'),
  'baby-face-outline': msg('Bebé'),
  'cart-outline': msg('Compras'),
  'coffee-outline': msg('Café'),
};

type Editing = { id: number | null; name: string; original: string; icon: string; budget: number | null };

/** Lo que queda del presupuesto de una categoría, con su barra. */
const BudgetRow = ({ category: cat, spent, onPress }: { category: Category; spent: number; onPress: () => void }) => {
  const c = useTheme();
  const limit = cat.monthlyBudgetCents;
  const over = limit > 0 && spent > limit;
  const near = limit > 0 && spent * 5 >= limit * 4;
  const name = categoryLabel(cat.name);
  const left = limit <= 0 ? t('{spent}, sin límite', { spent: formatMoney(spent) }) : over ? t('Te pasaste {amount}', { amount: formatMoney(spent - limit) }) : t('Quedan {amount}', { amount: formatMoney(limit - spent) });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, left, limit > 0 && t('de {amount}', { amount: formatMoney(limit) }), t('Editar')].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [s.budget, pressed && { backgroundColor: c.surfaceAlt }]}
    >
      <Icon name={cat.icon} size={24} color={c.textMuted} />
      <View style={{ flex: 1, gap: space.xs + 2 }}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 0 }}>
          <AppText variant="row">{name}</AppText>
          <Row gap={space.xs}>
            {near && <Icon name="alert-outline" size={16} color={over ? c.bad : c.warn} />}
            <AppText variant="note" money muted={!near} color={over ? c.bad : near ? c.warn : undefined}>
              {left}
            </AppText>
          </Row>
        </Row>
        {limit > 0 && <ProgressBar ratio={spent / limit} light={over ? 'ROJO' : near ? 'AMARILLO' : 'VERDE'} height={6} />}
      </View>
    </Pressable>
  );
};

/** Menos de S/ 1 no vale la pena repartirlo. */
const MIN_SPREAD_CENTS = 100;

/** El dinero disponible y de dónde sale. Lo calcula el contexto budget. */
type Money = {
  availableCents: number;
  maxCents: number;
  salaryDue: boolean;
  parts: { balanceCents: number; savedCents: number; pendingSavingsCents: number; pendingPaymentsCents: number; cushionCents: number };
};

/**
 * Las dos cuentas del presupuesto, a la vista: el dinero que hay ahora y el presupuesto del mes, que incluye lo ya gastado.
 * Lo que queda de cada una se compara en la última línea.
 */
const BudgetCard = ({ money: { availableCents, maxCents, salaryDue, parts }, budget, onFit }: { money: Money; budget: BudgetSummary; onFit: (targetCents: number) => void }) => {
  const c = useTheme();
  const { assignedCents, spentCents, outsideCents, remainingCents, unassignedCents } = budget;
  const over = remainingCents > maxCents;
  const canFit = over ? maxCents >= MIN_SPREAD_CENTS : unassignedCents >= MIN_SPREAD_CENTS;
  const title = over
    ? t('Asignaste {amount} que no tienes', { amount: formatMoney(remainingCents - maxCents) })
    : canFit
      ? t('Te falta asignar {amount}', { amount: formatMoney(unassignedCents) })
      : maxCents > 0
        ? t('Tus límites caben en tu dinero')
        : t('No te queda dinero libre');
  const savings = parts.savedCents + parts.pendingSavingsCents;
  return (
    <Card tone={over ? 'warn' : 'surface'}>
      <Row gap={space.md}>
        <Icon name={over ? 'alert-outline' : 'wallet-outline'} size={24} color={over ? c.warn : c.primary} />
        <AppText variant="row" money style={{ flex: 1 }}>
          {title}
        </AppText>
      </Row>
      <View>
        <AmountLine tight label={t('Saldo actual')} value={formatMoney(parts.balanceCents)} />
        <AmountLine tight label={t('Ahorro reservado')} value={formatMoney(-savings)} />
        <AmountLine tight label={t('Pagos reservados')} value={formatMoney(-parts.pendingPaymentsCents)} />
        {parts.cushionCents > 0 && <AmountLine tight label={t('Para imprevistos')} value={formatMoney(-parts.cushionCents)} />}
        <AmountLine tight strong label={availableCents < 0 ? t('Te falta') : t('Disponible para gastar')} value={formatMoney(Math.abs(availableCents))} />
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <View>
        <AmountLine tight label={t('Presupuesto mensual')} value={formatMoney(assignedCents)} />
        <AmountLine tight label={t('Total gastado')} value={formatMoney(-spentCents)} />
        {/* Ya bajó el saldo: aquí se devuelve para que no baje además lo que queda en las otras categorías. */}
        {outsideCents > 0 && <AmountLine tight label={t('Gastado fuera de tus límites')} value={formatMoney(outsideCents)} />}
        <AmountLine tight strong label={t('Presupuesto restante')} value={formatMoney(remainingCents)} />
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <AmountLine tight strong color={over ? c.warn : undefined} label={over ? t('Asignado de más') : t('Dinero sin asignar')} value={formatMoney(over ? remainingCents - maxCents : Math.max(0, unassignedCents))} />
      {salaryDue && (
        <AppText variant="note" muted={!over}>
          {t('Tu sueldo está por registrar: contará cuando lo registres')}
        </AppText>
      )}
      {canFit && <Button kind="secondary" label={over ? t('Ajustar a lo que tengo') : t('Repartir')} onPress={() => onFit(maxCents)} />}
    </Card>
  );
};

/** Categorías editables con presupuesto mensual y lo gastado este mes. Archivar conserva el historial; eliminar lo pasa a otra. */
export const CategoriesScreen = () => {
  const userId = useUserId();
  const { budget, categoryCatalog, movements } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [editing, setEditing] = useState<Editing | null>(null);
  /** Eliminando la que se edita: si tiene gastos o pagos fijos, a cuál pasan. */
  const [removing, setRemoving] = useState<{ inUse: boolean; to: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    data,
    error: loadError,
    reload,
  } = useAsync(async () => {
    const profile = await budget.loadProfile(userId);
    const [categories, totals, money] = await Promise.all([
      categoryCatalog.listCategories(userId, true),
      movements.monthTotals(userId, monthOf(budget.today())),
      profile && budget.assignable(userId, profile),
    ]);
    const limits = limitRows(categories, totals.byCategory);
    const spent = new Map(limits.map((x) => [x.id, x.spentCents]));
    const rows = categories.map((cat) => ({ cat, spent: spent.get(cat.id) ?? 0 })).sort((a, b) => Number(a.cat.archived) - Number(b.cat.archived));
    const summary = money && budgetSummary(limits, totals.expenseCents - totals.fixedCents, money.availableCents);
    return { rows, limits, money, summary };
  }, [userId]);

  const open = (cat?: Category) => {
    setError(null);
    setRemoving(null);
    setEditing(
      cat
        ? { id: cat.id, name: categoryLabel(cat.name), original: cat.name, icon: cat.icon, budget: cat.monthlyBudgetCents }
        : { id: null, name: '', original: '', icon: 'cart-outline', budget: 0 },
    );
  };

  const toggleArchive = async (cat: Category) => {
    setEditing(null);
    try {
      await categoryCatalog.setCategoryArchived(userId, cat.id, !cat.archived);
      invalidate();
      const name = categoryLabel(cat.name);
      showToast({
        message: cat.archived ? t('{name} restaurada.', { name }) : t('{name} archivada.', { name }),
        actionLabel: t('Deshacer'),
        onAction: () => categoryCatalog.setCategoryArchived(userId, cat.id, cat.archived).then(invalidate),
      });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };

  const askRemove = async (cat: Category) => {
    setError(null);
    try {
      setRemoving({ inUse: await categoryCatalog.categoryInUse(userId, cat.id), to: null });
    } catch (e) {
      setError(describeError(e));
    }
  };

  const remove = async (cat: Category, to: number | null) => {
    setError(null);
    try {
      await categoryCatalog.removeCategory(userId, cat.id, to);
      setEditing(null);
      invalidate();
      showToast({ message: t('{name} eliminada', { name: categoryLabel(cat.name) }), tone: 'neutral' });
    } catch (e) {
      setError(describeError(e));
    }
  };

  const limits = data?.limits ?? [];
  const fit = async (targetCents: number) => {
    try {
      const { undo } = await categoryCatalog.fitLimits(userId, limits, targetCents);
      invalidate();
      showToast({ message: t('Límites actualizados'), actionLabel: t('Deshacer'), onAction: () => undo().then(invalidate) });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };

  const rows = data?.rows;
  const active = rows?.filter((x) => !x.cat.archived) ?? [];
  const archived = rows?.filter((x) => x.cat.archived) ?? [];
  const current = rows?.find((x) => x.cat.id === editing?.id)?.cat;

  const editMax = data?.money ? maxLimit(limits, editing?.id ?? null, data.money.maxCents) : undefined;

  return (
    <Screen header={<BackHeader title={t('Categorías')} />} add={data && { label: t('Crear categoría'), onPress: () => open() }} edges={['top', 'bottom']}>
      {loadError ? (
        <LoadError text={t('No pudimos cargar tus categorías.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['figure', 'group', 'group']} />
      ) : (
        <>
          {data.money && data.summary && <BudgetCard money={data.money} budget={data.summary} onFit={(target) => void fit(target)} />}
          <ListGroup>
            {active.map(({ cat, spent: value }) => (
              <BudgetRow key={cat.id} category={cat} spent={value} onPress={() => open(cat)} />
            ))}
          </ListGroup>
          {archived.length > 0 && (
            <ListGroup title={t('Archivadas')}>
              {archived.map(({ cat }) => (
                <ListRow
                  key={cat.id}
                  icon={cat.icon}
                  title={categoryLabel(cat.name)}
                  right={<SmallButton label={t('Restaurar')} accessibilityLabel={t('Restaurar {name}', { name: categoryLabel(cat.name) })} onPress={() => void toggleArchive(cat)} />}
                  arrow={false}
                  onPress={() => open(cat)}
                />
              ))}
            </ListGroup>
          )}
        </>
      )}
      <Sheet
        full
        visible={editing !== null}
        onClose={() => {
          setError(null);
          if (removing) setRemoving(null);
          else setEditing(null);
        }}
        title={removing ? t('Eliminar categoría') : editing?.id ? t('Editar categoría') : t('Nueva categoría')}
      >
        {removing && current ? (
          <>
            <AppText variant="heading">{categoryLabel(current.name)}</AppText>
            <AppText>{removing.inUse ? t('Tiene gastos o pagos fijos. Elige a qué categoría pasan. No se puede deshacer.') : t('No tiene gastos ni pagos fijos. No se puede deshacer.')}</AppText>
            {removing.inUse && (
              <CategoryChips categories={active.map((x) => x.cat).filter((x) => x.id !== current.id)} value={removing.to} onChange={(to) => setRemoving({ ...removing, to })} />
            )}
            <ErrorText text={error} />
            <Button label={t('Eliminar')} icon="trash-can-outline" kind="danger" onPress={() => void remove(current, removing.to)} />
          </>
        ) : editing && (
          <>
            <TextField icon="pencil-outline" label={t('Nombre')} value={editing.name} onChangeText={(name) => setEditing({ ...editing, name })} maxLength={24} />
            <CentsInput
              key={editing.id ?? 'nueva'}
              label={t('Presupuesto al mes')}
              cents={editing.budget}
              onCents={(value) => setEditing({ ...editing, budget: value })}
              max={editMax}
              hint={editMax === undefined ? t('Con 0 no tiene límite') : t('Puedes asignar hasta {amount}. Con 0 no tiene límite', { amount: formatMoney(editMax) })}
            />
            <AppText variant="label">{t('Icono')}</AppText>
            <Wrap>
              {Object.entries(ICONS).map(([icon, label]) => (
                <Chip key={icon} label="" icon={icon} accessibilityLabel={t(label)} selected={editing.icon === icon} onPress={() => setEditing({ ...editing, icon })} />
              ))}
            </Wrap>
            <ErrorText text={error} />
            <SaveButton
              label={t('Guardar')}
              icon="check"
              save={async () => {
                setError(null);
                // Un nombre inicial sin tocar se guarda en su idioma original, no traducido.
                const name = editing.name === categoryLabel(editing.original) ? editing.original : editing.name;
                await categoryCatalog.saveCategory(userId, editing.id, { name, icon: editing.icon, monthlyBudgetCents: editing.budget ?? -1 });
                invalidate();
              }}
              onSaved={() => setEditing(null)}
              onError={(e) => setError(describeError(e))}
            />
            {current && (
              <>
                <Button
                  label={current.archived ? t('Restaurar categoría') : t('Archivar, guarda su historial')}
                  icon={current.archived ? 'archive-arrow-up-outline' : 'archive-arrow-down-outline'}
                  kind="ghost"
                  onPress={() => void toggleArchive(current)}
                />
                <Button label={t('Eliminar categoría')} kind="dangerGhost" onPress={() => void askRemove(current)} />
              </>
            )}
          </>
        )}
      </Sheet>
    </Screen>
  );
};

const s = StyleSheet.create({
  budget: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
});
