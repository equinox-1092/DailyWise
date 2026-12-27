import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { addDays, monthOf } from '@/app/shared/domain/calendar';
import { makePager, type Pager } from '@/app/shared/domain/pager';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import type { Movement } from '@/app/features/movements/domain/movement';
import type { MovementCursor } from '@/app/features/movements/domain/movement-repository';
import { type MovementSearch, movementSearch } from '@/app/features/movements/domain/movement-search';
import { t } from '@/app/shared/i18n';
import { BigAmount } from '@/app/shared/presentation/components/day-ring';
import { EmptyState, LoadError, ProgressBar, Sheet } from '@/app/shared/presentation/components/feedback';
import { FirstTimeHint, TabHeader } from '@/app/main/session/shell-ui';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { MonthSheet } from '@/app/shared/presentation/components/month-picker';
import { AppText, Button, Chip, IconButton, Row, ScrollEdge, useTabBarSpace, Wrap } from '@/app/shared/presentation/components/primitives';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, longDate, monthTitle, weekdayDate } from '@/app/shared/presentation/format/format';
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
type ListItem = { kind: 'day'; date: string; cents: number | null } | { kind: 'movement'; movement: Movement; first: boolean; last: boolean };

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
  // La búsqueda ocupa la cabecera solo cuando se abre.
  const [finding, setFinding] = useState(false);
  if (pendientes !== opened) {
    setOpened(pendientes);
    if (pendientes) {
      setFilter('PENDIENTES');
      setFinding(false);
      setText('');
      setFound(null);
    }
  }
  const [picking, setPicking] = useState<'MES' | 'FILTRO' | null>(null);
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
    // Con una página llena puede haber más del último día: su total saldría corto y no se muestra.
    const more = items.length % PAGE_SIZE === 0;
    for (let i = 0; i < items.length; ) {
      const { date } = items[i];
      let end = i;
      while (end < items.length && items[end].date === date) end += 1;
      const day = items.slice(i, end);
      const cents = day.reduce((sum, m) => sum + (m.type === 'GASTO' ? m.amountCents : 0), 0);
      out.push({ kind: 'day', date, cents: cents === 0 || (more && end === items.length) ? null : cents });
      day.forEach((movement, j) => out.push({ kind: 'movement', movement, first: j === 0, last: j === day.length - 1 }));
      i = end;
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

  const closeSearch = () => {
    onSearch('');
    setFinding(false);
  };

  const current = monthOf(today);
  const left = totals ? totals.incomeCents - totals.expenseCents : 0;
  const active = filter === 'PENDIENTES' ? t('Por confirmar') : filter === 'INGRESO' ? t('Ingresos') : filter === null ? null : categoryLabel(meta?.categories.get(filter)?.name ?? '');
  const dayTitle = (date: string) => (date === today ? t('Hoy') : date === yesterday ? t('Ayer') : searching ? longDate(date, today) : weekdayDate(date));
  /** Sin ingresos no hay "lo que queda": manda lo gastado. */
  const figure =
    totals && totals.incomeCents === 0
      ? { label: t('Gastaste este mes'), cents: totals.expenseCents }
      : left < 0
        ? { label: t('Gastaste de más'), cents: -left }
        : { label: month === current ? t('Te queda del mes') : t('Te quedó del mes'), cents: left };

  const header = (
    <View style={{ gap: space.lg, paddingBottom: space.xs }}>
      {!finding && !showPending && totals && (
        <View style={{ gap: space.md }}>
          <View style={{ alignItems: 'center', gap: 2, paddingTop: space.sm }}>
            <AppText muted>{figure.label}</AppText>
            <BigAmount text={formatMoney(figure.cents)} size={40} color={left < 0 && totals.incomeCents > 0 ? c.bad : undefined} live />
          </View>
          {totals.incomeCents > 0 && (
            <View style={{ gap: space.sm }}>
              <ProgressBar ratio={totals.expenseCents / totals.incomeCents} light={left < 0 ? 'ROJO' : undefined} />
              <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 0 }}>
                <AppText variant="note" money>
                  {t('Gastaste {amount}', { amount: formatMoney(totals.expenseCents) })}
                </AppText>
                <AppText variant="note" muted money>
                  {t('de {amount}', { amount: formatMoney(totals.incomeCents) })}
                </AppText>
              </Row>
            </View>
          )}
        </View>
      )}
      {active !== null && (
        <Wrap>
          <Chip accessibilityRole="button" accessibilityLabel={t('Quitar el filtro {name}', { name: active })} label={active} icon="close" selected onPress={() => setFilter(null)} />
        </Wrap>
      )}
      {showPending ? (
        <FirstTimeHint hintKey="pendientes" text={t('Desliza a la izquierda para descartar. A la derecha, para confirmar si no falta nada.')} />
      ) : (
        items.length > 0 && !finding && <FirstTimeHint hintKey="repetir" text={t('Desliza a la izquierda para eliminar o a la derecha para repetirlo hoy.')} />
      )}
      {!finding && (filter === null || showPending) && renderPending(showPending, () => setFilter('PENDIENTES'))}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      {finding ? (
        <View style={{ paddingHorizontal: space.page, paddingBottom: space.sm }}>
          <Row gap={space.xs} style={{ minHeight: 56, marginLeft: -space.md }}>
            <IconButton icon="arrow-left" label={t('Cerrar la búsqueda')} onPress={closeSearch} />
            <AppText variant="title" accessibilityRole="header">
              {t('Buscar')}
            </AppText>
          </Row>
          <TextField
            label={t('Texto o monto')}
            icon="magnify"
            value={text}
            onChangeText={onSearch}
            maxLength={80}
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            hint={t('Busca en todos tus meses')}
            right={text !== '' && <IconButton icon="close" label={t('Borrar búsqueda')} onPress={() => onSearch('')} />}
          />
        </View>
      ) : (
        <TabHeader
          title={monthTitle(month, current)}
          titleHint={t('Cambiar de mes')}
          onTitle={() => setPicking('MES')}
          right={
            <>
              <IconButton icon="magnify" label={t('Buscar')} onPress={() => setFinding(true)} />
              <IconButton icon="tune-variant" label={t('Filtrar')} color={filter === null ? undefined : c.primary} onPress={() => setPicking('FILTRO')} />
            </>
          }
        />
      )}
      <View style={{ flex: 1 }}>
        <FlashList
          data={finding && !searching ? [] : rows}
          keyExtractor={(r) => (r.kind === 'day' ? `d-${r.date}` : `m-${r.movement.id}`)}
          getItemType={(r) => r.kind}
          renderItem={({ item }) =>
            item.kind === 'day' ? (
              <Row style={{ justifyContent: 'space-between', paddingTop: space.lg, paddingBottom: space.sm, paddingHorizontal: space.xs }}>
                <AppText variant="label" accessibilityRole="header">
                  {dayTitle(item.date)}
                </AppText>
                {item.cents !== null && (
                  <AppText variant="note" muted money>
                    {formatMoney(item.cents)}
                  </AppText>
                )}
              </Row>
            ) : (
              <MovementRow
                movement={item.movement}
                first={item.first}
                last={item.last}
                category={meta?.categories.get(item.movement.categoryId ?? -1)}
                onPress={openMovement}
                onDelete={remove}
                onRepeat={repeat}
              />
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
            showPending || (finding && !searching) ? null : failed ? (
              <LoadError text={t('No pudimos cargar tus movimientos.')} onRetry={loadMore} />
            ) : !loaded ? (
              <View style={{ paddingTop: space.md }}>
                <Skeleton parts={['figure', 'group', 'group']} />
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
      <MonthSheet
        visible={picking === 'MES'}
        month={month}
        current={current}
        onClose={() => setPicking(null)}
        onPick={(m) => {
          setMonth(m);
          setPicking(null);
        }}
      />
      <Sheet visible={picking === 'FILTRO'} onClose={() => setPicking(null)} title={t('Ver solo')}>
        <Wrap>
          <Chip label={t('Todos')} selected={filter === null} onPress={() => setFilter(null)} />
          {(pendingCount > 0 || showPending) && (
            <Chip label={t('Por confirmar, {n}', { n: pendingCount })} icon="cellphone-check" selected={showPending} onPress={() => setFilter('PENDIENTES')} />
          )}
          <Chip label={t('Ingresos')} icon="cash-plus" selected={filter === 'INGRESO'} onPress={() => setFilter('INGRESO')} />
        </Wrap>
        <AppText variant="label">{t('Categoría')}</AppText>
        <Wrap>
          {categories.map((x) => (
            <Chip key={x.id} label={categoryLabel(x.name)} icon={x.icon} selected={filter === x.id} onPress={() => setFilter(x.id)} />
          ))}
        </Wrap>
        <Button label={t('Ver movimientos')} onPress={() => setPicking(null)} />
      </Sheet>
    </SafeAreaView>
  );
};
