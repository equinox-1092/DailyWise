import { useState } from 'react';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Icon, Row } from '@/app/shared/presentation/components/primitives';
import { describeFileError, describeShareError } from '@/app/shared/presentation/format/error-messages';
import { useTheme } from '@/app/shared/presentation/theme/tokens';

/** Respaldo JSON: guardar una copia y restaurarla (reemplaza todo, con confirmación). */
export const BackupCard = () => {
  const c = useTheme();
  const userId = useUserId();
  const setProfile = useAppStore((s) => s.setProfile);
  const showToast = useAppStore((s) => s.showToast);
  const { backup } = useContainer();
  const [busy, setBusy] = useState<'GUARDAR' | 'RESTAURAR' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy('GUARDAR');
    try {
      await backup.shareBackup(userId);
    } catch (e) {
      showToast({ message: describeShareError(e) });
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    setBusy('RESTAURAR');
    setError(null);
    try {
      const profile = await backup.importFromFile(userId);
      if (profile) {
        setConfirming(false);
        setProfile(profile); // también invalida: todas las pantallas recargan y los recordatorios se reprograman
        showToast({ message: 'Listo: restauraste tu respaldo.' });
      }
    } catch (e) {
      setError(describeFileError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <Row>
        <Icon name="cloud-lock-outline" color={c.primary} />
        <AppText variant="heading">Respaldo</AppText>
      </Row>
      <AppText variant="caption" muted>
        Tus datos solo están en este celular. Guarda una copia en Drive, en tu correo o en tu computadora para no perderlos si cambias de celular.
      </AppText>
      <Button label="Guardar respaldo" icon="content-save-outline" kind="secondary" onPress={() => void save()} loading={busy === 'GUARDAR'} disabled={busy !== null} />
      <Button label="Restaurar un respaldo" icon="backup-restore" kind="ghost" onPress={() => setConfirming(true)} disabled={busy !== null} />

      <Sheet visible={confirming} onClose={() => (busy ? undefined : setConfirming(false))} title="¿Restaurar un respaldo?">
        <AppText>
          Todos tus datos actuales (movimientos, metas, pagos fijos, categorías y rachas) se reemplazan por los del archivo. Esto no se puede deshacer.
        </AppText>
        <AppText muted>Si quieres conservar lo que tienes ahora, guarda primero un respaldo.</AppText>
        {error && (
          <AppText color={c.bad} accessibilityLiveRegion="polite">
            {error}
          </AppText>
        )}
        <Button label="Guardar respaldo actual primero" icon="content-save-outline" kind="secondary" onPress={() => void save()} loading={busy === 'GUARDAR'} disabled={busy !== null} />
        <Button label="Elegir archivo y reemplazar" icon="file-replace-outline" kind="danger" onPress={() => void restore()} loading={busy === 'RESTAURAR'} disabled={busy !== null} />
      </Sheet>
    </Card>
  );
};
