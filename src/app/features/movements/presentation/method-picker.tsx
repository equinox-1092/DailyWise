import { PAYMENT_METHODS, type PaymentMethod } from '@/app/features/movements/domain/movement';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { Choice } from '@/app/shared/presentation/components/inputs';
import { AppText } from '@/app/shared/presentation/components/primitives';
import { METHOD_LABEL } from './labels';

export const METHOD_ICON: Record<PaymentMethod, string> = {
  EFECTIVO: 'cash',
  YAPE_PLIN: 'cellphone',
  DEBITO: 'credit-card-outline',
  CREDITO: 'credit-card-clock-outline',
};
/** Un crédito que la app no sigue: baja el saldo el mismo día, como antes de que hubiera tarjetas. */
const UNTRACKED = 'otra';

/** Método de pago y, con Crédito, de qué tarjeta. */
export const MethodPicker = ({
  method,
  cardId,
  isExpense = true,
  hideLabel,
  onChange,
}: {
  method: PaymentMethod;
  cardId: number | null;
  /** Un ingreso no se carga a una tarjeta. */
  isExpense?: boolean;
  /** El título de la hoja ya lo pregunta. */
  hideLabel?: boolean;
  onChange: (method: PaymentMethod, cardId: number | null) => void;
}) => {
  const userId = useUserId();
  const { cards } = useContainer();
  const active = useAsync(() => cards.active(userId), [userId]).data ?? [];
  return (
    <>
      {!hideLabel && <AppText variant="label">{isExpense ? t('¿Cómo pagaste?') : t('¿Cómo lo recibiste?')}</AppText>}
      <Choice
        options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(METHOD_LABEL[m]), icon: METHOD_ICON[m] }))}
        value={method}
        onChange={(m) => onChange(m, m === 'CREDITO' ? (cardId ?? active[0]?.id ?? null) : null)}
      />
      {isExpense && method === 'CREDITO' && active.length > 0 && (
        <>
          <AppText variant="label">{t('Tarjeta')}</AppText>
          <Choice
            options={[...active.map((x) => ({ value: String(x.id), label: x.name })), { value: UNTRACKED, label: t('Otra') }]}
            value={cardId === null ? UNTRACKED : String(cardId)}
            onChange={(v) => onChange(method, v === UNTRACKED ? null : Number(v))}
          />
        </>
      )}
      {isExpense && method === 'CREDITO' && cardId === null && (
        <AppText variant="caption" muted>
          {active.length > 0 ? t('Baja tu saldo hoy mismo') : t('Baja tu saldo hoy mismo. Agrega tu tarjeta en Perfil para que baje cuando la pagues.')}
        </AppText>
      )}
    </>
  );
};
