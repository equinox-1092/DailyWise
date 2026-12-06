import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';
import { formatDate, formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { AppText, Button, Card, Icon, type IconName, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { BackupCard } from '@/app/features/backup/presentation/BackupCard';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';

const LinkRow = ({ icon, label, href }: { icon: IconName; label: string; href: Href }) => {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(href)}
      style={({ pressed }) => ({ minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name={icon} color={c.primary} />
      <AppText style={{ flex: 1 }}>{label}</AppText>
      <Icon name="chevron-right" color={c.textMuted} />
    </Pressable>
  );
};

export const ProfileScreen = () => {
  const userId = useUserId();
  const profile = useProfile();
  const user = useAppStore((s) => s.user);
  const setSession = useAppStore((s) => s.setSession);
  const showToast = useAppStore((s) => s.showToast);
  const invalidate = useAppStore((s) => s.invalidate);
  const { auth, dev, notifier, onboarding } = useContainer();
  const [devOpen, setDevOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const fixed = profile.fixedIncome;
  const savings =
    profile.savings.mode === 'PORCENTAJE' ? formatPercent(profile.savings.value) : `${formatMoney(profile.savings.value)} al mes`;

  const enableReminders = async () => {
    const granted = await notifier.ensurePermission();
    if (granted) await onboarding.refreshReminders(userId);
    showToast({ message: granted ? 'Recordatorios activados.' : 'Activa las notificaciones en Ajustes del sistema.' });
  };

  const seed = async () => {
    setSeeding(true);
    const started = Date.now();
    const count = await dev.seedMovements(userId, profile.openingDate);
    invalidate();
    setSeeding(false);
    showToast({ message: `${count} movimientos de prueba en ${Date.now() - started} ms.` });
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <BackHeader title="Perfil" />
      <AppText variant="heading">{user?.username}</AppText>
      <Card>
        <AppText variant="heading">Tu perfil</AppText>
        <AppText muted>
          Ingreso {profile.incomeType === 'FIJO' ? 'fijo' : 'variable'} · Gastos{' '}
          {profile.expenseStyle === 'FIJOS' ? 'mayormente fijos' : 'fluctuantes'}
        </AppText>
        {fixed && <AppText muted money>Cobras {formatMoney(fixed.amountCents)} ({fixed.schedule.frequency.toLowerCase()})</AppText>}
        <AppText muted money>Ahorro: {savings} · Colchón: {formatMoney(profile.cushionCents)}</AppText>
        <AppText variant="caption" muted>Usas DailyWise desde el {formatDate(profile.openingDate)}.</AppText>
        <Button label="Cambiar perfil" kind="secondary" icon="account-edit-outline" onPress={() => router.push('/configuracion?modo=editar')} />
      </Card>
      <Card>
        <LinkRow icon="shape-outline" label="Categorías y presupuestos" href="/categorias" />
        <LinkRow icon="calendar-sync-outline" label="Pagos fijos" href="/pagos-fijos" />
        <LinkRow icon="school-outline" label="Ver el tutorial otra vez" href="/tutorial" />
      </Card>
      <BackupCard />
      <Button label="Activar recordatorios" kind="secondary" icon="bell-outline" onPress={enableReminders} />
      <Button
        label="Cerrar sesión"
        kind="danger"
        icon="logout"
        onPress={async () => {
          await auth.logout();
          setSession({ user: null, profile: null, tutorialSeen: false });
        }}
      />
      {/* Mantener presionado: herramientas para medir rendimiento (también en builds de producción). */}
      <Pressable onLongPress={() => setDevOpen(true)} accessibilityLabel="Versión de la app">
        <AppText variant="caption" muted style={{ textAlign: 'center', paddingVertical: space.md }}>
          DailyWise 1.0 · Datos solo en este celular
        </AppText>
      </Pressable>
      {devOpen && (
        <Card>
          <Row>
            <Icon name="speedometer" />
            <AppText variant="heading">Pruebas de rendimiento</AppText>
          </Row>
          <AppText variant="caption" muted>
            Inserta 10 000 movimientos con fechas anteriores a tu saldo inicial: aparecen en el historial pero no cambian tu saldo ni tu presupuesto.
          </AppText>
          <Button label="Generar 10 000 movimientos" kind="secondary" onPress={seed} loading={seeding} />
        </Card>
      )}
    </Screen>
  );
};
