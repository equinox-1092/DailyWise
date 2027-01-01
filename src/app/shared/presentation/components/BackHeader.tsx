import type { ReactNode } from 'react';
import { View } from 'react-native';
import { t } from '@/app/shared/i18n';
import { space, TOUCH } from '@/app/shared/presentation/theme/tokens';
import { AppText, IconButton, Row } from './primitives';
import { useGoBack } from '@/app/shared/presentation/use-go-back';

/** Cabecera de una pantalla interior: volver y título. */
export const BackHeader = ({ title, right }: { title: string; right?: ReactNode }) => (
  <Row gap={space.xs} style={{ paddingLeft: space.sm, paddingRight: space.page, minHeight: 56 }}>
    <IconButton icon="arrow-left" label={t('Atrás')} onPress={useGoBack()} />
    <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
      {title}
    </AppText>
    {right}
  </Row>
);

/** Cabecera de lo que se abre encima para una sola tarea: cerrar, título al centro y, si hace falta, otra acción. */
/** `title`: texto, o un control que dice lo mismo (Gasto o Ingreso). */
export const CloseHeader = ({ title, right, color, onClose }: { title: ReactNode; right?: ReactNode; color?: string; onClose: () => void }) => (
  <Row gap={space.xs} style={{ paddingHorizontal: space.sm, minHeight: 56 }}>
    <IconButton icon="close" label={t('Cerrar')} color={color} onPress={onClose} />
    {typeof title === 'string' ? (
      <AppText variant="title" color={color} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, textAlign: 'center' }}>
        {title}
      </AppText>
    ) : (
      <View style={{ flex: 1 }}>{title}</View>
    )}
    {right ?? <View style={{ width: TOUCH }} />}
  </Row>
);
