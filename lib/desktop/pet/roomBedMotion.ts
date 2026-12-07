import * as THREE from 'three';
import { CLIP_DURATIONS_SEC, type PetClipName } from './petBrain';

const KEY = 'RoomBedPose';
export const ROOM_BED_ID = 'unity-room-bed';
const phases = ['lie_down', 'sleep', 'wake_up'] as const;
type Phase = (typeof phases)[number];

export function isRoomBedInstance(id?: string | null): boolean {
  return id === ROOM_BED_ID || !!id?.startsWith(ROOM_BED_ID + ':');
}

export function roomBedMotionName(clip: PetClipName): string {
  return 'room_bed_' + clip;
}

function mix(a: number, b: number, t: number) { return a + (b - a) * t; }
function soft(t: number) {
  t = THREE.MathUtils.clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}

function easeAcross(t: number, start: number, end: number) { return soft((t - start) / (end - start)); }

function layerGesture(clip: THREE.AnimationClip, phase: Phase, kind: string): THREE.AnimationClip {
  // These are independent small anatomical adjustments to the character's own rig,
  // not a recolour or reuse of the seated loop. Positive time is measured per clip.
  const gugu = kind.endsWith('gugugaga');
  const q = new THREE.Quaternion();
  const delta = new THREE.Quaternion();
  const e = new THREE.Euler();
  const d = THREE.MathUtils.degToRad;
  for (const track of clip.tracks) {
    if (!(track instanceof THREE.QuaternionKeyframeTrack)) continue;
    const name = track.name.split('.')[0];
    const head = /^head$/i.test(name);
    const chest = /^(UpperChest|Body)$/i.test(name);
    const forearm = /^(Left_LowerArm|Right_LowerArm|Wing01L|Wing01R)$/i.test(name);
    const ear = /^(Whale_EarL|Whale_EarR)$/i.test(name);
    if (!head && !chest && !forearm && !ear) continue;
    for (let i = 0; i < track.times.length; i++) {
      const u = track.times[i] / clip.duration;
      const nest = phase === 'sleep' ? 1 : phase === 'lie_down' ? easeAcross(u, .24, .8) : 1 - easeAcross(u, .14, .82);
      const breath = phase === 'sleep' ? (1 - Math.cos(u * 2 * Math.PI)) / 2 : 0;
      // Un-tuck the chin toward the light, curl the forearms/wings toward the chest.
      const x = head ? (-5 * nest - 1 * breath) : (chest ? (.65 * breath) : 0);
      const z = head ? (gugu ? -5 : -7) * nest : forearm ? (/right|r$/i.test(name) ? -1 : 1) * 7 * nest : ear ? .8 * breath : 0;
      q.fromArray(track.values, 4 * i);
      delta.setFromEuler(e.set(d(x), 0, d(z)));
      q.multiply(delta).normalize().toArray(track.values, 4 * i);
    }
  }
  return clip;
}

/**
 * Gugugaga uses the Ash Bed like furniture, not like a site for the floor nap.
 * Keep the original rig/bind weights, and guide the wings into the chest before
 * the head reaches the cushion. Y is mattress-relative; x aims toward its pillow.
 */
