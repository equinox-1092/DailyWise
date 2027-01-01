import type { ReactNode } from 'react';
import type { Category } from '@/app/features/categories/domain/category';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import { type Movement, titleOf } from '@/app/features/movements/domain/movement';
import { t } from '@/app/shared/i18n';
import { Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, ListGroup, ListRow } from '@/app/shared/presentation/components/primitives';
import { formatMoney, longDate, timeLabel } from '@/app/shared/presentation/format/format';

/** Antes de guardar un pago leído: ya hay otro igual ese día. Decide el usuario. */
export const SimilarSheet = ({
  visible,
  similar,
  category,
  today,
  sameLabel,
  onSame,
  other,
  onClose,
}: {
  visible: boolean;
  similar: Movement | null;
  category: Category | undefined;
  today: string;
  sameLabel: string;
  onSame: () => void;
  /** Botón que guarda de todos modos. */
  other: ReactNode;
  onClose: () => void;
}) => (
  <Sheet visible={visible && similar !== null} onClose={onClose} title={t('¿Ya lo anotaste?')}>
    {similar && (
      <>
        <AppText muted>
          {similar.date === today ? t('Tienes otro por el mismo monto hoy') : t('Tienes otro por el mismo monto el {date}', { date: longDate(similar.date, today, 'short') })}
        </AppText>
        <ListGroup>
          <ListRow
            icon={similar.type === 'INGRESO' ? 'arrow-down' : (category?.icon ?? 'shape-outline')}
            title={titleOf(similar) || (category ? categoryLabel(category.name) : similar.type === 'INGRESO' ? t('Ingreso') : t('Gasto'))}
            detail={timeLabel(similar.createdAt)}
            value={formatMoney(similar.amountCents)}
          />
        </ListGroup>
      </>
    )}
    <Button label={sameLabel} kind="neutral" onPress={onSame} />
    {other}
  </Sheet>
);
