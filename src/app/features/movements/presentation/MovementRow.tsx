import * as Haptics from 'expo-haptics';
import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import type { Category } from '@/app/features/categories/domain/category';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import type { Movement, Necessity } from '@/app/features/movements/domain/movement';
import { newRequestId } from '@/app/shared/domain/request-id';
import { t } from '@/app/shared/i18n';
import { AppText, Icon, IconTile, Press, PressCard, Row, SwipeAction } from '@/app/shared/presentation/components/primitives';
import { formatMoney, timeLabel } from '@/app/shared/presentation/format/format';
import { type Palette, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { NECESSITY_LABEL } from './labels';

/** Cada una con su forma, no solo su color: se distinguen sin ver el tono. */
const necessityLook = (c: Palette, n: Necessity) =>
  ({
    NECESARIO: { icon: 'check-circle-outline', color: c.good },
    OPCIONAL: { icon: 'minus-circle-outline', color: c.warn },
    INNECESARIO: { icon: 'alert-circle-outline', color: c.bad },
  })[n];

interface RowProps {
  movement: Movement;
  category: Category | undefined;
  onPress: (id: number) => void;
  /** Con él, la fila se desliza a la izquierda para eliminar. Al editar también se puede. */
  onDelete?: (movement: Movement) => void;
  /** Con él, se desliza a la derecha para registrarla otra vez hoy. Un pago fijo no se repite. */
  onRepeat?: (id: number, requestId: string) => void;
}

/** Fila memorizada: al paginar solo se renderizan las filas nuevas. */
export const MovementRow = memo(({ movement, category, onPress, onDelete, onRepeat }: RowProps) => {
  const c = useTheme();
  // Una clave cada vez que se abre: dos toques seguidos registran uno solo.
  const [requestId, setRequestId] = useState(newRequestId);
  const repeat = onRepeat && movement.fixedOccurrenceId === null ? () => onRepeat(movement.id, `${requestId}-${movement.id}`) : undefined;
  const isIncome = movement.type === 'INGRESO';
  const name = isIncome ? t('Ingreso') : category ? categoryLabel(category.name) : t('Gasto');
  const title = movement.description || name;
  const amount = `${isIncome ? '+' : '−'}${formatMoney(movement.amountCents)}`;
  const necessity = movement.necessity && t(NECESSITY_LABEL[movement.necessity]);
  const look = movement.necessity && necessityLook(c, movement.necessity);
  const row = (
    <PressCard
      accessibilityLabel={[title, name !== title && name, amount, necessity, t('Toca para editar')].filter(Boolean).join(', ')}
      accessibilityActions={onDelete && [{ name: 'delete', label: t('Eliminar') }, ...(repeat ? [{ name: 'repeat', label: t('Repetir hoy') }] : [])]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'delete') return onDelete?.(movement);
        repeat?.();
        setRequestId(newRequestId());
      }}
      onPress={() => onPress(movement.id)}
      style={s.row}
    >
      <IconTile icon={isIncome ? 'arrow-down' : (category?.icon ?? 'shape-outline')} tone={isIncome ? 'good' : 'neutral'} />
      <View style={{ flex: 1 }}>
        <Row gap={space.xs + 2}>
          <AppText variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
            {title}
          </AppText>
          {look && <Icon name={look.icon} size={16} color={look.color} />}
        </Row>
        <AppText variant="caption" muted numberOfLines={1}>
          {name !== title && `${name}, `}
          {timeLabel(movement.createdAt)}
        </AppText>
      </View>
      <AppText variant="heading" money color={isIncome ? c.good : c.text}>
        {amount}
      </AppText>
    </PressCard>
  );
  if (!onDelete) return row;
  return (
    <ReanimatedSwipeable
      friction={1.6}
      leftThreshold={40}
      rightThreshold={40}
      overshootFriction={8}
      containerStyle={s.swipe}
      onSwipeableWillOpen={() => {
        void Haptics.selectionAsync().catch(() => undefined);
        setRequestId(newRequestId());
      }}
      renderLeftActions={
        repeat &&
        ((_, x, swipe) => (
          <SwipeAction x={x} side="left">
            <Press
              accessibilityLabel={t('Repetir hoy')}
              onPress={() => {
                swipe.close();
                repeat();
              }}
              style={[s.action, s.repeat, { backgroundColor: c.primary }]}
            >
              <Icon name="repeat" size={20} color={c.onPrimary} />
              <AppText variant="caption" color={c.onPrimary}>
                {t('Repetir')}
              </AppText>
            </Press>
          </SwipeAction>
        ))
      }
      renderRightActions={(_, x) => (
        <SwipeAction x={x} side="right">
          <Press accessibilityLabel={t('Eliminar')} onPress={() => onDelete(movement)} style={[s.action, s.remove, { backgroundColor: c.bad }]}>
            <Icon name="trash-can-outline" size={20} color={c.onBad} />
            <AppText variant="caption" color={c.onBad}>
              {t('Eliminar')}
            </AppText>
          </Press>
        </SwipeAction>
      )}
    >
      {row}
    </ReanimatedSwipeable>
  );
});
MovementRow.displayName = 'MovementRow';

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', padding: space.md },
  swipe: { overflow: 'visible' },
  action: { flex: 1, width: 88, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: 2 },
  repeat: { marginRight: space.sm },
  remove: { marginLeft: space.sm },
});
