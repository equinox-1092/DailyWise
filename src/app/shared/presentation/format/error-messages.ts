import { isDomainError, type DomainErrorCode } from '@/app/shared/domain/errors';

/** Mensajes claros: qué pasó y qué hacer. */
const MESSAGES: Record<DomainErrorCode, string> = {
  MONTO_INVALIDO: 'Ingresa un monto mayor a S/ 0.00.',
  FECHA_INVALIDA: 'Usa el formato dd/mm/aaaa.',
  FECHA_FUTURA: 'La fecha no puede ser posterior a hoy.',
  CATEGORIA_REQUERIDA: 'Elige una categoría para el gasto.',
  NECESIDAD_REQUERIDA: 'Elige si fue necesario o no.',
  TEXTO_MUY_LARGO: 'Texto muy largo. Acórtalo.',
  NOMBRE_REQUERIDO: 'Escribe un nombre.',
  NOMBRE_DUPLICADO: 'Ya existe uno con ese nombre. Usa otro.',
  USUARIO_INVALIDO: 'De 3 a 30 caracteres: letras, números, . - _',
  USUARIO_EXISTE: 'Ese usuario ya existe. Inicia sesión o elige otro.',
  CONTRASENA_DEBIL: 'Mínimo 8 caracteres, con letras y números.',
  CREDENCIALES_INVALIDAS: 'Usuario o contraseña incorrectos.',
  PORCENTAJE_INVALIDO: 'Ingresa un porcentaje entre 0 % y 90 %.',
  DIA_INVALIDO: 'Elige un día válido.',
  NO_ENCONTRADO: 'No encontramos ese registro.',
  SALDO_INSUFICIENTE: 'No tienes ese monto. Prueba uno menor.',
  GASTO_REGISTRADO: 'Ya registraste un gasto hoy.',
  RESPALDO_INVALIDO: 'Ese archivo no es un respaldo válido.',
  RESPALDO_NO_EXPORTABLE: 'No pudimos crear el respaldo. Nada cambió.',
  ARCHIVO_MUY_GRANDE: 'Archivo demasiado grande. Nada cambió.',
};

export const errorMessage = (code: DomainErrorCode): string => MESSAGES[code];

export const describeError = (e: unknown): string => {
  // El detalle ayuda a encontrar qué parte del archivo falló (por ejemplo, si se editó a mano).
  if (isDomainError(e) && (e.code === 'RESPALDO_INVALIDO' || e.code === 'RESPALDO_NO_EXPORTABLE') && e.field) return `${MESSAGES[e.code]} Detalle: ${e.field}.`;
  if (isDomainError(e)) return MESSAGES[e.code];
  return 'No se pudo guardar. Inténtalo de nuevo.';
};

/** Para exportar o compartir: un fallo del sistema no es "al guardar". */
export const describeShareError = (e: unknown): string =>
  isDomainError(e) ? describeError(e) : 'No se pudo compartir. Inténtalo de nuevo.';

/** Para leer un archivo elegido por el usuario. */
export const describeFileError = (e: unknown): string =>
  isDomainError(e) ? describeError(e) : 'No pudimos leer ese archivo.';