function gugugagaAshMotions(stage: THREE.Group, fitted: THREE.Group) {
  stage.updateMatrixWorld(true);
  const axis = new THREE.Vector3();
  const pose = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'XYZ');
  const d = THREE.MathUtils.degToRad;
  const vector = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const matchingRig = new Map<string, THREE.Object3D>();
  fitted.traverse(o => matchingRig.set(o.name.replace(/\W/g, ''), o));
  const byName = (name: string) => matchingRig.get(name.replace(/\W/g, ''));
  const locals: {
    bone: THREE.Object3D; restQ: THREE.Quaternion; restPos: THREE.Vector3;
    delta: THREE.Quaternion; move: THREE.Vector3;
  }[] = [];
  const joint = (name: string, rotation: THREE.Quaternion, shift = vector(0, 0, 0)) => {
    const bone = byName(name);
    if (!bone?.parent) return;
    const parentWorldQ = bone.parent.getWorldQuaternion(new THREE.Quaternion()).normalize();
    const parentWorldQInv = parentWorldQ.clone().invert();
    const worldToParent = bone.parent.matrixWorld.clone().invert();
    const restPos = bone.position.clone();
    const goalPos = bone.getWorldPosition(axis).clone().add(shift).applyMatrix4(worldToParent);
    locals.push({
      bone, restQ: bone.quaternion.clone(), restPos,
      delta: parentWorldQInv.multiply(rotation).multiply(parentWorldQ),
      move: goalPos.sub(restPos),
    });
  };
  const rotate = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(euler.set(d(x), d(y), d(z)));
  joint('Neck', rotate(-4, 0, -9));
  joint('head', rotate(12, 5, -25));
  joint('Body.lower', rotate(0, 0, -11), vector(-.05, 0, .015));
  for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
    const name = 'Wing.01.' + side;
    const shoulder = byName(name);
    const elbow = byName('Wing.02.' + side);
    if (shoulder && elbow) {
      const spread = elbow.getWorldPosition(vector(0, 0, 0)).sub(shoulder.getWorldPosition(axis)).normalize();
      const tucked = vector(sign * .02, -.21, .12).normalize();
      joint(name, new THREE.Quaternion().setFromUnitVectors(spread, tucked));
    }
    // The top foot curls in with the costume instead of sticking up in silhouette.
    const foot = side === 'L' ? vector(-.094, .069, -.006) : vector(0, .024, .043);
    joint('Foot.01.' + side, rotate(10, sign * 7, sign * 6), foot);
  }
  const hood = fitted.getObjectByName('hood') as THREE.SkinnedMesh | undefined;
  const torso: number[] = [], feet: number[] = [];
  const temp = vector(0, 0, 0);
  if (hood?.isSkinnedMesh) {
    const ji = hood.geometry.getAttribute('skinIndex');
    const wi = hood.geometry.getAttribute('skinWeight');
    for (let i = 0; i < ji.count; i++) {
      let mid = 0, toes = 0;
      for (let k = 0; k < 4; k++) {
        const name = hood.skeleton.bones[ji.getComponent(i, k)]?.name;
        const w = wi.getComponent(i, k);
        if (name === 'Body' || name === 'Bodylower') mid += w;
        if (name?.startsWith('Foot')) toes += w;
      }
      hood.localToWorld(hood.getVertexPosition(i, temp));
      if (mid > .95 && temp.y > .08 && temp.y < .37 && Math.abs(temp.x) < .18) torso.push(i);
      if (toes > .95) feet.push(i);
    }
  }
  if (!hood || !torso.length || !feet.length || locals.length < 7) return null;

  const lowestY = (indexes: number[]) => {
    let y = Infinity;
    for (const i of indexes) y = Math.min(y, hood.localToWorld(hood.getVertexPosition(i, temp)).y);
    return y;
  };
  const restFeet = lowestY(feet);
  const belly = byName('Body.lower');
  const tail = byName('Tail');
  const bellyRestScale = belly?.scale.clone();
  const tailRestPosition = tail?.position.clone();
  const bellyWorld = vector(0, 0, 0);
  const tailContact = vector(0, 0, 0);
  const clips = phases.map(phase => {
    const duration = phase === 'sleep' ? 4.4 : CLIP_DURATIONS_SEC[phase];
    const times: number[] = [], rot: number[] = [], pos: number[] = [];
    const bones = locals.map(({ bone }) => ({ name: bone.name, rot: [] as number[], pos: [] as number[] }));
    const q = new THREE.Quaternion();
    const bellyScaleKeys: number[] = [], tailPositionKeys: number[] = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const t = phase === 'wake_up' ? 1 - u : u;
      const lay = phase === 'sleep' ? 1 : easeAcross(t, .08, .94);
      const tuck = phase === 'sleep' ? 1 : easeAcross(t, .05, .67);
      const pillow = phase === 'sleep' ? 1 : easeAcross(t, .34, .95);
      const breath = phase === 'sleep' ? soft(u / .43) * soft((1 - u) / .57) : 0;
      stage.position.set(0, 0, 0);
      stage.quaternion.copy(pose.setFromEuler(euler.set(d(-36 * lay), d(7 * lay), d(78 * lay))));
      for (let j = 0; j < locals.length; j++) {
        const l = locals[j];
        const blend = l.bone.name.startsWith('Wing') ? tuck : /head|neck/i.test(l.bone.name) ? pillow : lay;
        l.bone.quaternion.copy(q.identity().slerp(l.delta, blend).multiply(l.restQ));
        l.bone.position.copy(l.restPos).addScaledVector(l.move, blend);
      }
      if (belly && bellyRestScale) belly.scale.copy(bellyRestScale);
      if (tail && tailRestPosition) tail.position.copy(tailRestPosition);
      stage.updateMatrixWorld(true);
      if (phase === 'sleep' && belly?.parent && bellyRestScale) {
        // Solve in mattress space, not the tiny imported bone units. Move only
        // the lower-body skin outward; head, wing tips, feet and stage stay put.
        tail?.getWorldPosition(tailContact);
        belly.getWorldPosition(bellyWorld);
        bellyWorld.y += .036 * breath;
        belly.position.copy(belly.parent.worldToLocal(bellyWorld));
        belly.scale.copy(bellyRestScale).multiplyScalar(1 + .045 * breath);
        belly.updateWorldMatrix(false, true);
        if (tail?.parent === belly) tail.position.copy(belly.worldToLocal(tailContact));
        bellyScaleKeys.push(...belly.scale.toArray());
        if (tail) tailPositionKeys.push(...tail.position.toArray());
      }
      for (let j = 0; j < locals.length; j++) {
        bones[j].rot.push(...locals[j].bone.quaternion.toArray());
        bones[j].pos.push(...locals[j].bone.position.toArray());
      }
      stage.updateMatrixWorld(true);
      const hips = .006 - lowestY(torso);
      const planted = restFeet - Math.min(lowestY(feet), lowestY(torso));
      const lift = mix(planted, hips, easeAcross(lay, .67, .91));
      times.push(u * duration);
      rot.push(...stage.quaternion.toArray());
      pos.push(.225 * lay, phase === 'sleep' && i > 0 ? pos[1] : lift, .038 * lay);
    }
    const tracks: THREE.KeyframeTrack[] = [
      new THREE.QuaternionKeyframeTrack(KEY + '.quaternion', times, rot),
      new THREE.VectorKeyframeTrack(KEY + '.position', times, pos),
    ];
    for (const b of bones) {
      tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, b.rot));
      tracks.push(new THREE.VectorKeyframeTrack(b.name + '.position', times, b.pos));
    }
    if (belly && bellyScaleKeys.length) tracks.push(new THREE.VectorKeyframeTrack(belly.name + '.scale', times, bellyScaleKeys));
    if (tail && tailPositionKeys.length) tracks.push(new THREE.VectorKeyframeTrack(tail.name + '.position', times, tailPositionKeys));
    return new THREE.AnimationClip(roomBedMotionName(phase), duration, tracks);
  });
  for (const l of locals) {
    l.bone.quaternion.copy(l.restQ);
    l.bone.position.copy(l.restPos);
  }
  if (belly && bellyRestScale) belly.scale.copy(bellyRestScale);
  if (tail && tailRestPosition) tail.position.copy(tailRestPosition);
  stage.quaternion.identity();
  stage.position.set(0, 0, 0);
  stage.updateMatrixWorld(true);
  return { stage, clips };
}


