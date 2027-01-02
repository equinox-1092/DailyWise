import { isDomainError, type DomainErrorCode } from '@/app/shared/domain/errors';
import { msg, t } from '@/app/shared/i18n';

/** Mensajes claros: qué pasó y qué hacer. */
const MESSAGES: Record<DomainErrorCode, string> = {
  MONTO_INVALIDO: msg('Ingresa un monto mayor a S/ 0.00.'),
  MONTO_MUY_ALTO: msg('El máximo es S/ 1,000,000.00.'),
  FECHA_INVALIDA: msg('Usa el formato dd/mm/aaaa.'),
  FECHA_FUTURA: msg('La fecha no puede ser posterior a hoy.'),
  FECHA_ANTIGUA: msg('Usa una fecha desde el 01/01/2000.'),
  FECHA_LEJANA: msg('Usa una fecha dentro del próximo año.'),
  FECHA_PASADA: msg('Elige una fecha posterior a hoy.'),
  FECHA_FIN: msg('La fecha de fin no puede ser antes del primer vencimiento.'),
  CATEGORIA_REQUERIDA: msg('Elige una categoría para el gasto.'),
  CATEGORIA_NO_DISPONIBLE: msg('Esa categoría ya no está disponible. Elige otra.'),
  ULTIMA_CATEGORIA: msg('Deja al menos una categoría activa.'),
  OPCION_INVALIDA: msg('Elige una de las opciones.'),
  PAGO_FIJO_ES_GASTO: msg('Es un pago fijo: no puede ser ingreso. Si no lo pagaste, elimínalo.'),
  PAGO_FIJO_CAMBIO: msg('No se pudo deshacer: ese pago fijo ya cambió.'),
  NECESIDAD_REQUERIDA: msg('Elige si fue necesario o no.'),
  TEXTO_MUY_LARGO: msg('Texto muy largo. Acórtalo.'),
  NOMBRE_REQUERIDO: msg('Escribe un nombre.'),
  NOMBRE_DUPLICADO: msg('Ya existe uno con ese nombre. Usa otro.'),
  USUARIO_INVALIDO: msg('De 3 a 30 caracteres: letras, números, . - _'),
  USUARIO_EXISTE: msg('Ese usuario ya existe. Inicia sesión o elige otro.'),
  CONTRASENA_DEBIL: msg('Mínimo 8 caracteres, con letras y números.'),
  CREDENCIALES_INVALIDAS: msg('Usuario o contraseña incorrectos.'),
  DEMASIADOS_INTENTOS: msg('Demasiados intentos. Espera un minuto.'),
  PORCENTAJE_INVALIDO: msg('Ingresa un porcentaje entre 0 % y 90 %.'),
  AHORRO_MAYOR_INGRESO: msg('Es más que tu ingreso'),
  DIA_INVALIDO: msg('Elige un día válido.'),
  NO_ENCONTRADO: msg('No encontramos ese registro.'),
  PRESUPUESTO_EXCEDIDO: msg('Tus límites pasarían del dinero que tienes disponible. Elige un monto menor o baja otro límite.'),
  SALDO_INSUFICIENTE: msg('No tienes ese monto. Prueba uno menor.'),
  GASTO_REGISTRADO: msg('Ya registraste un movimiento ese día.'),
  DIA_CERRADO: msg('Ese día ya cerró. Solo se puede marcar hoy o ayer.'),
  FECHA_ATRASADA: msg('Ya usaste la app en una fecha posterior. Revisa la fecha del teléfono. Si está bien, podrás marcar días al llegar a esa fecha.'),
  RESPALDO_INVALIDO: msg('Ese archivo no es un respaldo válido.'),
  RESPALDO_NO_EXPORTABLE: msg('No pudimos crear el respaldo. Nada cambió.'),
  RESPALDO_CLAVE: msg('No se pudo abrir con esa contraseña.'),
  CONTRASENA_ACTUAL: msg('Esa no es tu contraseña actual.'),
  FALTAN_DATOS: msg('Completa los datos que faltan.'),
  DETECCION_NO_DISPONIBLE: msg('Este teléfono no permite detectar movimientos.'),
  NOMBRE_CON_NUMEROS: msg('El nombre no puede llevar números. No escribas el de tu tarjeta.'),
  CUOTAS_INVALIDAS: msg('Escribe de 1 a 60 cuotas.'),
  TARJETA_CON_DEUDA: msg('Aún debes en esta tarjeta. Págala antes de eliminarla.'),
  PAGO_MAYOR_DEUDA: msg('Es más de lo que falta pagar.'),
  MONTO_MENOR_PAGADO: msg('Ya se pagó más que ese monto.'),
  CAMARA_SIN_PERMISO: msg('Permite usar la cámara en los ajustes del teléfono, o elige una foto.'),
  RESPALDO_FOTOS: msg('Tus fotos pesan demasiado para un solo archivo. Crea el respaldo sin fotos.'),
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
