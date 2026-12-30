import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, type TextInputInstance, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, interpolate, LinearTransition, type SharedValue, SlideInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { USERNAME_RE } from '@/app/features/auth/domain/user';
import { useAppStore } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { isDomainError } from '@/app/shared/domain/errors';
import { msg, t } from '@/app/shared/i18n';
import { BrandLogo } from '@/app/shared/presentation/components/brand-mark';
import { LoadingOverlay } from '@/app/shared/presentation/components/brand-motion';
import { DayRing } from '@/app/shared/presentation/components/day-ring';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { Checkbox, TextField } from '@/app/shared/presentation/components/inputs';
import { PasswordRules } from '@/app/shared/presentation/components/password-rules';
import { AppText, Button, Icon, IconButton, Row } from '@/app/shared/presentation/components/primitives';
import { Robot, type RobotMood } from '@/app/shared/presentation/components/robot';
import { useShake } from '@/app/shared/presentation/components/save-button';
import { easeOut, layout, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { passwordChecks } from './password-checks';

type Mode = 'login' | 'register';
type Field = 'username' | 'password' | 'form';
type Errors = Partial<Record<Field | 'repeat', string>>;

/** Errores cortos, junto al campo que los causa. */
const SHORT: Record<string, { field: Field; text: string }> = {
  USUARIO_INVALIDO: { field: 'username', text: msg('De 3 a 30, sin espacios, tildes ni ñ') },
  USUARIO_EXISTE: { field: 'username', text: msg('Ese usuario ya existe aquí') },
  CONTRASENA_DEBIL: { field: 'password', text: msg('Cumple las tres reglas de abajo') },
  CREDENCIALES_INVALIDAS: { field: 'password', text: msg('Usuario o contraseña incorrectos') },
  DEMASIADOS_INTENTOS: { field: 'password', text: msg('Demasiados intentos. Espera un minuto') },
};
const toError = (e: unknown): Errors => {
  const hit = isDomainError(e) ? SHORT[e.code] : undefined;
  return hit ? { [hit.field]: t(hit.text) } : { form: t('Algo falló. Inténtalo de nuevo') };
};

/** Dónde empieza la hoja: deja ver más escena al ingresar, que pide menos, y casi nada con el teclado. */
const EDGE = { login: 0.42, register: 0.31, typing: 0.15 };
const ROBOT = 310;
const RING = 280;
/** El robot mira lo que se escribe, de izquierda a derecha. */
const follow = (chars: number) => -32 + Math.min(chars, 18) * 2.6;
const ASIDE = -14;

/** Lo que asoma detrás de la hoja: el aro, que se llena con el formulario, y el robot. Todo sale de `edge`. */
const Scene = ({ edge, small, full, filled, mood, yaw, shy, title }: { edge: SharedValue<number>; small: number; full: number; filled: number; mood: RobotMood; yaw: number; shy: boolean; title: string }) => {
  const c = useTheme();
  const guide = useAnimatedStyle(() => {
    const scale = interpolate(edge.get(), [small, full], [0.66, 1], 'clamp');
    const above = interpolate(edge.get(), [small, full], [0.6, 0.76], 'clamp');
    return { transform: [{ translateY: edge.get() - ROBOT * scale * (above - 0.5) - ROBOT / 2 }, { scale }] };
  });
  const words = useAnimatedStyle(() => ({ opacity: interpolate(edge.get(), [small + 30, full], [0, 1], 'clamp'), transform: [{ translateY: edge.get() - 102 }] }));
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[s.guide, guide]}>
        <View style={s.ring}>
          <DayRing size={RING} ratio={filled} ticks={30} tick={14} thickness={0.16} head={false} color={c.sceneLight} track={c.sceneTrack} />
        </View>
        <Robot mood={mood} height={ROBOT} yaw={yaw} shy={shy} large />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[s.title, words]}>
        <AppText variant="hero" color={c.onScene} accessibilityRole="header" maxFontSizeMultiplier={1.1}>
          {title}
        </AppText>
      </Animated.View>
    </View>
  );
};

const swap = FadeIn.duration(motion.base);
const morph = LinearTransition.duration(motion.base).easing(easeOut);

