import { router } from 'expo-router';
import { View } from 'react-native';
import { RestoreBackup } from '@/app/features/backup/presentation/restore-backup';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { AppText, Button, IconTile, Screen } from '@/app/shared/presentation/components/primitives';
import { space } from '@/app/shared/presentation/theme/tokens';

/** Cuenta nueva con un respaldo: traer los datos, o empezar (o seguir) las preguntas. */
export const WelcomeScreen = () => {
  const userId = useUserId();
  const { onboarding } = useContainer();
  const { data: draft } = useAsync(async () => ({ saved: (await onboarding.getDraft(userId)) !== null }), [userId]);
  return (
    <Screen
      edges={['top', 'bottom']}
      footer={
        <>
          <RestoreBackup fresh />
          <Button label={draft?.saved ? t('Seguir donde quedé') : t('Empezar de cero')} kind="ghost" onPress={() => (router.canGoBack() ? router.back() : router.push('/configuracion'))} />
        </>
      }
    >
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <IconTile icon="backup-restore" tone="neutral" size={112} round />
        <AppText variant="headline" accessibilityRole="header" style={{ textAlign: 'center' }}>
          {t('Trae tus datos')}
        </AppText>
        <AppText muted style={{ textAlign: 'center' }}>
          {t('Elige el archivo de tu respaldo y sigues donde quedaste')}
        </AppText>
      </View>
    </Screen>
  );
};
