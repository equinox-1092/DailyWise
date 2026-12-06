import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Category } from '@/app/features/categories/domain/category';
import type { Movement } from '@/app/features/movements/domain/movement';
import { AppText, Icon } from '@/app/shared/presentation/components/primitives';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { METHOD_LABEL, NECESSITY_LABEL } from './labels';
import { radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';


/** Fila memorizada: al paginar solo se renderizan las filas nuevas. */
export const MovementRow = memo(
  ({ movement, category, onPress }: { movement: Movement; category: Category | undefined; onPress: (id: number) => void }) => {
    const c = useTheme();
    const isIncome = movement.type === 'INGRESO';
    const title = movement.description || category?.name || (isIncome ? 'Ingreso' : 'Gasto');
    const meta = [isIncome ? 'Ingreso' : category?.name, METHOD_LABEL[movement.paymentMethod], movement.necessity && NECESSITY_LABEL[movement.necessity]]
      .filter(Boolean)
      .join(' · ');
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${isIncome ? 'ingreso' : 'gasto'} de ${formatMoney(movement.amountCents)}. Toca para editar.`}
        onPress={() => onPress(movement.id)}
        style={({ pressed }) => [s.row, { backgroundColor: pressed ? c.surfaceAlt : c.surface }]}
      >
        <View style={[s.icon, { backgroundColor: isIncome ? c.goodSoft : c.surfaceAlt }]}>
          <Icon name={isIncome ? 'arrow-down' : (category?.icon ?? 'shape-outline')} size={20} color={isIncome ? c.income : c.text} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText numberOfLines={1}>{title}</AppText>
          <AppText variant="caption" muted numberOfLines={1}>
            {meta}
          </AppText>
        </View>
        <AppText variant="heading" money color={isIncome ? c.income : c.expense}>
          {isIncome ? '+' : '−'}
          {formatMoney(movement.amountCents)}
        </AppText>
      </Pressable>
    );
  },
);
MovementRow.displayName = 'MovementRow';

const s = StyleSheet.create({
  row: {
    minHeight: TOUCH + 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  icon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
