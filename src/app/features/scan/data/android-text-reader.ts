import { requireOptionalNativeModule } from 'expo';
import type { PhotoText, TextReader } from '@/app/features/scan/domain/text-reader';

/** modules/receipt-text. Solo existe en Android; donde falta, la foto se guarda y el monto se escribe. */
const native = requireOptionalNativeModule<TextReader>('ReceiptText');

const NOTHING: PhotoText = { width: 1, height: 1, lines: [] };

export const androidTextReader: TextReader = { read: async (uri) => (native ? native.read(uri) : NOTHING) };
