/** Códigos de error de negocio. La presentación los traduce a mensajes en español. */
export type DomainErrorCode =
  | 'MONTO_INVALIDO'
  | 'FECHA_INVALIDA'
  | 'FECHA_FUTURA'
  | 'CATEGORIA_REQUERIDA'
  | 'NECESIDAD_REQUERIDA'
  | 'TEXTO_MUY_LARGO'
  | 'NOMBRE_REQUERIDO'
  | 'NOMBRE_DUPLICADO'
  | 'USUARIO_INVALIDO'
  | 'USUARIO_EXISTE'
  | 'CONTRASENA_DEBIL'
  | 'CREDENCIALES_INVALIDAS'
  | 'PORCENTAJE_INVALIDO'
  | 'DIA_INVALIDO'
  | 'NO_ENCONTRADO'
  | 'SALDO_INSUFICIENTE'
  | 'GASTO_REGISTRADO'
  | 'RESPALDO_INVALIDO'
  | 'ARCHIVO_MUY_GRANDE'
  | 'RESPALDO_NO_EXPORTABLE'
  | 'RESPALDO_CLAVE'
  | 'CONTRASENA_ACTUAL';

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
