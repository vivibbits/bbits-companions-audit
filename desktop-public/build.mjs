import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { cp, mkdir, mkdtemp, readFile, writeFile, readdir, lstat } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { build } from 'esbuild';
import { filterThemeCss } from './theme-profile.mjs';
import { createItemProfile } from './item-profile.mjs';
import { readReleaseProfile, prepareThemeSource, skinAssetAllowed } from './release-profile.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(join(root, 'package.json'));
const main = require('./package.json').name === 'lifequest-app';
const flags = process.argv.slice(2);
const localPlaytest = flags.includes('--local-playtest');
if (localPlaytest && (!main || !flags.includes('--profile') || flags.includes('--export'))) {
  throw new Error('Ash Bed playtest requires a local Desktop Dev profile and cannot export public source.');
}
const profile = await readReleaseProfile(root, main, flags);
// Regular local Companion installers and their previews include Ash Bed.
// Do not copy the raw Tripo export into a source export or standalone repo.
const bundleAshBed = Boolean(main && profile && !flags.includes('--export')) || (!main && process.env.BBITS_OFFICIAL_BUNDLE_ASH_BED === '1');
const itemProfile = profile ? await createItemProfile(root, profile.itemIds, profile.itemSizes) : null;
// Only explicitly reviewed CC0 recordings are eligible for a Companion build.
const keycapSourceDir = 'pets/workshop/sfx/recorded-keycap';
const keycapApprovedIDs = ['creamy-thock', 'cherry-blue', 'cherry-brown', 'cherry-black', 'cherry-red', 'topre-thock'];
const keycapAssets = [];
const keycapPackIDs = [];
const keycapNotice = keycapSourceDir + '/SOURCES-CC0.txt';
if ((!itemProfile || itemProfile.items.some(item => item.id === 'workshop-giant_keycap')) &&
    (await lstat(join(root, 'public', keycapNotice)).catch(() => null))?.isFile()) {
  const credited = await readFile(join(root, 'public', keycapNotice), 'utf8');
  for (const id of keycapApprovedIDs) {
    if (!credited.split('\n').some(line => line.startsWith(id + ': '))) continue;
    const paths = ['down', 'up'].flatMap(phase => [1, 2, 3].map(n => keycapSourceDir + '/' + id + '/' + phase + '-' + n + '.wav'));
    const clips = await Promise.all(paths.map(file => readFile(join(root, 'public', file)).catch(() => null)));
    if (!clips.every(wav => wav && wav.length > 44 && wav.toString('ascii', 0, 4) === 'RIFF' && wav.toString('ascii', 8, 12) === 'WAVE')) continue;
    keycapPackIDs.push(id);
    keycapAssets.push(...paths);
  }
  if (keycapAssets.length) keycapAssets.push(keycapNotice);
}
const themeFile = 'components/atelier/skins.ts';
const itemFile = 'lib/desktop/pet/petItems.ts';
const sourceOverrides = new Map();
const selectionFile = 'desktop-public/public-character-selection.json';
const characters = profile ?? JSON.parse(await readFile(join(root, selectionFile), 'utf8'));
sourceOverrides.set(selectionFile, JSON.stringify({ characterIds: characters.characterIds, defaultCharacterId: characters.defaultCharacterId }));
if (profile) {
  sourceOverrides.set(themeFile, await prepareThemeSource(root, themeFile, profile));
  sourceOverrides.set(itemFile, itemProfile.source);
}
const dist = profile && main ? await mkdtemp(join(root, 'desktop-public', '.release-dist-'))
  : resolve(root, main ? 'desktop-public/dist' : 'dist');
const cssFiles = [
  'styles/skin/skin-layer-order.css', 'styles/theme.css', 'styles/deck-skins.css',
  'styles/skin/contract.css', 'styles/deskorb.css', 'styles/skin/starlight.css',
  'styles/skin/field-protocol.css', 'styles/skin/mochi-pop.css', 'styles/skin/cozy-paper.css',
  'styles/skin/responsive-fixes.css',
  'styles/sunlit-cloudmint.css', 'styles/skin/sunlit-cloudmint-unified.css',
  'styles/skin/sunlit-cloudmint-clay.css', 'styles/skin/pop-tactical.css',
];
const safePath = /^(?:desktop-public\/|components\/(?:desk-pet\/|desk-orb\/|atelier\/)|lib\/(?:desktop\/|game\/juice\/|skins\/)|companion\/src\/|public\/pets\/(?:little-vivi\/|doro\/(?:clips|expressions\/expressions)\.json$))/;
const normalize = path => path.replaceAll('\\', '/');
const inputs = new Set();
const vendors = new Set();

