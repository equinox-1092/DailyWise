import { useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { BACKUP_PASSWORD_MIN } from '@/app/features/backup/domain/encrypted-backup';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { isDomainError } from '@/app/shared/domain/errors';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Icon, ListGroup, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeShareError } from '@/app/shared/presentation/format/error-messages';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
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
      <Screen
        header={<BackHeader title={t('Respaldo')} />}
        edges={['top', 'bottom']}
        footer={
          <>
            <ErrorText text={error} />
            <SaveButton
              label={t('Crear respaldo')}
              savedLabel={t('Respaldo creado')}
              icon="cloud-upload-outline"
              disabled={locked && (tooShort || repeat !== password)}
              save={save}
              onSaved={() => {
                setPassword('');
                setRepeat('');
              }}
              onError={(e) => setError(isDomainError(e) && e.code === 'CONTRASENA_DEBIL' ? t('Mínimo {n} caracteres', { n: BACKUP_PASSWORD_MIN }) : describeShareError(e))}
            />
            <RestoreBackup />
          </>
        }
      >
        {/* Con los campos de contraseña abiertos, el estado deja su sitio al formulario. */}
        {!locked && (
          <Animated.View entering={FadeIn.duration(motion.base)} style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.lg }}>
            <View style={[s.disc, { backgroundColor: c.surfaceAlt }]}>
              <Icon name={last.stale ? 'cloud-alert-outline' : 'cloud-check-outline'} size={60} color={last.stale ? c.warn : c.good} />
            </View>
            <AppText variant="headline" accessibilityRole="header" style={{ textAlign: 'center' }}>
              {last.days === null ? t('Guarda una copia de tus datos') : last.stale ? t('Toca hacer otro respaldo') : t('Tus datos tienen respaldo')}
            </AppText>
            <AppText muted style={{ textAlign: 'center' }}>
              {last.days === null ? t('Hoy están solo en este teléfono') : t('Último respaldo: {when}', { when: last.text.toLowerCase() })}
            </AppText>
          </Animated.View>
        )}
        <ListGroup>
          <ToggleRow
            icon="lock-outline"
            title={t('Proteger con contraseña')}
            detail={locked ? undefined : t('Sin ella, cualquiera puede abrirlo')}
            value={locked}
            onChange={(v) => {
              setLocked(v);
              setPassword('');
              setRepeat('');
              setError(null);
            }}
          />
          {photos > 0 && (
            <ToggleRow
              icon="image-multiple-outline"
              title={t('Incluir fotos de recibos')}
              detail={t('{n} en total', { n: photos })}
              value={withPhotos}
              onChange={(v) => {
                setWithPhotos(v);
                setError(null);
              }}
            />
          )}
        </ListGroup>
        {locked ? (
          <>
            <TextField label={t('Contraseña del respaldo')} hint={t('{n} caracteres o más', { n: BACKUP_PASSWORD_MIN })} icon="lock-outline" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} />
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
            <Row gap={space.md}>
              <Icon name="alert-outline" size={24} color={c.warn} />
              <AppText variant="row" style={{ flex: 1 }}>
                {t('Si la olvidas, no se puede recuperar')}
              </AppText>
            </Row>
          </>
        ) : (
          <AppText variant="note" muted style={{ textAlign: 'center' }}>
            {t('Guarda el archivo fuera de este teléfono')}
          </AppText>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
};

const s = StyleSheet.create({
  disc: { width: 120, height: 120, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
});
