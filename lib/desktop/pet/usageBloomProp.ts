import * as THREE from 'three';
import { BLOOM_DECOR_COLORS, BLOOM_SWATCHES, type BloomStyle } from './usageBloomAppearance';

import { isTauri } from "../desktopWindows";
import { subscribeUsageBloomQuotas, usableUsageBloomProviders, usageBloomFiveHour, type UsageBloomProviderId } from "./usageBloomLocal";
import { USAGE_BLOOM_SAMPLE_ROWS as rows } from "./usageBloomSample";

import { BLOOM_PROVIDERS, nextBloomView, readBloomProviders, selectBloomProvider, subscribeBloomProviders } from './usageBloomView';

export interface UsageBloomDisplaySource {
  canvas: HTMLCanvasElement;
  controls?: {
    read(): { visible: UsageBloomProviderId[]; provider: UsageBloomProviderId | null };
    show(provider: UsageBloomProviderId | null): void;
    next(): void;
    toggle(provider: UsageBloomProviderId): void;
  };
  describe: () => string;
  subscribe: (listener: () => void) => () => void;
}

export function createDeskUsageBloom(root: THREE.Object3D) {
  const screen = root.getObjectByName('Screen_Display');
  const knob = root.getObjectByName('Dial_Turn');
  if (!(screen instanceof THREE.Mesh) || !knob?.parent) return null;

  // The Blender cylinder's authored axis is not the GLB device's front axis.
  // Put an unrotated pivot at its center in device space, then spin only that pivot.
  root.updateWorldMatrix(true, true);
  const pivot = new THREE.Group();
  pivot.position.copy(root.worldToLocal(knob.getWorldPosition(new THREE.Vector3())));
  const originalParent = knob.parent;
  const originalPosition = knob.position.clone(), originalRotation = knob.quaternion.clone(), originalScale = knob.scale.clone();
  root.add(pivot);
  pivot.attach(knob);

  const paper = document.createElement('canvas');
  paper.width = 1024; paper.height = 576;
  const ctx = paper.getContext('2d');
  if (!ctx) return null;
  const texture = new THREE.CanvasTexture(paper);
  texture.flipY = false; texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  const old = screen.material;
  screen.material = material;
  const skinMaterials: [THREE.Mesh,THREE.Material,THREE.MeshStandardMaterial,0|1][] = [];
  for(const [slot,i] of [['Body_Shell',0],['Faceplate_Swap',1]] as const) {
    const mesh=root.getObjectByName(slot);
    if(mesh instanceof THREE.Mesh && mesh.material instanceof THREE.MeshStandardMaterial){
      const previous=mesh.material, clone=previous.clone();
      mesh.material=clone; skinMaterials.push([mesh,previous,clone,i]);
    }
  }
  // Badge sits on the faceplate below the dial, clear of the screen and controls.
  const charm = new THREE.Group();
  charm.position.set(.083, .033, .064);
  root.add(charm);
  const backing = new THREE.Mesh(new THREE.CircleGeometry(.013, 32), new THREE.MeshStandardMaterial({ color: '#29352f', roughness: .55 }));
  charm.add(backing);
  const marks = new Map<Exclude<BloomStyle['decor'], 'none'>, THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial>>();
  const shapes = {
    leaf: Array.from({ length: 40 }, (_, i) => {
      const a = i * Math.PI * 2 / 40, x = .010 * Math.cos(a), y = .0053 * Math.sin(a);
      return [x * .76 - y * .65, x * .65 + y * .76];
    }),
    star: Array.from({ length: 10 }, (_, i) => {
      const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .0046 : .0105;
      return [Math.cos(a) * r, Math.sin(a) * r];
    }),
    moon: [
      ...Array.from({ length: 23 }, (_, i) => { const a = Math.PI / 2 + Math.PI * i / 22; return [.010 * Math.cos(a), .010 * Math.sin(a)]; }),
      ...Array.from({ length: 21 }, (_, i) => { const a = -Math.PI / 2 + Math.PI * (i + 1) / 22; return [-.0045 * Math.cos(a), .010 * Math.sin(a)]; }),
    ],
    blossom: Array.from({ length: 50 }, (_, i) => {
      const a = Math.PI / 2 + i * Math.PI * 2 / 50, r = .008 + .0026 * Math.cos(5 * (a - Math.PI / 2));
      return [Math.cos(a) * r, Math.sin(a) * r];
    }),
    crystal: [[0,.011],[.007,.003],[.004,-.006],[0,-.010],[-.004,-.006],[-.007,.003]],
  };
  for (const id of Object.keys(shapes) as (keyof typeof shapes)[]) {
    const shape = new THREE.Shape();
    shapes[id].forEach(([x,y], i) => { if (i === 0) shape.moveTo(x,y); else shape.lineTo(x,y); });
    shape.closePath();
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({
      color: BLOOM_DECOR_COLORS[id], emissive: BLOOM_DECOR_COLORS[id], emissiveIntensity: .26, roughness: .5,
    }));
    mesh.position.z = .0015;
    mesh.visible = false;
    charm.add(mesh);
    marks.set(id, mesh);
  }
  charm.visible = false;
  const native = isTauri();
  let live = usableUsageBloomProviders(null);
  let visible = readBloomProviders();
  let provider: UsageBloomProviderId | null = null;
  const subscribers = new Set<() => void>();
  let description = '';
  const display: UsageBloomDisplaySource = {
    canvas: paper, describe: () => description,
    subscribe(listener) { subscribers.add(listener); return () => { subscribers.delete(listener); }; },
    controls: {
      read: () => ({ visible: [...visible], provider }),
      show(id) { if (id !== null && !visible.includes(id)) return; provider = id; paint(); },
      next() { provider = nextBloomView(provider, visible); paint(); },
      toggle(id) {
        // The preference event also refreshes other placed Blooms.
        const selection = selectBloomProvider(id);
        if (JSON.stringify(visible) !== JSON.stringify(selection)) {
          visible = selection;
          if (provider !== null && !visible.includes(provider)) provider = null;
          paint();
        }
      },
    },
  };
  const values = (id: UsageBloomProviderId) => {
    const i = BLOOM_PROVIDERS.findIndex(item => item.id === id);
    const [label, sample, sampleFive] = rows[i];
    const windows = live[id] ?? [];
    const tightest = windows.length ? Math.min(...windows.map(w => w.remainingPercent)) : null;
    const short = usageBloomFiveHour(windows);
    return { label, windows, value: native ? (tightest == null ? null : Math.round(tightest)) : sample,
      five: native ? (short == null ? null : Math.round(short)) : sampleFive };
  };
  const paint = () => {
    const readings: string[] = [];
    const pct = (v: number | null) => v == null ? '—' : Math.round(v) + '%';
    ctx.textAlign='left'; ctx.fillStyle = '#172719'; ctx.fillRect(0, 0, 1024, 576);
    ctx.fillStyle = '#e9e2c8'; ctx.font = 'bold 30px Georgia'; ctx.fillText(native ? 'USAGE BLOOM' : 'USAGE BLOOM / SAMPLE', 55, 62);
    if (provider === null) {
      ctx.textAlign='right'; ctx.fillText('TIGHTEST', 751, 62); ctx.fillText('5-HOUR', 965, 62); ctx.textAlign='left';
      const spacing = Math.min(113, Math.floor(410 / visible.length));
      for (let i = 0; i < visible.length; i++) {
        const { label, value, five } = values(visible[i]);
        readings.push([label, 'tightest: ' + (value == null ? 'no reading' : pct(value)), '5-hour: ' + (five == null ? 'no reading' : pct(five))].join(', '));
        const y = 129 + i*spacing;
        ctx.fillStyle = i % 2 ? '#213428' : '#2a3d2e'; ctx.fillRect(36, y-41, 952, 66);
        ctx.fillStyle = '#f6ecd2'; ctx.font = 'bold 48px Georgia'; ctx.fillText(label, 60, y+7);
        for (let segment=0;segment<10;segment++) {
          ctx.fillStyle = value == null ? '#324339' : value > segment*10 ? (value <= 30 ? '#e6b358' : '#b8d18e') : '#405243';
          ctx.fillRect(291+segment*29,y-28,23,34);
        }
        ctx.fillStyle = '#f6ecd2'; ctx.textAlign='right'; ctx.fillText(pct(value), 751, y+7); ctx.fillText(pct(five), 965, y+7); ctx.textAlign='left';
      }
    } else {
      const { label, value, five, windows } = values(provider);
      ctx.textAlign = 'right'; ctx.fillText('INDIVIDUAL', 965, 62); ctx.textAlign = 'left';
      ctx.font = 'bold 54px Georgia'; ctx.fillText(label, 55, 130);
      ctx.fillStyle = '#2a3d2e'; ctx.fillRect(45, 158, 934, 128);
      ctx.fillStyle = '#e9e2c8'; ctx.font = 'bold 27px Georgia';
      ctx.fillText('TIGHTEST LIMIT', 69, 195); ctx.fillText('5-HOUR LIMIT', 548, 195);
      ctx.fillStyle = '#f6ecd2'; ctx.font = 'bold 59px Georgia';
      ctx.fillText(pct(value), 69, 258); ctx.fillText(pct(five), 548, 258);
      readings.push(label, 'tightest: ' + (value == null ? 'no reading' : pct(value)), '5-hour: ' + (five == null ? 'no reading' : pct(five)));
      const shown = [...windows].sort((a,b) => a.remainingPercent-b.remainingPercent).slice(0,4);
      ctx.font = 'bold 27px Georgia';
      if (shown.length) {
        for (let i=0; i<shown.length; i++) {
          const w = shown[i], y = 338 + i * 54;
          const reset = w.resetAt == null ? '' : new Date(w.resetAt).toLocaleString([], { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });
          ctx.textAlign='left'; ctx.fillText(w.label, 57, y, 420);
          ctx.fillStyle='#aabda3'; if (reset) ctx.fillText('Resets '+reset,492,y,333);
          ctx.textAlign='right'; ctx.fillStyle='#f6ecd2'; ctx.fillText(pct(w.remainingPercent),966,y);
          readings.push(w.label+' '+pct(w.remainingPercent)+(reset ? ', resets '+reset : ''));
        }
        if (windows.length > shown.length) {
          ctx.textAlign='left'; ctx.fillStyle='#aabda3'; ctx.font='22px Georgia'; ctx.fillText('Showing the '+shown.length+' tightest limits',57,557);
        }
      } else {
        ctx.font = '32px Georgia'; ctx.fillText(value == null ? 'No current reading' : 'Sample usage', 57, 350);
      }
      ctx.textAlign='left';
    }
    description = (native ? '' : 'Sample data. ') + readings.join('. ');
    texture.needsUpdate = true;
    subscribers.forEach(listener => listener());
  };
  const stopProviderPreference = subscribeBloomProviders(() => {
    visible = readBloomProviders();
    if (provider !== null && !visible.includes(provider)) provider = null;
    paint();
  });
  paint();
  const unsubscribe = native ? subscribeUsageBloomQuotas(reading => {
    const next = usableUsageBloomProviders(reading);
    if (JSON.stringify(live) !== JSON.stringify(next)) { live = next; paint(); }
  }) : undefined;
  return {
    display,
    projectScreen(camera: THREE.Camera, outer: DOMRect): DOMRect | null {
      if (!outer.width || !outer.height) return null;
      screen.geometry.computeBoundingBox();
      const bounds = screen.geometry.boundingBox;
      if (!bounds) return null;
      screen.updateWorldMatrix(true, false);
      const point = new THREE.Vector3();
      const xs: number[] = [], ys: number[] = [];
      for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
        point.set(x,y,z).applyMatrix4(screen.matrixWorld).project(camera);
        xs.push(outer.left + (point.x + 1) * outer.width / 2);
        ys.push(outer.top + (1 - point.y) * outer.height / 2);
      }
      if (![...xs, ...ys].every(Number.isFinite)) return null;
      const x = Math.min(...xs), y = Math.min(...ys);
      return new DOMRect(x, y, Math.max(...xs) - x, Math.max(...ys) - y);
    },
    style(next: BloomStyle) {
      for(const [, , material,i] of skinMaterials) material.color.set(BLOOM_SWATCHES[next.skin][i]);
      charm.visible = next.decor !== 'none';
      marks.forEach((mesh, id) => { mesh.visible = next.decor === id; });
    },
    turn() { pivot.rotation.z -= Math.PI / 6; display.controls?.next(); },
    hit(ray: THREE.Raycaster) {
      const first = ray.intersectObjects([screen, pivot], true)[0];
      return !first ? null : first.object === screen ? 'screen' : 'dial';
    },
    dispose() {
      unsubscribe?.();
      stopProviderPreference();
      screen.material = old;
      originalParent.add(knob);
      knob.position.copy(originalPosition); knob.quaternion.copy(originalRotation); knob.scale.copy(originalScale);
      root.remove(pivot);
      for(const [mesh,previous,material] of skinMaterials){mesh.material=previous;material.dispose();}
      root.remove(charm);
      backing.geometry.dispose(); backing.material.dispose();
      marks.forEach(mesh => { mesh.geometry.dispose(); mesh.material.dispose(); });
      texture.dispose(); material.dispose();
    },
  };
}
