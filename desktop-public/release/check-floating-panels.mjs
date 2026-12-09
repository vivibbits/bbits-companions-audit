import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';

const dist = resolve(process.argv[2] ?? 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = createServer(async (request, response) => {
  try {
    const name = resolve(dist, '.' + (request.url === '/' ? '/index.html' : request.url));
    if (!name.startsWith(dist + sep)) throw Error('Outside dist');
    response.writeHead(200, { 'content-type': mime[extname(name)] ?? 'application/octet-stream' }).end(await readFile(name));
  } catch { if (!response.headersSent) response.writeHead(404); response.end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch({ executablePath: process.env.LIFEQUEST_CHROMIUM || undefined, args: ['--enable-unsafe-swiftshader'] });
try {
  const setup = async (viewport, multi = false) => {
    const page = await browser.newPage({ viewport });
    await page.addInitScript(multi => {
      localStorage.setItem('lifequest.deskorb.position', JSON.stringify({ x: .82, y: .58 }));
      if (!multi) return;
      window.testMonitors = [{ x: 0, y: 0, w: 900, h: 700 }, { x: 950, y: 260, w: 1050, h: 440 }];
      window.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: 'companion' }, currentWebview: { label: 'companion' } },
        invoke: async (cmd) => cmd === 'get_monitor_work_areas' ? window.testMonitors : cmd === 'plugin:app|version' ? '0.1.10' : null,
        transformCallback: () => 0, unregisterCallback: () => {},
      };
    }, multi);
    await page.goto('http://127.0.0.1:' + server.address().port);
    return page;
  };
  const open = async (page, name) => {
    await page.locator('.deskorb-dial').press('Enter');
    await page.getByRole('button',{ name, exact: true }).click();
    const panel = page.getByRole('dialog',{ name, exact: true });
    await panel.waitFor();
    return panel;
  };
  const monitor = (await setup({ width: 2000, height: 700 }, true));
  const panel = await open(monitor, 'Timer sound and music');
  // Wait for the mocked native work areas. The overlay's upper-right is not a monitor.
  await monitor.waitForFunction(() => document.querySelector('.public-floating-tool').getBoundingClientRect().top >= 267);
  const initial = await panel.boundingBox();
  assert(initial.x >= 958 && initial.y >= 268 && initial.y + initial.height <= 693, JSON.stringify(initial));
  const handle = panel.locator('.public-tool-move');
  const r = await handle.boundingBox();
  await monitor.mouse.move(r.x + 25, r.y + r.height / 2);
  await monitor.mouse.down();
  await monitor.mouse.move(370, 100, { steps: 16 });
  await monitor.mouse.up();
  const moved = await panel.boundingBox();
  assert(moved.x > 220 && moved.x + moved.width < 900 && moved.y < 240, JSON.stringify(moved));
  await monitor.evaluate(() => { window.testMonitors = [{ x: 950, y: 260, w: 1050, h: 440 }]; });
  await monitor.waitForFunction(() => document.querySelector('.public-floating-tool').getBoundingClientRect().left >= 958);
  const rescued = await panel.boundingBox();
  assert(rescued.y >= 268 && rescued.y + rescued.height <= 693);
  await panel.getByRole('button', { name: 'Close', exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
  await monitor.close();

  const narrow = await setup({ width: 360, height: 370 });
  const short = await open(narrow, 'Timer sound and music');
  const wav = Buffer.alloc(44 + 16000);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  await short.getByLabel('Add music').setInputFiles({ name: 'Test tone.wav', mimeType: 'audio/wav', buffer: wav });
  await short.getByLabel('Track', { exact: true }).getByText('Test tone.wav').waitFor({ state: 'attached' });
  await short.getByRole('button', { name: 'Play music' }).click();
  await short.getByRole('button', { name: 'Pause music' }).waitFor();
  await short.getByRole('button', { name: 'Pause music' }).click();
  const scroller = short.locator('.public-tool-scroll');
  await scroller.evaluate(body => { body.scrollTop = body.scrollHeight; });
  const hdr = await short.locator('header').boundingBox();
  assert(hdr.y >= 7 && hdr.y + hdr.height < 370);
  assert(await scroller.evaluate(body => body.scrollTop > 0), 'only the contents scroll');
  await short.getByRole('button', { name: 'Close', exact: true }).click();
  await short.waitFor({ state: 'hidden' });
  await narrow.waitForFunction(() => document.activeElement?.classList.contains('deskorb-dial'));
  const library = await open(narrow, 'Creator packs and updates');
  const key = library.locator('.public-tool-move');
  const before = await library.boundingBox();
  await key.press('ArrowLeft');
  const after = await library.boundingBox();
  assert(after.x >= 7 && after.y >= 7 && after.width <= 345 && after.y + after.height <= 363);
  assert(after.x <= before.x);
  await key.press('Escape');
  await library.waitFor({ state: 'hidden' });
  for (const skin of ['starlight-voyage','field-protocol','cozy-paper']) {
    await narrow.locator('.deskorb-dial').press('Enter');
    const options = narrow.getByRole('form', { name: 'Focus timer options' });
    await options.getByLabel('Appearance').selectOption(skin);
    const hasSolidFill = locator => locator.evaluate(el => {
      const style = getComputedStyle(el);
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = style.backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3] === 255 && style.opacity === '1';
    });
    assert(await hasSolidFill(options), skin + ': Focus timer options are transparent');
    await options.getByRole('button', { name: 'Timer sound and music', exact: true }).click();
    const audio = narrow.getByRole('dialog', { name: 'Timer sound and music' });
    await audio.waitFor();
    assert(await hasSolidFill(audio), skin + ': audio panel is transparent');
    await audio.locator('.public-tool-move').press('Escape');
    await audio.waitFor({ state: 'hidden' });
    const creator = await open(narrow, 'Creator packs and updates');
    assert(await hasSolidFill(creator), skin + ': Creator Packs is transparent');
    await creator.locator('.public-tool-move').press('Escape');
    await creator.waitFor({ state: 'hidden' });
    assert.equal(await narrow.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
  }
  console.log('All three release themes: opaque Focus, Audio, and Creator panels; transparent desktop overlay.');
  await narrow.close();
  console.log('Orb panels verified: mixed monitor bounds, cross-display drag, unplug recovery, short viewport scroll, Close/Escape, and focus return.');
} finally {
  await browser.close();
  server.close();
}
