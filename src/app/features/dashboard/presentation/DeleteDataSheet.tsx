import { router } from 'expo-router';
import { useState } from 'react';
import { useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { ErrorText, Notice, Sheet } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { useSignOut } from './use-sign-out';

/** Borrado definitivo de la cuenta. Hay que escribir la palabra: un toque por error no basta. */
export const DeleteDataSheet = ({ visible, onClose }: { visible: boolean; onClose: () => void }) => {
  const userId = useUserId();
  const { auth } = useContainer();
  const { end, leave } = useSignOut();
  const [typed, setTyped] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const word = t('BORRAR');
  const close = () => {
    if (running) return;
    setTyped('');
    setError(null);
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={close} title={t('¿Borrar todos tus datos?')}>
      <Notice tone="bad" icon="alert-outline" text={t('No se puede deshacer.')} />
      <AppText>{t('Pierdes tu cuenta, movimientos, categorías, pagos fijos, metas y rachas de este teléfono.')}</AppText>
      <Button
        label={t('Crear un respaldo antes')}
        icon="content-save-outline"
        kind="secondary"
        disabled={running}
        onPress={() => {
          close();
          router.push('/respaldo');
        }}
      />
      <TextField label={t('Escribe {word} para confirmar', { word })} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} editable={!running} />
      <ErrorText text={error} />
      <SaveButton
        label={t('Borrar mis datos')}
        savedLabel={t('Datos borrados')}
        icon="trash-can-outline"
        kind="danger"
        disabled={typed.trim().toUpperCase() !== word}
        save={async () => {
          setRunning(true);
          setError(null);
          await end(() => auth.deleteAccount(userId));
          const { [userId]: _removed, ...lastBackup } = usePrefs.getState().lastBackup;
          setPrefs({ lastBackup });
        }}
        onSaved={leave}
        onError={(e) => {
          setRunning(false);
          setError(describeError(e));
        }}
      />
    </Sheet>
  );
};
