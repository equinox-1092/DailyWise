import { router } from 'expo-router';
import { useState } from 'react';
import { ExportSheet } from '@/app/features/backup/presentation/ExportSheet';
import { useLastBackup } from '@/app/features/backup/presentation/last-backup';
import { savingsText } from '@/app/features/budget/presentation/savings-text';
import { useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ListGroup, ListRow, Screen } from '@/app/shared/presentation/components/primitives';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { type Prefs, usePrefs } from '@/app/shared/presentation/prefs';
import { DeleteDataSheet } from './DeleteDataSheet';

const THEME_LABEL: Record<Prefs['theme'], string> = { claro: msg('Claro'), oscuro: msg('Oscuro'), sistema: msg('Sistema') };

/** Todos los ajustes en un solo lugar; cada fila muestra su valor actual. */
export const SettingsScreen = () => {
  const userId = useUserId();
  const profile = useProfile();
  const { budget, cards, categoryCatalog, debts, detections, fixedPayments } = useContainer();
  const theme = usePrefs((p) => p.theme);
  const lang = usePrefs((p) => p.lang);
  const reminders = usePrefs((p) => p.reminders);
  const backup = useLastBackup();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { data } = useAsync(async () => {
    const [categories, payments, detection, cardList, debtList] = await Promise.all([
      categoryCatalog.listCategories(userId),
      fixedPayments.listFixedPayments(userId),
      detections.status(userId),
      cards.list(userId),
      debts.list(userId),
    ]);
    const active = payments.filter((p) => p.active);
    return {
      cards: cardList.length,
      debts: debtList.filter((d) => d.pendingCents > 0).length,
      detecting: detection.enabled && detection.granted, categories: categories.length, payments: active.length, total: active.reduce((sum, p) => sum + p.amountCents, 0) };
  }, [userId]);
  const on = Object.entries(reminders).filter(([key, v]) => v && (key !== 'detectados' || detections.available())).length;

  return (
    <Screen header={<BackHeader title={t('Ajustes')} />} edges={['top', 'bottom']}>
      <ListGroup title={t('Personal')}>
        <ListRow icon="translate" title={t('Idioma')} value={lang === 'en' ? 'English' : 'Español'} onPress={() => router.push('/idioma')} />
        <ListRow
          icon="tune-variant"
          title={t('Perfil financiero')}
          value={profile.incomeType === 'FIJO' ? t('Ingreso fijo') : t('Ingreso variable')}
          onPress={() => router.push('/mi-perfil')}
        />
        <ListRow icon="piggy-bank-outline" title={t('Meta de ahorro')} value={savingsText(profile).value} onPress={() => router.push('/meta-ahorro')} />
      </ListGroup>
      <ListGroup title={t('Dinero')}>
        <ListRow icon="shape-outline" title={t('Categorías')} value={data && String(data.categories)} onPress={() => router.push('/categorias')} />
        <ListRow
          icon="calendar-sync-outline"
          title={t('Pagos fijos')}
          value={data && (data.payments > 0 ? `${data.payments} · ${formatMoney(data.total)}` : '0')}
          onPress={() => router.push('/pagos-fijos')}
        />
        <ListRow icon="credit-card-clock-outline" title={t('Tarjetas de crédito')} value={data && String(data.cards)} onPress={() => router.push('/tarjetas')} />
        <ListRow icon="account-cash-outline" title={t('Deudas y préstamos')} value={data && String(data.debts)} onPress={() => router.push('/deudas')} />
        {detections.available() && (
          <ListRow
            icon="cellphone-check"
            title={t('Movimientos detectados')}
            value={data && (data.detecting ? t('Activo') : t('Inactivo'))}
            onPress={() => router.push('/detectados')}
          />
        )}
      </ListGroup>
      <ListGroup title={t('App')}>
        <ListRow
          icon="bell-outline"
          title={t('Recordatorios')}
          value={on > 0 ? t('{n} activos', { n: on }) : t('Desactivados')}
          onPress={() => router.push('/recordatorios')}
        />
        <ListRow icon="palette-outline" title={t('Apariencia')} value={t(THEME_LABEL[theme])} onPress={() => router.push('/apariencia')} />
        <ListRow icon="lock-outline" title={t('Seguridad')} onPress={() => router.push('/seguridad')} />
      </ListGroup>
      <ListGroup title={t('Datos')}>
        <ListRow
          icon={backup.stale ? 'cloud-alert-outline' : 'cloud-check-outline'}
          tone={backup.stale ? 'warn' : undefined}
          title={t('Respaldo y restauración')}
          detail={backup.text}
          onPress={() => router.push('/respaldo')}
        />
        <ListRow icon="export-variant" title={t('Exportar PDF o CSV')} onPress={() => setExporting(true)} />
        <ListRow icon="trash-can-outline" tone="bad" title={t('Borrar mis datos')} onPress={() => setDeleting(true)} />
      </ListGroup>
      <ListGroup title={t('Ayuda')}>
        <ListRow icon="school-outline" title={t('Tutorial')} onPress={() => router.push('/tutorial')} />
        {__DEV__ && <ListRow icon="test-tube" title="Simulador de avisos" onPress={() => router.push('/simulador')} />}
        <ListRow icon="help-circle-outline" title={t('Preguntas frecuentes')} onPress={() => router.push('/ayuda')} />
      </ListGroup>
      <ExportSheet visible={exporting} initialMonth={monthOf(budget.today())} onClose={() => setExporting(false)} />
      <DeleteDataSheet visible={deleting} onClose={() => setDeleting(false)} />
    </Screen>
  );
};
