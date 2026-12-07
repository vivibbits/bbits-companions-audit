import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(resolve(root, 'package.json'));
const { version } = require(resolve(root, 'package.json'));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('The Companion version must use stable x.y.z format.');

const bundleDirectory = resolve(root, 'src-tauri/target/release/bundle/nsis');
const installerName = `LifeQuest-Companion_${version}_x64-setup.exe`;
const bundleName = `LifeQuest Companion_${version}_x64-setup.exe`;
const bundle = resolve(bundleDirectory, bundleName);
const output = resolve(root, 'release-assets');
await mkdir(output, { recursive: true });

const signed = process.argv.includes('--signed');
if (signed) {
  const signature = (await readFile(bundle + '.sig', 'utf8')).trim();
  if (!signature) throw new Error('The signed installer signature is empty.');
  await writeFile(resolve(output, 'latest.json'), JSON.stringify({
    version,
    platforms: {
      'windows-x86_64': {
        url: `https://github.com/vivibbits/lifequest-companion/releases/download/v${version}/${installerName}`,
        signature,
      },
    },
  }, null, 2) + '\n', { flag: 'wx' });
}

const installer = resolve(output, installerName);
await copyFile(bundle, installer);
const hash = createHash('sha256').update(await readFile(installer)).digest('hex');
await writeFile(resolve(output, 'SHA256.txt'), `${hash}  ${installerName}\n`, { flag: 'wx' });
console.log(`${signed ? 'Signed' : 'Unsigned'} release assets prepared for ${version} in ${output}.`);
