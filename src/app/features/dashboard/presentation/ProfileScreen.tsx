import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useLastBackup } from '@/app/features/backup/presentation/last-backup';
import { savingsText } from '@/app/features/budget/presentation/savings-text';
import { useAppStore, useProfile } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { TabHeader } from '@/app/main/session/shell-ui';
import { t } from '@/app/shared/i18n';
import { Pill, Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Icon, IconTile, PressCard, Row, Screen, type Tone } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatDate } from '@/app/shared/presentation/format/format';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useSignOut } from './use-sign-out';

const LinkCard = ({
  icon,
  tone = 'primary',
  title,
  detail,
  right,
  spoken,
  onPress,
}: {
  icon: string;
  tone?: Tone;
  title: string;
  detail: string;
  right?: React.ReactNode;
  spoken?: string;
  onPress: () => void;
}) => {
  const c = useTheme();
  return (
    <PressCard onPress={onPress} accessibilityLabel={[title, detail, spoken].filter(Boolean).join(', ')}>
      <Row gap={space.md}>
        <IconTile icon={icon} tone={tone} round />
        <View style={{ flex: 1 }}>
          <AppText variant="heading">{title}</AppText>
          <AppText variant="caption" muted>
            {detail}
          </AppText>
        </View>
        {right}
        <Icon name="chevron-right" size={20} color={c.textMuted} />
      </Row>
    </PressCard>
  );
};

export const ProfileScreen = () => {
  const c = useTheme();
  const profile = useProfile();
  const username = useAppStore((s) => s.user?.username) ?? '';
  const showToast = useAppStore((s) => s.showToast);
  const { auth } = useContainer();
  const { end, leave } = useSignOut();
  const backup = useLastBackup();
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const savings = savingsText(profile);

  const logout = async () => {
    setBusy(true);
    try {
      await end(auth.logout);
      leave();
    } catch (e) {
      setBusy(false);
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };

  return (
    <Screen header={<TabHeader title={t('Perfil')} />} fab>
      <Card>
        <Row gap={space.md}>
          <View style={{ width: 56, height: 56, borderRadius: radius.pill, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <AppText variant="heading" color={c.onPrimarySoft} maxFontSizeMultiplier={1.2} accessibilityElementsHidden importantForAccessibility="no">
              {username.slice(0, 2).toUpperCase()}
            </AppText>
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="title" numberOfLines={1}>
              {username}
            </AppText>
            <AppText variant="caption" muted>
              {t('Desde el {date}', { date: formatDate(profile.openingDate) })}
            </AppText>
          </View>
        </Row>
      </Card>
      <LinkCard
        icon="tune-variant"
        title={t('Perfil financiero')}
        detail={`${profile.incomeType === 'FIJO' ? t('Ingreso fijo') : t('Ingreso variable')} · ${profile.expenseStyle === 'FIJOS' ? t('Gastos fijos') : t('Gastos fluctuantes')}`}
        onPress={() => router.push('/mi-perfil')}
      />
      <LinkCard
        icon="piggy-bank-outline"
        title={t('Meta de ahorro')}
        detail={savings.detail}
        spoken={savings.value}
        right={
          <AppText variant="heading" money color={c.primary}>
            {savings.value}
          </AppText>
        }
        onPress={() => router.push('/meta-ahorro')}
      />
      <LinkCard
        icon={backup.stale ? 'cloud-alert-outline' : 'cloud-check-outline'}
        tone={backup.stale ? 'warn' : 'good'}
        title={t('Último respaldo')}
        detail={backup.text}
        right={backup.stale ? <Pill tone="warn" text={t('Pendiente')} /> : <Pill tone="good" icon="check-circle-outline" text={t('Al día')} />}
        onPress={() => router.push('/respaldo')}
      />
      <PressCard tone="primary" onPress={() => router.push('/ajustes')} accessibilityLabel={t('Ajustes')}>
        <Row gap={space.md}>
          <IconTile icon="cog-outline" solid round />
          <AppText variant="heading" color={c.onPrimarySoft} style={{ flex: 1 }}>
            {t('Ajustes')}
          </AppText>
          <Icon name="chevron-right" size={20} color={c.onPrimarySoft} />
        </Row>
      </PressCard>
      <Button label={t('Cerrar sesión')} icon="logout" kind="dangerSoft" onPress={() => setLeaving(true)} />

      <Sheet visible={leaving} onClose={() => setLeaving(false)} title={t('¿Cerrar sesión?')}>
        <AppText muted>{t('Tus datos siguen en este teléfono. Necesitarás tu contraseña para volver a entrar.')}</AppText>
        <Button label={t('Cerrar sesión')} icon="logout" kind="danger" loading={busy} onPress={() => void logout()} />
        <Button label={t('Cancelar')} kind="ghost" onPress={() => setLeaving(false)} />
      </Sheet>
    </Screen>
  );
};
