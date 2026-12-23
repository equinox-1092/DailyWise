import { requireOptionalNativeModule } from 'expo';
import type { DailyWidget } from '@/app/features/budget/application/ports';

/** modules/daily-widget. Solo existe en Android. */
const native = requireOptionalNativeModule<{ setData(json: string | null): void }>('DailyWidget');

export const androidDailyWidget: DailyWidget = {
  show: (days, addLabel) => native?.setData(JSON.stringify({ days, addLabel })),
  clear: () => native?.setData(null),
};
