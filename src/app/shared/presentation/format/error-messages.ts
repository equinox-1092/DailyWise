import { isDomainError, type DomainErrorCode } from '@/app/shared/domain/errors';
import { msg, t } from '@/app/shared/i18n';

/** Mensajes claros: qué pasó y qué hacer. */
const MESSAGES: Record<DomainErrorCode, string> = {
  MONTO_INVALIDO: msg('Ingresa un monto mayor a S/ 0.00.'),
  FECHA_INVALIDA: msg('Usa el formato dd/mm/aaaa.'),
  FECHA_FUTURA: msg('La fecha no puede ser posterior a hoy.'),
  CATEGORIA_REQUERIDA: msg('Elige una categoría para el gasto.'),
  NECESIDAD_REQUERIDA: msg('Elige si fue necesario o no.'),
  TEXTO_MUY_LARGO: msg('Texto muy largo. Acórtalo.'),
  NOMBRE_REQUERIDO: msg('Escribe un nombre.'),
  NOMBRE_DUPLICADO: msg('Ya existe uno con ese nombre. Usa otro.'),
  USUARIO_INVALIDO: msg('De 3 a 30 caracteres: letras, números, . - _'),
  USUARIO_EXISTE: msg('Ese usuario ya existe. Inicia sesión o elige otro.'),
  CONTRASENA_DEBIL: msg('Mínimo 8 caracteres, con letras y números.'),
  CREDENCIALES_INVALIDAS: msg('Usuario o contraseña incorrectos.'),
  PORCENTAJE_INVALIDO: msg('Ingresa un porcentaje entre 0 % y 90 %.'),
  DIA_INVALIDO: msg('Elige un día válido.'),
  NO_ENCONTRADO: msg('No encontramos ese registro.'),
  SALDO_INSUFICIENTE: msg('No tienes ese monto. Prueba uno menor.'),
  GASTO_REGISTRADO: msg('Ya registraste un gasto hoy.'),
  RESPALDO_INVALIDO: msg('Ese archivo no es un respaldo válido.'),
  RESPALDO_NO_EXPORTABLE: msg('No pudimos crear el respaldo. Nada cambió.'),
  RESPALDO_CLAVE: msg('No se pudo abrir con esa contraseña.'),
  CONTRASENA_ACTUAL: msg('Esa no es tu contraseña actual.'),
  ARCHIVO_MUY_GRANDE: msg('Archivo demasiado grande. Nada cambió.'),
};

export const errorMessage = (code: DomainErrorCode): string => t(MESSAGES[code]);

export const describeError = (e: unknown): string => {
  // El detalle ayuda a encontrar qué parte del archivo falló (por ejemplo, si se editó a mano).
  if (isDomainError(e) && (e.code === 'RESPALDO_INVALIDO' || e.code === 'RESPALDO_NO_EXPORTABLE') && e.field) {
    return `${t(MESSAGES[e.code])} ${t('Detalle: {field}.', { field: e.field })}`;
  }
  if (isDomainError(e)) return t(MESSAGES[e.code]);
  return t('No se pudo guardar. Inténtalo de nuevo.');
};

/** Para exportar o compartir: un fallo del sistema no es "al guardar". */
export const describeShareError = (e: unknown): string =>
  isDomainError(e) ? describeError(e) : t('No se pudo compartir. Inténtalo de nuevo.');

/** Para leer un archivo elegido por el usuario. */
export const describeFileError = (e: unknown): string =>
  isDomainError(e) ? describeError(e) : t('No pudimos leer ese archivo.');
