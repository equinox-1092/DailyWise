const SERVICE = 'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery';
const mockManifest = { $: {} as Record<string, string>, application: [{} as { service?: unknown[] }] };

jest.mock('expo/config-plugins', () => ({
  withAndroidManifest: (config: unknown, mod: (c: unknown) => unknown) => {
    mod({ modResults: { manifest: mockManifest } });
    return config;
  },
}));

it('quita el envío de datos de uso del lector, sin repetirse al compilar otra vez', () => {
  require('../with-quiet-reader')({});
  require('../with-quiet-reader')({});
  expect(mockManifest.application[0].service).toEqual([{ $: { 'android:name': SERVICE, 'tools:node': 'remove' } }]);
});
