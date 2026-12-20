import { requireOptionalNativeModule } from 'expo';
import { createHash } from 'react-native-quick-crypto';
import type { NotificationReader, RawNotification } from '@/app/features/detections/domain/notification-reader';

/** modules/payment-notifications. Solo existe en Android. */
interface NativeReader {
  isAvailable(): boolean;
  isGranted(): boolean;
  openPermission(): void;
  setAllowedPackages(packages: string[]): void;
  getActive(): Promise<RawNotification[]>;
}

const native = requireOptionalNativeModule<NativeReader>('PaymentNotifications');

export const androidNotificationReader: NotificationReader = {
  available: () => native?.isAvailable() ?? false,
  granted: () => native?.isGranted() ?? false,
  openPermission: () => native?.openPermission(),
  allow: (packages) => native?.setAllowedPackages([...packages]),
  active: async () => (await native?.getActive()) ?? [],
};

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
