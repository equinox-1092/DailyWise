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
    body: 'Registra tus gastos e ingresos en segundos y cumple tus metas de ahorro. Todo se guarda en tu celular.',
  },
  {
    icon: 'calendar-today',
    title: '¿Cuánto puedo gastar hoy?',
    body: 'Cada mañana calculamos tu presupuesto del día. No cambia durante el día, y lo que no gastes pasa a los días siguientes.',
    extra: 'budget',
  },
  {
    icon: 'fire',
    title: 'Rachas',
    body: 'Racha diaria: días en que gastas dentro de tu presupuesto. Si un día no gastas nada, toca "Hoy no gasté". Racha mensual: meses en que cumples tu meta de ahorro. Tienes 2 protectores al mes para no perder tu racha diaria.',
  },
  {
    icon: 'flag-checkered',
    title: 'Metas y "¿Me alcanza?"',
    body: 'Ahorra para una laptop o un viaje y mira cuándo llegarás. Antes de comprar algo, prueba "¿Me alcanza?" para ver su efecto sin guardarlo.',
  },
];

const BudgetExample = () => (
  <Card>
    <AppText variant="label">Ejemplo</AppText>
    <AppText muted>
      Tienes S/ 1,500.00. Separas S/ 450.00 de pagos fijos, S/ 200.00 de ahorro y S/ 100.00 de colchón. Quedan
      S/ 750.00 para 15 días:
    </AppText>
    <AppText variant="title" money>
      S/ 50.00 por día
    </AppText>
    <View style={{ gap: space.sm }}>
      <StatusPill light="VERDE" text="Verde: vas bien" />
      <StatusPill light="AMARILLO" text="Amarillo: cerca del límite" />
      <StatusPill light="ROJO" text="Rojo: te pasaste o gastas mucho en innecesario" />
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
