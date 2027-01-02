import { Poppins_400Regular } from '@expo-google-fonts/poppins/400Regular';
import { Poppins_500Medium } from '@expo-google-fonts/poppins/500Medium';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins/600SemiBold';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ReducedMotionConfig, ReduceMotion } from 'react-native-reanimated';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { markAppOpened } from '@/app/main/app-icon';
import { getContainer, type Container } from '@/app/main/container';
import { t } from '@/app/shared/i18n';
import { EntradaAnimada } from '@/app/shared/presentation/components/EntradaAnimada';
import { IntroAnimada } from '@/app/shared/presentation/components/IntroAnimada';
import { AppText, Button } from '@/app/shared/presentation/components/primitives';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { markJsStart } from '@/app/shared/presentation/perf';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { LockGate } from '@/app/main/session/lock-gate';
import { useAppStore } from '@/app/main/session/app-store';
import { background } from '@/app/main/session/background';
import { ContainerProvider } from '@/app/main/session/container-context';
import { SessionEffects } from '@/app/main/session/notices';
import { ToastHost } from '@/app/main/session/shell-ui';
import { palettes } from '@/app/shared/presentation/theme/tokens';

markJsStart();
void SplashScreen.preventAutoHideAsync();

const boot = async (): Promise<Container> => {
  const container = await getContainer();
  const user = await container.auth.restore();
  const state = user ? await container.onboarding.state(user.id) : { profile: null };
  useAppStore.getState().setSession({ user, profile: state.profile });
  if (user && usePrefs.getState().bioLock[user.id]) useAppStore.getState().setLocked(true);
  background('limpieza', () => Promise.all([container.movements.purgeDeleted(), container.debts.purgeDeleted(), container.detections.purge()]));
  return container;
};

