import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import type { Notice } from '@/app/features/onboarding/application/inbox';
import { useAppStore } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { openNotice, useNotices } from '@/app/main/session/notices';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { EmptyState, LoadError } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, GroupTitle, Icon, ListGroup, ListRow, Row, Screen, TextLink, type Tone } from '@/app/shared/presentation/components/primitives';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { formatMoney, timeLabel, weekdayDate } from '@/app/shared/presentation/format/format';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

const LOOK: Record<string, { icon: string; tone: Tone }> = {
  gastos: { icon: 'fire', tone: 'accent' },
  pago: { icon: 'receipt-text-outline', tone: 'bad' },
  tarjeta: { icon: 'credit-card-clock-outline', tone: 'bad' },
  deuda: { icon: 'account-cash-outline', tone: 'warn' },
  sueldo: { icon: 'cash-plus', tone: 'good' },
  resumen: { icon: 'chart-box-outline', tone: 'primary' },
  detectado: { icon: 'cellphone-check', tone: 'primary' },
  respaldo: { icon: 'cloud-alert-outline', tone: 'warn' },
};

/** Se explica para qué sirven antes de que Android pregunte. Solo se ofrece una vez. */
const Ask = () => {
  const c = useTheme();
  const { notifier } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const [asking, setAsking] = useState(false);
  const activate = async () => {
    setAsking(true);
    await notifier.ensurePermission().catch(() => false);
    setPrefs({ askedNotices: true, reminders: { ...usePrefs.getState().reminders, gastos: true, pagos: true, resumen: true } });
    invalidate(); // reprograma los recordatorios y vuelve a leer el permiso
  };
  return (
    <View style={s.ask}>
      <View style={[s.bell, { backgroundColor: c.primarySoft }]}>
        <Icon name="bell-outline" size={52} color={c.onPrimarySoft} />
      </View>
      <View style={{ gap: space.xs }}>
        <AppText variant="headline" accessibilityRole="header" style={s.center}>
          {t('Te avisamos solo lo útil')}
        </AppText>
        <AppText muted style={s.center}>
          {t('Pagos por vencer, tu semana y anotar tus gastos')}
        </AppText>
      </View>
      <View style={{ gap: space.xs, alignSelf: 'stretch' }}>
        <Button label={t('Activar')} disabled={asking} onPress={() => void activate()} />
        <Button label={t('Ahora no')} kind="ghost" disabled={asking} onPress={() => setPrefs({ askedNotices: true })} />
      </View>
    </View>
  );
};

const OffCard = () => {
  const c = useTheme();
  return (
    <Card tone="warn">
      <Row gap={space.md}>
        <Icon name="bell-off-outline" size={24} color={c.onWarnSoft} />
        <View style={{ flex: 1 }}>
          <AppText variant="heading" color={c.onWarnSoft}>
            {t('Tu teléfono bloquea los avisos')}
          </AppText>
          <AppText variant="note" color={c.onWarnSoft}>
            {t('Actívalos para que te lleguen')}
          </AppText>
        </View>
      </Row>
      <Button label={t('Abrir ajustes del teléfono')} kind="neutral" onPress={() => void Linking.openSettings()} />
    </Card>
  );
};

const NoticeRow = ({ notice, unread, today, onPress }: { notice: Notice; unread: boolean; today: string; onPress: () => void }) => {
  const c = useTheme();
  const look = LOOK[notice.key.split('-')[0]];
  // Son de esta semana: basta el día.
  const when = notice.date === today ? timeLabel(notice.at) : weekdayDate(notice.date).slice(0, 3);
  const detail = [notice.body, notice.amountCents !== undefined && formatMoney(notice.amountCents)].filter(Boolean).join(' ');
  return (
    <ListRow
      icon={look.icon}
      tone={look.tone}
      title={notice.title}
      detail={detail}
      label={[unread && t('Sin leer'), notice.title, detail, when].filter(Boolean).join(', ')}
      right={
        <Row gap={space.xs + 2}>
          {unread && <View style={[s.dot, { backgroundColor: c.primary }]} />}
          <AppText variant="note" muted>
            {when}
          </AppText>
        </Row>
      }
      onPress={onPress}
    />
  );
};

/** Lo que DailyWise avisó esta semana y sigue pendiente. Tocar un aviso lleva a donde se resuelve. */
export const NoticesScreen = () => {
  const { notifier } = useContainer();
  const { notices, unread, markRead } = useNotices();
  const failed = useAppStore((s) => s.noticesFailed);
  const invalidate = useAppStore((s) => s.invalidate);
  const asked = usePrefs((p) => p.askedNotices);
  const wanted = usePrefs((p) => Object.values(p.reminders).some(Boolean));
  const { data: granted } = useAsync(() => notifier.granted(), [notifier]);
  const today = useToday();
  const ask = granted === false && !asked;

  const group = (items: Notice[]) => (
    <ListGroup>
      {items.map((n) => (
        <NoticeRow
          key={n.key}
          notice={n}
          today={today}
          unread={unread.has(n.key)}
          onPress={() => {
            markRead([n.key]);
            openNotice(n.key);
          }}
        />
      ))}
    </ListGroup>
  );
  const now = (notices ?? []).filter((n) => n.date === today);
  const before = (notices ?? []).filter((n) => n.date !== today);

  let list = null;
  if (!notices) list = failed ? <LoadError text={t('No pudimos cargar tus avisos.')} onRetry={invalidate} /> : <Skeleton parts={['group']} />;
  else if (notices.length > 0) {
    list = (
      <>
        {now.length > 0 && group(now)}
        {before.length > 0 && (
          <View style={{ gap: space.sm }}>
            <GroupTitle title={t('Antes')} />
            {group(before)}
          </View>
        )}
      </>
    );
  } else if (!ask) list = <EmptyState icon="bell-outline" title={t('Estás al día')} body={t('Aquí verás tus pagos, cobros y resúmenes pendientes.')} />;

  return (
    <Screen
      header={<BackHeader title={t('Avisos')} right={unread.size > 0 ? <TextLink label={t('Marcar leídos')} onPress={() => markRead([...unread])} /> : undefined} />}
      edges={['top', 'bottom']}
    >
      {ask && <Ask />}
      {granted === false && asked && wanted && <OffCard />}
      {list}
    </Screen>
  );
};

const s = StyleSheet.create({
  ask: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingVertical: space.xl },
  bell: { width: 112, height: 112, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  dot: { width: 8, height: 8, borderRadius: radius.pill },
});
