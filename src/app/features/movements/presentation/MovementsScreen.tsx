import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { addDays, monthOf } from '@/app/shared/domain/calendar';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import type { Movement } from '@/app/features/movements/domain/movement';
import type { MovementCursor } from '@/app/features/movements/domain/movement-repository';
import { t } from '@/app/shared/i18n';
import { AmountText } from '@/app/shared/presentation/components/amount-text';
import { Loading } from '@/app/shared/presentation/components/brand-motion';
import { EmptyState, LoadError } from '@/app/shared/presentation/components/feedback';
import { FirstTimeHint, TabHeader } from '@/app/main/session/shell-ui';
import { MonthPicker } from '@/app/shared/presentation/components/month-picker';
import { AppText, Card, Chip, Row } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { dayLabel, formatMoney } from '@/app/shared/presentation/format/format';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { layout, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { MovementRow } from './MovementRow';

const PAGE_SIZE = 50;
/** Todo, pagos detectados por confirmar, solo ingresos o una categoría. */
type Filter = null | 'PENDIENTES' | 'INGRESO' | number;
type ListItem = { kind: 'day'; date: string } | { kind: 'movement'; movement: Movement };

interface Props {
  pendingCount: number;
  /** Los pendientes: todos con su filtro (`full`), o los más recientes sobre la lista. */
  renderPending: (full: boolean, onSeeAll: () => void) => ReactNode;
}

/** Lista virtualizada (FlashList) con paginación por keyset: fluida con 10 000 movimientos. */
export const MovementsScreen = ({ pendingCount, renderPending }: Props) => {
  const c = useTheme();
  const userId = useUserId();
  const { movements, categoryCatalog } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const dataVersion = useAppStore((s) => s.dataVersion);
  const today = useToday();
  const [month, setMonth] = useState(monthOf(today));
  const [filter, setFilter] = useState<Filter>(null);
  // pendientes: viene de Inicio o de un aviso. Su valor cambia cada vez, para que vuelva a aplicar el filtro.
  const { pendientes } = useLocalSearchParams<{ pendientes?: string }>();
  const [opened, setOpened] = useState<string>();
  if (pendientes !== opened) {
    setOpened(pendientes);
    if (pendientes) setFilter('PENDIENTES');
  }
  const showPending = filter === 'PENDIENTES';
  const [items, setItems] = useState<Movement[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const cursor = useRef<MovementCursor | null>(null);
  const loadingMore = useRef(false);

  const { data: meta } = useAsync(
    async () => {
      const [categories, totals] = await Promise.all([categoryCatalog.listCategories(userId, true), movements.monthTotals(userId, month)]);
      return { categories: new Map(categories.map((x) => [x.id, x])), totals };
    },
    [userId, month],
  );

  const query = useCallback(
    (after: MovementCursor | null) =>
      movements.page(userId, {
        month,
        ...(filter === 'INGRESO' ? { type: filter } : typeof filter === 'number' && { categoryId: filter }),
        after,
        limit: PAGE_SIZE,
      }),
    [filter, month, movements, userId],
  );

  useEffect(() => {
    let alive = true;
    query(null).then(
      (page) => {
        if (!alive) return;
        cursor.current = page.nextCursor;
        setItems(page.items);
        setLoaded(true);
        setFailed(false);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [query, dataVersion]);

  const loadMore = useCallback(async () => {
    if (!cursor.current || loadingMore.current) return;
    loadingMore.current = true;
    const page = await query(cursor.current);
    cursor.current = page.nextCursor;
    setItems((prev) => [...prev, ...page.items]);
    loadingMore.current = false;
  }, [query]);

  const rows = useMemo(() => {
    const out: ListItem[] = [];
    if (showPending) return out;
    let lastDate = '';
    for (const m of items) {
      if (m.date !== lastDate) out.push({ kind: 'day', date: m.date });
      lastDate = m.date;
      out.push({ kind: 'movement', movement: m });
    }
    return out;
  }, [items, showPending]);

  const openMovement = useCallback((id: number) => router.push(`/registrar?id=${id}`), []);
  const remove = useCallback(
    async (m: Movement) => {
      try {
        const removed = await movements.remove(userId, m.id);
        invalidate();
        showToast({
          message: t('Movimiento eliminado'),
          tone: 'neutral',
          actionLabel: t('Deshacer'),
          onAction: () => movements.undoRemove(userId, removed).then(invalidate),
        });
      } catch (e) {
        showToast({ message: describeError(e), tone: 'bad' });
      }
    },
    [invalidate, movements, showToast, userId],
  );
  const yesterday = addDays(today, -1);
  const totals = meta?.totals;
  // Archivadas solo si el mes tiene gastos en ellas.
  const categories = [...(meta?.categories.values() ?? [])].filter((x) => !x.archived || totals?.byCategory.some((b) => b.categoryId === x.id));

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.xs }}>
      <Card>
        <MonthPicker month={month} current={monthOf(today)} onChange={setMonth} />
        <View style={{ height: 1, backgroundColor: c.border }} />
        <Row>
          {(
            [
              [t('Ingresos'), totals?.incomeCents, c.good],
              [t('Gastos'), totals?.expenseCents, c.bad],
              [t('Balance'), totals && totals.incomeCents - totals.expenseCents, c.primary],
            ] as const
          ).map(([label, cents, color]) => (
            <View key={label} style={{ flex: 1, alignItems: 'center' }}>
              <AppText variant="caption" muted>
                {label}
              </AppText>
              <AmountText variant="heading" color={color} text={cents === undefined ? '…' : formatMoney(cents)} />
            </View>
          ))}
        </Row>
      </Card>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page }} contentContainerStyle={{ paddingHorizontal: space.page, gap: space.sm }}>
        <Chip label={t('Todos')} selected={filter === null} onPress={() => setFilter(null)} />
        {(pendingCount > 0 || showPending) && (
          <Chip label={t('Pendientes ({n})', { n: pendingCount })} icon="cellphone-check" selected={showPending} onPress={() => setFilter('PENDIENTES')} />
        )}
        <Chip label={t('Ingresos')} icon="arrow-down" selected={filter === 'INGRESO'} onPress={() => setFilter('INGRESO')} />
        {categories.map((x) => (
          <Chip key={x.id} label={categoryLabel(x.name)} icon={x.icon} selected={filter === x.id} onPress={() => setFilter(x.id)} />
        ))}
      </ScrollView>
      {showPending ? (
        <FirstTimeHint hintKey="pendientes" text={t('Desliza a la izquierda para descartar. A la derecha, para confirmar si no falta nada.')} />
      ) : (
        <FirstTimeHint hintKey="movimientos" text={t('Toca un movimiento para editarlo o deslízalo para eliminarlo.')} />
      )}
      {(filter === null || showPending) && renderPending(showPending, () => setFilter('PENDIENTES'))}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      <TabHeader title={t('Movimientos')} />
      <FlashList
        data={rows}
        keyExtractor={(r) => (r.kind === 'day' ? `d-${r.date}` : `m-${r.movement.id}`)}
        getItemType={(r) => r.kind}
        renderItem={({ item }) =>
          item.kind === 'day' ? (
            <AppText variant="caption" muted accessibilityRole="header" style={{ paddingTop: space.md, paddingBottom: space.sm }}>
              {dayLabel(item.date, today, yesterday)}
            </AppText>
          ) : (
            <View style={{ paddingBottom: space.sm }}>
              <MovementRow movement={item.movement} category={meta?.categories.get(item.movement.categoryId ?? -1)} onPress={openMovement} onDelete={remove} />
            </View>
          )
        }
        onEndReached={showPending ? undefined : loadMore}
        onEndReachedThreshold={0.5}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.page, paddingBottom: layout.fab + space.xxl + space.md }}
        ListHeaderComponent={header}
        ListEmptyComponent={
          showPending ? null : failed ? (
            <LoadError text={t('No pudimos cargar tus movimientos.')} onRetry={invalidate} />
          ) : !loaded ? (
            <View style={{ gap: space.sm, paddingTop: space.md }}>
              <Loading height={230} />
            </View>
          ) : filter !== null ? (
            <EmptyState icon="filter-outline" title={t('Nada con este filtro')} body={t('Prueba otra categoría u otro mes.')} />
          ) : (
            <EmptyState
              icon="receipt-text-outline"
              title={t('Sin movimientos este mes')}
              body={t('Registra el primero con +.')}
              action={{ label: t('Registrar'), onPress: () => router.push('/registrar') }}
            />
          )
        }
      />
    </SafeAreaView>
  );
};
