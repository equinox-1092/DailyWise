import { router } from 'expo-router';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { AppText, Card, IconTile, Row, SmallButton } from '@/app/shared/presentation/components/primitives';
import { formatMoney, plural } from '@/app/shared/presentation/format/format';
import { motion, space } from '@/app/shared/presentation/theme/tokens';

/** Aviso discreto de Inicio. Su total no entra en ninguna cifra de la pantalla. */
export const PendingBanner = () => {
  const userId = useUserId();
  const { detections } = useContainer();
  const { data } = useAsync(() => detections.summary(userId), [userId]);
  if (!data || data.count === 0) return null;
  return (
    <Animated.View entering={FadeIn.duration(motion.base)} exiting={FadeOut.duration(motion.fast)}>
      <Card style={{ paddingVertical: space.md }}>
        <Row gap={space.md}>
          <IconTile icon="cellphone-check" tone="primary" round />
          <View style={{ flex: 1 }}>
            <AppText variant="heading">{plural(data.count, t('pendiente'), t('pendientes'))}</AppText>
            <AppText variant="caption" muted money>
              {t('{amount} por confirmar', { amount: formatMoney(data.totalCents) })}
            </AppText>
          </View>
          <SmallButton
            label={t('Revisar')}
            accessibilityLabel={t('Revisar pendientes')}
            onPress={() => router.navigate({ pathname: '/movimientos', params: { pendientes: String(Date.now()) } })}
          />
        </Row>
      </Card>
    </Animated.View>
  );
};
