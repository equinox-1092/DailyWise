import { t } from '@/app/shared/i18n';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';

/** Lo que se ve en lugar de un monto: siempre igual, para que no se adivine su tamaño. */
export const DOTS = '••••';

/** Los montos de Inicio como texto. Ocultos, `money` da puntos y `say`, lo que lee TalkBack. */
export const useHomeMoney = () => {
  const hidden = usePrefs((p) => p.hideAmounts);
  return {
    hidden,
    toggle: () => setPrefs({ hideAmounts: !hidden }),
    money: (cents: number) => (hidden ? DOTS : formatMoney(cents)),
    say: (cents: number) => (hidden ? t('Monto oculto') : formatMoney(cents)),
  };
};
