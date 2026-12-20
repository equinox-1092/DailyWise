import { PAYMENT_APPS, parseNotification } from '../parsers/sources';
import { isSensitive } from '../security-filter';

/** EJEMPLOS FICTICIOS: ningún texto sale de un aviso real. */
describe('isSensitive', () => {
  it.each([
    ['código de verificación', 'Tu código de verificación es 483920.'],
    ['sin tilde y en mayúsculas', 'CODIGO: 48'],
    ['abreviado', 'Ana Prueba te envió un pago por S/ 10.00. El cód. de seguridad es 123'],
    ['clave', 'Tu clave dinámica vence en 2 minutos'],
    ['PIN', 'Cambiaste tu PIN'],
    ['PIN pegado al número', 'PIN12'],
    ['token', 'Token digital activado'],
    ['OTP', 'OTP 12'],
    ['contraseña', 'Actualizaste tu contraseña'],
    ['no compartas', 'No lo compartas con nadie'],
    ['inicio de sesión', 'Nuevo inicio de sesión en tu cuenta'],
    ['dispositivo nuevo', 'Ingresaron desde un dispositivo nuevo'],
    ['verifica', 'Verifica tu identidad'],
    ['inglés: code', 'Your verification code is ready'],
    ['inglés: sign in', 'New sign in from Chrome'],
    ['inglés: do not share', 'Do not share this with anyone'],
    ['inglés: device', 'New device detected'],
    ['palabra partida por un carácter invisible', 'Tu có\u200bdigo llegó'],
    ['letras de ancho completo', 'ＯＴＰ 12'],
    ['4 cifras', 'Usa 4821 para entrar'],
    ['8 cifras', 'Usa 48213377 para entrar'],
    ['separado por guion', 'Usa 482-133 para entrar'],
    ['separado por espacios', 'Usa 4 8 2 1 para entrar'],
    ['junto a otro número largo', 'Usa 482133 987654321'],
    ['después de un monto', 'Pagaste S/ 15.00 en Tienda. 482133'],
    ['al final de un texto muy largo', `${'Pagaste en Tienda. '.repeat(200)}Tu clave`],
  ])('descarta: %s', (_name, text) => expect(isSensitive(text)).toBe(true));

  it.each([
    'Yapeaste S/ 15.00 a Bodega Rosa.',
    'Pagaste S/ 1500 en Pinturas Sol.',
    'Pagaste S/ 1,250.00 en Claveles Lima el 16/12/2026 10:30',
    'Yapeaste S/ 5.00 a 987 654 321.',
  ])('deja pasar: %s', (text) => expect(isSensitive(text)).toBe(false));
});

describe('orden: paquete, filtro y parser', () => {
  it('un pago con la palabra código no se interpreta', () => {
    const n = { packageName: PAYMENT_APPS[0].packageName, title: 'Yape', postedAt: 1 };
    expect(parseNotification({ ...n, text: 'Yapeaste S/ 15.00 a Bodega Rosa.' })).not.toBeNull();
    expect(parseNotification({ ...n, text: 'Yapeaste S/ 15.00 a Bodega Rosa. Código 12' })).toBeNull();
    expect(parseNotification({ ...n, text: 'Yapeaste S/ 15.00 a Bodega Rosa.', rest: 'Código 12' })).toBeNull();
    expect(parseNotification({ ...n, title: 'Código', text: 'Yapeaste S/ 15.00 a Bodega Rosa.' })).toBeNull();
  });

  it('de una app fuera de la lista ni siquiera se lee el texto', () => {
    const read = jest.fn(() => 'Yapeaste S/ 15.00 a Bodega Rosa.');
    const n = {
      packageName: 'com.whatsapp',
      postedAt: 1,
      get title() {
        return read();
      },
      get text() {
        return read();
      },
    };
    expect(parseNotification(n)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});
