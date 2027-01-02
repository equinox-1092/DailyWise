import { useAppStore } from '@/app/main/session/app-store';
import { t } from '@/app/shared/i18n';
import { describeError } from '@/app/shared/presentation/format/error-messages';

/** Hace la operación, recarga todas las pantallas y avisa con "Deshacer". Si falla, lo dice y no cambia nada. */
export const useRun = () => {
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const run = async (action: () => Promise<unknown>, message: string, undo?: () => Promise<unknown>): Promise<boolean> => {
    try {
      await action();
      invalidate();
      showToast({ message, ...(undo && { actionLabel: t('Deshacer'), onAction: () => undo().then(invalidate) }) });
      return true;
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
      return false;
    }
  };
  /** Como `run`, para lo que devuelve su propio deshacer. */
  const runWithUndo = (action: () => Promise<{ undo: () => Promise<void> }>, message: string) => {
    let undo = async () => {};
    return run(async () => void ({ undo } = await action()), message, () => undo());
  };
  return { run, runWithUndo };
};
