import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { DomainError } from '@/app/shared/domain/errors';
import type { FileSharer } from '@/app/features/backup/application/ports';

/** Tiempo para que la app elegida (Drive, Gmail…) termine de leer el archivo: puede hacerlo después de cerrarse la hoja. */
const KEEP_MS = 10 * 60 * 1000;
/** Carpetas donde el selector de archivos y la impresión dejan sus copias. */
const LEFTOVER_DIRS = ['DocumentPicker', 'Print'];

/** Borra de la caché los respaldos y reportes ya compartidos: llevan todos los movimientos sin cifrar. */
export const purgeTempFiles = (): void => {
  try {
    const limit = Date.now() - KEEP_MS;
    for (const item of Paths.cache.list()) {
      const stale = item instanceof File ? item.name.startsWith('dailywise-') && (item.lastModified ?? 0) < limit : LEFTOVER_DIRS.includes(item.name);
      if (stale) item.delete();
    }
  } catch {
    // Es limpieza: si falla, la app abre y comparte igual, y se reintenta la próxima vez.
  }
};

const share = async (file: File, mimeType: string) => {
  if (!(await Sharing.isAvailableAsync())) throw new Error('compartir no disponible');
  // Si el usuario cierra la hoja de compartir, la promesa se resuelve igual: no es un error.
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: file.name });
  // Si la app se cierra antes, se borra al abrirla.
  setTimeout(purgeTempFiles, KEEP_MS + 1_000);
};

export const expoFileSharer = (): FileSharer => ({
  async shareText(fileName, mimeType, content) {
    purgeTempFiles();
    const file = new File(Paths.cache, fileName);
    file.create({ overwrite: true });
    await file.write(content);
    await share(file, mimeType);
  },

  async sharePdf(fileName, html) {
    purgeTempFiles();
    // A4 en puntos. `textZoom` fijo: con la letra grande del teléfono, los montos se saldrían de su columna.
    const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842, textZoom: 100 });
    // printToFileAsync usa un nombre al azar; se renombra para que el archivo compartido se entienda.
    const target = new File(Paths.cache, fileName);
    await new File(uri).move(target, { overwrite: true });
    await share(target, 'application/pdf');
  },

  async previewPdf(html) {
    await Print.printAsync({ html });
  },

  async pickText(maxBytes) {
    const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
    if (result.canceled) return null;
    const copy = new File(result.assets[0].uri);
    try {
      // El tamaño de la copia, no el que declara la app de origen: ese puede ser falso.
      if (copy.size > maxBytes) throw new DomainError('ARCHIVO_MUY_GRANDE');
      return await copy.text();
    } finally {
      purgeTempFiles(); // la copia no hace falta una vez leída
    }
  },
});
