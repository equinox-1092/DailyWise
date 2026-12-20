import { PendingSection } from '@/app/features/detections/presentation/PendingSection';
import { MovementsScreen } from '@/app/features/movements/presentation/MovementsScreen';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';

/** Une Movimientos con los pagos detectados: `movements` no conoce `detections`. */
export const MovementsTab = () => {
  const userId = useUserId();
  const { detections } = useContainer();
  const { data } = useAsync(() => detections.summary(userId), [userId]);
  return <MovementsScreen pendingCount={data?.count ?? 0} renderPending={(full, onSeeAll) => <PendingSection full={full} onSeeAll={onSeeAll} />} />;
};
