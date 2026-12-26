import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import type { ReceiptStore } from '@/app/features/movements/application/ports';
import { DomainError } from '@/app/shared/domain/errors';
import { newRequestId } from '@/app/shared/domain/request-id';

/** Lado mayor. En WebP, un recibo se lee bien y pesa menos que en JPEG. Las fotos guardadas antes siguen en JPEG. */
const MAX_SIDE = 1400;
const QUALITY = 0.55;

const folder = () => {
  const dir = new Directory(Paths.document, 'recibos');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
};
const newName = (type: 'jpg' | 'webp') => `${newRequestId()}.${type}`;
/** Así empieza un WebP en base64 ("RIFF"). */
const WEBP_START = 'UklGR';

const launch = async (from: 'camara' | 'galeria') => {
  if (from === 'galeria') return ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new DomainError('CAMARA_SIN_PERMISO');
  return ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
};

export const expoReceiptStore: ReceiptStore = {
  async pick(from) {
    const result = await launch(from);
    if (result.canceled) return null;
    const { uri, width, height } = result.assets[0];
    const context = ImageManipulator.manipulate(uri);
    if (Math.max(width, height) > MAX_SIDE) context.resize(width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE });
    // Volver a codificarla también le quita la ubicación y los demás datos de la cámara.
    const saved = await (await context.renderAsync()).saveAsync({ format: SaveFormat.WEBP, compress: QUALITY });
    const name = newName('webp');
    await new File(saved.uri).move(new File(folder(), name));
    try {
      new File(uri).delete(); // la copia a tamaño completo que dejó el selector en la caché
    } catch {
      // Android la borra cuando necesita espacio.
    }
    return name;
  },

  uri: (name) => new File(folder(), name).uri,

  async read(name) {
    const file = new File(folder(), name);
    return file.exists ? file.base64() : null;
  },

  async write(base64) {
    const name = newName(base64.startsWith(WEBP_START) ? 'webp' : 'jpg');
    const file = new File(folder(), name);
    file.create();
    await file.write(base64, { encoding: 'base64' });
    return name;
  },

  keepOnly(used, minAgeMs) {
    const limit = Date.now() - minAgeMs;
    for (const item of folder().list()) {
      if (item instanceof File && !used.has(item.name) && (item.lastModified ?? 0) <= limit) item.delete();
    }
  },
};
