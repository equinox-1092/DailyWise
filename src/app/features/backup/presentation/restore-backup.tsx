import { useRef, useState } from 'react';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { LoadingOverlay } from '@/app/shared/presentation/components/brand-motion';
import { ErrorText, Sheet } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeFileError } from '@/app/shared/presentation/format/error-messages';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';

/**
 * Elegir un respaldo y restaurarlo. `fresh`: la cuenta aún no tiene datos, así que no hay nada que advertir.
 * Siempre se confirma antes de reemplazar, y si el archivo está cifrado se pide su contraseña.
 */
export const RestoreBackup = ({ fresh }: { fresh?: boolean }) => {
  const userId = useUserId();
  const { backup } = useContainer();
  const setProfile = useAppStore((s) => s.setProfile);
  const showToast = useAppStore((s) => s.showToast);
  const [file, setFile] = useState<{ text: string; encrypted: boolean } | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async () => {
    setBusy(true);
    setError(null);
    try {
      const picked = await backup.pickBackup();
      setPassword('');
      setFile(picked);
    } catch (e) {
      setError(describeFileError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button label={fresh ? t('Elegir archivo de respaldo') : t('Restaurar desde un archivo')} icon={fresh ? 'file-restore-outline' : undefined} kind={fresh ? 'primary' : 'ghost'} loading={busy} onPress={() => void pick()} />
      {!file && <ErrorText text={error} />}
      {/* Con la restauración en marcha no se cierra: los datos ya cambiaron y hay que aplicarlos. */}
      <Sheet visible={file !== null} onClose={() => !busy && setFile(null)} title={t('¿Restaurar este respaldo?')}>
        {file && (
          <>
            {!fresh && <AppText muted>{t('Reemplaza todos tus datos actuales. No se puede deshacer.')}</AppText>}
            {file.encrypted && (
              <TextField
                label={t('Contraseña del respaldo')}
                hint={t('Escríbela para restaurar')}
                icon="lock-outline"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
              />
            )}
            <ErrorText text={error} />
            <RestoreAction
              danger={!fresh}
              disabled={file.encrypted && !password}
              run={() => {
                setBusy(true);
                setError(null);
                setRestoring(true);
                return backup.restore(userId, file.text, password).finally(() => setRestoring(false));
              }}
              onDone={(profile) => {
                setBusy(false);
                setFile(null);
                // Lo que hay ahora es lo que está en ese archivo: ya tiene respaldo.
                setPrefs({ lastBackup: { ...usePrefs.getState().lastBackup, [userId]: Date.now() } });
                setProfile(profile); // también invalida: todas las pantallas recargan y los recordatorios se reprograman
                showToast({ message: t('Respaldo restaurado.') });
              }}
              onError={(e) => {
                setBusy(false);
                setError(describeFileError(e));
              }}
            />
            <Button label={t('Cancelar')} kind="ghost" disabled={busy} onPress={() => setFile(null)} />
            <LoadingOverlay visible={restoring} label={t('Restaurando tus datos')} />
          </>
        )}
      </Sheet>
    </>
  );
};

/** Guarda el resultado hasta que el botón termina su animación: aplicarlo antes desmontaría la pantalla. */
const RestoreAction = <T,>({
  danger,
  disabled,
  run,
  onDone,
  onError,
}: {
  danger: boolean;
  disabled: boolean;
  run: () => Promise<T>;
  onDone: (result: T) => void;
  onError: (e: unknown) => void;
}) => {
  const result = useRef<T>(undefined);
  return (
    <SaveButton
      label={danger ? t('Reemplazar mis datos') : t('Restaurar')}
      savedLabel={t('Restaurado')}
      icon="backup-restore"
      kind={danger ? 'danger' : 'primary'}
      disabled={disabled}
      save={async () => {
        result.current = await run();
      }}
      onSaved={() => onDone(result.current as T)}
      onError={onError}
    />
  );
};
