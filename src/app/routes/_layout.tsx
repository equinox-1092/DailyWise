import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, useColorScheme, View } from 'react-native';
import { createContainer, type Container } from '@/app/main/container';
import { IntroAnimada } from '@/app/shared/presentation/components/IntroAnimada';
import { AppText, Button } from '@/app/shared/presentation/components/primitives';
import { markJsStart } from '@/app/shared/presentation/perf';
import { useAppStore } from '@/app/main/session/app-store';
import { ContainerProvider } from '@/app/main/session/container-context';
import { ToastHost } from '@/app/main/session/shell-ui';
import { palettes } from '@/app/shared/presentation/theme/tokens';

markJsStart();
void SplashScreen.preventAutoHideAsync();

/** La intro se reproduce una vez por proceso: al abrir la app desde cero, no al volver de segundo plano. */
let introPlayed = false;

const boot = async (): Promise<Container> => {
  const container = await createContainer();
  const user = await container.auth.restore();
  const state = user ? await container.onboarding.state(user.id) : { profile: null, tutorialSeen: false };
  useAppStore.getState().setSession({ user, profile: state.profile, tutorialSeen: state.tutorialSeen });
  void container.movements.purgeDeleted();
  return container;
};

export default function RootLayout() {
  const scheme = useColorScheme();
  const palette = scheme === 'dark' ? palettes.dark : palettes.light;
  const [container, setContainer] = useState<Container | null>(null);
  const [failed, setFailed] = useState(false);
  const [showIntro, setShowIntro] = useState(!introPlayed);
  const setIntroDone = useAppStore((s) => s.setIntroDone);
  useEffect(() => {
    if (!showIntro) setIntroDone();
  }, [showIntro, setIntroDone]);
  const user = useAppStore((s) => s.user);
  const hasProfile = useAppStore((s) => s.profile !== null);
  const tutorialSeen = useAppStore((s) => s.tutorialSeen);

  const start = () => boot().then(setContainer, () => setFailed(true));

  useEffect(() => {
    void start();
  }, []);

  // Con intro, el splash nativo se oculta en su primer cuadro (idéntico a él). Sin intro, al terminar la carga.
  useEffect(() => {
    if (!showIntro && (container || failed)) void SplashScreen.hideAsync();
  }, [showIntro, container, failed]);

  // Tras cada cambio de datos (y al abrir) se reprograman los recordatorios: vencimientos nuevos o ya pagados.
  const dataVersion = useAppStore((s) => s.dataVersion);
  const userId = user?.id;
  useEffect(() => {
    if (!container || !userId || !hasProfile) return;
    const timer = setTimeout(() => void container.onboarding.refreshReminders(userId).catch(() => undefined), 1000);
    return () => clearTimeout(timer);
  }, [container, userId, hasProfile, dataVersion]);

  // Al volver a la app (p. ej. al día siguiente) se recargan los datos.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => st === 'active' && useAppStore.getState().invalidate());
    return () => sub.remove();
  }, []);

  const navTheme = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const signedIn = user !== null;
  let app = null;
  if (failed) {
    app = (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: palette.bg }}>
        <AppText variant="title">No pudimos abrir tus datos</AppText>
        <AppText muted>Cierra y vuelve a abrir la app. Si continúa, reinicia el celular.</AppText>
        <Button
          label="Reintentar"
          onPress={() => {
            setFailed(false);
            void start();
          }}
        />
      </View>
    );
  } else if (container) {
    app = (
      <ThemeProvider value={{ ...navTheme, colors: { ...navTheme.colors, background: palette.bg } }}>
        <ContainerProvider value={container}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bg } }}>
            {/* Entrar y salir de la sesión cambia de grupo con un fundido breve, no con un deslizamiento. */}
            <Stack.Protected guard={signedIn && hasProfile}>
              <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
              <Stack.Screen name="registrar" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="me-alcanza" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="categorias" />
              <Stack.Screen name="pagos-fijos" />
              <Stack.Screen name="perfil" />
            </Stack.Protected>
            <Stack.Protected guard={signedIn && (hasProfile || !tutorialSeen)}>
              <Stack.Screen name="tutorial" options={{ animation: 'fade' }} />
            </Stack.Protected>
            <Stack.Protected guard={signedIn}>
              <Stack.Screen name="configuracion" />
            </Stack.Protected>
            <Stack.Protected guard={!signedIn}>
              <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
            </Stack.Protected>
          </Stack>
          <ToastHost />
        </ContainerProvider>
      </ThemeProvider>
    );
  }

  // La app se monta debajo de la intro mientras esta se reproduce; la intro solo se desvanece encima.
  return (
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      {/* La cabecera de acceso es verde azulado: íconos claros ahí; en el resto, según el tema. */}
      <StatusBar style={!showIntro && !signedIn ? 'light' : scheme === 'dark' ? 'light' : 'dark'} />
      {/* Mientras dura la intro, la app de debajo no existe para TalkBack ni VoiceOver. */}
      <View
        style={{ flex: 1 }}
        importantForAccessibility={showIntro ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={showIntro}
      >
        {app}
      </View>
      {showIntro && (
        <IntroAnimada
          ready={container !== null || failed}
          onShown={() => void SplashScreen.hideAsync()}
          onDone={() => {
            introPlayed = true;
            setShowIntro(false);
          }}
        />
      )}
    </View>
  );
}
