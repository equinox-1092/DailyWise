/**
 * Palabras que delatan un aviso de seguridad. Si aparece una, la notificación se descarta sin extraer nada.
 * Para ampliar la lista, agrega una línea: en minúsculas y sin tildes ("codigo" también encuentra "CÓDIGO").
 * Con `*` al final vale cualquier terminación; sin él, solo la palabra exacta ("pin" no descarta "Pinturas").
 */
export const SECURITY_WORDS: readonly string[] = [
  // Español
  'cod',
  'codigo*',
  'clave',
  'claves',
  'contrasena*',
  'verif*',
  'autentic*',
  'seguridad',
  'sesion*',
  'acceso*',
  'dispositivo*',
  'compart*',
  // Inglés
  'code*',
  'passcode*',
  'password*',
  'authentic*',
  'security',
  'login*',
  'log in',
  'logged in',
  'sign in',
  'signed in',
  'signin',
  'device*',
  'share*',
  // Ambos
  'pin',
  'pins',
  'token*',
  'otp',
  '2fa',
  'cvv',
  'cvc',
];
