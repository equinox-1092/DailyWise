import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ExportSheet } from '@/app/features/backup/presentation/ExportSheet';
import { useLastBackup } from '@/app/features/backup/presentation/last-backup';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, ListGroup, ListRow, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatDate, formatMoney } from '@/app/shared/presentation/format/format';
import { type Prefs, usePrefs } from '@/app/shared/presentation/prefs';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { DeleteDataSheet } from './DeleteDataSheet';
import { ProfilePhoto } from './profile-photo';
import { useSignOut } from './use-sign-out';

const THEME_LABEL: Record<Prefs['theme'], string> = { claro: msg('Claro'), oscuro: msg('Oscuro'), sistema: msg('Sistema') };

/** Todo lo que se puede cambiar, en una lista: cada fila muestra su valor actual. */
export const ProfileScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const profile = useProfile();
  const username = useAppStore((s) => s.user?.username) ?? '';
  const showToast = useAppStore((s) => s.showToast);
  const { accounts, auth, budget, cards, categoryCatalog, debts, detections, fixedPayments, notifier } = useContainer();
  const { end, leave } = useSignOut();
  const theme = usePrefs((p) => p.theme);
  const lang = usePrefs((p) => p.lang);
  const reminders = usePrefs((p) => p.reminders);
  const bioLock = usePrefs((p) => p.bioLock[userId] ?? false);
  const backup = useLastBackup();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data } = useAsync(async () => {
    const [categories, payments, detection, cardList, debtList, notify, accountList] = await Promise.all([
      categoryCatalog.listCategories(userId),
      fixedPayments.listFixedPayments(userId),
      detections.status(userId),
      cards.list(userId),
      debts.list(userId),
      notifier.granted(),
      accounts.list(userId),
    ]);
    const active = payments.filter((p) => p.active);
    return {
      notify,
      accounts: accountList.length,
      cards: cardList.length,
      cardDebt: cardList.reduce((sum, x) => sum + x.debtCents, 0),
      debts: debtList.filter((d) => d.pendingCents > 0).length,
      detecting: detection.enabled && detection.granted,
      categories: categories.length,
      payments: active.length,
      total: active.reduce((sum, p) => sum + p.amountCents, 0),
    };
  }, [userId]);
  const on = Object.entries(reminders).filter(([key, v]) => v && (key !== 'detectados' || detections.available())).length;

  const logout = async () => {
    setBusy(true);
    try {
      await end(auth.logout);
      leave();
    } catch (e) {
      setBusy(false);
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };

  const header = (
    <Row gap={space.lg} style={{ paddingHorizontal: space.page, paddingVertical: space.sm }}>
      <ProfilePhoto size={56} background={c.surfaceAlt} badge>
        <AppText variant="title" maxFontSizeMultiplier={1.2} accessibilityElementsHidden importantForAccessibility="no">
          {username.slice(0, 1).toUpperCase()}
        </AppText>
      </ProfilePhoto>
      <View style={{ flex: 1 }}>
        <AppText variant="headline" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
          {username}
        </AppText>
        <AppText variant="caption" muted>
          {t('Desde el {date}', { date: formatDate(profile.openingDate) })}
        </AppText>
      </View>
    </Row>
  );

  return (
    <Screen header={header} fab="bar">
      <ListGroup title={t('Tu dinero')}>
        <ListRow icon="tune-variant" title={t('Ingreso y ahorro')} value={profile.fixedIncome ? formatMoney(profile.fixedIncome.amountCents) : t('Varía')} onPress={() => router.push('/mi-perfil')} />
        <ListRow
          icon="calendar-sync-outline"
          title={t('Pagos fijos')}
          value={data && (data.payments > 0 ? t('{n} por {total}', { n: data.payments, total: formatMoney(data.total) }) : t('Ninguno'))}
          onPress={() => router.push('/pagos-fijos')}
        />
        <ListRow
          icon="credit-card-outline"
          title={t('Tarjetas')}
          value={data && (data.cardDebt > 0 ? t('Debes {amount}', { amount: formatMoney(data.cardDebt) }) : data.cards > 0 ? String(data.cards) : t('Ninguna'))}
          onPress={() => router.push('/tarjetas')}
        />
        <ListRow icon="bank-outline" title={t('Cuentas')} value={data && String(data.accounts)} onPress={() => router.push('/cuentas')} />
        <ListRow icon="hand-coin-outline" title={t('Deudas')} value={data && (data.debts > 0 ? String(data.debts) : t('Ninguna'))} onPress={() => router.push('/deudas')} />
        <ListRow icon="shape-outline" title={t('Categorías')} value={data && String(data.categories)} onPress={() => router.push('/categorias')} />
        {detections.available() && (
          <ListRow icon="cellphone-check" title={t('Yape, Plin y banco')} value={data && (data.detecting ? t('Activo') : t('Inactivo'))} onPress={() => router.push('/detectados')} />
        )}
      </ListGroup>
      <ListGroup title={t('La app')}>
        <ListRow
          icon="bell-outline"
          title={t('Recordatorios')}
          value={on === 0 ? t('Desactivados') : data?.notify === false ? t('Sin permiso') : t('{n} activos', { n: on })}
          onPress={() => router.push('/recordatorios')}
        />
        <ListRow icon="palette-outline" title={t('Apariencia')} value={t(THEME_LABEL[theme])} onPress={() => router.push('/apariencia')} />
        <ListRow icon="translate" title={t('Idioma')} value={lang === 'en' ? 'English' : 'Español'} onPress={() => router.push('/idioma')} />
        <ListRow icon="lock-outline" title={t('Seguridad')} value={bioLock ? t('Huella') : t('Contraseña')} onPress={() => router.push('/seguridad')} />
      </ListGroup>
      <ListGroup title={t('Tus datos')}>
        <ListRow
          icon={backup.stale ? 'cloud-alert-outline' : 'cloud-check-outline'}
          tone={backup.stale ? 'warn' : undefined}
          title={t('Respaldo')}
          value={backup.text}
          onPress={() => router.push('/respaldo')}
        />
        <ListRow icon="export-variant" title={t('Exportar')} onPress={() => setExporting(true)} />
        <ListRow icon="help-circle-outline" title={t('Ayuda')} onPress={() => router.push('/ayuda')} />
        {__DEV__ && <ListRow icon="test-tube" title="Simulador de avisos" onPress={() => router.push('/simulador')} />}
        <ListRow icon="trash-can-outline" iconColor={c.bad} title={t('Borrar mis datos')} onPress={() => setDeleting(true)} />
      </ListGroup>
      <Button label={t('Cerrar sesión')} kind="ghost" onPress={() => setLeaving(true)} />

      <ExportSheet visible={exporting} initialMonth={monthOf(budget.today())} onClose={() => setExporting(false)} />
      <DeleteDataSheet visible={deleting} onClose={() => setDeleting(false)} />
      <Sheet visible={leaving} onClose={() => setLeaving(false)} title={t('¿Cerrar sesión?')}>
        <AppText muted>{t('Tus datos siguen en este teléfono. Para volver necesitas tu contraseña.')}</AppText>
        <Button label={t('Cerrar sesión')} loading={busy} onPress={() => void logout()} />
        <Button label={t('Cancelar')} kind="ghost" onPress={() => setLeaving(false)} />
      </Sheet>
    </Screen>
  );
};
