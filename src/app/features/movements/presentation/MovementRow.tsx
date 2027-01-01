import * as Haptics from 'expo-haptics';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import type { Category } from '@/app/features/categories/domain/category';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import { type Movement, type Necessity, titleOf } from '@/app/features/movements/domain/movement';
import { newRequestId } from '@/app/shared/domain/request-id';
import { t } from '@/app/shared/i18n';
import { useToday } from '@/app/main/session/container-context';
import { AppText, Icon, Press, Row, SwipeAction } from '@/app/shared/presentation/components/primitives';
import { formatMoney, timeLabel } from '@/app/shared/presentation/format/format';
import { type Palette, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { NECESSITY_LABEL } from './labels';

/** Solo se marca lo que no era necesario. Cada marca tiene su forma, no solo su color. */
const necessityLook = (c: Palette, n: Necessity | null) => (n === 'OPCIONAL' ? { icon: 'help-rhombus-outline', color: c.warn } : n === 'INNECESARIO' ? { icon: 'close-octagon-outline', color: c.bad } : null);

interface RowProps {
  movement: Movement;
  category: Category | undefined;
  onPress: (id: number) => void;
  /** Con él, la fila se desliza a la izquierda para eliminar. Al editar también se puede. */
  onDelete?: (movement: Movement) => void;
  /** Con él, se desliza a la derecha para registrarla otra vez hoy. Un pago fijo no se repite. */
  onRepeat?: (id: number, requestId: string) => void;
  /** Lugar en el grupo de su día: redondea las puntas y separa las filas. Sin él, la fila va dentro de una tarjeta. */
  first?: boolean;
  last?: boolean;
  /** El icono va en un disco (Inicio). */
  disc?: boolean;
  /** Lo que se ve en lugar del monto, y lo que lee TalkBack, cuando los montos están ocultos. */
  masked?: { text: string; spoken: string };
}

/** Fila memorizada: al paginar solo se renderizan las filas nuevas. */
export const MovementRow = memo(({ movement, category, onPress, onDelete, onRepeat, first, last, disc, masked }: RowProps) => {
  const c = useTheme();
  // Una clave cada vez que se abre: dos toques seguidos registran uno solo.
  const [requestId, setRequestId] = useState(newRequestId);
  const repeat = onRepeat && movement.fixedOccurrenceId === null ? () => onRepeat(movement.id, `${requestId}-${movement.id}`) : undefined;
  const isIncome = movement.type === 'INGRESO';
  // Se anotó con el reloj del teléfono adelantado.
  const future = movement.date > useToday();
  const name = isIncome ? t('Ingreso') : category ? categoryLabel(category.name) : t('Gasto');
  const title = titleOf(movement) || name;
  const amount = masked?.text ?? `${isIncome ? '+' : ''}${formatMoney(movement.amountCents)}`;
  const spoken = masked?.spoken ?? amount;
  const necessity = movement.necessity && t(NECESSITY_LABEL[movement.necessity]);
  const look = necessityLook(c, movement.necessity);
  const [pressed, setPressed] = useState(false);
  const row = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, name !== title && name, isIncome ? spoken : t('Gasto de {amount}', { amount: spoken }), necessity, future && t('Fecha futura: aún no cuenta'), t('Toca para editar')].filter(Boolean).join(', ')}
      accessibilityActions={onDelete && [{ name: 'delete', label: t('Eliminar') }, ...(repeat ? [{ name: 'repeat', label: t('Repetir hoy') }] : [])]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'delete') return onDelete?.(movement);
        repeat?.();
        setRequestId(newRequestId());
      }}
      onPress={() => onPress(movement.id)}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[s.row, { backgroundColor: pressed ? c.surfaceAlt : c.surface }, first && s.first, last && s.last]}
    >
      <View style={disc && [s.disc, { backgroundColor: c.surfaceAlt }]}>
        <Icon name={isIncome ? 'arrow-down' : (category?.icon ?? 'shape-outline')} size={disc ? 22 : 24} color={isIncome ? c.good : disc ? c.text : c.textMuted} />
      </View>
      <View style={{ flex: 1 }}>
        <Row gap={space.xs + 2}>
          <AppText variant="row" numberOfLines={1} style={{ flexShrink: 1 }}>
            {title}
          </AppText>
          {look && <Icon name={look.icon} size={16} color={look.color} />}
        </Row>
        <AppText variant="note" muted numberOfLines={1}>
          {name !== title && `${name}, `}
          {future ? t('Fecha futura') : timeLabel(movement.createdAt)}
        </AppText>
      </View>
      <AppText variant="heading" money color={isIncome ? c.good : c.text}>
        {amount}
      </AppText>
      {first === false && <View style={[s.divider, { backgroundColor: c.border }]} />}
    </Pressable>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingHorizontal: space.lg, paddingVertical: space.sm },
  disc: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  divider: { position: 'absolute', top: 0, left: space.lg, right: space.lg, height: 1 },
  swipe: { overflow: 'visible' },
  action: { flex: 1, width: 88, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: 2 },
  repeat: { marginRight: space.sm },
  remove: { marginLeft: space.sm },
});
