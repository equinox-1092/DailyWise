import { useEffect, useRef, useState } from 'react';
import { Image, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, type TextInputInstance, useWindowDimensions, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { USERNAME_RE } from '@/app/features/auth/domain/user';
import { msg, t } from '@/app/shared/i18n';
import { isDomainError } from '@/app/shared/domain/errors';
import { BrandHeader } from '@/app/shared/presentation/components/brand-header';
import { LoadingOverlay } from '@/app/shared/presentation/components/brand-motion';
import { ErrorText, Notice } from '@/app/shared/presentation/components/feedback';
import { Checkbox, TextField } from '@/app/shared/presentation/components/inputs';
import { PasswordStrength } from '@/app/shared/presentation/components/password-strength';
import { Button } from '@/app/shared/presentation/components/primitives';
import { useShake } from '@/app/shared/presentation/components/save-button';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { useAppStore } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { passwordChecks } from './password-checks';
import { brand, easeOut, layout, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

const ART = require('../../../../../assets/images/savings-illustration.webp') as number;
const ART_RATIO = 640 / 623;
/** Lo que la ilustración baja sobre la hoja, sin llegar al interruptor. */
const ART_OVERLAP = 20;

type Mode = 'login' | 'register';
type Field = 'username' | 'password' | 'confirm' | 'form';
type Errors = Partial<Record<Field, string>>;

/** Errores cortos (8 palabras o menos), junto al campo que los causa. */
const SHORT: Record<string, { field: Field; text: string }> = {
  USUARIO_INVALIDO: {
    field: 'username',
    text: msg('De 3 a 30, sin espacios, tildes ni ñ'),
  },
  USUARIO_EXISTE: { field: 'username', text: msg('Ese usuario ya existe aquí') },
  CONTRASENA_DEBIL: {
    field: 'password',
    text: msg('Cumple las tres reglas de abajo'),
  },
  CREDENCIALES_INVALIDAS: {
    field: 'form',
    text: msg('Usuario o contraseña incorrectos'),
  },
  DEMASIADOS_INTENTOS: { field: 'form', text: msg('Demasiados intentos. Espera unos minutos.') },
};
const toError = (e: unknown): Errors => {
  const hit = isDomainError(e) ? SHORT[e.code] : undefined;
  return hit ? { [hit.field]: t(hit.text) } : { form: t('Algo falló. Inténtalo de nuevo') };
};

/** Entrada en cascada (una sola vez); al cambiar de modo, un fundido corto. */
const enter = (step: number) =>
  FadeInDown.duration(motion.enter)
    .delay(motion.stagger * (step + 2))
    .easing(easeOut)
    .withInitialValues({
      opacity: 0,
      transform: [{ translateY: motion.shift }],
    });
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
  const artHeight = Math.round(Math.min(layout.artMax, Math.max(layout.artMin, height * layout.artRatio)));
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

  // Con el teclado, la hoja sube sobre la cabecera y el título y la ilustración se desvanecen.
  const collapse = useSharedValue(0);
  const lift = useSharedValue(0);
  const visible = useSharedValue(1);
  useEffect(() => {
    lift.set(withTiming(typing ? 1 : 0, { duration: motion.enter, easing: easeOut }));
    // El fundido se conserva con "reducir movimiento": la opacidad no desplaza nada.
    visible.set(withTiming(typing ? 0 : 1, { duration: typing ? motion.fast : motion.enter, easing: easeOut, reduceMotion: ReduceMotion.Never }));
  }, [typing, lift, visible]);
  // Margen y no transform: el alto que se puede desplazar debe encogerse con la hoja.
  const sheetStyle = useAnimatedStyle(() => ({ marginTop: -radius.hero - collapse.get() * lift.get() }));
  const artStyle = useAnimatedStyle(() => ({ opacity: visible.get() }));

  // Tras la cascada inicial, los cambios de modo usan un fundido corto en vez de repetirla.
  useEffect(() => {
    if (!introDone) return;
    const timer = setTimeout(() => setEntered(true), motion.enter + motion.stagger * 10);
    return () => clearTimeout(timer);
  }, [introDone]);
  const appear = (step: number) => (entered ? swap : enter(step));

  const { style: shakeStyle, shake } = useShake();
  const fail = (next: Errors) => {
    setErrors(next);
    shake();
  };

  const edit = (set: (text: string) => void, field: Field) => (text: string) => {
    set(text);
    setErrors((e) => ({ ...e, [field]: undefined, form: undefined }));
  };

  // Validación al salir del campo (no en cada tecla), solo en Crear cuenta.
  const blurCheck = (field: Field) => () => {
    if (!isRegister) return;
    let found: string | undefined;
    if (field === 'username' && username && !USERNAME_RE.test(username.trim())) found = t(SHORT.USUARIO_INVALIDO.text);
    if (field === 'password' && password && passwordChecks(password).some((k) => !k.ok)) found = t(SHORT.CONTRASENA_DEBIL.text);
    if (field === 'confirm' && confirm && confirm !== password) found = t('No coincide con la contraseña');
    if (found) setErrors((e) => ({ ...e, [field]: found }));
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
    if (!username.trim()) missing.username = t('Escribe tu usuario');
    if (!password) missing.password = t('Escribe tu contraseña');
    if (isRegister && !confirm) missing.confirm = t('Repite tu contraseña');
    else if (isRegister && confirm !== password) missing.confirm = t('No coincide con la contraseña');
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
    <View style={[s.root, { backgroundColor: c.sheet }]}>
      {introDone && (
        <KeyboardAvoidingView behavior="padding" style={s.root}>
          <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
            <BrandHeader
              compact={typing}
              mode={isRegister ? t('Crear cuenta') : t('Ingresar')}
              room={artHeight - ART_OVERLAP + radius.hero}
              visible={visible}
              onCollapse={(distance) => collapse.set(distance)}
            />

            <Animated.View style={[s.sheet, { backgroundColor: c.sheet }, sheetStyle]}>
              {/* Va en la hoja y no en la cabecera, para quedar por encima de su borde. */}
              <Animated.View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[s.art, { top: ART_OVERLAP - artHeight }, artStyle]}
              >
                <Animated.View entering={enter(1)}>
                  <Image source={ART} style={{ height: artHeight, width: artHeight * ART_RATIO }} />
                </Animated.View>
              </Animated.View>
              <Animated.View style={[s.form, shakeStyle]}>
                <Animated.View entering={enter(0)}>
                  <SegmentedControl
                    options={[
                      { value: 'login', label: t('Ingresar') },
                      { value: 'register', label: t('Crear cuenta') },
                    ]}
                    value={mode}
                    onChange={switchMode}
                    solid
                  />
                </Animated.View>

                <Animated.View entering={enter(2)} layout={morph}>
                  <TextField
                    floating
                    label={t('Usuario')}
                    placeholder={t('ej. ana.rojas')}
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
                    label={t('Contraseña')}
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
                      label={t('Repite la contraseña')}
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
                    <Notice tone="warn" icon="cellphone-lock" text={t('Solo en este teléfono, sin recuperación')} />
                  </Animated.View>
                ) : (
                  <Animated.View key="login-extra" entering={appear(4)} exiting={FadeOut.duration(motion.fast)}>
                    <Checkbox label={t('Mantener sesión')} checked={keep} onChange={setKeep} />
                  </Animated.View>
                )}

                <ErrorText text={errors.form} />

                <Animated.View entering={enter(5)} layout={morph} style={s.actions}>
                  <Button
                    kind="brand"
                    style={s.submit}
                    label={isRegister ? t('Crear cuenta') : t('Ingresar')}
                    icon={isRegister ? 'account-plus-outline' : 'login'}
                    onPress={() => void submit()}
                    loading={busy}
                  />
                </Animated.View>
              </Animated.View>
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      <LoadingOverlay visible={busy} label={isRegister ? t('Creando tu cuenta') : t('Entrando')} />
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flexGrow: 1 },
  sheet: {
    flexGrow: 1,
    borderTopLeftRadius: radius.hero,
    borderTopRightRadius: radius.hero,
    paddingHorizontal: space.page,
    paddingTop: space.xxl,
    paddingBottom: space.xxl,
  },
  art: { position: 'absolute', right: space.page },
  submit: {
    minHeight: layout.field,
    backgroundImage: `linear-gradient(135deg, ${brand.tealDeep} 0%, ${brand.teal} 55%, ${brand.tealBright} 100%)`,
    boxShadow: '0 10px 24px -4px rgba(15,118,110,0.34)',
  },
  form: {
    width: '100%',
    maxWidth: layout.formMax,
    alignSelf: 'center',
    gap: space.lg,
  },
  group: { gap: space.lg },
  actions: { gap: space.xs, marginTop: space.xs },
});
