import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import type { Notice } from '@/app/features/onboarding/application/inbox';
import { useAppStore } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { openNotice, useNotices } from '@/app/main/session/notices';
import { addDays } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { EmptyState, LoadError, Pill } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Icon, IconTile, ListGroup, Row, Screen, SectionTitle, TextLink, type Tone } from '@/app/shared/presentation/components/primitives';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { dayLabel, formatMoney, plural, timeLabel } from '@/app/shared/presentation/format/format';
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

/** Los mismos nombres e iconos que en Recordatorios, donde se cambian después. */
const OFFER: { icon: string; title: string; detail: string }[] = [
  { icon: 'pencil-outline', title: msg('Registrar gastos'), detail: msg('Cada día a las 9:00 p. m.') },
  { icon: 'calendar-clock', title: msg('Pagos fijos'), detail: msg('Antes de cada vencimiento') },
  { icon: 'chart-box-outline', title: msg('Resumen semanal'), detail: msg('Domingos a las 7:00 p. m.') },
];

/** Se explica para qué sirven antes de que Android pregunte. Solo se ofrece una vez. */
const AskCard = () => {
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
    <Card>
      <View style={[s.bell, { backgroundColor: c.primarySoft }]}>
        <Icon name="bell-outline" size={40} color={c.onPrimarySoft} />
        <View style={s.flame}>
          <Icon name="fire" size={16} color={c.accent} />
        </View>
      </View>
      <View>
        <AppText variant="title" accessibilityRole="header" style={s.center}>
          {t('Activa recordatorios')}
        </AppText>
        <AppText muted style={s.center}>
          {t('Solo lo útil para tu dinero')}
        </AppText>
      </View>
      {OFFER.map((o) => (
        <Row key={o.title} gap={space.md}>
          <IconTile icon={o.icon} round />
          <View style={{ flex: 1 }}>
            <AppText variant="heading">{t(o.title)}</AppText>
            <AppText variant="caption" muted>
              {t(o.detail)}
            </AppText>
          </View>
        </Row>
      ))}
      <View style={{ gap: space.sm }}>
        <Button label={t('Activar')} disabled={asking} onPress={() => void activate()} />
        <Button label={t('Ahora no')} kind="ghost" disabled={asking} onPress={() => setPrefs({ askedNotices: true })} />
      </View>
    </Card>
  );
};

const OffCard = () => {
  const c = useTheme();
  return (
    <Card tone="warn">
      <Row gap={space.md}>
        <IconTile icon="bell-off-outline" tone="surface" round />
        <View style={{ flex: 1 }}>
          <AppText variant="heading" color={c.onWarnSoft}>
            {t('Notificaciones desactivadas')}
          </AppText>
          <AppText variant="caption" color={c.onWarnSoft}>
            {t('Actívalas en los ajustes de tu teléfono.')}
          </AppText>
        </View>
      </Row>
      <Button label={t('Abrir ajustes del teléfono')} icon="open-in-new" kind="secondary" onPress={() => void Linking.openSettings()} />
    </Card>
  );
};

const NoticeRow = ({ notice, unread, onPress }: { notice: Notice; unread: boolean; onPress: () => void }) => {
  const c = useTheme();
  const [pressed, setPressed] = useState(false);
  const look = LOOK[notice.key.split('-')[0]];
  const foot = [notice.amountCents !== undefined && formatMoney(notice.amountCents), timeLabel(notice.at)].filter(Boolean).join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[unread && t('Sin leer'), notice.title, notice.body, foot].filter(Boolean).join(', ')}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[s.row, pressed && { backgroundColor: c.surfaceAlt }]}
    >
      <IconTile icon={look.icon} tone={look.tone} round />
      <View style={{ flex: 1 }}>
        <AppText variant="heading">{notice.title}</AppText>
        <AppText muted>{notice.body}</AppText>
        <AppText variant="caption" muted money>
          {foot}
        </AppText>
      </View>
      <View style={[s.dot, unread && { backgroundColor: c.primary }]} />
    </Pressable>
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

  const groups = new Map<string, Notice[]>();
  for (const n of notices ?? []) groups.set(n.date, [...(groups.get(n.date) ?? []), n]);

  let list;
  if (!notices) {
    list = failed ? <LoadError text={t('No pudimos cargar tus avisos.')} onRetry={invalidate} /> : <Skeleton parts={['title', 'group']} />;
  } else if (notices.length === 0) {
    list = <EmptyState icon="bell-outline" title={t('Estás al día')} body={t('Aquí verás tus pagos, cobros y resúmenes pendientes.')} />;
  } else {
    list = [...groups].map(([date, items], i) => (
      <View key={date} style={{ gap: space.sm }}>
        <SectionTitle
          title={dayLabel(date, today, addDays(today, -1))}
          right={i === 0 && unread.size > 0 ? <TextLink label={t('Marcar leídos')} onPress={() => markRead([...unread])} /> : undefined}
        />
        <ListGroup>
          {items.map((n) => (
            <NoticeRow
              key={n.key}
              notice={n}
              unread={unread.has(n.key)}
              onPress={() => {
                markRead([n.key]);
                openNotice(n.key);
              }}
            />
          ))}
        </ListGroup>
      </View>
    ));
  }

  return (
    <Screen
      header={<BackHeader title={t('Avisos')} right={unread.size > 0 ? <Pill tone="primary" text={plural(unread.size, t('nuevo'), t('nuevos'))} /> : undefined} />}
      edges={['top', 'bottom']}
    >
      {granted === false && !asked && <AskCard />}
      {granted === false && asked && wanted && <OffCard />}
      {list}
    </Screen>
  );
};

const s = StyleSheet.create({
  bell: { width: 80, height: 80, borderRadius: radius.pill, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  flame: { position: 'absolute' },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  dot: { width: 8, height: 8, borderRadius: radius.pill, marginTop: 7 },
});
