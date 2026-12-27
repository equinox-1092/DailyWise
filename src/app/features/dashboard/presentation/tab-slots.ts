/** Medidas de la pestaña activa (dp): margen a los lados, icono y separación con su nombre. */
export const TAB = { pad: 10, icon: 24, gap: 4 } as const;
/** Lo mínimo para una pestaña sin nombre: el icono y algo de aire. */
const NARROW = 36;

export interface Slot {
  left: number;
  width: number;
}

/**
 * Sitio de cada pestaña según cuál está activa: `[activa][pestaña]`. La activa mide lo que su icono y su nombre;
 * las demás se reparten el resto por igual.
 */
export const tabSlots = (width: number, labels: readonly number[]): Slot[][] =>
  labels.map((label, active) => {
    const others = labels.length - 1;
    const wide = Math.min(width - NARROW * others, 2 * TAB.pad + TAB.icon + TAB.gap + label);
    const rest = (width - wide) / others;
    return labels.map((_, i) => ({ left: i <= active ? rest * i : rest * (i - 1) + wide, width: i === active ? wide : rest }));
  });

/** Centro del icono: junto al borde en la activa, para dejarle sitio al nombre; al medio en las demás. */
export const iconCenter = ({ left, width }: Slot, active: boolean): number => left + (active ? TAB.pad + TAB.icon / 2 : width / 2);
