import * as Haptics from 'expo-haptics';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import ReanimatedSwipeable, { SwipeDirection, type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import type { Category } from '@/app/features/categories/domain/category';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import type { PendingItem } from '@/app/features/detections/application/detections';
import { missingFields } from '@/app/features/detections/domain/pending-movement';
import { useToday } from '@/app/main/session/container-context';
import { addDays, limaToday } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { Pill } from '@/app/shared/presentation/components/feedback';
import { AppText, Icon, type IconName, IconTile, PressCard, SwipeAction, Wrap } from '@/app/shared/presentation/components/primitives';
import { dayLabel, formatMoney, timeLabel } from '@/app/shared/presentation/format/format';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { missingText, SOURCE } from './labels';

const SIGN = { INGRESO: '+', GASTO: '−' };

interface HintProps {
  x: SharedValue<number>;
  side: 'left' | 'right';
  icon: IconName;
  label: string;
  bg: string;
  fg: string;
}

/** Lo que aparece detrás de la tarjeta al deslizarla. */
const SwipeHint = ({ x, side, icon, label, bg, fg }: HintProps) => (
  <SwipeAction x={x} side={side} style={[s.hint, { backgroundColor: bg, alignItems: side === 'right' ? 'flex-end' : 'flex-start' }]}>
    <View style={s.hintBody}>
      <Icon name={icon} size={20} color={fg} />
      <AppText variant="caption" color={fg}>
        {label}
      </AppText>
    </View>
  </SwipeAction>
);

interface Props {
  item: PendingItem;
  category: Category | undefined;
  /** null: sin selección múltiple. */
  selected: boolean | null;
  onPress: (id: number) => void;
  onLongPress: (id: number) => void;
  onConfirm: (item: PendingItem) => void;
  onDiscard: (id: number) => void;
}

/** Deslizar a la derecha confirma, si ya no falta nada; a la izquierda descarta. Lo mismo, como acciones de accesibilidad. */
export const PendingCard = ({ item, category, selected, onPress, onLongPress, onConfirm, onDiscard }: Props) => {
  const c = useTheme();
  const today = useToday();
  const swipe = useRef<SwipeableMethods>(null);
  const { pending, draft } = item;
  const source = SOURCE[pending.source];
  const missing = missingFields(draft);
  const ready = missing.length === 0;
  const title = pending.counterparty ?? (pending.type === 'INGRESO' ? t('Ingreso') : pending.type === 'GASTO' ? t('Gasto') : t('Movimiento'));
  const amount = `${pending.type ? SIGN[pending.type] : ''}${formatMoney(pending.amountCents)}`;
  const when = `${t(source.label)} · ${dayLabel(limaToday(pending.notifiedAt), today, addDays(today, -1))}, ${timeLabel(pending.notifiedAt)}`;
  const state = ready ? (category ? t('Sugerida: {name}', { name: categoryLabel(category.name) }) : t('Listo para confirmar')) : missingText(missing);

  const card = (
    <PressCard
      accessibilityRole={selected === null ? 'button' : 'checkbox'}
      accessibilityState={selected === null ? undefined : { checked: selected }}
      accessibilityLabel={[title, amount, when, state, pending.possibleDuplicate && t('Posible duplicado')].filter(Boolean).join(', ')}
      accessibilityActions={[...(ready ? [{ name: 'confirm', label: t('Confirmar') }] : []), { name: 'discard', label: t('Descartar') }]}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'confirm' ? onConfirm(item) : onDiscard(pending.id))}
      onPress={() => onPress(pending.id)}
      onLongPress={() => onLongPress(pending.id)}
      style={[s.card, selected && { borderColor: c.primary }]}
    >
      <View style={s.top}>
        {selected === null ? (
          <IconTile icon={source.icon} tone="primary" />
        ) : (
          <View style={s.mark}>
            <Icon name={selected ? 'check-circle' : 'circle-outline'} size={24} color={selected ? c.primary : c.borderStrong} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <AppText variant="heading" numberOfLines={1}>
            {title}
          </AppText>
          <AppText variant="caption" muted>
            {when}
          </AppText>
        </View>
        <AppText variant="heading" money color={pending.type === 'INGRESO' ? c.good : c.text}>
          {amount}
        </AppText>
      </View>
      <Wrap>
        <Pill tone={ready ? 'good' : 'warn'} icon={ready ? 'check' : 'pencil-outline'} text={state} />
        {pending.possibleDuplicate && <Pill tone="neutral" icon="content-copy" text={t('Posible duplicado')} />}
      </Wrap>
    </PressCard>
  );
  if (selected !== null) return card;
  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={1.6}
      overshootFriction={8}
      leftThreshold={72}
      rightThreshold={72}
      containerStyle={s.swipe}
      renderLeftActions={ready ? (_, x) => <SwipeHint x={x} side="left" icon="check" label={t('Confirmar')} bg={c.good} fg={c.onGood} /> : undefined}
      renderRightActions={(_, x) => <SwipeHint x={x} side="right" icon="trash-can-outline" label={t('Descartar')} bg={c.bad} fg={c.onBad} />}
      onSwipeableWillOpen={() => void Haptics.selectionAsync().catch(() => undefined)}
      onSwipeableOpen={(direction) => {
        // Vuelve a su sitio: si la acción falla o pide revisar, la tarjeta sigue ahí.
        swipe.current?.close();
        if (direction === SwipeDirection.RIGHT) onConfirm(item);
        else onDiscard(pending.id);
      }}
    >
      {card}
    </ReanimatedSwipeable>
  );
};

const s = StyleSheet.create({
  card: { padding: space.md, gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  mark: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  swipe: { overflow: 'visible' },
  hint: { flex: 1, borderRadius: radius.lg, justifyContent: 'center' },
  hintBody: { width: 88, alignItems: 'center', gap: 2 },
});
