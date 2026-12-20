import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Mod = (c: unknown) => unknown;
const mockApp: { $: Record<string, string> } = { $: {} };
let mockRoot = '';

jest.mock('expo/config-plugins', () => ({
  AndroidConfig: { Manifest: { getMainApplicationOrThrow: () => mockApp } },
  withAndroidManifest: (config: unknown, mod: Mod) => {
    mod({ modResults: {} });
    return config;
  },
  withDangerousMod: (config: unknown, [, mod]: [string, Mod]) => {
    mod({ modRequest: { platformProjectRoot: mockRoot } });
    return config;
  },
}));

beforeEach(() => {
  mockRoot = mkdtempSync(join(tmpdir(), 'dailywise-'));
});
afterEach(() => rmSync(mockRoot, { recursive: true }));

it('la base y las preferencias no se copian a la nube ni a otro teléfono', () => {
  const plugin = require('../with-no-device-copy') as Mod;
  plugin({});
  expect(mockApp.$['android:dataExtractionRules']).toBe('@xml/no_device_copy');
  const xml = readFileSync(join(mockRoot, 'app/src/main/res/xml/no_device_copy.xml'), 'utf8');
  for (const section of ['cloud-backup', 'device-transfer']) {
    const rules = xml.split(`<${section}>`)[1].split(`</${section}>`)[0];
    for (const domain of ['database', 'sharedpref', 'file']) expect(rules).toContain(`<exclude domain="${domain}" path="."/>`);
  }
});
