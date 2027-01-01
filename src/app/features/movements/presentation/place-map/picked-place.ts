import { DESCRIPTION_MAX, type GeoPoint, isGeoPoint } from '@/app/features/movements/domain/movement';

/** Lo que se tocó en el mapa. Sin nombre: no había ningún local ahí. */
export interface PickedPlace {
  name: string;
  /** La calle más cercana. '' si no hay. */
  street: string;
  at: GeoPoint;
}
export type MapMessage = { type: 'ready' } | { type: 'error' } | { type: 'place'; place: PickedPlace };

const clean = (text: unknown): string => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, DESCRIPTION_MAX) : '');

/** La página del mapa muestra datos de internet: lo que manda se revisa. null si no se entiende. */
export const parseMapMessage = (data: string): MapMessage | null => {
  let message: Record<string, unknown>;
  try {
    message = Object(JSON.parse(data)) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (message.type === 'ready' || message.type === 'error') return { type: message.type };
  const at = { lat: message.lat, lng: message.lng };
  return message.type === 'place' && isGeoPoint(at) ? { type: 'place', place: { name: clean(message.name), street: clean(message.street), at } } : null;
};