/** The same localized breath for ordinary beds, including Web where the Ash
 *  Bed is not bundled. Keep the authored pose and all attachment tracks. */
export function withGugugagaSleepBreathing(clip: THREE.AnimationClip, root: THREE.Object3D) {
  const belly = root.getObjectByName('Bodylower');
  if (!belly || clip.name !== 'sleep' || clip.duration <= 0 || clip.tracks.some(track => track.name === belly.name + '.scale')) return clip;
  const output = clip.clone();
  const times: number[] = [], scales: number[] = [];
  const cycles = Math.max(1, Math.round(clip.duration / 4.4));
  for (let i = 0; i <= cycles * 24; i++) {
    const u = (i % 24) / 24;
    const breath = soft(u / .43) * soft((1 - u) / .57);
    const expansion = 1 + .105 * breath;
    times.push(clip.duration * i / (cycles * 24));
    scales.push(belly.scale.x * expansion, belly.scale.y * (1 + .025 * breath), belly.scale.z * expansion);
  }
  output.tracks.push(new THREE.VectorKeyframeTrack(belly.name + '.scale', times, scales));
  return output;
}

/** Builds three dedicated bed clips on the actual companion rig, with a one-time
 *  posed-vertex mattress fit. No per-frame geometry scan or mesh reweighting. */
