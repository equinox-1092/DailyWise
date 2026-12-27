import { Redirect } from 'expo-router';
import { StartScreen } from '@/app/features/auth/presentation/StartScreen';
import { usePrefs } from '@/app/shared/presentation/prefs';

/** Quien ya tuvo una cuenta en este teléfono va directo a ingresar. */
export default function StartRoute() {
  return usePrefs((p) => p.hasAccount) ? <Redirect href="/ingresar" /> : <StartScreen />;
}
