import { isDomainError, type DomainErrorCode } from '@/app/shared/domain/errors';

/** Mensajes claros: qué pasó y qué hacer. */
const MESSAGES: Record<DomainErrorCode, string> = {
  MONTO_INVALIDO: 'Ingresa un monto válido, mayor a S/ 0.00.',
  FECHA_INVALIDA: 'Revisa la fecha. Usa el formato dd/mm/aaaa.',
  FECHA_FUTURA: 'La fecha no puede ser posterior a hoy.',
  CATEGORIA_REQUERIDA: 'Elige una categoría para el gasto.',
  NECESIDAD_REQUERIDA: 'Indica si el gasto fue necesario, opcional o innecesario.',
  TEXTO_MUY_LARGO: 'El texto es demasiado largo. Acórtalo un poco.',
  NOMBRE_REQUERIDO: 'Escribe un nombre.',
  NOMBRE_DUPLICADO: 'Ya existe uno con ese nombre. Usa otro.',
  USUARIO_INVALIDO: 'El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo.',
  USUARIO_EXISTE: 'Ese usuario ya existe en este celular. Elige otro o inicia sesión.',
  CONTRASENA_DEBIL: 'La contraseña debe tener al menos 8 caracteres, con letras y números.',
  CREDENCIALES_INVALIDAS: 'Usuario o contraseña incorrectos.',
  PORCENTAJE_INVALIDO: 'Ingresa un porcentaje entre 0 % y 90 %.',
  DIA_INVALIDO: 'Elige un día válido.',
  NO_ENCONTRADO: 'No encontramos ese registro. Puede que ya se haya eliminado.',
  SALDO_INSUFICIENTE: 'No tienes ese monto disponible. Prueba con uno menor.',
  GASTO_REGISTRADO: 'Hoy ya registraste un gasto. Tu día cuenta si no pasas tu límite.',
  RESPALDO_INVALIDO: 'Ese archivo no es un respaldo válido de DailyWise. No se cambió nada.',
  RESPALDO_NO_EXPORTABLE: 'No pudimos armar tu respaldo: algo en tus datos no pasó la revisión. Tus datos no cambiaron.',
  ARCHIVO_MUY_GRANDE: 'Ese archivo es demasiado grande para ser un respaldo de DailyWise. No se cambió nada.',
};

export const errorMessage = (code: DomainErrorCode): string => MESSAGES[code];

export const describeError = (e: unknown): string => {
  // El detalle ayuda a encontrar qué parte del archivo falló (por ejemplo, si se editó a mano).
  if (isDomainError(e) && (e.code === 'RESPALDO_INVALIDO' || e.code === 'RESPALDO_NO_EXPORTABLE') && e.field) return `${MESSAGES[e.code]} Detalle: ${e.field}.`;
  if (isDomainError(e)) return MESSAGES[e.code];
  return 'Algo salió mal al guardar. Inténtalo de nuevo.';
};

/** Para exportar o compartir: un fallo del sistema no es "al guardar". */
export const describeShareError = (e: unknown): string =>
  isDomainError(e) ? describeError(e) : 'No pudimos abrir la opción de compartir. Inténtalo de nuevo.';

/** Para leer un archivo elegido por el usuario. */
export const describeFileError = (e: unknown): string =>
  isDomainError(e) ? describeError(e) : 'No pudimos leer ese archivo. No se cambió nada.';
