import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { EmptyState, LoadError } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, SectionTitle, TextLink } from '@/app/shared/presentation/components/primitives';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { easeOut, motion, space } from '@/app/shared/presentation/theme/tokens';
import { PendingCard } from './PendingCard';
import { openPending, usePendingActions } from './use-pending-actions';

/** Cuántos se ven encima de los movimientos; el resto, con el filtro Pendientes. */
const PREVIEW = 3;
/** La lista no está virtualizada: se muestra por tandas. */
const BATCH = 30;

/**
 * Pendientes en Movimientos. `full`: la lista entera, con selección múltiple. Sin él, los más recientes sobre la lista
 * normal, o nada si no hay.
 */
export const PendingSection = ({ full, onSeeAll }: { full: boolean; onSeeAll: () => void }) => {
  const userId = useUserId();
  const { categoryCatalog, detections } = useContainer();
  const { discard, quickConfirm } = usePendingActions();
  const [picked, setPicked] = useState<number[] | null>(null);
  const [limit, setLimit] = useState(BATCH);
  const { data, error, reload } = useAsync(async () => {
    const [items, categories] = await Promise.all([detections.list(userId), categoryCatalog.listCategories(userId)]);
    return { items, categories: new Map(categories.map((x) => [x.id, x])) };
  }, [userId]);

  if (!data) {
    if (!full) return null;
    return error ? <LoadError text={t('No pudimos cargar tus pendientes.')} onRetry={reload} /> : <Skeleton parts={['title', 'item', 'item', 'item']} />;
  }
  const { items, categories } = data;
  if (items.length === 0) {
    return full ? <EmptyState icon="check-circle-outline" title={t('Sin pendientes')} body={t('Aquí verás los pagos que detectemos para que los confirmes.')} /> : null;
  }

  const selecting = full && picked !== null;
  // Uno elegido pudo confirmarse o descartarse por otro lado.
  const chosen = items.map((i) => i.pending.id).filter((id) => picked?.includes(id));
  const old = items.filter((i) => i.old).map((i) => i.pending.id);
  const toggle = (id: number) => setPicked((p) => (p?.includes(id) ? p.filter((x) => x !== id) : [...(p ?? []), id]));
  const shown = items.slice(0, full ? limit : PREVIEW);

  return (
    <View style={{ gap: space.md }}>
      <SectionTitle
        title={selecting ? t('Elige cuáles descartar') : t('Por confirmar')}
        right={
          full ? (
            <TextLink label={selecting ? t('Cancelar') : t('Seleccionar')} onPress={() => setPicked(selecting ? null : [])} />
          ) : items.length > PREVIEW ? (
            <TextLink label={t('Ver todo')} onPress={onSeeAll} />
          ) : undefined
        }
      />
      {full && !selecting && old.length > 0 && (
        <Card>
          <AppText variant="row">{old.length === 1 ? t('1 pendiente tiene más de 30 días') : t('{n} pendientes tienen más de 30 días', { n: old.length })}</AppText>
          <Button label={t('Descartar antiguos')} kind="secondary" onPress={() => void discard(old)} />
        </Card>
      )}
      <View style={{ gap: space.sm }}>
        {shown.map((item) => (
          <Animated.View key={item.pending.id} exiting={FadeOut.duration(motion.fast)} layout={LinearTransition.duration(motion.base).easing(easeOut)}>
            <PendingCard
              item={item}
              category={categories.get(item.draft.categoryId ?? -1)}
              selected={selecting ? chosen.includes(item.pending.id) : null}
              onPress={selecting ? toggle : openPending}
              onLongPress={full ? toggle : openPending}
              onConfirm={(i) => void quickConfirm(i)}
              onDiscard={(id) => void discard([id])}
            />
          </Animated.View>
        ))}
      </View>
      {full && items.length > limit && <Button label={t('Ver más')} kind="secondary" onPress={() => setLimit(limit + BATCH)} />}
      {selecting && (
        <Animated.View entering={FadeIn.duration(motion.base)}>
          <Button
            label={chosen.length > 0 ? t('Descartar {n}', { n: chosen.length }) : t('Descartar')}
            icon="trash-can-outline"
            kind="danger"
            disabled={chosen.length === 0}
            onPress={() => void discard(chosen).then((done) => done && setPicked(null))}
          />
        </Animated.View>
      )}
    </View>
  );
};
