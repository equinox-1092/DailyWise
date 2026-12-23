import { useState } from 'react';
import { passwordChecks } from '@/app/features/auth/presentation/password-checks';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { isDomainError } from '@/app/shared/domain/errors';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { ErrorText, Notice, Sheet } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { PasswordStrength } from '@/app/shared/presentation/components/password-strength';
import { ListGroup, ListRow, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';

type Errors = { current?: string; next?: string; repeat?: string; form?: string };

const PasswordForm = ({ onDone }: { onDone: () => void }) => {
  const user = useAppStore((s) => s.user);
  const { auth } = useContainer();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const secret = { secureTextEntry: true, autoCapitalize: 'none', autoCorrect: false } as const;
  const checks = passwordChecks(next);

  const save = async () => {
    const found: Errors = {
      current: current ? undefined : t('Escribe tu contraseña actual'),
      next: checks.every((k) => k.ok) ? undefined : t('Cumple las tres reglas de abajo'),
      repeat: repeat === next ? undefined : t('No coincide con la contraseña'),
    };
    setErrors(found);
    if (!user || found.current || found.next || found.repeat) return false;
    await auth.changePassword(user, current, next);
  };

  return (
    <>
      <TextField label={t('Contraseña actual')} icon="lock-outline" value={current} onChangeText={setCurrent} error={errors.current} autoComplete="current-password" {...secret} />
      <TextField label={t('Contraseña nueva')} icon="lock-plus-outline" value={next} onChangeText={setNext} error={errors.next} autoComplete="new-password" {...secret} />
      <PasswordStrength checks={checks} empty={next.length === 0} />
      <TextField label={t('Repite la contraseña')} icon="lock-check-outline" value={repeat} onChangeText={setRepeat} error={errors.repeat} autoComplete="new-password" {...secret} />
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
  return (
    <Screen header={<BackHeader title={t('Seguridad')} />} edges={['top', 'bottom']}>
      <ListGroup>
        {(available || bioLock) && (
          <ToggleRow
            icon="fingerprint"
            title={t('Entrar con huella')}
            detail={t('Se pide al abrir la app y tras 5 minutos fuera')}
            value={bioLock}
            onChange={(on) => void toggle(on)}
          />
        )}
        <ListRow icon="lock-reset" tone="primary" title={t('Cambiar contraseña')} detail={t('La que usas para entrar')} onPress={() => setOpen(true)} />
      </ListGroup>
      {!available && !bioLock && <Notice icon="fingerprint" text={t('Para entrar con huella, registra una en los ajustes del teléfono.')} />}
      <Notice tone="primary" icon="cellphone-lock" text={t('Tus datos están solo en este teléfono. Si olvidas la contraseña, no se puede recuperar.')} />
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('Cambiar contraseña')}>
        {open && <PasswordForm onDone={() => setOpen(false)} />}
      </Sheet>
    </Screen>
  );
};
