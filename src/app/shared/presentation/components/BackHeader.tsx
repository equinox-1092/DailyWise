import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { t } from '@/app/shared/i18n';
import { space } from '@/app/shared/presentation/theme/tokens';
import { AppText, IconButton, Row } from './primitives';

/** Cabecera de una pantalla interior: volver y título. */
export const BackHeader = ({ title, right }: { title: string; right?: ReactNode }) => (
  <Row gap={space.xs} style={{ paddingLeft: space.sm, paddingRight: space.page, minHeight: 56 }}>
    <IconButton icon="arrow-left" label={t('Atrás')} onPress={() => router.back()} />
    <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
      {title}
    </AppText>
    {right}
  </Row>
);
