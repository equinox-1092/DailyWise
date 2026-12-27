import { Directory, File, Paths } from 'expo-file-system';
import { SaveFormat } from 'expo-image-manipulator';
import { CameraType } from 'expo-image-picker';
import type { ProfilePhotoStore } from '@/app/features/auth/application/ports';
import { discard, pickImage, reencoded } from '@/app/shared/data/photo-file';
import { newRequestId } from '@/app/shared/domain/request-id';

/** Se ve, como mucho, a 120 dp: alcanza para las pantallas más nítidas. */
const SIDE = 480;

const folder = () => {
  const dir = new Directory(Paths.document, 'perfil');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
};

export const expoProfilePhotoStore: ProfilePhotoStore = {
  async pick(from) {
    // El recorte es el del sistema: la persona encuadra su cara.
    const photo = await pickImage(from, { allowsEditing: true, aspect: [1, 1], shape: 'oval', cameraType: CameraType.front });
    if (!photo) return null;
    const side = Math.min(photo.width, photo.height);
    const small = await reencoded(
      photo.uri,
      (image) => {
        // Si volvió sin recortar, se queda con el centro.
        if (photo.width !== photo.height) image.crop({ originX: Math.floor((photo.width - side) / 2), originY: Math.floor((photo.height - side) / 2), width: side, height: side });
        image.resize({ width: SIDE, height: SIDE });
      },
      SaveFormat.WEBP,
      0.8,
    );
    // Nombre nuevo cada vez: con el mismo, la pantalla seguiría mostrando la anterior.
    const name = `${newRequestId()}.webp`;
    await small.move(new File(folder(), name));
    discard(new File(photo.uri));
    return name;
  },

  uri: (name) => new File(folder(), name).uri,

  keepOnly(used) {
    for (const item of folder().list()) if (item instanceof File && !used.has(item.name)) discard(item);
  },
};