/** Ingresar y crear cuenta: los datos viven solo en este teléfono. */
export const AuthScreen = ({ mode: initialMode }: { mode: Mode }) => {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { auth, onboarding } = useContainer();
  const setSession = useAppStore((s) => s.setSession);
  const restoring = useAppStore((s) => s.restoring);
  const setRestoring = useAppStore((s) => s.setRestoring);
  const introDone = useAppStore((s) => s.introDone);
  const entering = useAppStore((s) => s.entering);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [keep, setKeep] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<'username' | 'password' | null>(null);
  const isRegister = mode === 'register';
  // Se escribe oculta y no se puede recuperar: por eso, al crearla, se repite.
  const [repeat, setRepeat] = useState('');
  const [revealed, setRevealed] = useState(false);
  const repeatRef = useRef<TextInputInstance>(null);
  const [startled, setStartled] = useState<number | null>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    // iOS avisa antes de mover el teclado, así van juntos; Android solo tiene el aviso "Did".
    const ios = Platform.OS === 'ios';
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(true)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false)),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, []);

  // Un solo valor mueve la hoja, el robot, el aro y el título.
  const at = (share: number, least: number) => Math.round(Math.max(insets.top + least, height * share));
  const small = at(EDGE.typing, 84);
  const target = typing ? small : at(EDGE[mode], 190);
  const edge = useSharedValue(target);
  useEffect(() => {
    edge.set(withTiming(target, { duration: motion.enter, easing: easeOut }));
  }, [edge, target]);
  // Alto y no transform: lo que se puede desplazar debe encogerse con la hoja.
  const gap = useAnimatedStyle(() => ({ height: edge.get() }));

  const checks = passwordChecks(password);
  const userOk = USERNAME_RE.test(username.trim());
  const passOk = isRegister ? checks.every((k) => k.ok) : password.length > 0;
  const filled = (userOk ? 0.5 : Math.min(username.trim().length, 3) * 0.1) + (passOk ? 0.5 : Math.min(password.length, 8) * 0.04);

  const { style: shakeStyle, shake } = useShake();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const fail = (next: Errors) => {
    setErrors(next);
    shake();
    // El robot dice que no con la cabeza, a la vez que el formulario.
    timers.current = [-28, 28, -20, null].map((yaw, i) => setTimeout(() => setStartled(yaw), i * 90));
  };

  const edit = (set: (text: string) => void) => (text: string) => {
    set(text);
    setErrors({});
  };
  // Al salir del campo y no en cada tecla; solo al crear la cuenta.
  const leave = (field: 'username' | 'password') => () => {
    setFocus(null);
    if (!isRegister) return;
    if (field === 'username' && username && !userOk) setErrors((e) => ({ ...e, username: t(SHORT.USUARIO_INVALIDO.text) }));
    if (field === 'password' && password && !passOk) setErrors((e) => ({ ...e, password: t(SHORT.CONTRASENA_DEBIL.text) }));
  };

  const switchMode = (next: Mode, withBackup = false) => {
    if (busy) return;
    setRestoring(withBackup);
    setMode(next);
    setRevealed(false);
    setRepeat('');
    setErrors({});
  };
  const back = () => (mode !== initialMode ? switchMode(initialMode) : router.canGoBack() ? router.back() : switchMode(isRegister ? 'login' : 'register'));

  const submit = async () => {
    // El botón nunca está deshabilitado: si falta algo, se dice qué.
    if (!username.trim() || !password) return fail({ form: isRegister ? t('Completa tu usuario y las tres reglas') : t('Completa tu usuario y tu contraseña') });
    if (isRegister && passOk && repeat !== password) return fail({ repeat: t('No coincide con la contraseña') });
    setBusy(true);
    setErrors({});
    try {
      const user = isRegister ? await auth.register(username, password) : await auth.login(username, password);
      // "Mantener sesión" apagado: la sesión sigue abierta ahora, pero no se recuerda al reabrir la app.
      if (!isRegister && !keep) await auth.logout();
      const state = await onboarding.state(user.id);
      Keyboard.dismiss();
      // La bienvenida tapa el cambio a la siguiente pantalla.
      setSession({ user, profile: state.profile }, true);
    } catch (e) {
      fail(toError(e));
      setBusy(false);
    }
  };

  if (!introDone) return <View style={{ flex: 1, backgroundColor: c.scene }} />;
  const shy = focus === 'password' && !revealed;
  const text = focus === 'username' ? username : focus === 'password' && revealed ? password : null;
  return (
    <View style={{ flex: 1, backgroundColor: c.scene }}>
      <Scene
        edge={edge}
        small={small}
        full={at(EDGE.register, 190)}
        filled={username || password ? filled : 0}
        mood={userOk && passOk && errors.password === undefined && errors.username === undefined ? 'feliz' : 'tranquilo'}
        yaw={startled ?? (text === null ? (shy ? 0 : ASIDE) : follow(text.length))}
        shy={shy}
        title={isRegister ? t('Crea tu\ncuenta') : t('Tu cifra\nte espera')}
      />
      <Row gap={space.xs} style={[s.head, { top: insets.top + space.xs }]}>
        <IconButton icon="arrow-left" label={t('Atrás')} color={c.onScene} onPress={back} />
        <BrandLogo size={30} color={c.onScene} />
      </Row>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} pointerEvents="box-none">
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" bounces={false} pointerEvents="box-none" style={{ marginTop: insets.top + 56 }}>
          <Animated.View pointerEvents="none" style={[gap, { marginTop: -(insets.top + 56) }]} />
          <Animated.View entering={SlideInDown.duration(420).easing(easeOut)} style={[s.sheet, { backgroundColor: c.sheet, paddingBottom: insets.bottom + space.lg }]}>
            <Animated.View style={[s.form, shakeStyle]}>
              {restoring && isRegister && (
                <Animated.View entering={swap}>
                  <Row style={{ alignItems: 'flex-start' }}>
                    <Icon name="backup-restore" size={22} color={c.primary} />
                    <AppText variant="note" style={{ flex: 1 }}>
                      {t('Crea tu cuenta en este teléfono y después eliges tu archivo')}
                    </AppText>
                  </Row>
                </Animated.View>
              )}
              <TextField
                label={t('Usuario')}
                placeholder={t('ej. ana.rojas')}
                icon="account-outline"
                value={username}
                onChangeText={edit(setUsername)}
                onFocus={() => setFocus('username')}
                onBlur={leave('username')}
                error={errors.username}
                editable={!busy}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
              <Animated.View layout={morph}>
                <TextField
                  key={mode}
                  ref={passwordRef}
                  label={t('Contraseña')}
                  icon="lock-outline"
                  value={password}
                  onChangeText={edit(setPassword)}
                  onFocus={() => setFocus('password')}
                  onBlur={leave('password')}
                  error={errors.password}
                  editable={!busy}
                  secureTextEntry
                  onReveal={setRevealed}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  textContentType={isRegister ? 'newPassword' : 'password'}
                  returnKeyType={isRegister ? 'next' : 'done'}
                  submitBehavior={isRegister ? 'submit' : 'blurAndSubmit'}
                  onSubmitEditing={() => (isRegister ? repeatRef.current?.focus() : void submit())}
                />
              </Animated.View>
              {isRegister ? (
                <Animated.View key="register" entering={swap} style={{ gap: space.lg }}>
                  <PasswordRules checks={checks} />
                  <TextField
                    ref={repeatRef}
                    label={t('Repite la contraseña')}
                    icon="lock-check-outline"
                    value={repeat}
                    onChangeText={edit(setRepeat)}
                    onFocus={() => setFocus('password')}
                    onBlur={() => setFocus(null)}
                    error={errors.repeat ?? (repeat !== '' && repeat.length >= password.length && repeat !== password ? t('No coincide con la contraseña') : undefined)}
                    editable={!busy}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="done"
                    submitBehavior="blurAndSubmit"
                    onSubmitEditing={() => void submit()}
                  />
                  {/* Aviso único: no hay servidor, así que no hay recuperación. */}
                  <Row style={{ alignItems: 'flex-start' }}>
                    <Icon name="cellphone-lock" size={22} color={c.textMuted} />
                    <AppText variant="note" muted style={{ flex: 1 }}>
                      {t('Guárdala bien. Vive solo en este teléfono y no se puede recuperar.')}
                    </AppText>
                  </Row>
                </Animated.View>
              ) : (
                <Animated.View key="login" entering={swap}>
                  <Checkbox label={t('Mantener sesión')} checked={keep} onChange={setKeep} />
                </Animated.View>
              )}
              <ErrorText text={errors.form} />
            </Animated.View>
            <View style={{ flex: 1 }} />
            <View style={[s.form, { gap: space.xs }]}>
              <Button label={isRegister ? t('Crear cuenta') : t('Ingresar')} onPress={() => void submit()} loading={busy} />
              {isRegister ? (
                <Button kind="ghost" label={t('Ya tengo cuenta')} onPress={() => switchMode('login')} />
              ) : (
                <>
                  <Button kind="ghost" label={t('Crear cuenta')} onPress={() => switchMode('register')} />
                  <Button kind="ghost" label={t('Restaurar un respaldo')} onPress={() => switchMode('register', true)} />
                </>
              )}
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
      <LoadingOverlay scene visible={busy && !entering} label={isRegister ? t('Creando tu cuenta') : t('Entrando')} />
    </View>
  );
};

const s = StyleSheet.create({
  guide: { position: 'absolute', top: 0, right: -28, width: (ROBOT * 240) / 294, height: ROBOT, alignItems: 'center' },
  ring: { position: 'absolute', top: ROBOT * 0.36 - RING / 2, left: (ROBOT * 240) / 294 / 2 - RING / 2 },
  title: { position: 'absolute', top: 0, left: space.xl },
  head: { position: 'absolute', left: space.sm, zIndex: 1 },
  sheet: { flexGrow: 1, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, paddingHorizontal: space.xl, paddingTop: space.xl + space.xs, gap: space.lg },
  form: { width: '100%', maxWidth: layout.formMax, alignSelf: 'center', gap: space.lg },
});
