import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import type { Category } from '@/app/features/categories/domain/category';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import type { Movement, Necessity } from '@/app/features/movements/domain/movement';
import { t } from '@/app/shared/i18n';
import { AppText, Icon, IconTile, Press, PressCard, Row, SwipeAction } from '@/app/shared/presentation/components/primitives';
import { formatMoney, timeLabel } from '@/app/shared/presentation/format/format';
import { type Palette, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { NECESSITY_LABEL } from './labels';

const necessityColor = (c: Palette, n: Necessity) => ({ NECESARIO: c.good, OPCIONAL: c.warn, INNECESARIO: c.bad })[n];

interface RowProps {
  movement: Movement;
  category: Category | undefined;
  onPress: (id: number) => void;
  /** Con él, la fila se desliza a la izquierda para eliminar. Al editar también se puede. */
  onDelete?: (movement: Movement) => void;
}

/** Fila memorizada: al paginar solo se renderizan las filas nuevas. */
export const MovementRow = memo(({ movement, category, onPress, onDelete }: RowProps) => {
  const c = useTheme();
  const isIncome = movement.type === 'INGRESO';
  const name = isIncome ? t('Ingreso') : category ? categoryLabel(category.name) : t('Gasto');
  const title = movement.description || name;
  const amount = `${isIncome ? '+' : '−'}${formatMoney(movement.amountCents)}`;
  const necessity = movement.necessity && t(NECESSITY_LABEL[movement.necessity]);
  const row = (
    <PressCard
      accessibilityLabel={[title, name !== title && name, amount, necessity, t('Toca para editar')].filter(Boolean).join(', ')}
      accessibilityActions={onDelete && [{ name: 'delete', label: t('Eliminar') }]}
      onAccessibilityAction={() => onDelete?.(movement)}
      onPress={() => onPress(movement.id)}
      style={s.row}
    >
      <IconTile icon={isIncome ? 'arrow-down' : (category?.icon ?? 'shape-outline')} tone={isIncome ? 'good' : 'neutral'} />
      <View style={{ flex: 1 }}>
        <Row gap={space.xs + 2}>
          <AppText variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
            {title}
          </AppText>
          {movement.necessity && <View style={[s.dot, { backgroundColor: necessityColor(c, movement.necessity) }]} />}
        </Row>
        <AppText variant="caption" muted numberOfLines={1}>
          {name !== title && `${name} · `}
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
      rightThreshold={40}
      overshootFriction={8}
      containerStyle={s.swipe}
      renderRightActions={(_, x) => (
        <SwipeAction x={x} side="right">
          <Press accessibilityLabel={t('Eliminar')} onPress={() => onDelete(movement)} style={[s.remove, { backgroundColor: c.bad }]}>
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
  dot: { width: 8, height: 8, borderRadius: radius.pill },
  swipe: { overflow: 'visible' },
  remove: { flex: 1, width: 88, marginLeft: space.sm, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
