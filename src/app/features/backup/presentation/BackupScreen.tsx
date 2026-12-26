import { useState } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { BACKUP_PASSWORD_MIN } from '@/app/features/backup/domain/encrypted-backup';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { isDomainError } from '@/app/shared/domain/errors';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { ErrorText, Notice } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Card, IconTile, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeShareError } from '@/app/shared/presentation/format/error-messages';
import { plural } from '@/app/shared/presentation/format/format';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useLastBackup } from './last-backup';
import { RestoreBackup } from './restore-backup';

/** Crear una copia (con contraseña si se quiere) y restaurarla. */
export const BackupScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const { backup } = useContainer();
  const last = useLastBackup();
  const [locked, setLocked] = useState(false);
  const photos = useAsync(() => backup.photoCount(userId), [userId]).data ?? 0;
  const [withPhotos, setWithPhotos] = useState(true);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const tooShort = password.length < BACKUP_PASSWORD_MIN;

  const save = async () => {
    setError(null);
    await backup.shareBackup(userId, locked ? password : undefined, withPhotos);
    setPrefs({ lastBackup: { ...usePrefs.getState().lastBackup, [userId]: Date.now() } });
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen header={<BackHeader title={t('Respaldo y restauración')} />} edges={['top', 'bottom']}>
        <Card tone={last.stale ? 'warn' : 'good'}>
          <Row gap={space.md}>
            <IconTile icon={last.stale ? 'cloud-alert-outline' : 'cloud-check-outline'} tone="surface" round />
            <View style={{ flex: 1 }}>
              <AppText variant="heading" color={last.stale ? c.onWarnSoft : c.onGoodSoft}>
                {t('Último respaldo')}
              </AppText>
              <AppText variant="caption" color={last.stale ? c.onWarnSoft : c.onGoodSoft}>
                {last.text}
              </AppText>
            </View>
          </Row>
        </Card>

        <Card>
          <View>
            <AppText variant="heading">{t('Guardar respaldo')}</AppText>
            <AppText variant="caption" muted>
              {t('Tus datos viven solo en este teléfono. Guarda el archivo en otro lugar.')}
            </AppText>
          </View>
          {photos > 0 && (
            <ToggleRow
              flush
              icon="image-outline"
              title={t('Incluir fotos de recibos')}
              detail={t('{n} en total. El archivo pesa más.', { n: plural(photos, t('foto'), t('fotos')) })}
              value={withPhotos}
              onChange={(v) => {
                setWithPhotos(v);
                setError(null);
              }}
            />
          )}
          <ToggleRow
            flush
            icon="lock-outline"
            title={t('Proteger con contraseña')}
            detail={t('Sin ella, nadie puede abrir el archivo')}
            value={locked}
            onChange={(v) => {
              setLocked(v);
              setPassword('');
              setRepeat('');
              setError(null);
            }}
          />
          {locked && (
            <>
              <TextField
                label={t('Contraseña del respaldo')}
                hint={t('Mínimo {n} caracteres', { n: BACKUP_PASSWORD_MIN })}
                icon="lock-outline"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TextField
                label={t('Repite la contraseña')}
                icon="lock-check-outline"
                value={repeat}
                onChangeText={setRepeat}
                error={repeat.length >= password.length && repeat !== password ? t('No coincide con la contraseña') : undefined}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Notice tone="warn" icon="alert-outline" text={t('Si la olvidas, no se puede recuperar el respaldo.')} />
            </>
          )}
          <ErrorText text={error} />
          <SaveButton
            label={t('Crear respaldo')}
            savedLabel={t('Respaldo creado')}
            icon="content-save-outline"
            disabled={locked && (tooShort || repeat !== password)}
            save={save}
            onSaved={() => {
              setPassword('');
              setRepeat('');
            }}
            onError={(e) => setError(isDomainError(e) && e.code === 'CONTRASENA_DEBIL' ? t('Mínimo {n} caracteres', { n: BACKUP_PASSWORD_MIN }) : describeShareError(e))}
          />
        </Card>

        <Card>
          <View>
            <AppText variant="heading">{t('Restaurar')}</AppText>
            <AppText variant="caption" muted>
              {t('Recupera tus datos desde un archivo de DailyWise.')}
            </AppText>
          </View>
          <RestoreBackup />
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
};
