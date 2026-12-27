import { iconCenter, TAB, tabSlots } from '../tab-slots';

/** Lo que miden los nombres en Poppins a 13 dp. */
const LABELS = [36, 86, 41, 63, 33];

it('las pestañas llenan la barra sin huecos ni encimarse, sea cual sea la activa', () => {
  tabSlots(326, LABELS).forEach((row, active) => {
    expect(row[0].left).toBe(0);
    row.slice(1).forEach((slot, i) => expect(slot.left).toBeCloseTo(row[i].left + row[i].width));
    expect(row[4].left + row[4].width).toBeCloseTo(326);
    expect(row[active].width).toBe(2 * TAB.pad + TAB.icon + TAB.gap + LABELS[active]);
  });
});

it('en un teléfono de 360 dp cada pestaña se puede tocar con comodidad', () => {
  for (const row of tabSlots(326, LABELS)) for (const { width } of row) expect(width).toBeGreaterThanOrEqual(48);
});

it('un nombre enorme no deja sin sitio a los demás iconos', () => {
  for (const { width } of tabSlots(280, [40, 400, 40, 40, 40])[1]) expect(width).toBeGreaterThanOrEqual(36);
});

it('el icono se corre a la izquierda solo en la activa', () => {
  const slot = { left: 100, width: 120 };
  expect(iconCenter(slot, true)).toBe(100 + TAB.pad + TAB.icon / 2);
  expect(iconCenter(slot, false)).toBe(160);
});