await mkdir(dist, { recursive: true });
const bundle = await build({
  absWorkingDir: root,
  entryPoints: ['desktop-public/app.tsx'],
  bundle: true, write: false, metafile: true, minify: true, jsx: 'automatic',
  format: 'esm', target: 'es2022', outfile: join(dist, 'main.js'),
  define: { 'process.env.NODE_ENV': '"production"', '__BBITS_DEV_ROOM_BED__': String(bundleAshBed), '__BBITS_PUBLIC_KEYCAP_RECORDINGS__': JSON.stringify(JSON.stringify(keycapPackIDs)) },
  plugins: [{
    name: 'public-desktop-boundary',
    setup(context) {
      context.onLoad({ filter: /(?:petItems\.ts|skins\.ts|public-character-selection\.json)$/ }, args => {
        const path = normalize(relative(root, args.path));
        const contents = sourceOverrides.get(path);
        if (contents !== undefined) return { contents, loader: path.endsWith('.json') ? 'json' : 'ts', resolveDir: dirname(args.path) };
      });
      context.onResolve({ filter: /(?:^|\/)sharedMusic$/ }, args => {
        if (normalize(args.importer).endsWith('/components/desk-pet/DeskPetLayer.tsx')) return { path: join(root, 'desktop-public/desktop-music.ts') };
      });
    },
  }],
});
for (const raw of Object.keys(bundle.metafile.inputs)) {
  const name = normalize(raw);
  if (name.includes('node_modules/')) {
    const vendor = name.split('node_modules/').at(-1);
    vendors.add(vendor.split('/').slice(0, vendor.startsWith('@') ? 2 : 1).join('/'));
    continue;
  }
  if (!safePath.test(name) || /(?:\/tests?\/|\.test\.|\/desktopGardenBridge|\/localAgent|\/commandDeck|\/unityBridge)/i.test(name)) {
    throw new Error('Public desktop imports an unapproved source: ' + name);
  }
  inputs.add(name);
}
const allowedVendors = new Set(['react', 'react-dom', 'scheduler', 'three', 'lucide-react', 'jszip',
  'pako', 'readable-stream', 'setimmediate', 'core-util-is', 'inherits', 'isarray', 'process-nextick-args',
  'safe-buffer', 'string_decoder', 'util-deprecate', 'immediate', 'lie', '@tauri-apps/api', '@tauri-apps/plugin-updater']);
for (const dep of vendors) if (!allowedVendors.has(dep)) throw new Error('Public desktop dependency needs review: ' + dep);

const css = await Promise.all(cssFiles.map(async file => {
  const content = await readFile(join(root, file), 'utf8');
  return profile ? filterThemeCss(content, profile.themeIds) : content;
}));
const local = await readFile(join(root, 'desktop-public/desktop.css'), 'utf8');
const result = await postcss([tailwind({
  config: join(root, 'tailwind.config.ts'),
  content: { relative: true, files: [...inputs].filter(file => file.endsWith('.tsx')).map(file => join(root, file)) },
}), autoprefixer]).process(['@tailwind base; @tailwind components; @tailwind utilities;', ...css, local].join('\n'), { from: undefined });
// esbuild emits main.css for CSS modules. Keep those authored rules, but never let
// its CSS output overwrite the full shell/theme stylesheet at the same path.
const appStyles = [result.css];
for (const file of bundle.outputFiles) {
  if (resolve(file.path) === resolve(dist, 'main.css')) appStyles.push(file.text);
  else await writeFile(file.path, file.contents);
}
const publicStyles = appStyles.join('\n');
if (!publicStyles.includes('.deskorb-stage') || !publicStyles.includes('.deskorb-dial')) {
  throw new Error('Public Companion bundle is missing the Orb and scene styles.');
}
await writeFile(join(dist, 'main.css'), publicStyles);
const defaultSkin = profile?.defaultThemeId ?? 'cozy-paper';
const html = (await readFile(join(root, 'desktop-public/index.html'), 'utf8'))
  .replace('data-skin="cozy-paper"', 'data-skin="' + defaultSkin + '"')
  .replace('<title>LifeQuest Companion</title>', localPlaytest ? '<title>BBits Companions Playtest</title>' : '<title>BBits Companions</title>');
