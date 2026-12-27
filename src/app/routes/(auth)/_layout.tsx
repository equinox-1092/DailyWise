import { Stack } from 'expo-router';

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
      {/* La primera es la que se abre al cerrar sesión o al estrenar la app. */}
      <Stack.Screen name="empezar" />
      <Stack.Screen name="ingresar" />
      <Stack.Screen name="registro" />
    </Stack>
  );
}
