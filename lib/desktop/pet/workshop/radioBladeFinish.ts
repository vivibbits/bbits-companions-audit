import * as THREE from 'three';
import { type RadioAppearance, type RadioBladePattern } from '../radioAppearance';

const W = 384, H = 192;
const isBladeMesh = (object: THREE.Object3D): object is THREE.Mesh<THREE.BufferGeometry> =>
  object instanceof THREE.Mesh && !!object.geometry.getAttribute('position');

type Entry = {
  mesh: THREE.Mesh<THREE.BufferGeometry>;
  originalGeometry: THREE.BufferGeometry;
  originalMaterial: THREE.Material | THREE.Material[];
  geometry?: THREE.BufferGeometry;
  finish?: THREE.MeshStandardMaterial[];
};

/** Projection is in the authored petal's XY plane, not in world or screen space. */
export function projectRadioBladeUv(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = source.clone();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const p = geometry.getAttribute('position');
  const rows = new Float32Array(p.count * 2);
  const dw = Math.max(1e-6, box.max.x - box.min.x), dh = Math.max(1e-6, box.max.y - box.min.y);
  for (let i = 0; i < p.count; i++) {
    rows[2*i] = (p.getX(i) - box.min.x) / dw;
    rows[2*i+1] = (p.getY(i) - box.min.y) / dh;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(rows, 2));
  return geometry;
}

function decal(ctx: CanvasRenderingContext2D, pattern: RadioBladePattern) {
  ctx.fillStyle = '#fff7df'; ctx.strokeStyle = '#fff7df'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  if (pattern === 'stripes') {
    for (let x = -H; x < W + H; x += 42) {
      ctx.globalAlpha = .35;
      ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x+H, 0); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  } else if (pattern === 'stars') {
    for (const [x,y,sz] of [[110,96,14],[172,117,8],[232,72,23],[279,116,12],[318,85,7]]) {
      ctx.beginPath();
      for(let n=0; n<8; n++) {
        const a = n * Math.PI/4 - Math.PI/2, r = n%2 ? sz*.28 : sz;
        ctx.lineTo(x+Math.cos(a)*r, y+Math.sin(a)*r);
      }
      ctx.closePath(); ctx.fill();
    }
  } else if (pattern === 'petals') {
    for (const [x,y,r] of [[148,96,14],[232,100,20],[296,81,12]]) {
      ctx.fillStyle = '#ffd4dc';
      for (let k=0; k<5; k++) {
        const a=k * Math.PI * 2 / 5;
        ctx.beginPath(); ctx.ellipse(x+Math.cos(a)*r*.68, y+Math.sin(a)*r*.68,r*.7,r*.37,a,0,2*Math.PI); ctx.fill();
      }
      ctx.fillStyle = '#fff7df'; ctx.beginPath(); ctx.arc(x,y,r*.2,0,2*Math.PI); ctx.fill();
    }
  }
}

/** One decal texture per radio instance, used only by material clones attached to the rotating meshes. */
export class RadioBladeFinish {
  private entries: Entry[] = [];
  private canvas?: HTMLCanvasElement;
  private texture?: THREE.CanvasTexture;
  private photo?: HTMLImageElement;
  private seen: Pick<RadioAppearance, 'bladePaint' | 'bladePattern' | 'bladeSticker'> = {};
  private applied = false;

  constructor(root: THREE.Object3D) {
    const seenMesh = new Set<THREE.Mesh>();
    for (let i = 1; i <= 5; i++) root.getObjectByName('iris_petal_' + i)?.traverse(o => {
      if (isBladeMesh(o) && !seenMesh.has(o)) {
        seenMesh.add(o);
        this.entries.push({ mesh:o, originalGeometry:o.geometry, originalMaterial:o.material });
      }
    });
  }
  update(look: RadioAppearance) {
    const { bladePaint, bladePattern, bladeSticker } = look;
    if (this.seen.bladePaint === bladePaint && this.seen.bladePattern === bladePattern && this.seen.bladeSticker === bladeSticker) return;
    const replacingPhoto = bladeSticker !== this.seen.bladeSticker;
    this.seen = { bladePaint, bladePattern, bladeSticker };
    if (!bladePaint && !bladePattern && !bladeSticker) { this.reset(); return; }
    if (!this.entries.length) return;
    if (typeof document !== 'undefined' && (bladePattern || bladeSticker) && !this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.width=W;
      this.canvas.height=H;
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
    }
    const hasArt = !!this.texture && !!(bladePattern || bladeSticker);
    for (const entry of this.entries) {
      if (!entry.finish) {
        entry.finish = (Array.isArray(entry.originalMaterial) ? entry.originalMaterial : [entry.originalMaterial]).map(original => {
          const m = original instanceof THREE.MeshStandardMaterial ? original.clone() : new THREE.MeshStandardMaterial();
          m.map = m.normalMap = m.roughnessMap = m.metalnessMap = m.emissiveMap = m.aoMap = m.alphaMap = null;
          m.roughness = .52;
          m.metalness = .14;
          m.emissive.set(0);
          return m;
        });
        entry.mesh.material = Array.isArray(entry.originalMaterial) ? entry.finish : entry.finish[0];
      }
      if (hasArt) entry.geometry ??= projectRadioBladeUv(entry.originalGeometry);
      entry.mesh.geometry = hasArt ? entry.geometry! : entry.originalGeometry;
      for (const m of entry.finish) {
        const nextMap = hasArt ? this.texture! : null;
        if (m.map !== nextMap) { m.map = nextMap; m.needsUpdate = true; }
        m.color.set(hasArt ? '#ffffff' : bladePaint ?? '#548f8e');
      }
    }
    this.applied = true;
    if (replacingPhoto) {
      if (this.photo) this.photo.onload = this.photo.onerror = null;
      this.photo = undefined;
      if (bladeSticker && typeof Image !== 'undefined') {
        const img = new Image();
        this.photo = img;
        img.onload = () => { if (this.photo === img) this.paint(); };
        img.onerror = () => { if (this.photo === img) { this.photo = undefined; this.paint(); } };
        img.src = bladeSticker;
      }
    }
    this.paint();
  }

  private paint() {
    const ctx = this.canvas?.getContext('2d');
    if (!ctx || !this.texture || !this.applied) return;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = this.seen.bladePaint ?? '#548f8e';
    ctx.fillRect(0, 0, W, H);
    if (this.seen.bladePattern) decal(ctx, this.seen.bladePattern);
    if (this.photo?.complete && this.photo.naturalWidth) {
      const factor = Math.min(112/this.photo.naturalWidth, 80/this.photo.naturalHeight);
      const w = this.photo.naturalWidth * factor, h = this.photo.naturalHeight * factor;
      // Small centered sticker on the blade's visible middle, presented the same on all five blades.
      ctx.drawImage(this.photo, W*.58-w/2, H*.50-h/2, w,h);
    }
    this.texture.needsUpdate = true;
  }

  private reset() {
    this.applied = false;
    if (this.photo) this.photo.onload = this.photo.onerror = null;
    this.photo = undefined;
    for (const e of this.entries) {
      e.mesh.geometry = e.originalGeometry;
      e.mesh.material = e.originalMaterial;
      e.finish?.forEach(m => m.dispose());
      e.finish = undefined;
      e.geometry?.dispose();
      e.geometry = undefined;
    }
    this.texture?.dispose();
    this.texture = undefined;
    this.canvas = undefined;
  }
  dispose() { this.reset(); this.entries = []; }
}
