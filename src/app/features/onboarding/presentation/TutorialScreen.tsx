import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusPill } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Icon, type IconName, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { useAppStore } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

interface Page {
  icon: IconName;
  title: string;
  body: string;
  extra?: 'budget';
}

const PAGES: Page[] = [
  {
    icon: 'wallet-outline',
    title: 'Controla tu dinero',
    body: 'Registra gastos en segundos. Todo queda en tu celular.',
  },
  {
    icon: 'calendar-today',
    title: '¿Cuánto puedo gastar hoy?',
    body: 'Cada mañana te damos un monto. Lo que sobra se reparte en los próximos días.',
    extra: 'budget',
  },
  {
    icon: 'fire',
    title: 'Rachas',
    body: 'Cada día dentro de tu presupuesto suma. Tienes 2 protectores al mes.',
  },
  {
    icon: 'flag-checkered',
    title: 'Metas y "¿Me alcanza?"',
    body: 'Ahorra para algo y prueba una compra antes de hacerla.',
  },
];

const BudgetExample = () => (
  <Card>
    <AppText variant="label">Ejemplo</AppText>
    <AppText muted money>S/ 750.00 libres ÷ 15 días</AppText>
    <AppText variant="title" money>
      S/ 50.00 por día
    </AppText>
    <View style={{ gap: space.sm }}>
      <StatusPill light="VERDE" text="Vas bien" />
      <StatusPill light="AMARILLO" text="Cerca del límite" />
      <StatusPill light="ROJO" text="Te pasaste" />
    </View>
  </Card>
);

/** Tutorial breve: máximo 4 pantallas, con avance, Atrás y Omitir. */
export const TutorialScreen = () => {
  const c = useTheme();
  const { onboarding } = useContainer();
  const userId = useAppStore((s) => s.user?.id);
  const hasProfile = useAppStore((s) => s.profile !== null);
  const setTutorialSeen = useAppStore((s) => s.setTutorialSeen);
  const [index, setIndex] = useState(0);
  const page = PAGES[index];
  const isLast = index === PAGES.length - 1;

  // Omitir salta la explicación, no la configuración inicial (el guardia de rutas lleva a ella).
  const finish = async () => {
    if (userId) await onboarding.setTutorialSeen(userId, true);
    setTutorialSeen(true);
    if (hasProfile && router.canGoBack()) router.back();
  };

  return (
    <Screen edges={['top', 'bottom']} scroll={false}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View accessible accessibilityLabel={`Paso ${index + 1} de ${PAGES.length}`} style={{ flexDirection: 'row', gap: 6 }}>
          {PAGES.map((p, i) => (
            <View key={p.title} style={[s.dot, { backgroundColor: i <= index ? c.primary : c.border, width: i === index ? 24 : 8 }]} />
          ))}
        </View>
        <Button label="Omitir" kind="ghost" onPress={finish} />
      </Row>
      <View style={{ flex: 1, justifyContent: 'center', gap: space.lg }}>
        <View style={[s.iconWrap, { backgroundColor: c.primarySoft }]}>
          <Icon name={page.icon} size={36} color={c.primary} />
        </View>
        <AppText variant="title">{page.title}</AppText>
        <AppText muted>{page.body}</AppText>
        {page.extra === 'budget' && <BudgetExample />}
      </View>
      <Row>
        {index > 0 && <Button label="Atrás" kind="secondary" onPress={() => setIndex(index - 1)} style={{ flex: 1 }} />}
        <Button
          label={isLast ? 'Empezar' : 'Siguiente'}
          onPress={isLast ? finish : () => setIndex(index + 1)}
          style={{ flex: 2 }}
        />
      </Row>
    </Screen>
  );
};

const s = StyleSheet.create({
  dot: { height: 8, borderRadius: radius.pill },
  iconWrap: { width: 72, height: 72, borderRadius: radius.lg + 4, alignItems: 'center', justifyContent: 'center' },
});
