import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { useAppStore } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, IconTile, Screen } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { layout, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useSignOut } from './use-sign-out';

/** Pide la huella para ver la app. La contraseña siempre sirve: la huella puede fallar o ya no estar registrada. */
export const LockScreen = () => {
  const c = useTheme();
  const user = useAppStore((s) => s.user);
  const setLocked = useAppStore((s) => s.setLocked);
  const { auth, biometrics } = useContainer();
  const { end, leave } = useSignOut();
  const [typing, setTyping] = useState(false);
  const [available, setAvailable] = useState(true);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const askFingerprint = useCallback(async () => {
    try {
      if (!(await biometrics.available())) {
        setAvailable(false);
        setTyping(true);
      } else if (await biometrics.confirm(t('Entra a DailyWise'), t('Usar contraseña'))) setLocked(false);
    } catch {
      setTyping(true); // el lector no respondió: queda la contraseña
    }
  }, [biometrics, setLocked]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- los cambios llegan después de preguntar al teléfono
    void askFingerprint();
  }, [askFingerprint]);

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
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen edges={['top', 'bottom']}>
        <View style={{ flex: 1, justifyContent: 'center', gap: space.lg, width: '100%', maxWidth: layout.formMax, alignSelf: 'center' }}>
          <View style={{ alignItems: 'center', gap: space.sm }}>
            <IconTile icon="lock-outline" size={64} round />
            <AppText variant="title" accessibilityRole="header">
              {t('Hola, {name}', { name: user?.username ?? '' })}
            </AppText>
          </View>
          {typing && (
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
          )}
          <ErrorText text={error} />
          {typing ? (
            <Button label={t('Ingresar')} icon="login" loading={busy} disabled={password === ''} onPress={() => void enter()} />
          ) : (
            <Button label={t('Usar huella')} icon="fingerprint" onPress={() => void askFingerprint()} />
          )}
          {typing
            ? available && <Button label={t('Usar huella')} icon="fingerprint" kind="secondary" disabled={busy} onPress={() => void askFingerprint()} />
            : <Button label={t('Usar contraseña')} icon="lock-outline" kind="secondary" onPress={() => setTyping(true)} />}
          <Button label={t('Entrar con otra cuenta')} kind="ghost" disabled={busy} onPress={() => void run(() => end(auth.logout).then(leave))} />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
};
