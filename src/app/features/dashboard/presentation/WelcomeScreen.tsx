import { router } from 'expo-router';
import { View } from 'react-native';
import { RestoreBackup } from '@/app/features/backup/presentation/restore-backup';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { BrandLogo } from '@/app/shared/presentation/components/brand-mark';
import { AppText, Button, Card, IconTile, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Cuenta nueva: empezar la configuración (o seguirla) o traer los datos de un respaldo. */
export const WelcomeScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const { onboarding } = useContainer();
  const { data: draft } = useAsync(async () => ({ saved: (await onboarding.getDraft(userId)) !== null }), [userId]);
  const started = draft?.saved === true;
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ alignItems: 'center', gap: space.md, paddingTop: space.xxl, paddingBottom: space.lg }}>
        <BrandLogo size={72} color={c.primary} hole={c.bg} />
        <AppText variant="headline" accessibilityRole="header" style={{ textAlign: 'center' }}>
          {t('Tu cuenta está lista')}
        </AppText>
        <AppText muted style={{ textAlign: 'center' }}>
          {t('Cuéntanos de tu dinero y te decimos cuánto puedes gastar cada día.')}
        </AppText>
      </View>
      <Card>
        <Row gap={space.md}>
          <IconTile icon="rocket-launch-outline" round />
          <View style={{ flex: 1 }}>
            <AppText variant="heading">{started ? t('Sigue donde quedaste') : t('Empezar de cero')}</AppText>
            <AppText variant="caption" muted>
              {t('Unas preguntas cortas')}
            </AppText>
          </View>
        </Row>
        <Button label={started ? t('Continuar configuración') : t('Configurar mi presupuesto')} trailing="arrow-right" onPress={() => router.push('/configuracion')} />
      </Card>
      <Card>
        <Row gap={space.md}>
          <IconTile icon="backup-restore" round />
          <View style={{ flex: 1 }}>
            <AppText variant="heading">{t('Ya usaba DailyWise')}</AppText>
            <AppText variant="caption" muted>
              {t('Recupera tus datos desde un archivo.')}
            </AppText>
          </View>
        </Row>
        <RestoreBackup fresh />
      </Card>
    </Screen>
  );
};
