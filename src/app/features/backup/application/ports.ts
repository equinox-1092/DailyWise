import type { Sealed } from '../domain/encrypted-backup';

/** Cifrado autenticado con una contraseña del usuario. `decrypt` lanza si la contraseña o el archivo no son correctos. */
export interface BackupCipher {
  encrypt(text: string, password: string): Promise<Sealed>;
  decrypt(sealed: Sealed, password: string): Promise<string>;
}

/** Archivos y compartir del sistema. Cancelar la hoja de compartir no es un error. */
export interface FileSharer {
  /** Escribe un archivo temporal y abre la hoja de compartir (WhatsApp, Drive, correo…). */
  shareText(fileName: string, mimeType: string, content: string): Promise<void>;
  /** Convierte HTML en PDF y lo comparte. */
  sharePdf(fileName: string, html: string): Promise<void>;
  /** Abre la vista previa del sistema, desde donde se imprime o se guarda como PDF en el teléfono. */
  previewPdf(html: string): Promise<void>;
  /** Abre el selector de archivos. null si el usuario cancela. Lanza ARCHIVO_MUY_GRANDE si pasa de maxBytes. */
  pickText(maxBytes: number): Promise<string | null>;
}
