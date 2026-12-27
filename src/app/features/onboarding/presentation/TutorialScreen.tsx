import type { ReactNode } from 'react';
import { View } from 'react-native';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { SPIN, STREAK } from '@/app/shared/presentation/components/celebration';
import { DayRing } from '@/app/shared/presentation/components/day-ring';
import { AppText, Button, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { Robot } from '@/app/shared/presentation/components/robot';
import { PlayOnce } from '@/app/shared/presentation/components/sprite-frames';
import { space } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';

const Idea = ({ art, title, body }: { art: ReactNode; title: string; body: string }) => (
  <Row gap={space.lg} style={{ minHeight: 128 }}>
    <View style={{ width: 96, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {art}
    </View>
    <View style={{ flex: 1, gap: 2 }}>
      <AppText variant="title" accessibilityRole="header">
        {title}
      </AppText>
      <AppText variant="note" muted>
        {body}
      </AppText>
    </View>
  </Row>
);

/** Cómo funciona, en cuatro ideas. Se abre desde Ayuda. */
export const TutorialScreen = () => {
  const goBack = useGoBack();
  return (
    <Screen header={<BackHeader title={t('Cómo funciona')} />} edges={['top', 'bottom']} footer={<Button label={t('Entendido')} onPress={goBack} />}>
      <Idea
        art={
          <DayRing size={92} ratio={0.78} ticks={30} tick={8} thickness={0.24}>
            <AppText variant="title" maxFontSizeMultiplier={1}>
              62
            </AppText>
          </DayRing>
        }
        title={t('Una cifra al día')}
        body={t('Lo que sobra pasa a mañana')}
      />
      <Idea art={<PlayOnce sheet={STREAK} height={104} duration={2000} />} title={t('Suma tu racha')} body={t('Cada día dentro del límite cuenta, y tienes 2 protectores al mes')} />
      <Idea art={<PlayOnce sheet={SPIN} height={116} duration={2400} />} title={t('Junta para algo')} body={t('Apartas y ves cuándo llegas')} />
      <Idea art={<Robot mood="saluda" height={116} />} title={t('Pregunta antes')} body={t('¿Me alcanza? te responde al instante')} />
    </Screen>
  );
};
