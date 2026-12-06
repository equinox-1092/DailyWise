import { Tabs } from 'expo-router';
import { TabBar } from '@/app/features/dashboard/presentation/TabBar';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="movimientos" />
      <Tabs.Screen name="metas" />
      <Tabs.Screen name="resumen" />
    </Tabs>
  );
}
