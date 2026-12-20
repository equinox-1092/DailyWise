/**
 * Clave de idempotencia: identifica un intento de guardar. Repetir el guardado con la misma clave no crea otra fila.
 * Solo debe ser única por usuario en este teléfono; no es un secreto.
 */
export const newRequestId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