/** Una semana por adelantado: el widget sigue bien aunque la app no se abra cada día. */
const WIDGET_DAYS = 7;
const updateWidget = async (container: Container, userId: number, profile: FinancialProfile) => {
  const days = await container.budget.forecast(userId, profile, WIDGET_DAYS);
  // Pudo cerrar la sesión mientras se calculaba: el widget ya no muestra montos.
  if (useAppStore.getState().user?.id !== userId) return;
  container.widget.show(
    days.map(({ date, cents }) => ({ date, label: cents < 0 ? t('Te pasaste hoy por') : t('Disponible hoy'), amount: formatMoney(Math.abs(cents)) })),
    t('Registrar gasto'),
  );
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold });
  const fontsReady = fontsLoaded || fontError !== null; // sin la fuente la app sigue con la del sistema
  const lang = usePrefs((p) => p.lang);
  const reduceMotion = usePrefs((p) => p.reduceMotion);
  const scheme = useColorScheme();
  const palette = scheme === 'dark' ? palettes.dark : palettes.light;
  const [container, setContainer] = useState<Container | null>(null);
  const [failed, setFailed] = useState(false);
  // La intro se reproduce cada vez que la app se abre; volver de segundo plano no es abrirla.
  const [showIntro, setShowIntro] = useState(true);
  const setIntroDone = useAppStore((s) => s.setIntroDone);
  useEffect(() => {
    setIntroDone(!showIntro);
  }, [showIntro, setIntroDone]);
  const user = useAppStore((s) => s.user);
  const profile = useAppStore((s) => s.profile);
  const hasProfile = profile !== null;
  const restoring = useAppStore((s) => s.restoring);
  const locked = useAppStore((s) => s.locked);
  const entering = useAppStore((s) => s.entering);
  const covered = showIntro || entering;

  const start = () => boot().then(setContainer, () => setFailed(true));

  useEffect(() => {
    void start();
  }, []);

  // Con intro, el splash nativo se oculta en su primer cuadro (idéntico a él). Sin intro, al terminar la carga.
  useEffect(() => {
    if (!showIntro && (container || failed)) void SplashScreen.hideAsync();
  }, [showIntro, container, failed]);

  // Tras cada cambio de datos (y al abrir) se reprograman los recordatorios: vencimientos nuevos, ya pagados u otro idioma.
  const dataVersion = useAppStore((s) => s.dataVersion);
  const userId = user?.id;
  const lastBackup = usePrefs((p) => (userId ? p.lastBackup[userId] : undefined));
  useEffect(() => {
    if (!container || !userId || !hasProfile) return;
    return background('recordatorios', () => container.onboarding.refreshReminders(userId));
  }, [container, userId, hasProfile, dataVersion, lang, lastBackup]);

  // El widget muestra lo mismo que Inicio. Sin sesión no muestra ningún monto.
  useEffect(() => {
    if (!container) return;
    if (!userId || !profile) return container.widget.clear();
    return background('widget', () => updateWidget(container, userId, profile));
  }, [container, userId, profile, dataVersion, lang]);

  // La racha se calcula una vez por cambio de datos para toda la app.
  useEffect(() => {
    if (!container || !userId || !profile) return;
    let alive = true;
    container.streaks.summary(userId, profile).then(
      (streak) => alive && useAppStore.getState().setStreak(streak),
      () => alive && useAppStore.getState().setStreak(null),
    );
    return () => {
      alive = false;
    };
  }, [container, userId, profile, dataVersion]);

  // Aparta solo lo que toca: al abrir, al cambiar de día o si quedó a medias. Bloqueada, espera: el aviso diría un monto.
  useEffect(() => {
    if (!container || !userId || !profile || locked) return;
    container.savings.autoSave(userId).then(
      (cents) => {
        if (cents === 0 || useAppStore.getState().user?.id !== userId) return;
        useAppStore.getState().invalidate();
        useAppStore.getState().showToast({ message: t('Apartamos {amount} para tu ahorro', { amount: formatMoney(cents) }) });
      },
      () => undefined,
    );
  }, [container, userId, profile, locked, dataVersion]);

  // Al volver a la app (p. ej. al día siguiente) se recargan los datos y el ícono vuelve a estar limpio.
  useEffect(() => {
    markAppOpened();
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') return;
      markAppOpened();
      useAppStore.getState().invalidate();
    });
    return () => sub.remove();
  }, []);

  const navTheme = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const signedIn = user !== null;
  useEffect(() => {
    if (signedIn) setPrefs({ hasAccount: true });
  }, [signedIn]);
  let app = null;
  if (failed) {
    app = (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: palette.bg }}>
        <AppText variant="title">{t('No pudimos abrir tus datos')}</AppText>
        <AppText muted>{t('Tus datos siguen guardados. Cierra la app y ábrela otra vez. Si continúa, reinicia el teléfono; como último paso, reinstala la app y restaura tu respaldo.')}</AppText>
        <Button
          label={t('Reintentar')}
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
          {/* Al cambiar el idioma las pantallas se vuelven a montar: t() no es reactivo. */}
          <Stack key={lang} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bg } }}>
            {/* Entrar y salir de la sesión cambia de grupo con un fundido breve, no con un deslizamiento. */}
            <Stack.Protected guard={signedIn && hasProfile}>
              <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
              <Stack.Screen name="registrar" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="escanear" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="me-alcanza" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="categorias" />
              <Stack.Screen name="pagos-fijos" />
              <Stack.Screen name="tarjetas" />
              <Stack.Screen name="deudas" />
              <Stack.Screen name="rachas" />
              <Stack.Screen name="avisos" />
              <Stack.Screen name="apariencia" />
              <Stack.Screen name="idioma" />
              <Stack.Screen name="recordatorios" />
              <Stack.Screen name="seguridad" />
              <Stack.Screen name="respaldo" />
              <Stack.Screen name="ayuda" />
              <Stack.Screen name="meta-ahorro" />
              <Stack.Screen name="ahorro" />
              <Stack.Screen name="cuentas" />
              <Stack.Screen name="mi-perfil" />
              <Stack.Screen name="tutorial" />
              <Stack.Screen name="detectados" />
              <Stack.Screen name="completar" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            </Stack.Protected>
            {/* Quien trae un respaldo empieza por él; los demás, por las preguntas. */}
            <Stack.Protected guard={signedIn && !hasProfile && restoring}>
              <Stack.Screen name="bienvenida" options={{ animation: 'fade' }} />
            </Stack.Protected>
            <Stack.Protected guard={signedIn && !hasProfile}>
              {/* Con perfil deja de existir: al terminar la configuración, el guardia lleva a Inicio. */}
              <Stack.Screen name="configuracion" options={{ animation: 'fade' }} />
            </Stack.Protected>
            <Stack.Protected guard={!signedIn}>
              <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
            </Stack.Protected>
            {/* Al final: cuando cambian los guardias, el navegador abre la primera pantalla disponible. */}
            <Stack.Protected guard={__DEV__ && signedIn && hasProfile}>
              <Stack.Screen name="simulador" />
            </Stack.Protected>
          </Stack>
          <SessionEffects />
          <ToastHost />
          <LockGate />
        </ContainerProvider>
      </ThemeProvider>
    );
  }

  // La app se monta debajo de la intro mientras esta se reproduce; la intro se abre en círculo sobre ella.
  if (!fontsReady) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: palette.bg }}>
      <ReducedMotionConfig mode={reduceMotion ? ReduceMotion.Always : ReduceMotion.System} />
      {/* El acceso y el bloqueo son verdes: íconos claros ahí; en el resto, según el tema. */}
      <StatusBar style={!showIntro && (!signedIn || locked) ? 'light' : scheme === 'dark' ? 'light' : 'dark'} />
      {/* Mientras dura la intro o la bienvenida, la app de debajo no existe para TalkBack ni VoiceOver. */}
      <View
        style={{ flex: 1 }}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={covered}
      >
        {app}
      </View>
      {showIntro && (
        <IntroAnimada
          ready={container !== null || failed}
          onShown={() => void SplashScreen.hideAsync()}
          onDone={() => setShowIntro(false)}
        />
      )}
      {/* Solo al ingresar o crear la cuenta; con la sesión recordada no aparece. */}
      {entering && <EntradaAnimada onDone={useAppStore.getState().setEntered} />}
    </GestureHandlerRootView>
  );
}
