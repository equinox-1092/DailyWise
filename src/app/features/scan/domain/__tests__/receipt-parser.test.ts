import { parseReceipt, toRows } from '../receipt-parser';
import type { PhotoText, TextLine } from '../text-reader';

const TODAY = '2026-12-26';

/** Una boleta: cada fila es su texto, o el nombre y el monto que el lector devuelve por separado. */
const photo = (rows: (string | [string, string])[], angle = 0): PhotoText => {
  const turn = (angle * Math.PI) / 180;
  const at = (text: string, x: number, y: number, width: number): TextLine => ({
    text,
    x: x * Math.cos(turn) - y * Math.sin(turn),
    y: x * Math.sin(turn) + y * Math.cos(turn),
    width,
    height: 20,
    angle,
  });
  const lines = rows.flatMap((row, i) => (typeof row === 'string' ? [at(row, 40, i * 30, 200)] : [at(row[0], 40, i * 30, 200), at(row[1], 700, i * 30, 80)]));
  // El lector no promete ningún orden.
  return { width: 900, height: 1200, lines: lines.reverse() };
};
const read = (rows: (string | [string, string])[], angle?: number) => parseReceipt(photo(rows, angle), TODAY);

const LUNCH: (string | [string, string])[] = [
  'RESTAURANTE EL BUEN SABOR S.A.C.',
  'R.U.C. 20512345678',
  'Av. Arequipa 1234, Lince',
  'BOLETA DE VENTA ELECTRONICA',
  'B001-00012345',
  ['Fecha: 26/12/2026', '13:10:22'],
  ['1 MENU EJECUTIVO', '14.00'],
  ['OP. GRAVADA', 'S/ 11.86'],
  ['I.G.V. 18.00%', 'S/ 2.14'],
  ['TOTAL', 'S/ 14.00'],
  ['EFECTIVO', 'S/ 20.00'],
  ['VUELTO', 'S/ 6.00'],
];

describe('parseReceipt', () => {
  it('lee una boleta: total, lugar, fecha y cómo se pagó', () => {
    expect(read(LUNCH)).toMatchObject({ type: 'GASTO', amountCents: 1_400, amounts: [], place: 'Restaurante El Buen Sabor', date: TODAY, method: 'EFECTIVO', source: null });
    expect(read(LUNCH).marks.amount).toBeDefined();
  });

  it('una foto girada no mezcla las filas', () => {
    expect(read(LUNCH, 4)).toMatchObject({ amountCents: 1_400, date: TODAY });
    expect(toRows(photo(LUNCH, -4))).toHaveLength(LUNCH.length);
  });

  it('con descuento manda lo que se pagó', () => {
    expect(read(['Botica Luz', ['TOTAL', '50.00'], ['TOTAL DESCUENTO', '5.00'], ['TOTAL A PAGAR', '45.00']]).amountCents).toBe(4_500);
  });

  it('si dos totales no coinciden, los da a elegir', () => {
    expect(read(['Bodega', ['SUBTOTAL', '11.86'], ['TOTAL', '14.00'], ['TOTAL', '19.00']])).toMatchObject({
      amountCents: null,
      amounts: [
        { kind: 'TOTAL', cents: 1_900 },
        { kind: 'TOTAL', cents: 1_400 },
        { kind: 'SUBTOTAL', cents: 1_186 },
      ],
    });
  });

  it('subtotal más IGV confirma cuál es el total', () => {
    expect(read([['Subtotal', '11.86'], ['IGV', '2.14'], ['Total', '14.00'], ['Total', '1.00']]).amountCents).toBe(1_400);
  });

  it('acepta el total en la fila de abajo y miles con coma', () => {
    expect(read(['TOTAL', 'S/ 1,234.50']).amountCents).toBe(123_450);
  });

  it('sin la palabra total, da a elegir; con un solo monto, lo toma', () => {
    expect(read([['Pan', '3.50'], ['Leche', '4.20']])).toMatchObject({ amountCents: null, amounts: [{ cents: 420 }, { cents: 350 }] });
    expect(read([['Taxi', 'S/ 12.00']]).amountCents).toBe(1_200);
  });

  it('una foto sin montos no inventa nada', () => {
    expect(read(['Hola', '26/12/2026', '18.00%', '987654321'])).toMatchObject({ amountCents: null, amounts: [], place: 'Hola' });
    expect(read([])).toMatchObject({ amountCents: null, amounts: [], place: null, date: null, method: null });
  });

  it.each([
    ['05-12-26', '2026-12-05'],
    ['2026-12-05', '2026-12-05'],
    ['5 dic. 2026', '2026-12-05'],
    ['05 de setiembre de 2026', '2026-09-05'],
    ['5 septiembre 2026', '2026-09-05'],
    ['31/02/2026', null],
    ['Vence 10/12/2026', null],
    ['27/12/2026', null],
  ])('fecha "%s"', (text, date) => {
    expect(read([text]).date).toBe(date);
  });

  it('la fecha de emisión gana a las demás', () => {
    expect(read(['Autorización 01/01/2020', 'Fecha de emisión 20/12/2026']).date).toBe('2026-12-20');
  });

  it.each([
    ['VISA CREDITO ****1234', 'CREDITO'],
    ['Tarjeta de débito', 'DEBITO'],
    ['VISA ****1234', null],
    ['Pago con Yape', 'YAPE_PLIN'],
    ['Nota de crédito', null],
  ])('método "%s"', (text, method) => {
    expect(read([['TOTAL', '10.00'], text]).method).toBe(method);
  });
});

describe('capturas', () => {
  it('un pago recibido es un ingreso con el nombre de quien pagó', () => {
    expect(read(['¡Te yapearon!', 'S/ 35', 'Rosa M.', '26 dic. 2026 | 11:20 a. m.', 'Nro. de operación 01234567'])).toMatchObject({
      type: 'INGRESO',
      amountCents: 3_500,
      place: 'Rosa M.',
      date: TODAY,
      method: 'YAPE_PLIN',
      source: 'YAPE',
    });
  });

  it('un pago enviado es un gasto', () => {
    expect(read(['¡Yapeaste!', 'S/ 18.00', 'Bodega Rosita', '26 dic. 2026', 'Código de seguridad 1 2 3', 'Destino Yape'])).toMatchObject({
      type: 'GASTO',
      amountCents: 1_800,
      place: 'Bodega Rosita',
      source: 'YAPE',
    });
    const sent = { type: 'GASTO', amountCents: 25_000, place: 'Luis Paredes', source: 'BANCO', method: 'DEBITO' };
    expect(read(['Transferencia exitosa', 'S/ 250.00', 'Enviado a', 'Luis Paredes', '25/12/2026'])).toMatchObject(sent);
    expect(read(['Transferencia exitosa', 'Monto enviado S/ 250.00', 'Para: Luis Paredes'])).toMatchObject(sent);
  });

  it('el nombre puede ir en la misma frase', () => {
    expect(read(['Rosa M. te plineó', 'S/ 20.00'])).toMatchObject({ type: 'INGRESO', place: 'Rosa M.', source: 'PLIN', amountCents: 2_000 });
  });
});
