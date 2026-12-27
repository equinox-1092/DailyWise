import { File } from 'expo-file-system';
import { ImageManipulator, type ImageManipulatorContext, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { DomainError } from '@/app/shared/domain/errors';

export type PhotoSource = 'camara' | 'galeria';

/** Abre la cámara o la galería. `null` si se cancela. */
export const pickImage = async (from: PhotoSource, options: ImagePicker.ImagePickerOptions = {}): Promise<ImagePicker.ImagePickerAsset | null> => {
  const all: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, ...options };
  if (from === 'camara' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new DomainError('CAMARA_SIN_PERMISO');
  const result = from === 'camara' ? await ImagePicker.launchCameraAsync(all) : await ImagePicker.launchImageLibraryAsync(all);
  return result.canceled ? null : result.assets[0];
};

/** La vuelve a codificar con los cambios de `edit`. Eso también le quita la ubicación y los demás datos de la cámara. */
export const reencoded = async (uri: string, edit: (image: ImageManipulatorContext) => void, format: SaveFormat, compress: number): Promise<File> => {
  const context = ImageManipulator.manipulate(uri);
  edit(context);
  return new File((await (await context.renderAsync()).saveAsync({ format, compress })).uri);
};

export const discard = (file: File) => {
  try {
    file.delete();
  } catch {
    // Es la caché: Android la borra cuando necesita espacio.
  }
};
