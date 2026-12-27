import { router } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '@/app/main/session/app-store';
import { t } from '@/app/shared/i18n';
import { DayRing } from '@/app/shared/presentation/components/day-ring';
import { AppText, Button } from '@/app/shared/presentation/components/primitives';
import { Robot } from '@/app/shared/presentation/components/robot';
import { SceneLogo } from '@/app/shared/presentation/components/scene-logo';
import { easeOut, layout, motion, space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Medidas del dibujo sobre un teléfono de 390 dp de ancho; se escala entero. */
const ART = { width: 390, height: 484, ring: 460, logo: 230 };
/** Alto que piden el título y los botones. */
const COPY = 356;

const rise = (delay: number) => FadeInDown.duration(motion.enter).delay(delay).easing(easeOut);

/** La primera vez: qué hace la app, en una frase, y por dónde empezar. */
export const StartScreen = () => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // La entrada espera a que termine la intro de marca: si no, se vería oculta debajo.
  const introDone = useAppStore((s) => s.introDone);
  const k = Math.max(0.45, Math.min(width / ART.width, (height - insets.top - insets.bottom - COPY) / ART.height));
  if (!introDone) return <View style={{ flex: 1, backgroundColor: c.scene }} />;
  return (
    <View style={[s.root, { backgroundColor: c.scene, paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }]}>
      <View style={s.art}>
        <View style={{ width: ART.width * k, height: ART.height * k }}>
          <View style={[s.piece, { left: ((ART.width - ART.ring) / 2) * k, top: 2 * k }]}>
            <DayRing size={ART.ring * k} ratio={1} ticks={30} tick={18 * k} thickness={0.16} head={false} color={c.sceneLight} track={c.sceneTrack} />
          </View>
          <Animated.View entering={ZoomIn.duration(420).easing(easeOut).withInitialValues({ transform: [{ scale: 0.92 }] })} style={[s.piece, { left: 74 * k, top: 112 * k }]}>
            <SceneLogo size={ART.logo * k} />
          </Animated.View>
          <Animated.View entering={rise(420)} style={[s.piece, { left: 236 * k, top: 246 * k }]}>
            <Robot mood="saluda" height={210 * k} />
          </Animated.View>
        </View>
      </View>
      <View style={s.copy}>
        <Animated.View entering={rise(560)} style={{ gap: space.md }}>
          <AppText variant="display" color={c.onScene} accessibilityRole="header" maxFontSizeMultiplier={1.2}>
            {t('Sabe cuánto puedes gastar hoy')}
          </AppText>
          <AppText color={c.sceneMuted}>{t('Una cifra cada mañana. Tus datos se quedan en tu teléfono.')}</AppText>
        </Animated.View>
        <Animated.View entering={FadeIn.duration(motion.enter).delay(700)} style={{ gap: space.xs }}>
          <Button kind="scene" label={t('Empezar')} onPress={() => router.push('/registro')} />
          <Button kind="sceneGhost" label={t('Ya tengo cuenta o respaldo')} onPress={() => router.push('/ingresar')} />
        </Animated.View>
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  art: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  piece: { position: 'absolute' },
  copy: { gap: space.xl, paddingHorizontal: space.page, width: '100%', maxWidth: layout.formMax, alignSelf: 'center' },
});
