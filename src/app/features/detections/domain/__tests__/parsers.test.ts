import { parseSoles } from '../parsers/amount';
import { parseBank } from '../parsers/bank';
import { PAYMENT_APPS, parseNotification } from '../parsers/sources';
import { parseYape } from '../parsers/yape';

/**
 * EJEMPLOS FICTICIOS: ni las frases ni los nombres salen de avisos reales de Yape, Plin o un banco.
 * Al tener textos reales, sin datos personales, se reemplazan aquí y en las plantillas.
 */
describe('parseSoles', () => {
  it.each([
    ['15', 1_500],
    ['15.5', 1_550],
    ['15,50', 1_550],
    ['1,234.50', 123_450],
    ['1.234,50', 123_450],
    ['1,234', 123_400],
    ['1.234', 123_400],
    ['0.01', 1],
    ['1,000,000.00', 100_000_000],
    ['15.00.', 1_500],
  ])('%s → %i', (text, cents) => expect(parseSoles(text)).toBe(cents));

  it.each(['0', '0.00', '1,000,000.01', '99999999999999999999', '1.2.3', '1,23,4', '12.345.6', ''])('"%s" no es un monto', (text) =>
    expect(parseSoles(text)).toBeNull(),
  );
});

describe('Yape (ficticio)', () => {
  it.each([
    ['Yapeaste S/ 15.00 a Bodega Rosa.', 'GASTO', 1_500, 'Bodega Rosa', null],
    ['Pagaste S/ 8,50 en Panadería Sol. Mensaje: pan del lunes', 'GASTO', 850, 'Panadería Sol', 'pan del lunes'],
    ['Yape. Ana Prueba te envió un pago por S/ 1,250.00.', 'INGRESO', 125_000, 'Ana Prueba', null],
    ['Recibiste S/ 20 de Luis Ejemplo.', 'INGRESO', 2_000, 'Luis Ejemplo', null],
    ['Yape por S/ 30.00', null, 3_000, null, null],
  ])('%s', (text, type, amountCents, counterparty, reason) =>
    expect(parseYape(text)).toEqual({ source: 'YAPE', type, amountCents, counterparty, reason }),
  );

  it.each([
    ['promoción', '¡Promo! Pagaste S/ 10 menos: 20% de descuento hoy.'],
    ['solicitud', 'Ana Prueba te solicitó. Yape por S/ 10.00'],
    ['rechazado', 'Tu operación fue rechazada: pagaste S/ 10.00 a Bodega.'],
    ['código', 'Tu código es 123456. No lo compartas.'],
    ['saldo', 'Tu saldo es S/ 250.00'],
    ['dólares', 'Pagaste US$ 15.00 en Tienda.'],
    ['negativo', 'Pagaste S/ -15.00 en Tienda.'],
    ['monto partido', 'Pagaste S/ 1 234.50 en Tienda.'],
    ['sobre el máximo', 'Pagaste S/ 1,000,000.01 en Tienda.'],
    ['cero', 'Pagaste S/ 0.00 en Tienda.'],
    ['vacío', ''],
  ])('ignora: %s', (_name, text) => expect(parseYape(text)).toBeNull());

  it('el nombre de la contraparte no decide si es un pago', () => {
    expect(parseYape('Yapeaste S/ 12.00 a Promo Market.')).toMatchObject({ amountCents: 1_200, counterparty: 'Promo Market' });
  });

  it('no guarda teléfonos ni cuentas, y limpia lo invisible', () => {
    expect(parseYape('Yapeaste S/ 5.00 a 987 654 321.')).toMatchObject({ amountCents: 500, counterparty: null });
    expect(parseYape('Yapeaste\u200b S/\u00a05.00 a\nRosa\u0000  Prueba.')).toMatchObject({ counterparty: 'Rosa Prueba' });
    expect(parseYape(`Yapeaste S/ 5.00 a ${'x'.repeat(75)}.`)?.counterparty).toHaveLength(60);
  });

  it('un texto enorme no la bloquea', () => {
    const started = performance.now();
    expect(parseYape('Yape te envió '.repeat(50_000))).toBeNull();
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('bancos y Plin (ficticio)', () => {
  it.each([
    ['Consumo con tu tarjeta por S/ 45.90 en Tienda Azul.', 'BANCO', 'GASTO', 4_590, 'Tienda Azul'],
    ['Te abonaron S/ 900.00 de Empresa Ejemplo.', 'BANCO', 'INGRESO', 90_000, 'Empresa Ejemplo'],
    ['Plineaste S/ 10.00 a Marco Prueba.', 'PLIN', 'GASTO', 1_000, 'Marco Prueba'],
    ['Enviaste S/ 10.00 con Plin a Marco Prueba.', 'PLIN', 'GASTO', 1_000, 'Marco Prueba'],
    ['Plin. Eva Ejemplo te envió S/ 33.00', 'PLIN', 'INGRESO', 3_300, 'Eva Ejemplo'],
    ['Operación realizada por S/ 70.00', 'BANCO', null, 7_000, null],
  ])('%s', (text, source, type, amountCents, counterparty) => expect(parseBank(text)).toMatchObject({ source, type, amountCents, counterparty }));
});

it('solo interpreta apps de la lista blanca', () => {
  const n = { title: 'Yape', text: 'Yapeaste S/ 15.00 a Bodega Rosa.', postedAt: 1 };
  expect(parseNotification({ ...n, packageName: PAYMENT_APPS[0].packageName })).not.toBeNull();
  expect(parseNotification({ ...n, packageName: 'com.whatsapp' })).toBeNull();
});
