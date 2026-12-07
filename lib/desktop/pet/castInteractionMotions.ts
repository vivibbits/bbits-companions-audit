import { AnimationClip, Euler, MathUtils, Object3D, Quaternion, QuaternionKeyframeTrack } from 'three';
import { CLIP_DURATIONS_SEC, type PetClipName } from './petBrain';

import { furtherCastActing, type CastPose as Pose } from './castEnsembleMotions';
import { createCastStage, createCastLocomotion } from './castBodyMotions';

const tau = Math.PI * 2;
const sin = Math.sin;
const bump = (x: number, center: number, width: number) =>
  Math.abs(x - center) >= width ? 0 : .5 + .5 * Math.cos(Math.PI * (x - center) / width);

// Angles are in neutral character space: +X nods forward, +Y looks to the
// character's left, +Z raises their left wing / moves their left arm out.
const scripts = {
  ...furtherCastActing,
  held(t: number, bird: boolean): Pose {
    const s = sin(tau * t), k = sin(tau*t+.65), a = bird ? 23 : 15;
    return { head: [-5+2*s, 4*s, 4*k], armL: [-10,0,a+6*s], armR: [-9,0,-a+4*s],
      tipL: [bird?0:-14,0,3*k], tipR: [bird?0:-10,0,-3*k], tail: [-4,7*k,0],
      footL: [11+9*s,0,4], footR: [12-9*s,0,-3] };
  },
  eat(t: number,bird: boolean): Pose {
    const reach=bump(t,.36,.35), chew=bump(t,.58,.14)+.72*bump(t,.83,.14), amp=bird?9:14;
    return {head:[amp*reach+6*chew,-3*reach,2*chew],armL:[-12*reach,0,-4*reach],armR:[-15*reach,0,5*reach],
      tipL:[-16*reach,0,0],tipR:[-16*reach,0,0],tail:[0,5*chew,0]};
  },
  swat(t: number,bird: boolean): Pose {
    const back=bump(t,.22,.22), hit=bump(t,.55,.24),follow=bump(t,.72,.23);
    return {head:[-3*back+7*hit,10*back-8*hit,3*follow],armL:[9*back-(bird?29:44)*hit,-8*hit,12*back+5*hit],
      tipL:[-10*follow,0,7*hit],armR:[4*hit,0,-5*back],tail:[0,-9*hit,0]};
  },
  boop(t: number,bird: boolean): Pose {
    const sniff=bump(t,.28,.28), recoil=bump(t,.63,.27);
    return {head:[9*sniff-11*recoil,3*sniff,-4*recoil],armL:[-3*sniff,0,(bird?15:8)*recoil],
      armR:[-3*sniff,0,-(bird?15:8)*recoil],tail:[4*recoil,0,0]};
  },
  happy_hop(t: number,bird: boolean): Pose {
    const preload=bump(t,.16,.16),lift=bump(t,.50,.31),settle=bump(t,.83,.17),amp=bird?40:30;
    return {head:[7*preload-7*lift+4*settle,0,-3*lift],armL:[-8*lift,0,amp*lift],armR:[-8*lift,0,-amp*lift],
      footL:[14*lift,0,2*lift],footR:[9*lift,0,-3*lift],tail:[-7*lift,6*settle,0]};
  },
  land(t: number,bird: boolean): Pose {
    const dip=bump(t,.31,.31), recover=bump(t,.72,.25);
    return {head:[12*dip-4*recover,0,0],armL:[-7*dip,0,(bird?16:10)*dip],armR:[-7*dip,0,-(bird?16:10)*dip],
      tail:[5*recover,0,0]};
  },
  pounce(t: number,bird: boolean): Pose {
    const prep=bump(t,.17,.17), stretch=bump(t,.60,.32);
    return {head:[8*prep-5*stretch,0,0],armL:[-(bird?21:38)*stretch,0,8*stretch],
      armR:[-(bird?19:31)*stretch,0,-6*stretch],footL:[13*stretch,0,0],footR:[8*stretch,0,0],tail:[-7*stretch,0,0]};
  },
  pet_head(t: number,bird: boolean): Pose {
    const lean=bump(t,.47,.47), relish=bump(t,.71,.25);
    return {head:[-7*lean,5*relish,(bird?12:8)*lean],armL:[0,0,-4*lean],armR:[0,0,4*lean],tail:[0,8*sin(tau*t)*lean,0]};
  },
  pet_chin(t: number): Pose {
    const lean=bump(t,.50,.50);
    return {head:[-16*lean,4*sin(tau*t)*lean,-3*lean],armL:[-4*lean,0,0],armR:[-4*lean,0,0],tail:[3*lean,0,0]};
  },
  pet_back(t: number): Pose {
    const a=bump(t,.47,.47),b=bump(t,.68,.30);
    return {head:[4*a,10*a,3*b],armL:[0,0,4*a],armR:[0,0,-4*a],tail:[-7*a,10*b,0]};
  },
} satisfies Partial<Record<PetClipName, (t: number, bird: boolean) => Pose>>;

