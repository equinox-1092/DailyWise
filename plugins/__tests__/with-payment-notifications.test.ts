interface Service {
  $: Record<string, string>;
}
const mockManifest = { $: {} as Record<string, string>, application: [{} as { service?: Service[] }] };

jest.mock('expo/config-plugins', () => ({
  withAndroidManifest: (config: unknown, mod: (c: unknown) => unknown) => {
    mod({ modResults: { manifest: mockManifest } });
    return config;
  },
}));

const run = (off: boolean) => {
  if (off) process.env.SIN_DETECCION = '1';
  else delete process.env.SIN_DETECCION;
  require('../with-payment-notifications')({});
  return mockManifest.application[0].service;
};
afterEach(() => delete process.env.SIN_DETECCION);

it('SIN_DETECCION quita el servicio, sin repetirse, y otra compilación lo recupera', () => {
  expect(run(false)).toEqual([]);
  run(true);
  expect(run(true)).toEqual([
    { $: { 'android:name': 'expo.modules.paymentnotifications.PaymentListenerService', 'tools:node': 'remove' } },
  ]);
  expect(run(false)).toEqual([]);
});
