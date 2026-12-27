import { Directory, File, Paths } from 'expo-file-system';
import { SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';
import type { ReceiptStore } from '@/app/features/movements/application/ports';
import { discard, pickImage, reencoded } from '@/app/shared/data/photo-file';
import { newRequestId } from '@/app/shared/domain/request-id';

/** Lado mayor. En WebP, un recibo se lee bien y pesa menos que en JPEG. Las fotos guardadas antes siguen en JPEG. */
const MAX_SIDE = 1400;
const QUALITY = 0.55;
/** Para leer hacen falta letras de unos 16 píxeles; una boleta larga reducida a `MAX_SIDE` no llega. */
const READ_SIDE = 2600;

const folder = () => {
  const dir = new Directory(Paths.document, 'recibos');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
};
const newName = (type: 'jpg' | 'webp') => `${newRequestId()}.${type}`;
/** Así empieza un WebP en base64 ("RIFF"). */
const WEBP_START = 'UklGR';

const shrunk = (photo: ImagePickerAsset, side: number, format: SaveFormat, compress: number) =>
  reencoded(
    photo.uri,
    (image) => {
      if (Math.max(photo.width, photo.height) > side) image.resize(photo.width >= photo.height ? { width: side } : { height: side });
    },
    format,
    compress,
  );

export const expoReceiptStore: ReceiptStore = {
  async pick(from, { forReading } = {}) {
    const photo = await pickImage(from);
    if (!photo) return null;
    const name = newName('webp');
    await (await shrunk(photo, MAX_SIDE, SaveFormat.WEBP, QUALITY)).move(new File(folder(), name));
    const copy = forReading ? await shrunk(photo, READ_SIDE, SaveFormat.JPEG, 0.9) : null;
    discard(new File(photo.uri)); // la copia a tamaño completo que dejó el selector en la caché
    return { name, readUri: copy?.uri ?? new File(folder(), name).uri, release: () => copy && discard(copy) };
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
