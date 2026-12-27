import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { DayRing } from '@/app/shared/presentation/components/day-ring';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Icon, Press } from '@/app/shared/presentation/components/primitives';
import { RobotBody } from '@/app/shared/presentation/components/robot';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { easeOut, layout, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useSignOut } from './use-sign-out';

const RING = 304;
const SENSOR = 128;

/** Pide la huella para ver la app. La contraseña siempre sirve: la huella puede fallar o ya no estar registrada. */
export const LockScreen = () => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const user = useAppStore((s) => s.user);
  const setLocked = useAppStore((s) => s.setLocked);
  const { auth, biometrics } = useContainer();
  const { end, leave } = useSignOut();
  const [typing, setTyping] = useState(false);
  const [awake, setAwake] = useState(false);
  const [available, setAvailable] = useState(true);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // En pantallas bajas todo se achica junto.
  const k = Math.min(1, Math.max(0.62, (height - insets.top - insets.bottom - 230) / 540));

  const askFingerprint = useCallback(async () => {
    try {
      if (!(await biometrics.available())) {
        setAvailable(false);
        setTyping(true);
      } else if (await biometrics.confirm(t('Entra a DailyWise'), t('Usar contraseña'))) setLocked(false);
      else setAwake(false);
    } catch {
      setTyping(true); // el lector no respondió: queda la contraseña
    }
  }, [biometrics, setLocked]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- los cambios llegan después de preguntar al teléfono
    void askFingerprint();
  }, [askFingerprint]);

  const wake = () => {
    setAwake(true);
    void askFingerprint();
  };
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  };
  const enter = () =>
    run(async () => {
      await auth.login(user?.username ?? '', password);
      setLocked(false);
    });

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.scene }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + space.lg }} keyboardShouldPersistTaps="handled" bounces={false}>
        <View style={{ alignItems: 'center' }}>
          <RobotBody mood={awake || typing ? 'saluda' : 'dormido'} height={210 * (typing ? 0.7 : k)} focused />
          {!typing && (
            <DayRing size={RING * k} ratio={awake ? 1 : 0} tick={16} thickness={0.3} head={false} color={c.sceneLight} track={c.sceneTrack}>
              <Press accessibilityLabel={t('Entrar con huella')} onPress={wake} style={[s.sensor, { width: SENSOR * k, height: SENSOR * k, backgroundColor: c.onScene }]}>
                <Icon name="fingerprint" size={72 * k} color={c.scene} />
              </Press>
            </DayRing>
          )}
        </View>
        <View style={s.words}>
          <AppText variant="hero" color={c.onScene} accessibilityRole="header" style={s.center}>
            {typing ? t('Tu cifra te espera') : t('Toca para ver tu día')}
          </AppText>
          <AppText variant="row" color={c.sceneMuted} style={s.center}>
            {t('Sesión de {name}', { name: user?.username ?? '' })}
          </AppText>
        </View>
        <View style={{ flex: 1 }} />
        {typing ? (
          <Animated.View entering={SlideInDown.duration(motion.enter).easing(easeOut)} style={[s.sheet, { backgroundColor: c.sheet, paddingBottom: insets.bottom + space.lg }]}>
            <View style={s.form}>
              <TextField
                label={t('Contraseña')}
                icon="lock-outline"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  setError(null);
                }}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                returnKeyType="done"
                onSubmitEditing={() => void enter()}
              />
              <ErrorText text={error} />
              <View style={{ gap: space.xs }}>
                <Button label={t('Ingresar')} loading={busy} disabled={password === ''} onPress={() => void enter()} />
                {available && <Button label={t('Usar huella')} kind="ghost" disabled={busy} onPress={() => setTyping(false)} />}
                <Button label={t('Entrar con otra cuenta')} kind="ghost" disabled={busy} onPress={() => void run(() => end(auth.logout).then(leave))} />
              </View>
            </View>
          </Animated.View>
        ) : (
          <Animated.View entering={FadeIn.duration(motion.enter)} style={[s.form, { gap: space.xs, paddingHorizontal: space.page, paddingBottom: insets.bottom + space.lg }]}>
            {error && (
              <AppText variant="note" color={c.onScene} accessibilityLiveRegion="polite" style={s.center}>
                {error}
              </AppText>
            )}
            <Button label={t('Usar contraseña')} kind="sceneGhost" onPress={() => setTyping(true)} />
            <Button label={t('Entrar con otra cuenta')} kind="sceneGhost" onPress={() => void run(() => end(auth.logout).then(leave))} />
          </Animated.View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const s = StyleSheet.create({
  sensor: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  words: { gap: space.xs, paddingHorizontal: space.page, paddingVertical: space.lg },
  center: { textAlign: 'center' },
  sheet: { borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, paddingHorizontal: space.xl, paddingTop: space.xl },
  form: { width: '100%', maxWidth: layout.formMax, alignSelf: 'center', gap: space.lg },
});
