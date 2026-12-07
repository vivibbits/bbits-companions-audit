import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, access, mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';
import JSZip from 'jszip';

const root = process.cwd();
const dist = resolve(root, process.argv[2] ?? 'dist');
const profile = JSON.parse(await readFile(resolve(root, process.argv[3] ?? 'public-release-profile.json'), 'utf8'));
const example = new URL('./create-example.mjs', import.meta.url);
const builder = await access(example).then(() => example, () => new URL('../../companion/tools/create-example.mjs', import.meta.url));
const fixture = await mkdtemp(resolve(tmpdir(), 'lifequest-example-'));
const petFile = resolve(fixture, 'pip.petpack');
const itemFile = resolve(fixture, 'amber-prop.glb');
let pack;
let model;
try {
  const generated = spawnSync(process.execPath, [fileURLToPath(builder), fixture], { stdio: 'inherit' });
  if (generated.status !== 0) throw generated.error ?? new Error('Could not generate the creator test fixture.');
  [pack, model] = await Promise.all([readFile(petFile), readFile(itemFile)]);
} finally {
  await Promise.allSettled([unlink(petFile), unlink(itemFile)]);
  await rmdir(fixture);
}

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' };
const server = createServer(async (request, response) => {
  try {
    const requestPath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (requestPath === '/seed-upgrade') { response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Upgrade fixture</title>'); return; }
    const path = resolve(dist, '.' + (requestPath === '/' ? '/index.html' : requestPath));
    if (!path.startsWith(dist + sep)) { response.writeHead(404).end(); return; }
    const content = await readFile(path);
    response.writeHead(200, { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream' }).end(content);
  } catch { response.writeHead(404).end(); }
});
await new Promise((ready, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ready); });
const origin = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.LIFEQUEST_CHROMIUM || undefined, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 650 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/restore local creator packs|Could not restore a creator pack/.test(message.text())) console.warn(message.text()); });
  await page.goto(new URL('seed-upgrade', origin).href);
  await page.evaluate(async ({ pet, item }) => {
    const paused = { phase: 'paused', minutes: 12, remainingMs: 65000, deadline: null };
    localStorage.setItem('lifequest-companion-countdown-v1', JSON.stringify(paused));
    await new Promise((resolve, reject) => {
      // Version 1 is the database layout from the published 0.1.0 installer.
      const request = indexedDB.open('lifequest-companion-packs', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('active', { keyPath: 'kind' });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('active', 'readwrite');
        transaction.objectStore('active').put({ kind: 'pet', filename: 'Pip.petpack', file: new Blob([Uint8Array.from(atob(pet), character => character.charCodeAt(0))]) });
        transaction.objectStore('active').put({ kind: 'item', filename: 'Legacy model.glb', file: new Blob([Uint8Array.from(atob(item), character => character.charCodeAt(0))]) });
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    });
  }, { pet: pack.toString('base64'), item: model.toString('base64') });

  await page.goto(origin);
  const dial = page.locator('.deskorb-dial');
  const pet = page.getByLabel('Pip desktop companion');
  const item = page.locator('[data-pet-prop-hit="workshop-import-legacy-active-item"]');
  await pet.waitFor();
  await item.waitFor();
  await page.getByRole('button', { name: /01:05 left on Focus timer/ }).waitFor();
  const orbPanels = async () => {
    await dial.press('Enter');
    const themes = page.getByLabel('Appearance');
    assert.deepEqual(await themes.locator('option').evaluateAll(options => options.map(option => option.value)), profile.themeIds);
    assert.equal(await themes.inputValue(), profile.defaultThemeId);
  };
  await orbPanels();
  await page.getByRole('button', { name: 'Creator packs and updates' }).click();
  const packs = page.getByRole('dialog', { name: 'Creator packs and updates' });
  await packs.getByRole('button', { name: 'Export for Full Edition' }).click();
  await packs.getByLabel('Pet to export').getByText('Pip.petpack').waitFor({ state: 'attached' });
  await packs.getByLabel('Item to export').getByText('Legacy model.glb').waitFor({ state: 'attached' });
  await packs.getByRole('button', { name: 'Close' }).click();
  await page.reload();
  await pet.waitFor();
  await item.waitFor();
  await orbPanels();
  await page.getByRole('button', { name: 'Creator packs and updates' }).click();
  await packs.getByRole('button', { name: 'Export for Full Edition' }).click();
  await packs.getByLabel('Pet to export').getByText('Pip.petpack').waitFor({ state: 'attached' });
  assert.equal(await packs.getByLabel('Pet to export').getByText('Pip.petpack').count(), 1);
  const nominated = process.env.LIFEQUEST_TEST_ITEM_COLLECTION;
  const collection = new JSZip();
  if (!nominated) {
    const entries = ['Lantern', 'Mushroom'].map(name => ({ name, file: 'items/' + name.toLowerCase() + '.petitem' }));
    collection.file('pack.json', JSON.stringify({ schemaVersion: 1, name: 'Test workshop', items: entries }));
    for (const { name, file } of entries) {
      const item = new JSZip();
      item.file('model.glb', model);
      item.file('item.json', JSON.stringify({ schemaVersion: '1.0', name, id: 'example.' + name.toLowerCase() }));
      collection.file(file, await item.generateAsync({ type: 'nodebuffer' }));
    }
  }
  const collectionFile = nominated ? await readFile(nominated) : await collection.generateAsync({ type: 'nodebuffer' });
  const collectionZip = await JSZip.loadAsync(collectionFile);
  const manifest = JSON.parse(await collectionZip.file('pack.json').async('string'));
  const selectedFile = { name: 'test-workshop.lqpack', mimeType: 'application/zip', buffer: collectionFile };
  const installBatch = async () => {
    await packs.getByLabel('Import item collection').setInputFiles(selectedFile);
    await packs.getByText('Installed ' + manifest.items.length + ' items from ' + manifest.name + '.', { exact: true }).waitFor();
  };
  await installBatch();
  const exportItems = packs.getByLabel('Item to export').locator('option');
  await exportItems.first().waitFor({ state: 'attached' });
  const count = manifest.items.length + 2; // Existing legacy item, plus the empty choice.
  await page.waitForFunction(expected => [...document.querySelectorAll('fieldset label')].some(label =>
    label.textContent?.startsWith('Item to export') && label.querySelector('select')?.options.length === expected), count);
  assert.equal(await exportItems.count(), count);
  await installBatch();
  assert.equal(await exportItems.count(), count, 'reinstalling a collection must keep the same inventory entries');
  assert.deepEqual(errors, []);
  console.log('Companion upgraded 0.1.0 save data, kept the selected release themes, and installed an item collection without duplicates.');
} finally { await browser.close(); server.close(); }
