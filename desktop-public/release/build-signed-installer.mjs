import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(resolve(root, 'package.json'));
const pubkey = process.env.TAURI_UPDATE_PUBLIC_KEY?.trim();
const privateKey = process.env.TAURI_SIGNING_PRIVATE_KEY?.trim();
if (!pubkey || !privateKey) {
  throw new Error('Set TAURI_UPDATE_PUBLIC_KEY and TAURI_SIGNING_PRIVATE_KEY to the matching production release keys.');
}

const tauriCli = resolve(dirname(require.resolve('@tauri-apps/cli')), 'tauri.js');
const config = {
  bundle: { createUpdaterArtifacts: true },
  plugins: {
    updater: {
      pubkey,
      endpoints: ['https://github.com/vivibbits/bbits-companions-audit/releases/latest/download/latest.json'],
    },
  },
};
const result = spawnSync(process.execPath, [tauriCli, 'build', '--bundles', 'nsis', '--config', JSON.stringify(config)], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
