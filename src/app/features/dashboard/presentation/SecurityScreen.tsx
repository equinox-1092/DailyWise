import { router } from 'expo-router';
import { useState } from 'react';
import { passwordChecks } from '@/app/features/auth/presentation/password-checks';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { isDomainError } from '@/app/shared/domain/errors';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { ErrorText, Sheet } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { PasswordRules } from '@/app/shared/presentation/components/password-rules';
import { AppText, Button, Card, Icon, ListGroup, ListRow, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { space } from '@/app/shared/presentation/theme/tokens';

type Errors = { current?: string; next?: string; form?: string };

const PasswordForm = ({ onDone }: { onDone: () => void }) => {
  const user = useAppStore((s) => s.user);
  const { auth } = useContainer();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const secret = { secureTextEntry: true, autoCapitalize: 'none', autoCorrect: false } as const;
  const checks = passwordChecks(next);

  const save = async () => {
    const found: Errors = {
      current: current ? undefined : t('Escribe tu contraseña actual'),
      next: checks.every((k) => k.ok) ? undefined : t('Cumple las tres reglas de abajo'),
    };
    setErrors(found);
    if (!user || found.current || found.next) return false;
    await auth.changePassword(user, current, next);
  };

  return (
    <>
      <TextField label={t('Contraseña actual')} icon="lock-outline" value={current} onChangeText={setCurrent} error={errors.current} autoComplete="current-password" {...secret} />
      <TextField label={t('Contraseña nueva')} icon="lock-plus-outline" value={next} onChangeText={setNext} error={errors.next} autoComplete="new-password" {...secret} />
      <PasswordRules checks={checks} />
      <AppText variant="note" muted>
        {t('Usa el ojo para revisarla antes de guardar')}
      </AppText>
      <ErrorText text={errors.form} />
      <SaveButton
        label={t('Guardar contraseña')}
        savedLabel={t('Contraseña cambiada')}
        icon="check"
        save={save}
        onSaved={onDone}
        onError={(e) => setErrors(isDomainError(e) && e.code === 'CONTRASENA_ACTUAL' ? { current: t('Esa no es tu contraseña actual') } : { form: describeError(e) })}
      />
    </>
  );
};

export const SecurityScreen = () => {
  const userId = useUserId();
  const { auth, biometrics } = useContainer();
  const showToast = useAppStore((s) => s.showToast);
  const bioLock = usePrefs((p) => p.bioLock[userId] ?? false);
  const available = useAsync(() => biometrics.available(), []).data ?? false;
  const session = useAsync(() => auth.sessionKept(userId), [userId, bioLock]);
  const [open, setOpen] = useState(false);

  /** Activarla y quitarla piden la huella: un teléfono prestado no debe poder cambiarla. */
  const toggle = async (on: boolean) => {
    try {
      if (!(await biometrics.confirm(on ? t('Confirma tu huella') : t('Confirma para quitarla'), t('Cancelar')))) return;
      if (on) await auth.keepSession(userId);
      setPrefs({ bioLock: { ...usePrefs.getState().bioLock, [userId]: on } });
      showToast({ message: on ? t('Entrarás con tu huella') : t('Ya no se pide la huella') });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };
  const toggleSession = async (on: boolean) => {
    // La huella abre la sesión guardada: sin ella no habría qué abrir.
    if (!on && bioLock) return showToast({ message: t('Con la huella activa, la sesión se mantiene'), tone: 'neutral' });
    try {
      await (on ? auth.keepSession(userId) : auth.logout());
      session.reload();
      showToast({ message: on ? t('No te pediremos la contraseña al abrir') : t('Te pediremos la contraseña al abrir') });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };

  return (
    <Screen header={<BackHeader title={t('Seguridad')} />} edges={['top', 'bottom']}>
      <ListGroup>
        {(available || bioLock) && (
          <ToggleRow
            icon="fingerprint"
            title={t('Entrar con huella')}
            detail={t('Al abrir la app y tras 5 minutos fuera')}
            value={bioLock}
            onChange={(on) => void toggle(on)}
          />
        )}
        <ToggleRow icon="cellphone" title={t('Mantener la sesión')} value={session.data ?? true} onChange={(on) => void toggleSession(on)} />
        <ListRow icon="lock-outline" title={t('Cambiar contraseña')} onPress={() => setOpen(true)} />
      </ListGroup>
      {!available && !bioLock && (
        <AppText variant="note" muted style={{ textAlign: 'center' }}>
          {t('Para entrar con huella, registra una en los ajustes del teléfono')}
        </AppText>
      )}
      <Card>
        <Row gap={space.md}>
          <Icon name="cellphone-lock" size={24} />
          <AppText variant="heading" style={{ flex: 1 }}>
            {t('Tu contraseña no se puede recuperar')}
          </AppText>
        </Row>
        <AppText variant="note" muted>
          {t('Tus datos están solo en este teléfono. Con un respaldo no los pierdes')}
        </AppText>
        <Button label={t('Crear un respaldo')} kind="neutral" onPress={() => router.push('/respaldo')} />
      </Card>
      <Sheet full visible={open} onClose={() => setOpen(false)} title={t('Cambiar contraseña')}>
        {open && <PasswordForm onDone={() => setOpen(false)} />}
      </Sheet>
    </Screen>
  );
};
