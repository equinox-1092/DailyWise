import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { addDays, monthOf } from '@/app/shared/domain/calendar';
import type { Movement, MovementType } from '@/app/features/movements/domain/movement';
import type { MovementCursor } from '@/app/features/movements/domain/movement-repository';
import { EmptyState } from '@/app/shared/presentation/components/feedback';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { Choice } from '@/app/shared/presentation/components/inputs';
import { MonthPicker } from '@/app/shared/presentation/components/month-picker';
import { AppText, Row } from '@/app/shared/presentation/components/primitives';
import { dayLabel, formatMoney } from '@/app/shared/presentation/format/format';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { MovementRow } from './MovementRow';

const PAGE_SIZE = 50;
type Filter = 'TODOS' | MovementType;
type ListItem = { kind: 'day'; date: string } | { kind: 'movement'; movement: Movement };

/** Lista virtualizada (FlashList) con paginación por keyset: fluida con 10 000 movimientos. */
export const MovementsScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const { movements, categoryCatalog, budget } = useContainer();
  const dataVersion = useAppStore((s) => s.dataVersion);
  const today = budget.today();
  const [month, setMonth] = useState(monthOf(today));
  const [filter, setFilter] = useState<Filter>('TODOS');
  const [items, setItems] = useState<Movement[]>([]);
  const [loaded, setLoaded] = useState(false);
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
      movements.page(userId, { month, type: filter === 'TODOS' ? undefined : filter, after, limit: PAGE_SIZE }),
    [filter, month, movements, userId],
  );

  useEffect(() => {
    let alive = true;
    query(null).then((page) => {
      if (!alive) return;
      cursor.current = page.nextCursor;
      setItems(page.items);
      setLoaded(true);
    });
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
    let lastDate = '';
    for (const m of items) {
      if (m.date !== lastDate) out.push({ kind: 'day', date: m.date });
      lastDate = m.date;
      out.push({ kind: 'movement', movement: m });
    }
    return out;
  }, [items]);

  const openMovement = useCallback((id: number) => router.push(`/registrar?id=${id}`), []);
  const yesterday = addDays(today, -1);
  const totals = meta?.totals;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.sm }}>
        <MonthPicker month={month} current={monthOf(today)} onChange={setMonth} />
        {totals && (
          <Row style={{ justifyContent: 'space-between' }}>
            <AppText variant="caption" muted money>Ingresos {formatMoney(totals.incomeCents)}</AppText>
            <AppText variant="caption" muted money>Gastos {formatMoney(totals.expenseCents)}</AppText>
            <AppText variant="caption" money>Balance {formatMoney(totals.incomeCents - totals.expenseCents)}</AppText>
          </Row>
        )}
        <Choice
          options={[{ value: 'TODOS', label: 'Todos' }, { value: 'GASTO', label: 'Gastos' }, { value: 'INGRESO', label: 'Ingresos' }] as const}
          value={filter}
          onChange={setFilter}
        />
        <FirstTimeHint hintKey="movimientos" text="Toca un movimiento para editarlo o eliminarlo. Cambia de mes con las flechas." />
      </View>
      <FlashList
        data={rows}
        keyExtractor={(r) => (r.kind === 'day' ? `d-${r.date}` : `m-${r.movement.id}`)}
        getItemType={(r) => r.kind}
        renderItem={({ item }) =>
          item.kind === 'day' ? (
            <AppText variant="label" muted style={{ paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.xs, textTransform: 'capitalize' }}>
              {dayLabel(item.date, today, yesterday)}
            </AppText>
          ) : (
            <MovementRow movement={item.movement} category={meta?.categories.get(item.movement.categoryId ?? -1)} onPress={openMovement} />
          )
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingBottom: 120 }}
        ListEmptyComponent={
          loaded ? (
            <EmptyState
              icon="format-list-bulleted"
              title="Sin movimientos este mes"
              body="Registra un gasto o ingreso con el botón + de abajo."
              action={{ label: 'Registrar', onPress: () => router.push('/registrar') }}
            />
          ) : null
        }
      />
    </SafeAreaView>
  );
};