await writeFile(join(dist, 'index.html'), html);

const art = new Set();
const approvedAsset = /^(?:assets\/skins\/|pets\/(?:little-vivi|items|workshop)\/)/;
async function gather(folder) {
  for (const entry of await readdir(join(root, 'public', folder), { withFileTypes: true })) {
    const path = folder + '/' + entry.name;
    if (path === 'pets/workshop/sfx/keycap' || path === keycapSourceDir) continue;
    if (entry.isDirectory()) await gather(path);
    if (entry.isFile() && /\.(?:glb|json|png|jpg|webp|svg|ogg|mp3|wav|woff2)$/i.test(path)) art.add(path);
  }
}
if (itemProfile) {
  for (const folder of ['pets/little-vivi/beds', 'pets/little-vivi/expressions', 'pets/little-vivi/sfx', 'fonts']) await gather(folder);
  art.add('pets/little-vivi/LittleVivi.glb');
  art.add('pets/little-vivi/clips.json');
  for (const asset of itemProfile.assets) art.add(asset);
} else {
  for (const folder of ['pets/little-vivi', 'pets/items', 'pets/workshop', 'fonts']) await gather(folder);
}
for (const asset of keycapAssets) art.add(asset);
const castAssets = JSON.parse(await readFile(join(root, 'desktop-public/public-cast-assets.json'), 'utf8'));
for (const name of ['vivi', 'jingjing', 'gugugaga'].filter(id => characters.characterIds.includes(id))) {
  art.add('pets/lifequest-cast/' + name + '.glb');
  const faces = castAssets[name];
  if (!Array.isArray(faces) || faces.some(face => typeof face !== 'string' || !/^face_[a-z]+$/.test(face))) {
    throw new Error('Invalid public face manifest: ' + name);
  }
  if (name !== 'vivi' && !faces.includes('face_sleep')) throw new Error('Missing sleep face: ' + name);
  for (const face of faces) {
    const asset = 'pets/lifequest-cast/' + name + '-faces/' + face + '.png';
    if (!(await lstat(join(root, 'public', asset)).catch(() => null))?.isFile()) {
      throw new Error('Missing companion face texture: public/' + asset);
    }
    art.add(asset);
  }
}
// Explicitly ship only these supplied original-cast clips; never scan Doro's private directory.
if (characters.characterIds.includes('jingjing')) for (const line of ['jingjing_hi', 'jingjing_name', 'jingjing_laugh']) {
  for (const format of ['ogg', 'mp3']) art.add('pets/lifequest-cast/jingjing-voice/' + line + '.' + format);
}
if (characters.characterIds.includes('gugugaga')) for (const line of ['gugugaga_normal', 'gugugaga_normal2', 'gugugaga_question']) {
  for (const format of ['ogg', 'mp3']) art.add('pets/lifequest-cast/gugugaga-voice/' + line + '.' + format);
}
if (bundleAshBed) art.add('pets/dev-furniture/UnityAshBed.glb');
art.add('fonts/fonts.css');
for (const [, asset] of publicStyles.matchAll(/url\(\s*["']?\/([^"')?#\s]+)["']?\s*\)/g)) {
  if (!approvedAsset.test(asset) || asset.includes('..') || (profile && !skinAssetAllowed(asset, profile.themeIds))) continue;
  try {
    if ((await lstat(join(root, 'public', asset))).isFile()) art.add(asset);
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
async function copyAsset(asset, destination) {
  await mkdir(dirname(join(destination, asset)), { recursive: true });
  await cp(join(root, 'public', asset), join(destination, asset));
}
async function writePublicJson(destination) {
  for (const [asset, json] of itemProfile?.jsonAssets ?? []) {
    await mkdir(dirname(join(destination, asset)), { recursive: true });
    await writeFile(join(destination, asset), json);
  }
}
for (const asset of art) await copyAsset(asset, dist);
await writePublicJson(dist);
function runTauri(args) {
  const fromHost = createRequire(join(root, 'companion/package.json'));
  const cli = join(dirname(fromHost.resolve('@tauri-apps/cli')), 'tauri.js');
  return spawn(process.execPath, [cli, ...args], {
    cwd: join(root, 'companion'), stdio: 'inherit',
  });
}
const exportAt = flags.indexOf('--export');
if (exportAt >= 0) {
  if (!main) throw new Error('Export the public source from the main project.');
  const requested = flags[exportAt + 1];
  if (!requested || !isAbsolute(requested)) throw new Error('Pass an absolute path to a new export directory.');
  const output = resolve(requested);
  await mkdir(output);
  const hostFiles = [
    'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'src-tauri/build.rs', 'src-tauri/src/main.rs', 'src-tauri/src/desktop_pet.rs', 'src-tauri/src/agent_task_desk.rs',
    'src-tauri/tauri.conf.json', 'src-tauri/capabilities/companion.json', 'src-tauri/icons/icon.ico', 'src-tauri/icons/icon.png',
    'src-tauri/installer-hooks.nsh', 'LICENSE',
  ];
  const releaseFiles = [
    'build-signed-installer.mjs', 'check-browser.mjs', 'prepare-release-assets.mjs', 'verify-release-version.mjs', 'README.md',
  ];
  const sourceFiles = ['desktop-public/build.mjs', 'desktop-public/theme-profile.mjs', 'desktop-public/item-profile.mjs', 'desktop-public/release-profile.mjs', 'desktop-public/character-profile.mjs', 'desktop-public/index.html', 'desktop-public/desktop.css', 'tailwind.config.ts', ...inputs];
  const copy = async (name, from = root) => {
    await mkdir(dirname(join(output, name)), { recursive: true });
    await cp(join(from, name), join(output, name));
  };
  for (const file of new Set(sourceFiles)) {
    if (!sourceOverrides.has(file)) await copy(file);
    else {
      await mkdir(dirname(join(output, file)), { recursive: true });
      await writeFile(join(output, file), sourceOverrides.get(file));
    }
  }
  for (const [index, file] of cssFiles.entries()) {
    await mkdir(dirname(join(output, file)), { recursive: true });
    await writeFile(join(output, file), css[index]);
  }
  for (const file of hostFiles) await copy(file, join(root, 'companion'));
  for (const file of releaseFiles) await copy('desktop-public/release/' + file);
  await cp(join(root, 'companion/tools/create-example.mjs'), join(output, 'desktop-public/release/create-example.mjs'));
  await mkdir(join(output, '.github/workflows'), { recursive: true });
  for (const workflow of ['windows.yml', 'windows-release.yml']) {
    await cp(join(root, 'desktop-public/release', workflow), join(output, '.github/workflows', workflow));
  }
  for (const asset of art) await copyAsset(asset, join(output, 'public'));
  await writePublicJson(join(output, 'public'));
  await writeFile(join(output, 'public-release-profile.json'), JSON.stringify(profile, null, 2) + '\n');
  const packages = ['@tauri-apps/api', '@tauri-apps/cli', '@tauri-apps/plugin-updater', 'react', 'react-dom', 'three', 'lucide-react', 'jszip', 'esbuild', 'tailwindcss', 'postcss', 'postcss-selector-parser', 'autoprefixer', 'playwright-core'];
  const companionRequire = createRequire(join(root, 'companion/package.json'));
  function installedVersion(name) {
    let found;
    const resolvers = name.startsWith('@tauri-apps/') ? [companionRequire, require] : [require, companionRequire];
    for (const request of resolvers) {
      try { found = request.resolve(name + '/package.json'); break; } catch {}
      try { found = request.resolve(name); break; } catch {}
    }
    if (!found) {
      const manifest = require('./package.json');
      const value = manifest.dependencies?.[name] ?? manifest.devDependencies?.[name] ?? companionRequire('./package.json').dependencies?.[name];
      if (value) return value;
      throw new Error('Cannot resolve public dependency ' + name);
    }
    let path = dirname(found);
    for (;;) {
      try {
        const details = require(join(path, 'package.json'));
        if (details.name === name) return details.version;
      } catch {}
      const parent = dirname(path);
      if (parent === path) throw new Error('Could not pin ' + name);
      path = parent;
    }
  }
  const dependencies = Object.fromEntries(packages.map(name => [name, installedVersion(name)]));
  await writeFile(join(output, 'package.json'), JSON.stringify({
    name: 'lifequest-companion', version: require('./companion/package.json').version, private: true, type: 'module',
    scripts: {
      build: 'node desktop-public/build.mjs', preview: 'node desktop-public/build.mjs --serve',
      installer: 'tauri build --bundles nsis',
      'installer:signed': 'node desktop-public/release/build-signed-installer.mjs',
      'test:browser': 'node desktop-public/release/check-browser.mjs',
    },
    dependencies,
  }, null, 2) + '\n');
  const creatorGuide = await readFile(join(root, 'companion/docs/creator-packs.md'), 'utf8');
  await writeFile(join(output, 'CREATOR_PACKS.md'), creatorGuide.replace('../src/workshop/types.ts', 'companion/src/workshop/types.ts'));
  await writeFile(join(output, 'README.md'), '# LifeQuest Companion\n\nPublic source of the LifeQuest desktop pet, Workshop, and standalone timer. Run npm ci, then npm run preview. On Windows, npm exec -- tauri dev starts the native desktop overlay. Use npm run installer to build the installer. See [Creator packs](CREATOR_PACKS.md) and the [Windows release guide](desktop-public/release/README.md).\n');
  await writeFile(join(output, '.gitignore'), 'node_modules/\ndist/\nsrc-tauri/target/\nrelease-assets/\n');
  const npmEntry = process.env.npm_execpath;
  if (!npmEntry) throw new Error('Run the export with npm run desktop:public:build.');
  const lock = spawn(process.execPath, [npmEntry, 'install', '--package-lock-only', '--ignore-scripts', '--prefer-offline', '--no-audit', '--no-fund'], {
    cwd: output, stdio: 'inherit',
  });
  await new Promise((ready, fail) => {
    lock.once('error', fail);
    lock.once('exit', code => code === 0 ? ready() : fail(new Error('Could not generate the standalone package-lock.json.')));
  });
  console.log('Public desktop source exported to ' + output);
}
console.log('Public desktop built from ' + inputs.size + ' approved source files and ' + art.size + ' assets.');
if (profile && main) console.log('Companion release bundle: ' + dist);

if (flags.includes('--installer') && main) {
  const config = join(root, 'desktop-public/tauri-build.local.json');
  await writeFile(config, JSON.stringify({
    ...(localPlaytest ? { productName: 'BBits Companions Playtest', identifier: 'app.bbits.companions.playtest' } : {}),
    build: { beforeBuildCommand: '', frontendDist: normalize(relative(join(root, 'companion/src-tauri'), dist)) },
  }));
  const child = runTauri(['build', '--bundles', 'nsis', '--config', config]);
  await new Promise((done, fail) => {
    child.on('error', fail);
    child.on('exit', code => { process.exitCode = code ?? 1; done(); });
  });
}

if (flags.includes('--serve') || flags.includes('--native')) {
  const port = main ? (profile ? 5184 : 5183) : 5179;
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2' };
  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path));
      if (!file.startsWith(dist + sep)) { response.writeHead(400).end(); return; }
      const bytes = await readFile(file);
      response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
      response.end(bytes);
    } catch { response.writeHead(404).end(); }
  });
  const url = 'http://127.0.0.1:' + port;
  try {
    await new Promise((ready, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', ready); });
    console.log('Public desktop preview at ' + url);
  } catch (error) {
    if (error.code !== 'EADDRINUSE' || profile) throw error;
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!response.ok || await response.text() !== await readFile(join(dist, 'index.html'), 'utf8')) throw error;
    console.log('Using the existing public desktop preview at ' + url);
  }
  if (flags.includes('--native') && main) {
    const config = join(root, 'desktop-public/tauri-dev.local.json');
    await writeFile(config, JSON.stringify({ build: { beforeDevCommand: '', devUrl: 'http://127.0.0.1:' + port, frontendDist: normalize(relative(join(root, 'companion/src-tauri'), dist)) } }));
    const child = runTauri(['dev', '--config', config]);
    child.on('exit', code => { server.close(); process.exitCode = code ?? 1; });
  }
}