const rigs = {
  gugugaga: {chest:'Body',head:'head',armL:'Wing01L',armR:'Wing01R',tipL:'Wing02L',tipR:'Wing02R',tail:'Tail',footL:'Foot01L',footR:'Foot01R'},
  jingjing: {chest:'UpperChest',head:'Head',armL:'Left_UpperArm',armR:'Right_UpperArm',tipL:'Left_LowerArm',tipR:'Right_LowerArm',
    tail:'Whale_Tail_Base',footL:'Left_UpperLeg',footR:'Right_UpperLeg'},
} as const;

export function createCastInteractionMotions(root: Object3D, kind: string, existing: ReadonlySet<string>, source:readonly AnimationClip[]=[]): AnimationClip[] {
  const bird=kind==='creator-lifequest-gugugaga';
  if(!bird && kind!=='creator-lifequest-jingjing') return [];
  const rig=bird?rigs.gugugaga:rigs.jingjing;
  root.updateWorldMatrix(true,true);
  const nodes = new Map<string,Object3D>();
  root.traverse(n=>{ if((n as {isBone?:boolean}).isBone) nodes.set(n.name.replace(/[.]/g,''),n); });
  if (!nodes.has(rig.head)) return [];
  const missing=Object.keys(scripts).some(k=>!existing.has(k));
  const stageTracks=missing?createCastStage(root,bird):null;
  // The actor may already be facing sideways by the time its asynchronous
  // GLB finishes loading. Author in model space, not that first camera yaw.
  const inverseBasis=(root.parent?.getWorldQuaternion(new Quaternion())??new Quaternion()).invert();
  const clips: AnimationClip[]=createCastLocomotion(root,bird,source);
  for (const [key,acting] of Object.entries(scripts)) {
    if(existing.has(key)) continue;
    const seconds=CLIP_DURATIONS_SEC[key as PetClipName], steps=Math.max(14,Math.ceil(seconds*24));
    const times=Array.from({length:steps+1},(_,i)=>seconds*i/steps);
    const poses=times.map((_,i)=>acting(i/steps,bird));
    const tracks: AnimationClip['tracks']=[];
    for(const role of Object.keys(rig) as (keyof Pose)[]) {
      const bone=nodes.get(rig[role]); if(!bone||!poses.some(p=>p[role])) continue;
      const parent=(bone.parent?.getWorldQuaternion(new Quaternion())??new Quaternion()).premultiply(inverseBasis), inv=parent.clone().invert(), delta=new Quaternion(), e=new Euler();
      const values:number[]=[];
      for(const pose of poses) {
        const [x,y,z]=pose[role]??[0,0,0];
        delta.setFromEuler(e.set(MathUtils.degToRad(x),MathUtils.degToRad(y),MathUtils.degToRad(z)));
        values.push(...inv.clone().multiply(delta).multiply(parent).multiply(bone.quaternion).normalize().toArray());
      }
      tracks.push(new QuaternionKeyframeTrack(bone.name+'.quaternion',times,values));
    }
    if(stageTracks)tracks.push(...stageTracks(key,times,seconds));
    if(tracks.length) clips.push(new AnimationClip(key,seconds,tracks));
  }
  return clips;
}