export function createRoomBedMotions(fitted: THREE.Group, source: readonly THREE.AnimationClip[], kind: string) {
  const stage = new THREE.Group();
  stage.name = KEY;
  stage.add(fitted);
  if (kind.endsWith('gugugaga')) {
    const ash = gugugagaAshMotions(stage, fitted);
    if (ash) return ash;
  }
  const position = new THREE.Vector3();
  const box = new THREE.Box3();
  const pose = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'ZYX');
  const d = THREE.MathUtils.degToRad;
  const gugu = kind.endsWith('gugugaga');
  const saves = new Map<THREE.Object3D, [THREE.Vector3, THREE.Quaternion, THREE.Vector3]>();
  fitted.traverse(o => saves.set(o, [o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
  const applyRest = () => {
    saves.forEach(([p, q, s], o) => {
      o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s);
    });
  };
  const clips: THREE.AnimationClip[] = [];
  for (const phase of phases) {
    const template = source.find(c => c.name === phase);
    if (!template || template.duration <= 0) continue;
    applyRest();
    const clip = template.clone();
    clip.name = roomBedMotionName(phase);
    const duration = phase === 'sleep' ? template.duration : CLIP_DURATIONS_SEC[phase];
    const k = duration / template.duration;
    for (const track of clip.tracks) track.scale(k);
    clip.duration = duration;
    layerGesture(clip, phase, kind);

    const probe = new THREE.AnimationMixer(fitted);
    const sample = probe.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    sample.clampWhenFinished = true;
    sample.play();
    const times: number[] = [], rotations: number[] = [], positions: number[] = [];
    const keys = 18;
    for (let i = 0; i <= keys; i++) {
      const u = i / keys;
      const t = u * duration;
      probe.setTime(Math.min(t, duration - .00001));
      stage.position.set(0, 0, 0);
      // Elbow/wing brace, followed by a soft side roll. Hold a stable head-to-
      // pillow direction; the existing seated sleep still plays off this bed.
      const roll = phase === 'sleep' ? 1 :
        phase === 'lie_down' ? easeAcross(u, .18, .83) : 1 - easeAcross(u, .12, .81);
      const brace = phase === 'lie_down' ? Math.sin(Math.PI * easeAcross(u, .06, .69)) : 0;
      const breath = phase === 'sleep' ? (1 - Math.cos(2 * Math.PI * u)) / 2 : 0;
      pose.setFromEuler(euler.set(d((gugu ? 8 : 13) * roll + 4 * brace), d(-11 * roll),
        d((gugu ? 91 : 86) * roll + 4 * brace + breath * .6)));
      stage.quaternion.copy(pose);
      stage.updateMatrixWorld(true);
      box.setFromObject(stage, true);
      const center = box.getCenter(position);
      const contact = box.isEmpty() ? 0 : -box.min.y - (gugu ? .045 : .009);
      const zRest = gugu ? -.045 : -.03;
      times.push(t);
      rotations.push(...pose.toArray());
      positions.push(mix(0, -center.x + (gugu ? -.17 : -.09), roll),
        contact * soft(roll), zRest * roll);
    }
    probe.stopAllAction();
    probe.uncacheRoot(fitted);
    applyRest();
    stage.position.set(0,0,0);
    stage.quaternion.identity();
    clip.tracks.push(new THREE.QuaternionKeyframeTrack(KEY + '.quaternion', times, rotations));
    clip.tracks.push(new THREE.VectorKeyframeTrack(KEY + '.position', times, positions));
    clips.push(clip);
  }
  stage.updateMatrixWorld(true);
  return { stage, clips };
}
