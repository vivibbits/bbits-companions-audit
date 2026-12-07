import * as THREE from 'three';
import { RadioBladeFinish } from './radioBladeFinish';
import { DEFAULT_RADIO_APPEARANCE, type RadioAppearance } from '../radioAppearance';

export interface SignalBloomLevels { bass: number; treble: number }
const zero: SignalBloomLevels = { bass: 0, treble: 0 };

/** The five mounts are already spaced 72 degrees apart. Use one local curve for all blades. */
export function symmetricBloomClip(clip: THREE.AnimationClip): THREE.AnimationClip {
  const first = clip.tracks.find(track => /(?:^|\/)iris_petal_1\.quaternion$/.test(track.name));
  if (!first) return clip;
  const tracks = clip.tracks.map(track => {
    if (!/(?:^|\/)iris_petal_[1-5]\.quaternion$/.test(track.name)) return track;
    const copy = first.clone();
    copy.name = track.name;
    return copy;
  });
  return new THREE.AnimationClip(clip.name + '_Symmetric', clip.duration, tracks);
}

export class SignalBloomBeat {
  private readonly mixer: THREE.AnimationMixer;
  private readonly opening: THREE.AnimationAction;
  private readonly coneRest: THREE.Vector3;
  private readonly antennaRest: THREE.Quaternion;
  private readonly accentRest: THREE.Vector3[];
  private readonly accents: THREE.Object3D[];
  private readonly tilt = new THREE.Quaternion();
  private readonly forward = new THREE.Vector3(0, 0, 1);
  private readonly age = [1, 1];
  private readonly energy = [0, 0];
  private readonly average = [0, 0];
  private progress = 0;
  private elapsed = 0;
  private fanPhase = 0;
  private fanSpeed = 0;
  private readonly spin = new THREE.Quaternion();
  private readonly lightRoot = new THREE.Group();
  private readonly flightRoot = new THREE.Group();
  private readonly body: THREE.Object3D | undefined;
  private readonly bodyParent: THREE.Object3D | null;
  private readonly finMasks: Array<{
    mesh: THREE.Mesh; original: THREE.Material | THREE.Material[];
    masks: THREE.Material[]; order: number;
  }> = [];
  private readonly bladeFinish: RadioBladeFinish;
  private lift = 0;
  private rotorDepth = 0;
  private readonly led = new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
  });
  private readonly spill = new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
  });
  private readonly hingeRests: Array<{ hinge: THREE.Object3D; rest: THREE.Quaternion; depth: number }>;
  private light = 0;
  private color = '';


  static create(root: THREE.Object3D, clip: THREE.AnimationClip | undefined, stencil = false): SignalBloomBeat | null {
    const cone = root.getObjectByName('speaker_cone');
    const antenna = root.getObjectByName('antenna_tip');
    const coral = root.getObjectByName('coral_echo');
    const mint = root.getObjectByName('mint_pollen');
    if (!clip || !cone || !antenna || !coral || !mint) return null;
    return new SignalBloomBeat(root, clip, cone, antenna, [coral, mint], stencil);
  }

  private constructor(private root: THREE.Object3D, private clip: THREE.AnimationClip, private cone: THREE.Object3D,
    private antenna: THREE.Object3D, accents: THREE.Object3D[], stencil: boolean) {
    this.accents = accents;
    this.accentRest = accents.map((a) => a.position.clone());
    this.coneRest = cone.position.clone();
    this.antennaRest = antenna.quaternion.clone();
    this.hingeRests = [1, 2, 3, 4, 5].flatMap(index => {
      const hinge = root.getObjectByName('hinge_mount_' + index);
      return hinge ? [{ hinge, rest: hinge.quaternion.clone(), depth: hinge.position.z }] : [];
    });
    // A visual-only parent keeps travel separate from the item's saved position and existing clips.
    this.flightRoot.name = 'SignalBloom_FlightPivot';
    this.body = root.getObjectByName('body_root');
    this.bodyParent = this.body?.parent ?? null;
    if (this.body && this.bodyParent) {
      this.bodyParent.add(this.flightRoot);
      this.flightRoot.add(this.body);
    }
    this.lightRoot.name = 'SignalBloom_DeviceGlow';
    this.lightRoot.position.copy(this.coneRest);
    // Authored collar geometry begins at +.370 in model space; LEDs sit on the bezel underneath it.
    this.lightRoot.position.z += 0.034;
    if (stencil) {
      // Opaque fins mark only their visible silhouette. The transparent LEDs never paint into it.
      for (let index = 1; index <= 5; index++) {
        root.getObjectByName('iris_petal_' + index)?.traverse(object => {
          if (!(object instanceof THREE.Mesh)) return;
          const original = object.material;
          const masks = (Array.isArray(original) ? original : [original]).map(material => {
            const mask = material.clone();
            mask.stencilWrite = true;
            mask.stencilWriteMask = 1;
            mask.stencilFuncMask = 1;
            mask.stencilRef = 1;
            mask.stencilFunc = THREE.AlwaysStencilFunc;
            mask.stencilZPass = THREE.ReplaceStencilOp;
            return mask;
          });
          this.finMasks.push({ mesh: object, original, masks, order: object.renderOrder });
          object.material = Array.isArray(original) ? masks : masks[0];
          object.renderOrder = 3;
        });
      }
      for (const material of [this.led, this.spill]) {
        material.stencilWrite = true;
        material.stencilWriteMask = 0;
        material.stencilFuncMask = 1;
        material.stencilRef = 1;
        material.stencilFunc = THREE.NotEqualStencilFunc;
      }
    }
    this.bladeFinish = new RadioBladeFinish(root);
    // Fitted to the speaker bezel, not a point light cast onto other props.
    for (let i = 0; i < 10; i++) {
      const theta = i * Math.PI / 5;
      const length = Math.PI / 5 - 0.13;
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.335, 0.409, 10, 1, theta, length), this.spill);
      halo.position.z = -0.001;
      const diode = new THREE.Mesh(new THREE.RingGeometry(0.362, 0.381, 10, 1, theta, length), this.led);
      diode.renderOrder = 1;
      this.lightRoot.add(halo, diode);
    }
    (cone.parent ?? root).add(this.lightRoot);
    this.mixer = new THREE.AnimationMixer(root);
    this.opening = this.mixer.clipAction(symmetricBloomClip(clip)).setLoop(THREE.LoopOnce, 1).play();
    this.opening.clampWhenFinished = true;
    this.opening.paused = true;
    this.tick(0, false, zero, false);
  }

  tick(dtSeconds: number, playing: boolean, meter: SignalBloomLevels = zero, reduced = false,
    look: RadioAppearance = DEFAULT_RADIO_APPEARANCE, effects = true) {
    this.bladeFinish.update(look);
    const dt = Math.min(0.1, Math.max(0, dtSeconds));
    const still = reduced || !effects || look.motion === 'off';
    this.progress = still ? (playing ? 1 : 0)
      : playing ? Math.min(1, this.progress + dt * 1.8) : Math.max(0, this.progress - dt * 2.4);
    const levels = playing && !reduced ? [meter.bass, meter.treble] : [0, 0];
    for (let i = 0; i < 2; i++) {
      const target = Number.isFinite(levels[i]) ? Math.max(0, Math.min(255, levels[i])) / 255 : 0;
      const previous = this.energy[i];
      this.energy[i] += (target - previous) * (1 - Math.exp(-25 * dt));
      this.average[i] += (this.energy[i] - this.average[i]) * (1 - Math.exp(-2.4 * dt));
      if (!playing || reduced) this.age[i] = 1;
      else if (this.progress > 0.35 && this.age[i] >= 0.45 && this.energy[i] > 0.15 &&
        this.energy[i] > this.average[i] * 1.22 + 0.025 && this.energy[i] > previous + 0.005) this.age[i] = 0;
      this.age[i] = Math.min(1, this.age[i] + dt);
    }
    this.elapsed += dt;
    const idleBreathe = Math.sin(this.elapsed * 2.1);
    const travel = look.motion === 'shutter' ? .84 + .075 * idleBreathe + .085 * this.energy[0] : .92;
    this.opening.time = this.clip.duration * this.progress * (still ? 1 : travel);
    this.mixer.update(0);
    const targetSpeed = !still && playing && look.motion === 'fan' ? .80 + .16 * this.energy[0] : 0;
    this.fanSpeed = THREE.MathUtils.damp(this.fanSpeed, targetSpeed, 4, dt);
    if (targetSpeed > 0) this.fanPhase = THREE.MathUtils.euclideanModulo(this.fanPhase - this.fanSpeed * dt + Math.PI, Math.PI * 2) - Math.PI;
    else this.fanPhase = still ? 0 : THREE.MathUtils.damp(this.fanPhase, 0, 4.5, dt);
    const liftTarget = !still && playing && look.motion === 'fan' ? .18 + .023 * Math.sin(this.elapsed * 3.3) : 0;
    this.lift = still ? 0 : THREE.MathUtils.damp(this.lift, liftTarget, liftTarget > 0 ? 3.4 : 4.3, dt);
    this.flightRoot.position.y = this.lift;
    this.flightRoot.rotation.z = !still && liftTarget > 0 ? Math.sin(this.elapsed * 2.0) * this.lift * .12 : 0;
    this.spin.setFromAxisAngle(this.forward, this.fanPhase);
    // When the assembly becomes a rotor, move the blade pivots just in front of the fixed pin caps.
    // The authored caps stay with the radio housing while the rotating blades pass across them.
    const depthTarget = playing && look.motion === 'fan' ? 0.084 * this.progress : 0;
    this.rotorDepth = reduced ? depthTarget : THREE.MathUtils.damp(this.rotorDepth, depthTarget, 14, dt);
    for (const { hinge, rest, depth } of this.hingeRests) {
      hinge.quaternion.copy(this.spin).multiply(rest);
      hinge.position.z = depth + this.rotorDepth;
    }

    if (this.color !== look.color) {
      this.color = look.color;
      this.led.color.set(look.color);
      this.spill.color.copy(this.led.color);
    }
    const glow = playing && effects ? look.glow : 0;
    const level = glow * (reduced ? 0.82 : .82 + .07 * idleBreathe + .09 * this.energy[0]);
    this.light = glow === 0 && (!effects || look.glow === 0) ? 0 : THREE.MathUtils.damp(this.light, level, 6, dt);
    this.lightRoot.visible = this.light > 0.005;
    this.led.opacity = Math.min(.97, this.light * 1.56);
    this.spill.opacity = this.light * .30;
    this.cone.position.copy(this.coneRest);
    if (!reduced) this.cone.position.z += .028 * this.energy[0];
    this.antenna.quaternion.copy(this.antennaRest)
      .multiply(this.tilt.setFromAxisAngle(this.forward, reduced ? 0 : .14 * (this.energy[0] - this.average[0])));
    for (let i = 0; i < 2; i++) {
      const accent = this.accents[i];
      const t = Math.min(1, this.age[i] / .32);
      const size = t < 1 ? Math.sin(Math.PI * t) : 0;
      accent.visible = playing && !reduced && size > 0;
      if (!accent.visible) continue;
      accent.scale.setScalar(size);
      accent.position.copy(this.accentRest[i]);
      accent.position.x += Math.sign(this.accentRest[i].x || (i ? 1 : -1)) * .10 * t;
      accent.position.y += .13 * t;
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.lightRoot.removeFromParent();
    this.bladeFinish.dispose();
    for (const fin of this.finMasks) {
      fin.mesh.material = fin.original;
      fin.mesh.renderOrder = fin.order;
      for (const mask of fin.masks) mask.dispose();
    }
    if (this.body && this.bodyParent) this.bodyParent.add(this.body);
    this.flightRoot.removeFromParent();
    for (const part of this.lightRoot.children) if (part instanceof THREE.Mesh) part.geometry.dispose();
    this.led.dispose();
    this.spill.dispose();
    for (const { hinge, rest, depth } of this.hingeRests) {
      hinge.quaternion.copy(rest);
      hinge.position.z = depth;
    }
  }
}
