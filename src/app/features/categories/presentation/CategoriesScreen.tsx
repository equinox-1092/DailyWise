import { useState } from 'react';
import type { Category } from '@/app/features/categories/domain/category';
import { CentsInput, TextField } from '@/app/shared/presentation/components/inputs';
import { Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Chip, Icon, Row, Screen, Wrap } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';

const ICONS = [
  'food-apple-outline', 'lightning-bolt-outline', 'bus', 'gamepad-variant-outline', 'heart-pulse', 'school-outline',
  'tshirt-crew-outline', 'dots-horizontal-circle-outline', 'home-outline', 'paw', 'gift-outline', 'cellphone',
  'car-outline', 'baby-face-outline', 'cart-outline', 'coffee-outline',
];

type Editing = { id: number | null; name: string; icon: string; budget: number | null };

/** Categorías editables con presupuesto mensual. Archivar conserva el historial. */
export const CategoriesScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const { categoryCatalog } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data } = useAsync(() => categoryCatalog.listCategories(userId, true), [userId]);

  const open = (cat?: Category) => {
    setError(null);
    setEditing(cat ? { id: cat.id, name: cat.name, icon: cat.icon, budget: cat.monthlyBudgetCents } : { id: null, name: '', icon: ICONS[0], budget: 0 });
  };

  const save = async () => {
    if (!editing) return;
    try {
      await categoryCatalog.saveCategory(userId, editing.id, { name: editing.name, icon: editing.icon, monthlyBudgetCents: editing.budget ?? -1 });
      setEditing(null);
      invalidate();
    } catch (e) {
      setError(describeError(e));
    }
  };

  const toggleArchive = async (cat: Category) => {
    await categoryCatalog.setCategoryArchived(userId, cat.id, !cat.archived);
    invalidate();
    showToast({
      message: cat.archived ? `${cat.name} vuelve a estar disponible.` : `${cat.name} archivada. Su historial se conserva.`,
      actionLabel: 'Deshacer',
      onAction: () => void categoryCatalog.setCategoryArchived(userId, cat.id, cat.archived).then(invalidate),
    });
  };

  return (
    <Screen>
      <BackHeader title="Categorías" />
      <AppText muted>El presupuesto mensual de cada categoría alimenta el semáforo del Resumen.</AppText>
      {data?.map((cat) => (
        <Card key={cat.id} style={{ opacity: cat.archived ? 0.6 : 1 }}>
          <Row>
            <Icon name={cat.icon} />
            <AppText variant="heading" style={{ flex: 1 }}>
              {cat.name}
              {cat.archived ? ' (archivada)' : ''}
            </AppText>
            <AppText money>{formatMoney(cat.monthlyBudgetCents)}/mes</AppText>
          </Row>
          <Row>
            <Button label="Editar" kind="secondary" onPress={() => open(cat)} style={{ flex: 1 }} />
            <Button label={cat.archived ? 'Restaurar' : 'Archivar'} kind="ghost" onPress={() => toggleArchive(cat)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
      <Button label="Nueva categoría" icon="plus" onPress={() => open()} />
      <Sheet visible={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? 'Editar categoría' : 'Nueva categoría'}>
        {editing && (
          <>
            <TextField label="Nombre" value={editing.name} onChangeText={(name) => setEditing({ ...editing, name })} maxLength={24} />
            <CentsInput key={editing.id ?? 'nueva'} label="Presupuesto mensual" cents={editing.budget} onCents={(budget) => setEditing({ ...editing, budget })} hint="0 = sin presupuesto." />
            <AppText variant="label">Icono</AppText>
            <Wrap>
              {ICONS.map((icon) => (
                <Chip key={icon} label="" icon={icon} accessibilityLabel={icon} selected={editing.icon === icon} onPress={() => setEditing({ ...editing, icon })} />
              ))}
            </Wrap>
            {error && <AppText accessibilityLiveRegion="polite" color={c.bad}>{error}</AppText>}
            <Button label="Guardar" onPress={save} />
          </>
        )}
      </Sheet>
    </Screen>
  );
};
