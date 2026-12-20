import type { RawNotification } from '../notification-reader';
import type { DetectedPayment } from '../pending-movement';
import { isSensitive } from '../security-filter';
import { parseBank } from './bank';
import type { Parser } from './templates';
import { parseYape } from './yape';

interface PaymentApp {
  packageName: string;
  label: string;
  parse: Parser;
}

/**
 * Lista blanca: las únicas apps que se pueden leer. Es el único lugar que hay que tocar para agregar o quitar una.
 * SUPUESTO: los nombres de paquete no se verificaron. Se confirman en la dirección de Google Play de cada app (`id=...`)
 * o con `adb shell pm list packages`. Uno equivocado no lee de más: esa app no se detecta.
 */
export const PAYMENT_APPS: readonly PaymentApp[] = [
  { packageName: 'com.bcp.innovacxion.yapeapp', label: 'Yape', parse: parseYape },
  { packageName: 'com.bcp.bank.bcp', label: 'BCP', parse: parseBank },
  { packageName: 'com.bbva.nxt_peru', label: 'BBVA', parse: parseBank },
  { packageName: 'pe.com.interbank.mobilebanking', label: 'Interbank', parse: parseBank },
  { packageName: 'pe.com.scotiabank.blpm.android.client', label: 'Scotiabank', parse: parseBank },
];

/** null si la app no está en la lista (su texto no se lee), si puede ser un aviso de seguridad o si no es un pago. */
export const parseNotification = (n: RawNotification): DetectedPayment | null => {
  const app = PAYMENT_APPS.find((a) => a.packageName === n.packageName);
  if (!app) return null;
  const text = `${n.title}. ${n.text}`;
  return isSensitive(`${text}\n${n.rest ?? ''}`) ? null : app.parse(text);
};
