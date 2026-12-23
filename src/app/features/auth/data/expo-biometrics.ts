import * as LocalAuthentication from 'expo-local-authentication';
import type { Biometrics } from '@/app/features/auth/application/ports';

export const expoBiometrics: Biometrics = {
  available: async () => (await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG,
  // Sin PIN del teléfono como alternativa: quien conoce el PIN no siempre es el dueño de la cuenta. La alternativa es la contraseña.
  confirm: async (promptMessage, cancelLabel) =>
    (await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel, disableDeviceFallback: true, biometricsSecurityLevel: 'strong' })).success,
};
