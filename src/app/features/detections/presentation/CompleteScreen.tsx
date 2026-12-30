import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { Category } from '@/app/features/categories/domain/category';
import { CategoryChips } from '@/app/features/categories/presentation/CategoryChips';
import type { PendingItem } from '@/app/features/detections/application/detections';
import { missingFields, type PendingDraft } from '@/app/features/detections/domain/pending-movement';
import type { Movement, MovementType } from '@/app/features/movements/domain/movement';
import { MovementDetails, NecessityRow } from '@/app/features/movements/presentation/movement-details';
import { SimilarSheet } from '@/app/features/movements/presentation/SimilarSheet';
import { useUserId } from '@/app/main/session/app-store';
import { useContainer, useToday } from '@/app/main/session/container-context';
import { limaToday } from '@/app/shared/domain/calendar';
import { isDomainError } from '@/app/shared/domain/errors';
import { t } from '@/app/shared/i18n';
import { AmountSheet } from '@/app/shared/presentation/components/amount-sheet';
import { CloseHeader } from '@/app/shared/presentation/components/BackHeader';
import { BigAmount } from '@/app/shared/presentation/components/day-ring';
import { ErrorText, Notice } from '@/app/shared/presentation/components/feedback';
import { Choice } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, IconButton, ListRow, Press, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, longDate, timeLabel } from '@/app/shared/presentation/format/format';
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
  const [typing, setTyping] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const { width } = useWindowDimensions();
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

  if (!loaded || !draft) {
    return (
      <Screen header={<CloseHeader title={t('Completar')} onClose={goBack} />} edges={['top', 'bottom']}>
        {error ? (
          <>
            <Notice icon="information-outline" text={t('Este pendiente ya no está. Quizá lo confirmaste o descartaste.')} />
            <Button label={t('Volver')} kind="neutral" onPress={goBack} />
          </>
        ) : (
          <Skeleton parts={['figure', 'field', 'field']} />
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
    const field = isDomainError(e) ? e.field : undefined;
    setError({ field, message: describeError(e) });
    if (field === 'fecha' || field === 'cuotas') setShowDetails(true);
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

  const isIncome = draft.type === 'INGRESO';
  const day = limaToday(pending.notifiedAt);
  const source = t(SOURCE[pending.source].label);
  const time = timeLabel(pending.notifiedAt);
  return (
    <Screen
      header={
        <CloseHeader
          title={day === today ? `${source}, ${time}` : `${source}, ${longDate(day, today, 'short')}, ${time}`}
          onClose={goBack}
          right={
            draft.type && (
              <IconButton
                icon={isIncome ? 'cash-minus' : 'cash-plus'}
                label={isIncome ? t('Cambiar a gasto') : t('Cambiar a ingreso')}
                onPress={() => patch({ type: isIncome ? 'GASTO' : 'INGRESO' })}
              />
            )
          }
        />
      }
      edges={['top', 'bottom']}
      footer={
        <>
          {error?.field !== 'monto' && error?.field !== 'fecha' && <ErrorText text={error?.message} />}
          {missing.length > 0 && (
            <AppText variant="note" muted accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
              {missingText(missing)}
            </AppText>
          )}
          {similar ? (
            <Button label={t('Confirmar')} icon="check" onPress={() => setAsking(true)} />
          ) : (
            <SaveButton label={t('Confirmar')} icon="check" disabled={missing.length > 0} save={save} onError={fail} />
          )}
          <Button label={draft.type === null ? t('Descartar') : isIncome ? t('No fue un ingreso') : t('No fue un gasto')} kind="ghost" onPress={() => void drop()} />
        </>
      }
    >
      <Press
        accessibilityLabel={`${formatMoney(draft.amountCents)}. ${t('Toca para cambiar el monto')}`}
        onPress={() => setTyping(true)}
        style={{ alignItems: 'center', gap: space.xs, paddingTop: space.lg, paddingBottom: space.sm }}
      >
        <AppText muted numberOfLines={1}>
          {pending.counterparty ?? (draft.type === null ? t('Movimiento') : isIncome ? t('Ingreso') : t('Gasto'))}
        </AppText>
        <BigAmount text={formatMoney(draft.amountCents)} width={width - 2 * space.page} />
        <AppText variant="note" muted>
          {t('Toca para cambiar el monto')}
        </AppText>
      </Press>
      <ErrorText text={error?.field === 'monto' ? error.message : undefined} />
      {pending.possibleDuplicate && <Notice tone="warn" icon="content-copy" text={t('Hay otro del mismo monto con pocos minutos de diferencia. Revisa que no sea el mismo.')} />}
      {draft.type === null && (
        <View style={{ gap: space.sm }}>
          <AppText variant="title">{t('¿Gastaste o recibiste?')}</AppText>
          <Choice<MovementType>
            options={[
              { value: 'GASTO', label: t('Gasto'), icon: 'arrow-up' },
              { value: 'INGRESO', label: t('Ingreso'), icon: 'arrow-down' },
            ]}
            value={draft.type}
            onChange={(type) => patch({ type })}
          />
        </View>
      )}
      {!isIncome && (
        <Animated.View entering={FadeIn.duration(motion.base)} style={{ gap: space.md }}>
          <AppText variant="title">{t('¿En qué lo gastaste?')}</AppText>
          <CategoryChips categories={loaded.categories} value={draft.categoryId} onChange={(categoryId) => patch({ categoryId })} />
          <NecessityRow value={draft.necessity} onChange={(necessity) => patch({ necessity })} />
        </Animated.View>
      )}
      <ListRow flush icon={showDetails ? 'chevron-up' : 'chevron-down'} title={showDetails ? t('Menos detalles') : t('Más detalles')} arrow={false} onPress={() => setShowDetails(!showDetails)} />
      {showDetails && (
        <MovementDetails value={draft} onChange={patch} today={today} amountCents={draft.amountCents} isExpense={!isIncome} dateError={error?.field === 'fecha' ? error.message : undefined} />
      )}

      <AmountSheet
        visible={typing}
        value={draft.amountCents || null}
        onClose={() => setTyping(false)}
        onPick={(amountCents) => {
          setTyping(false);
          patch({ amountCents });
        }}
      />
      <SimilarSheet
        visible={asking}
        similar={similar}
        category={loaded.categories.find((x) => x.id === similar?.categoryId)}
        today={today}
        onClose={() => setAsking(false)}
        sameLabel={t('Es el mismo, descartar')}
        onSame={() => void drop()}
        other={<SaveButton label={t('Es otro, confirmar')} icon="check" save={save} onError={fail} />}
      />
    </Screen>
  );
};
