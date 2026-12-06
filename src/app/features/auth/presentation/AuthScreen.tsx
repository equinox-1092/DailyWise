import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, type TextInputInstance, useWindowDimensions, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { PASSWORD_MIN, USERNAME_RE } from '@/app/features/auth/domain/user';
import { isDomainError } from '@/app/shared/domain/errors';
import { BrandHeader } from '@/app/shared/presentation/components/brand-header';
import { Checkbox, TextField } from '@/app/shared/presentation/components/inputs';
import { PasswordStrength } from '@/app/shared/presentation/components/password-strength';
import { AppText, Button, Icon } from '@/app/shared/presentation/components/primitives';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { useAppStore } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { easeOut, layout, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

type Mode = 'login' | 'register';
type Field = 'username' | 'password' | 'confirm' | 'form';
type Errors = Partial<Record<Field, string>>;

const MODES = [
  { value: 'login', label: 'Ingresar' },
  { value: 'register', label: 'Crear cuenta' },
] as const;

/** Errores cortos (8 palabras o menos), junto al campo que los causa. */
const SHORT: Record<string, { field: Field; text: string }> = {
  USUARIO_INVALIDO: {
    field: 'username',
    text: 'De 3 a 30, sin espacios, tildes ni ñ',
  },
  USUARIO_EXISTE: { field: 'username', text: 'Ese usuario ya existe aquí' },
  CONTRASENA_DEBIL: {
    field: 'password',
    text: 'Cumple las tres reglas de abajo',
  },
  CREDENCIALES_INVALIDAS: {
    field: 'form',
    text: 'Usuario o contraseña incorrectos',
  },
};
const toError = (e: unknown): Errors => {
  const hit = isDomainError(e) ? SHORT[e.code] : undefined;
  return hit ? { [hit.field]: hit.text } : { form: 'Algo falló. Inténtalo de nuevo' };
};

/** Las mismas reglas que exige el dominio, para marcarlas mientras se escribe. */
const passwordChecks = (p: string) => [
  { label: `${PASSWORD_MIN}+ caracteres`, ok: p.length >= PASSWORD_MIN },
  { label: 'Una letra', ok: /[a-zA-ZñÑ]/.test(p) },
  { label: 'Un número', ok: /\d/.test(p) },
];

/** Entrada en cascada (una sola vez); al cambiar de modo, un fundido corto. */
const enter = (step: number) =>
  FadeInDown.duration(motion.enter)
    .delay(motion.stagger * (step + 2))
    .easing(easeOut)
    .withInitialValues({
      opacity: 0,
      transform: [{ translateY: motion.shift }],
    });
const sheetIn = FadeInDown.springify(550)
  .dampingRatio(0.85)
  .delay(motion.stagger)
  .withInitialValues({ opacity: 0, transform: [{ translateY: 48 }] });
const swap = FadeIn.duration(motion.base);
const morph = LinearTransition.duration(motion.base).easing(easeOut);

/** Ingresar y crear cuenta en una sola pantalla: los datos viven solo en este teléfono. */
export const AuthScreen = ({ mode: initialMode }: { mode: Mode }) => {
  const c = useTheme();
  const { height } = useWindowDimensions();
  const { auth, onboarding } = useContainer();
  const setSession = useAppStore((s) => s.setSession);
  // La entrada espera a que termine la intro de marca: si no, se reproduciría oculta debajo.
  const introDone = useAppStore((s) => s.introDone);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [keep, setKeep] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [entered, setEntered] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);
  const isRegister = mode === 'register';
  const headerHeight = Math.round(Math.min(layout.headerMax, Math.max(layout.headerMin, height * layout.headerRatio)));

  // Tras la cascada inicial, los cambios de modo usan un fundido corto en vez de repetirla.
  useEffect(() => {
    if (!introDone) return;
    const t = setTimeout(() => setEntered(true), motion.enter + motion.stagger * 10);
    return () => clearTimeout(t);
  }, [introDone]);
  const appear = (step: number) => (entered ? swap : enter(step));

  const reduceMotion = useReducedMotion();
  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.get() }],
  }));
  const fail = (next: Errors) => {
    setErrors(next);
    if (reduceMotion) return; // el mensaje con icono ya basta
    const step = (x: number) => withTiming(x, { duration: motion.shakeStep });
    const a = motion.shake;
    shakeX.set(withSequence(step(-a), step(a), step(-a / 2), step(a / 2), step(0)));
  };

  const edit = (set: (t: string) => void, field: Field) => (t: string) => {
    set(t);
    setErrors((e) => ({ ...e, [field]: undefined, form: undefined }));
  };

  // Validación al salir del campo (no en cada tecla), solo en Crear cuenta.
  const blurCheck = (field: Field) => () => {
    if (!isRegister) return;
    let msg: string | undefined;
    if (field === 'username' && username && !USERNAME_RE.test(username.trim())) msg = SHORT.USUARIO_INVALIDO.text;
    if (field === 'password' && password && passwordChecks(password).some((k) => !k.ok)) msg = SHORT.CONTRASENA_DEBIL.text;
    if (field === 'confirm' && confirm && confirm !== password) msg = 'No coincide con la contraseña';
    if (msg) setErrors((e) => ({ ...e, [field]: msg }));
  };

  const switchMode = (next: Mode) => {
    if (next === mode || busy) return;
    setMode(next);
    setConfirm('');
    setErrors({});
  };

  const submit = async () => {
    // El botón nunca está deshabilitado: si falta algo, se dice dónde.
    const missing: Errors = {};
    if (!username.trim()) missing.username = 'Escribe tu usuario';
    if (!password) missing.password = 'Escribe tu contraseña';
    if (isRegister && !confirm) missing.confirm = 'Repite tu contraseña';
    else if (isRegister && confirm !== password) missing.confirm = 'No coincide con la contraseña';
    if (Object.keys(missing).length) return fail(missing);

    setBusy(true);
    setErrors({});
    try {
      const user = isRegister ? await auth.register(username, password) : await auth.login(username, password);
      // "Mantener sesión" apagado: la sesión sigue abierta ahora, pero no se recuerda al reabrir la app.
      if (!isRegister && !keep) await auth.logout();
      const state = await onboarding.state(user.id);
      // La transición a la siguiente pantalla (Inicio u onboarding) es un fundido del navegador.
      setSession({
        user,
        profile: state.profile,
        tutorialSeen: state.tutorialSeen,
      });
    } catch (e) {
      fail(toError(e));
      setBusy(false);
    }
  };

  return (
    // Fondo = color de la hoja: bajo la onda de la cabecera no queda una franja de otro tono.
    <View style={[s.root, { backgroundColor: c.surface }]}>
      {introDone && (
        <KeyboardAvoidingView behavior="padding" style={s.root}>
          <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
            <BrandHeader height={headerHeight} phrase="Gasta sabio, cada día" />

            <Animated.View entering={sheetIn} style={[s.sheet, { backgroundColor: c.surface }]}>
              <Animated.View style={[s.form, shakeStyle]}>
                <Animated.View entering={enter(0)}>
                  <SegmentedControl options={MODES} value={mode} onChange={switchMode} />
                </Animated.View>

                <Animated.View key={`title-${mode}`} entering={appear(1)}>
                  <AppText variant="title" accessibilityRole="header">
                    {isRegister ? 'Crea tu cuenta' : 'Bienvenido'}
                  </AppText>
                </Animated.View>

                <Animated.View entering={enter(2)} layout={morph}>
                  <TextField
                    floating
                    label="Usuario"
                    placeholder="ej. ana.rojas"
                    icon="account-outline"
                    value={username}
                    onChangeText={edit(setUsername, 'username')}
                    onBlur={blurCheck('username')}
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
                </Animated.View>
                <Animated.View entering={enter(3)} layout={morph}>
                  <TextField
                    ref={passwordRef}
                    floating
                    label="Contraseña"
                    placeholder="Mínimo 8, letras y números"
                    icon="lock-outline"
                    value={password}
                    onChangeText={edit(setPassword, 'password')}
                    onBlur={blurCheck('password')}
                    error={errors.password}
                    editable={!busy}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    textContentType={isRegister ? 'newPassword' : 'password'}
                    returnKeyType={isRegister ? 'next' : 'done'}
                    submitBehavior={isRegister ? 'submit' : 'blurAndSubmit'}
                    onSubmitEditing={() => (isRegister ? confirmRef.current?.focus() : void submit())}
                  />
                </Animated.View>

                {isRegister ? (
                  <Animated.View key="register-extra" entering={appear(4)} exiting={FadeOut.duration(motion.fast)} style={s.group}>
                    <PasswordStrength checks={passwordChecks(password)} empty={password.length === 0} />
                    <TextField
                      ref={confirmRef}
                      floating
                      label="Repite la contraseña"
                      placeholder="Escríbela otra vez"
                      icon="lock-check-outline"
                      value={confirm}
                      onChangeText={edit(setConfirm, 'confirm')}
                      onBlur={blurCheck('confirm')}
                      error={errors.confirm}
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
                    {/* Aviso único y breve: no hay servidor, así que no hay recuperación. */}
                    <View style={[s.notice, { backgroundColor: c.warnSoft }]}>
                      <Icon name="cellphone-lock" size={18} color={c.warn} />
                      <AppText variant="caption" color={c.warn} style={s.flex}>
                        Solo en este teléfono, sin recuperación
                      </AppText>
                    </View>
                  </Animated.View>
                ) : (
                  <Animated.View key="login-extra" entering={appear(4)} exiting={FadeOut.duration(motion.fast)}>
                    <Checkbox label="Mantener sesión" checked={keep} onChange={setKeep} />
                  </Animated.View>
                )}

                {errors.form && (
                  <Animated.View
                    entering={FadeIn.duration(motion.fast)}
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                    style={[s.notice, { backgroundColor: c.badSoft }]}
                  >
                    <Icon name="close-circle-outline" size={18} color={c.bad} />
                    <AppText color={c.bad} style={s.flex}>
                      {errors.form}
                    </AppText>
                  </Animated.View>
                )}

                <Animated.View entering={enter(5)} layout={morph} style={s.actions}>
                  <Button kind="brand" label={isRegister ? 'Crear cuenta' : 'Ingresar'} onPress={() => void submit()} loading={busy} />
                </Animated.View>
              </Animated.View>
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },
  sheet: {
    flexGrow: 1,
    marginTop: -layout.sheetOverlap,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: space.xl,
    paddingTop: space.xl,
    paddingBottom: space.xxl,
  },
  form: {
    width: '100%',
    maxWidth: layout.formMax,
    alignSelf: 'center',
    gap: space.lg,
  },
  group: { gap: space.lg },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
  },
  actions: { gap: space.xs, marginTop: space.xs },
});
