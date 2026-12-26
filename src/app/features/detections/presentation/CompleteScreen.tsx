import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { Category } from '@/app/features/categories/domain/category';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import type { PendingItem } from '@/app/features/detections/application/detections';
import { missingFields, type PendingDraft } from '@/app/features/detections/domain/pending-movement';
import type { Movement, MovementType } from '@/app/features/movements/domain/movement';
import { MovementDetails, necessityOptions } from '@/app/features/movements/presentation/movement-details';
import { useUserId } from '@/app/main/session/app-store';
import { useContainer, useToday } from '@/app/main/session/container-context';
import { isDomainError } from '@/app/shared/domain/errors';
import { t } from '@/app/shared/i18n';
import { ErrorText, Notice, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, Choice } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Chip, IconButton, Row, Screen, Wrap } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, timeLabel } from '@/app/shared/presentation/format/format';
import { motion, space } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';
import { missingText, SOURCE } from './labels';
import { usePendingActions } from './use-pending-actions';

/** Completa un pago detectado. Solo al confirmar se convierte en un movimiento. */
export const CompleteScreen = () => {
  const goBack = useGoBack();
  const { id } = useLocalSearchParams<{ id: string }>();
  const pendingId = Number(id);
  const userId = useUserId();
  const today = useToday();
  const { categoryCatalog, detections } = useContainer();
  const { confirm, discard } = usePendingActions();
  const [loaded, setLoaded] = useState<{ item: PendingItem; categories: Category[] } | null>(null);
  const [draft, setDraft] = useState<PendingDraft | null>(null);
  const [similar, setSimilar] = useState<Movement | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);

  /** Un segundo toque no confirma ni descarta otra vez, ni cierra dos pantallas. */
  const busy = useRef(false);

  useEffect(() => {
    let alive = true;
    Promise.all([detections.get(userId, pendingId), categoryCatalog.listCategories(userId)]).then(
      ([item, categories]) => {
        if (!alive) return;
        setLoaded({ item, categories });
        setDraft(item.draft);
      },
      // Pudo confirmarse o descartarse desde otra pantalla, o el aviso ya era viejo.
      (e: unknown) => alive && setError({ message: describeError(e) }),
    );
    return () => {
      alive = false;
    };
  }, [categoryCatalog, detections, pendingId, userId]);

  // Se busca al cambiar los datos, no al confirmar: así el botón ya sabe si debe preguntar primero.
  useEffect(() => {
    if (!draft) return;
    let alive = true;
    detections.similar(userId, draft).then(
      (found) => alive && setSimilar(found),
      () => alive && setSimilar(null),
    );
    return () => {
      alive = false;
    };
  }, [detections, draft, userId]);

  const header = (
    <Row style={{ paddingHorizontal: space.sm, justifyContent: 'space-between' }}>
      <IconButton icon="close" label={t('Cerrar')} onPress={goBack} />
      <AppText variant="title" accessibilityRole="header">
        {t('Completar')}
      </AppText>
      <View style={{ width: 48 }} />
    </Row>
  );
  if (!loaded || !draft) {
    return (
      <Screen header={header} edges={['top', 'bottom']}>
        {error ? (
          <>
            <Notice icon="information-outline" text={t('Este pendiente ya no está. Quizá lo confirmaste o descartaste.')} />
            <Button label={t('Volver')} kind="secondary" onPress={goBack} />
          </>
        ) : (
          <Skeleton parts={['total', 'field', 'field', 'field']} />
        )}
      </Screen>
    );
  }

  const { pending } = loaded.item;
  const patch = (p: Partial<PendingDraft>) => {
    setDraft({ ...draft, ...p });
    setError(null);
  };
  const missing = missingFields(draft);

  const save = async () => {
    if (busy.current) return false;
    busy.current = true;
    try {
      setError(null);
      await confirm(pendingId, draft);
    } catch (e) {
      busy.current = false;
      throw e;
    }
    setAsking(false);
    goBack();
    return true;
  };
  const fail = (e: unknown) => {
    setAsking(false);
    setError({ field: isDomainError(e) ? e.field : undefined, message: describeError(e) });
  };
  const drop = async () => {
    if (busy.current) return;
    busy.current = true;
    if (!(await discard([pendingId]))) {
      busy.current = false;
      return;
    }
    setAsking(false);
    goBack();
  };

  return (
    <Screen
      header={header}
      edges={['top', 'bottom']}
      footer={
        <>
          {error?.field !== 'monto' && error?.field !== 'fecha' && <ErrorText text={error?.message} />}
          {missing.length > 0 && (
            <AppText variant="caption" muted accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
              {missingText(missing)}
            </AppText>
          )}
          <Row>
            <Button label={t('Descartar')} kind="dangerSoft" onPress={() => void drop()} style={{ flex: 1 }} />
            {similar ? (
              <Button label={t('Confirmar')} icon="check" onPress={() => setAsking(true)} style={{ flex: 1 }} />
            ) : (
              <SaveButton label={t('Confirmar')} icon="check" disabled={missing.length > 0} save={save} onError={fail} style={{ flex: 1 }} />
            )}
          </Row>
        </>
      }
    >
      <AppText variant="caption" muted>
        {t('Detectado en {source} a las {time}.', { source: t(SOURCE[pending.source].label), time: timeLabel(pending.notifiedAt) })}
      </AppText>
      {pending.possibleDuplicate && (
        <Notice tone="warn" icon="content-copy" text={t('Hay otro del mismo monto con pocos minutos de diferencia. Revisa que no sea el mismo.')} />
      )}
      <CentsInput label={t('Monto')} cents={draft.amountCents} onCents={(cents) => patch({ amountCents: cents ?? 0 })} error={error?.field === 'monto' ? error.message : undefined} />
      <AppText variant="label">{t('Tipo')}</AppText>
      <Choice<MovementType>
        options={[
          { value: 'GASTO', label: t('Gasto'), icon: 'arrow-up' },
          { value: 'INGRESO', label: t('Ingreso'), icon: 'arrow-down' },
        ]}
        value={draft.type}
        onChange={(type) => patch({ type })}
      />
      {draft.type !== 'INGRESO' && (
        <Animated.View entering={FadeIn.duration(motion.base)} style={{ gap: space.md }}>
          <AppText variant="label">{t('Categoría')}</AppText>
          <Wrap>
            {loaded.categories.map((x) => (
              <Chip key={x.id} label={categoryLabel(x.name)} icon={x.icon} selected={draft.categoryId === x.id} onPress={() => patch({ categoryId: x.id })} />
            ))}
          </Wrap>
          <AppText variant="label">{t('¿Era necesario?')}</AppText>
          <Choice options={necessityOptions()} value={draft.necessity} onChange={(necessity) => patch({ necessity })} />
        </Animated.View>
      )}
      <MovementDetails value={draft} onChange={patch} today={today} amountCents={draft.amountCents} isExpense={draft.type !== 'INGRESO'} dateError={error?.field === 'fecha' ? error.message : undefined} />

      <Sheet visible={asking && similar !== null} onClose={() => setAsking(false)} title={t('¿Ya lo registraste?')}>
        {similar && (
          <AppText>
            {t('Tienes un movimiento de {amount} en la misma fecha: {name}.', {
              amount: formatMoney(similar.amountCents),
              name: similar.description || (similar.type === 'INGRESO' ? t('Ingreso') : t('Gasto')),
            })}
          </AppText>
        )}
        <Button label={t('Es el mismo, descartar pendiente')} kind="secondary" onPress={() => void drop()} />
        <SaveButton label={t('Es otro, confirmar')} icon="check" save={save} onError={fail} />
      </Sheet>
    </Screen>
  );
};
