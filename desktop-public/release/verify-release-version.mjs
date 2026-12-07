import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(resolve(root, 'package.json'));
const expected = process.env.RELEASE_VERSION?.trim();
if (!expected || !/^\d+\.\d+\.\d+$/.test(expected)) {
  throw new Error('Supply a stable version such as 0.1.2 through RELEASE_VERSION.');
}

const packageVersion = require(resolve(root, 'package.json')).version;
const lock = JSON.parse(await readFile(resolve(root, 'package-lock.json'), 'utf8'));
const tauri = JSON.parse(await readFile(resolve(root, 'src-tauri/tauri.conf.json'), 'utf8'));
const cargo = await readFile(resolve(root, 'src-tauri/Cargo.toml'), 'utf8');
const cargoLock = await readFile(resolve(root, 'src-tauri/Cargo.lock'), 'utf8');
const cargoManifestVersion = /^version\s*=\s*"([^"]+)"/m.exec(cargo)?.[1];
const cargoLockVersion = /\[\[package\]\]\r?\nname\s*=\s*"lifequest-companion"\r?\nversion\s*=\s*"([^"]+)"/.exec(cargoLock)?.[1];
const versions = [packageVersion, lock.version, lock.packages?.['']?.version, tauri.version, cargoManifestVersion, cargoLockVersion];
if (versions.some(version => version !== expected)) {
  throw new Error(`The release version ${expected} must match package, npm lock, Tauri, Cargo and Cargo lock. Found ${versions.join(', ')}.`);
}
console.log(`Release version ${expected} matches all package manifests.`);
