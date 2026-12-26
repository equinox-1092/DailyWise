import { useState } from 'react';
import { View } from 'react-native';
import type { Category } from '@/app/features/categories/domain/category';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ErrorText, LoadError, Notice, ProgressBar, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, Chip, Icon, IconTile, PressCard, Row, Screen, Wrap } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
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

const CategoryCard = ({ category: cat, spent, onPress }: { category: Category; spent: number; onPress: () => void }) => {
  const c = useTheme();
  const limit = cat.monthlyBudgetCents;
  const over = limit > 0 && spent > limit;
  const near = limit > 0 && spent * 5 >= limit * 4;
  const detail = limit > 0 ? t('{spent} de {limit}', { spent: formatMoney(spent), limit: formatMoney(limit) }) : t('{spent}, sin límite', { spent: formatMoney(spent) });
  const name = categoryLabel(cat.name);
  return (
    <PressCard onPress={onPress} accessibilityLabel={`${name}, ${cat.archived ? t('Archivada') : detail}. ${t('Editar')}`} style={{ gap: space.md }}>
      <Row gap={space.md}>
        <IconTile icon={cat.icon} tone={cat.archived ? 'neutral' : over ? 'bad' : near ? 'warn' : 'primary'} round />
        <View style={{ flex: 1 }}>
          <AppText variant="heading" muted={cat.archived} numberOfLines={1}>
            {name}
          </AppText>
          <AppText variant="caption" muted money color={over ? c.bad : undefined}>
            {cat.archived ? t('Archivada') : detail}
          </AppText>
        </View>
        <Icon name="chevron-right" size={20} color={c.textMuted} />
      </Row>
      {limit > 0 && !cat.archived && <ProgressBar ratio={spent / limit} light={over ? 'ROJO' : near ? 'AMARILLO' : 'VERDE'} />}
    </PressCard>
  );
};

/** Categorías editables con presupuesto mensual y lo gastado este mes. Archivar conserva el historial. */
export const CategoriesScreen = () => {
  const userId = useUserId();
  const { budget, categoryCatalog, movements } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [editing, setEditing] = useState<Editing | null>(null);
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

  // El total compara solo categorías con límite: mezclar las demás lo haría engañoso.
  const limited = data?.filter((x) => !x.cat.archived && x.cat.monthlyBudgetCents > 0) ?? [];
  const limit = limited.reduce((sum, x) => sum + x.cat.monthlyBudgetCents, 0);
  const spent = limited.reduce((sum, x) => sum + x.spent, 0);
  const over = limited.filter((x) => x.spent > x.cat.monthlyBudgetCents);
  const current = data?.find((x) => x.cat.id === editing?.id)?.cat;

  return (
    <Screen header={<BackHeader title={t('Categorías')} />} edges={['top', 'bottom']}>
      {loadError ? (
        <LoadError text={t('No pudimos cargar tus categorías.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['button', 'item', 'item', 'item', 'item']} />
      ) : (
        <>
          {limit > 0 && (
            <Card>
              <View>
                <AppText variant="heading">{t('Presupuesto del mes')}</AppText>
                <AppText variant="headline" money>
                  {formatMoney(spent)}
                </AppText>
                <AppText variant="caption" muted money>
                  {t('de {amount}', { amount: formatMoney(limit) })}
                </AppText>
              </View>
              <ProgressBar ratio={spent / limit} light={spent > limit ? 'ROJO' : spent * 5 >= limit * 4 ? 'AMARILLO' : 'VERDE'} />
              {over.length > 0 && (
                <Notice tone="warn" icon="alert-outline" text={t('Sobre el límite: {names}', { names: over.map((x) => categoryLabel(x.cat.name)).join(', ') })} />
              )}
            </Card>
          )}
          <Button label={t('Nueva categoría')} icon="plus" onPress={() => open()} />
          {data.map(({ cat, spent: value }) => (
            <CategoryCard key={cat.id} category={cat} spent={value} onPress={() => open(cat)} />
          ))}
        </>
      )}
      <Sheet visible={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? t('Editar categoría') : t('Nueva categoría')}>
        {editing && (
          <>
            <TextField label={t('Nombre')} value={editing.name} onChangeText={(name) => setEditing({ ...editing, name })} maxLength={24} />
            <CentsInput
              key={editing.id ?? 'nueva'}
              label={t('Presupuesto mensual')}
              cents={editing.budget}
              onCents={(value) => setEditing({ ...editing, budget: value })}
              hint={t('0 = sin límite.')}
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
              <Button
                label={current.archived ? t('Restaurar categoría') : t('Archivar categoría')}
                icon={current.archived ? 'archive-arrow-up-outline' : 'archive-arrow-down-outline'}
                kind="ghost"
                onPress={() => void toggleArchive(current)}
              />
            )}
          </>
        )}
      </Sheet>
    </Screen>
  );
};
