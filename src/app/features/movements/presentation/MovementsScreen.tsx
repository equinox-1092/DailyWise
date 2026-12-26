import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { addDays, monthOf } from '@/app/shared/domain/calendar';
import { makePager, type Pager } from '@/app/shared/domain/pager';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import type { Movement } from '@/app/features/movements/domain/movement';
import type { MovementCursor } from '@/app/features/movements/domain/movement-repository';
import { type MovementSearch, movementSearch } from '@/app/features/movements/domain/movement-search';
import { t } from '@/app/shared/i18n';
import { AmountText } from '@/app/shared/presentation/components/amount-text';
import { EmptyState, LoadError } from '@/app/shared/presentation/components/feedback';
import { FirstTimeHint, TabHeader } from '@/app/main/session/shell-ui';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { MonthPicker } from '@/app/shared/presentation/components/month-picker';
import { AppText, Card, Chip, IconButton, Row, ScrollEdge, useTabBarSpace } from '@/app/shared/presentation/components/primitives';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { dayLabel, formatMoney } from '@/app/shared/presentation/format/format';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useLoadWhenSeen, useToday } from '@/app/main/session/container-context';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { MovementRow } from './MovementRow';
import { useRepeat } from './use-repeat';

const EMPTY_ART = require('../../../../../assets/images/empty-movements.webp');

const PAGE_SIZE = 50;
/** Espera a que se deje de escribir antes de buscar. */
const SEARCH_DELAY = 250;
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
  const bottom = useTabBarSpace();
  const scrolled = useSharedValue(0);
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
  // `text` es lo escrito; `search`, lo que ya se busca. Buscando se ignora el mes: se busca en todo el historial.
  const [text, setText] = useState('');
  const [found, setFound] = useState<MovementSearch | null>(null);
  if (pendientes !== opened) {
    setOpened(pendientes);
    if (pendientes) {
      setFilter('PENDIENTES');
      setText('');
      setFound(null);
    }
  }
  const searching = text.trim() !== '';
  const search = searching ? found : null;
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(searchTimer.current), []);
  const showPending = filter === 'PENDIENTES';
  const [items, setItems] = useState<Movement[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const pager = useRef<Pager | null>(null);
  const loadWhenSeen = useLoadWhenSeen();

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
        ...(search ? { search } : { month }),
        ...(filter === 'INGRESO' ? { type: filter } : typeof filter === 'number' && { categoryId: filter }),
        after,
        limit: PAGE_SIZE,
      }),
    [filter, month, movements, search, userId],
  );

  useEffect(() => {
    const current = makePager(query, {
      page: (page, first) => {
        setItems((prev) => (first ? page : [...prev, ...page]));
        setLoaded(true);
        setFailed(false);
      },
      fail: () => setFailed(true),
    });
    pager.current = current;
    const cancel = loadWhenSeen(current.next);
    return () => {
      cancel();
      current.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, dataVersion]);

  const loadMore = useCallback(() => void pager.current?.next(), []);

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

  const repeat = useRepeat();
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

  const onSearch = (value: string) => {
    setText(value);
    if (showPending) setFilter(null);
    clearTimeout(searchTimer.current);
    const names = [...(meta?.categories.values() ?? [])].map((x) => ({ id: x.id, name: categoryLabel(x.name) }));
    const next = movementSearch(value, names);
    if (next) searchTimer.current = setTimeout(() => setFound(next), SEARCH_DELAY);
    else setFound(null);
  };

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.xs }}>
      {!searching && (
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
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page }} contentContainerStyle={{ paddingHorizontal: space.page, gap: space.sm }}>
        <Chip label={t('Todos')} selected={filter === null} onPress={() => setFilter(null)} />
        {!searching && (pendingCount > 0 || showPending) && (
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
        <FirstTimeHint hintKey="repetir" text={t('Toca para editar. Desliza a la izquierda para eliminar o a la derecha para repetirlo hoy.')} />
      )}
      {!searching && (filter === null || showPending) && renderPending(showPending, () => setFilter('PENDIENTES'))}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      <TabHeader title={t('Movimientos')} />
      <View style={{ paddingHorizontal: space.page, paddingBottom: space.sm }}>
        <TextField
          label={t('Buscar en todos tus movimientos')}
          hideLabel
          icon="magnify"
          placeholder={t('Buscar por texto o monto')}
          value={text}
          onChangeText={onSearch}
          maxLength={80}
          autoCorrect={false}
          returnKeyType="search"
          right={text !== '' && <IconButton icon="close" label={t('Borrar búsqueda')} onPress={() => onSearch('')} />}
        />
      </View>
      <View style={{ flex: 1 }}>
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
                <MovementRow movement={item.movement} category={meta?.categories.get(item.movement.categoryId ?? -1)} onPress={openMovement} onDelete={remove} onRepeat={repeat} />
              </View>
            )
          }
          onEndReached={showPending ? undefined : loadMore}
          onEndReachedThreshold={0.5}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          onScroll={(e) => scrolled.set(e.nativeEvent.contentOffset.y)}
          contentContainerStyle={{ paddingHorizontal: space.page, paddingBottom: bottom }}
          ListHeaderComponent={header}
          ListFooterComponent={failed && rows.length > 0 ? <LoadError text={t('No pudimos cargar más movimientos.')} onRetry={loadMore} /> : null}
          ListEmptyComponent={
            showPending ? null : failed ? (
              <LoadError text={t('No pudimos cargar tus movimientos.')} onRetry={loadMore} />
            ) : !loaded ? (
              <View style={{ paddingTop: space.md }}>
                <Skeleton parts={['row', 'row', 'row', 'row', 'row']} gap={space.sm} />
              </View>
            ) : searching ? (
              <EmptyState icon="magnify" title={t('Sin resultados')} body={t('Prueba otra palabra, un monto o quita el filtro.')} />
            ) : filter !== null ? (
              <EmptyState icon="filter-outline" title={t('Nada con este filtro')} body={t('Prueba otra categoría u otro mes.')} />
            ) : (
              <EmptyState
                icon="receipt-text-outline"
                art={EMPTY_ART}
                title={t('Sin movimientos este mes')}
                body={t('Registra el primero con +.')}
                action={{ label: t('Registrar'), onPress: () => router.push('/registrar') }}
              />
            )
          }
        />
        <ScrollEdge y={scrolled} />
      </View>
    </SafeAreaView>
  );
};
