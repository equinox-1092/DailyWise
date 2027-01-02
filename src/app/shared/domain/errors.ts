/** Códigos de error de negocio. La presentación los traduce a mensajes en español. */
export type DomainErrorCode =
  | 'MONTO_INVALIDO'
  | 'MONTO_MUY_ALTO'
  | 'FECHA_INVALIDA'
  | 'FECHA_FUTURA'
  | 'FECHA_ANTIGUA'
  | 'FECHA_LEJANA'
  | 'FECHA_PASADA'
  | 'FECHA_FIN'
  | 'CATEGORIA_REQUERIDA'
  | 'CATEGORIA_NO_DISPONIBLE'
  | 'ULTIMA_CATEGORIA'
  | 'OPCION_INVALIDA'
  | 'PAGO_FIJO_ES_GASTO'
  | 'PAGO_FIJO_CAMBIO'
  | 'NECESIDAD_REQUERIDA'
  | 'TEXTO_MUY_LARGO'
  | 'NOMBRE_REQUERIDO'
  | 'NOMBRE_DUPLICADO'
  | 'USUARIO_INVALIDO'
  | 'USUARIO_EXISTE'
  | 'CONTRASENA_DEBIL'
  | 'CREDENCIALES_INVALIDAS'
  | 'DEMASIADOS_INTENTOS'
  | 'PORCENTAJE_INVALIDO'
  | 'AHORRO_MAYOR_INGRESO'
  | 'DIA_INVALIDO'
  | 'NO_ENCONTRADO'
  | 'PRESUPUESTO_EXCEDIDO'
  | 'SALDO_INSUFICIENTE'
  | 'GASTO_REGISTRADO'
  | 'DIA_CERRADO'
  | 'FECHA_ATRASADA'
  | 'RESPALDO_INVALIDO'
  | 'ARCHIVO_MUY_GRANDE'
  | 'RESPALDO_NO_EXPORTABLE'
  | 'RESPALDO_CLAVE'
  | 'CONTRASENA_ACTUAL'
  | 'FALTAN_DATOS'
  | 'DETECCION_NO_DISPONIBLE'
  | 'CUOTAS_INVALIDAS'
  | 'NOMBRE_CON_NUMEROS'
  | 'TARJETA_CON_DEUDA'
  | 'PAGO_MAYOR_DEUDA'
  | 'MONTO_MENOR_PAGADO'
  | 'CAMARA_SIN_PERMISO'
  | 'RESPALDO_FOTOS';

export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    readonly field?: string,
  ) {
    super(code);
    this.name = 'DomainError';
  }
}

export const isDomainError = (e: unknown): e is DomainError => e instanceof DomainError;
