import { router } from 'expo-router';
import { useState } from 'react';
import { useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { ErrorText, Sheet } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { forgetUser, usePrefs } from '@/app/shared/presentation/prefs';
import { useSignOut } from './use-sign-out';

/** Borrado definitivo de la cuenta. Hay que escribir la palabra: un toque por error no basta. */
export const DeleteDataSheet = ({ visible, onClose }: { visible: boolean; onClose: () => void }) => {
  const userId = useUserId();
  const { auth, profilePhotos } = useContainer();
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
    <Sheet visible={visible} onClose={close} title={t('¿Borrar todo?')}>
      <AppText muted>{t('Pierdes tu cuenta, movimientos, fotos, tarjetas, deudas, metas y rachas de este teléfono. No se puede deshacer.')}</AppText>
      <Button
        label={t('Crear un respaldo antes')}
        icon="cloud-upload-outline"
        kind="neutral"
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
          forgetUser(userId);
          profilePhotos.keepOnly(new Set(Object.values(usePrefs.getState().photo)));
        }}
        onSaved={leave}
        onError={(e) => {
          setRunning(false);
          setError(describeError(e));
        }}
      />
      <Button label={t('Cancelar')} kind="ghost" disabled={running} onPress={close} />
    </Sheet>
  );
};
