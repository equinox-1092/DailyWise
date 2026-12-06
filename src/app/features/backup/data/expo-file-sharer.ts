import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { DomainError } from '@/app/shared/domain/errors';
import type { FileSharer } from '@/app/features/backup/application/ports';

const share = async (file: File, mimeType: string) => {
  if (!(await Sharing.isAvailableAsync())) throw new Error('compartir no disponible');
  // Si el usuario cierra la hoja de compartir, la promesa se resuelve igual: no es un error.
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: file.name });
};

export const expoFileSharer = (): FileSharer => ({
  async shareText(fileName, mimeType, content) {
    const file = new File(Paths.cache, fileName);
    file.create({ overwrite: true });
    await file.write(content);
    await share(file, mimeType);
  },

  async sharePdf(fileName, html) {
    const { uri } = await Print.printToFileAsync({ html });
    // printToFileAsync usa un nombre al azar; se renombra para que el archivo compartido se entienda.
    const target = new File(Paths.cache, fileName);
    await new File(uri).move(target, { overwrite: true });
    await share(target, 'application/pdf');
  },

  async pickText(maxBytes) {
    const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
    if (result.canceled) return null;
    const asset = result.assets[0];
    const file = new File(asset.uri);
    const size = asset.size ?? file.size;
    if (size > maxBytes) throw new DomainError('ARCHIVO_MUY_GRANDE');
    return file.text();
  },
});
