import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Category } from '@/app/features/categories/domain/category';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ErrorText, LoadError, ProgressBar, Sheet } from '@/app/shared/presentation/components/feedback';
import { Figure } from '@/app/shared/presentation/components/day-ring';
import { CentsInput, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Chip, Icon, ListGroup, ListRow, Press, Row, Screen, SmallButton, Wrap } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { layout, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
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

/** Categorías editables con presupuesto mensual y lo gastado este mes. Archivar conserva el historial; eliminar lo pasa a otra. */
export const CategoriesScreen = () => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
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
    const [categories, totals] = await Promise.all([
      categoryCatalog.listCategories(userId, true),
      movements.monthTotals(userId, monthOf(budget.today())),
    ]);
    const spent = new Map(totals.byCategory.map((x) => [x.categoryId, x.spentCents]));
    return categories.map((cat) => ({ cat, spent: spent.get(cat.id) ?? 0 })).sort((a, b) => Number(a.cat.archived) - Number(b.cat.archived));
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

  // El total compara solo categorías con límite: mezclar las demás lo haría engañoso.
  const limited = data?.filter((x) => !x.cat.archived && x.cat.monthlyBudgetCents > 0) ?? [];
  const limit = limited.reduce((sum, x) => sum + x.cat.monthlyBudgetCents, 0);
  const spent = limited.reduce((sum, x) => sum + x.spent, 0);
  const left = limit - spent;
  const active = data?.filter((x) => !x.cat.archived) ?? [];
  const archived = data?.filter((x) => x.cat.archived) ?? [];
  const current = data?.find((x) => x.cat.id === editing?.id)?.cat;

  return (
    <View style={{ flex: 1 }}>
      <Screen header={<BackHeader title={t('Categorías')} />} edges={['top', 'bottom']}>
        {loadError ? (
          <LoadError text={t('No pudimos cargar tus categorías.')} onRetry={reload} />
        ) : !data ? (
          <Skeleton parts={['figure', 'group', 'group']} />
        ) : (
          <>
            {limit > 0 && (
              <Figure
                label={left < 0 ? t('Te pasaste este mes') : t('Te queda para el mes')}
                text={formatMoney(Math.abs(left))}
                detail={t('de {amount}', { amount: formatMoney(limit) })}
                color={left < 0 ? c.bad : undefined}
              />
            )}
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
            {/* La última fila se puede subir por encima del botón flotante. */}
            <View style={{ height: layout.fab }} />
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
                hint={t('Con 0 no tiene límite')}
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
      {data && (
        <Press
          accessibilityLabel={t('Crear categoría')}
          onPress={() => open()}
          style={[s.add, { bottom: insets.bottom + space.lg, backgroundColor: c.primary, boxShadow: c.floatShadow }]}
        >
          <Icon name="plus" size={28} color={c.onPrimary} />
        </Press>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  add: { position: 'absolute', right: space.page, width: layout.fab, height: layout.fab, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  budget: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
});
