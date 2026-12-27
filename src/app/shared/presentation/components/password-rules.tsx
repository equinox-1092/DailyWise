import { View } from 'react-native';
import { t } from '@/app/shared/i18n';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Icon, Row } from './primitives';

/** Reglas que se marcan solas mientras se escribe. Las define el dominio de quien las usa. */
export const PasswordRules = ({ checks }: { checks: readonly { label: string; ok: boolean }[] }) => {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.xs }}>
      {checks.map((k) => (
        <View key={k.label} accessible accessibilityLabel={`${k.label}: ${k.ok ? t('cumplido') : t('pendiente')}`}>
          <Row gap={space.xs + 2}>
            <Icon name={k.ok ? 'check-circle' : 'circle-outline'} size={18} color={k.ok ? c.good : c.borderStrong} />
            <AppText variant="caption" muted>
              {k.label}
            </AppText>
          </Row>
        </View>
      ))}
    </View>
  );
};
