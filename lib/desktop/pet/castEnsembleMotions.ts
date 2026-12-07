import type { PetClipName } from './petBrain';

export type AxisAngles = readonly [number, number, number];
export type CastPose = Partial<Record<'head'|'armL'|'armR'|'tipL'|'tipR'|'tail'|'footL'|'footR'|'chest', AxisAngles>>;
type Acting = (phase:number,bird:boolean)=>CastPose;
const TAU = Math.PI*2;
const s = Math.sin;
const ease = (x:number)=>{const v=Math.max(0,Math.min(1,x));return v*v*(3-2*v);};
const bump = (x:number,center:number,width:number) => Math.abs(x-center)>=width?0:.5+.5*Math.cos(Math.PI*(x-center)/width);
const stay = (t:number,a:number,b:number,c:number,d:number)=>ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)));
export const furtherCastActing = {
  groom(t,b):CastPose {
    const up=stay(t,.01,.25,.77,.99),rub=(bump(t,.42,.13)+bump(t,.69,.14))*up;
    // Bird preens her raised wing, Jingjing smooths the hair beside her cheek.
    return {head:[(b?20:6)*up+4*rub,(b?20:8)*up,4*up],armL:[-(b?18:72)*up-5*rub,0,(b?15:10)*up],
      tipL:[-(b?5:43)*up,0,-5*rub],armR:[0,0,-3*up],tail:[-3*up,4*rub,0]};
  },
  scratch_ear(t,b):CastPose {
    const reach=stay(t,.01,.23,.78,.99), pulse=(bump(t,.34,.105)+bump(t,.53,.11)+bump(t,.71,.10))*reach;
    return {head:[1*reach,-10*reach,9*reach+4*pulse],armR:[-(b?20:80)*reach+7*pulse,0,-(b?25:15)*reach],
      tipR:[-(b?5:43)*reach+4*pulse,0,3*pulse],armL:[0,0,3*reach],tail:[0,3*pulse,0]};
  },
  look_around(t,b):CastPose {const l=bump(t,.27,.26),r=bump(t,.72,.26);return {head:[-3*l+2*r,(b?19:24)*l-17*r,4*l+2*r],chest:[0,4*l-4*r,0],tail:[0,-4*l+3*r,0]};},
  stretch(t,b):CastPose {const a=stay(t,.03,.34,.63,.98),relax=bump(t,.75,.18);return {head:[-10*a+5*relax,0,-3*a],armL:[-(b?8:45)*a,0,(b?45:25)*a],armR:[-(b?6:40)*a,0,-(b?42:31)*a],tipL:[-9*a,0,0],tipR:[-13*a,0,0],tail:[-7*a,4*relax,0]};},
  crouch_wiggle(t,b):CastPose {const w=s(t*TAU);return {head:[8+2*w,3*w,2*w],chest:[b?3:6,0,2*w],armL:[-9,0,5+3*w],armR:[-9,0,-5+3*w],tail:[-4,12*w,0],footL:[-6+3*w,0,0],footR:[-6-3*w,0,0]};},
  run_stop(t,b):CastPose {const brake=bump(t,.29,.29), settle=bump(t,.68,.26);return {head:[-10*brake+6*settle,3*settle,0],chest:[-5*brake,0,0],armL:[10*brake,0,(b?19:10)*brake],armR:[-4*brake,0,-(b?14:9)*brake],footL:[-13*brake,0,0],tail:[8*brake,3*settle,0]};},
  peek_down(t,b):CastPose {const r=.5-.5*Math.cos(TAU*t);return {head:[14+9*r,-6+12*r,2-4*r],chest:[b?4:8,0,0],armL:[1,0,5+3*r],armR:[2,0,-7+2*r],tail:[-3-r,0,0]};},
  jump_up(t,b):CastPose {const coil=bump(t,.14,.14),rise=bump(t,.48,.30),reach=bump(t,.74,.24);
    return {head:[7*coil-13*rise-5*reach,0,0],chest:[4*coil-5*rise,0,0],armL:[-(b?11:49)*rise-19*reach,0,(b?41:13)*rise],
      armR:[-(b?14:37)*rise-17*reach,0,-(b?38:17)*rise],footL:[14*rise,0,0],footR:[10*rise,0,0],tail:[-9*rise,0,0]};},
  land_ledge(t,b):CastPose {const brace=bump(t,.22,.22),pull=bump(t,.49,.29),level=bump(t,.76,.21);
    return {head:[11*brace-6*pull+3*level,0,0],chest:[5*brace,0,0],armL:[-(b?14:29)*brace+8*pull,0,7*level],armR:[-(b?17:33)*brace+6*pull,0,-7*level],
      footL:[-8*pull,0,0],footR:[6*pull,0,0],tail:[7*brace-4*level,0,0]};},
  hop_down(t,b):CastPose {const peek=bump(t,.18,.18),drop=bump(t,.57,.33),feet=bump(t,.80,.19);
    return {head:[13*peek+5*drop-4*feet,0,-3*drop],chest:[4*drop,0,0],armL:[-10*drop,0,(b?38:24)*drop],armR:[-6*drop,0,-(b?35:23)*drop],
      footL:[-9*drop+5*feet,0,0],footR:[5*drop,0,0],tail:[-4*drop,3*feet,0]};},
  social_nose_touch(t,b):CastPose {const step=stay(t,.08,.36,.66,.94),n=bump(t,.53,.13);return {head:[9*step-3*n,0,(b?4:3)*step],
    chest:[(b?9:12)*step,0,0],armL:[-5*step,0,1*step],armR:[-4*step,0,-2*step],tail:[-3*step,3*n,0]};},
  social_sniff(t,b):CastPose {const a=stay(t,.01,.28,.78,.99),sniff=bump(t,.40,.12)+bump(t,.65,.12);
    return {head:[10*a+5*sniff,4*sniff,2*a],chest:[(b?5:9)*a,0,0],armL:[-3*a,0,3*a],armR:[-2*a,0,-2*a],tail:[2*a,6*sniff,0]};},
  social_cheek_rub(t,b):CastPose {const a=stay(t,.04,.29,.73,.98),rub=s(t*TAU*1.5)*a;return {head:[5*a+4*rub,10*a,(b?12:9)*a+4*rub],
    chest:[(b?7:10)*a,3*a,2*rub],armL:[-12*a,0,4*a],armR:[-6*a,0,-2*a],tail:[-1*a,6*rub,0]};},
  social_receive(t,b):CastPose {const a=stay(t,.04,.28,.76,.98),nod=bump(t,.52,.17);return {head:[-5*a+4*nod,-4*a,-(b?8:6)*a],chest:[2*a,0,0],
    armL:[0,0,-3*a],armR:[0,0,3*a],tail:[0,5*nod,0]};},
  social_groom_other(t,b):CastPose {const a=stay(t,.02,.27,.76,.98),beat=bump(t,.40,.13)+bump(t,.66,.14);
    return {head:[(b?12:6)*a+(b?8:2)*beat,-3*a,4*a],chest:[(b?6:10)*a,0,0],
      armL:[-(b?16:51)*a-6*beat,0,8*a],tipL:[-(b?5:20)*a+7*beat,0,2*beat],armR:[-3*a,0,-3*a],tail:[0,4*beat,0]};},
  social_startle_jump(t,b):CastPose {const shock=bump(t,.22,.20),air=bump(t,.46,.30),land=bump(t,.77,.20);return {head:[-15*shock+8*land,-4*air,5*shock],chest:[-5*shock+3*land,0,0],
    armL:[-13*shock,0,(b?42:31)*air],armR:[-16*shock,0,-(b?40:28)*air],footL:[18*air,0,0],footR:[10*air,0,0],tail:[-8*air,5*land,0]};},
  social_play_roll(t,b):CastPose {const curl=stay(t,.09,.30,.60,.87),peek=bump(t,.74,.23);return {head:[13*curl-6*peek,-8*curl,8*curl],chest:[4*curl,0,0],
    armL:[-18*curl,0,-3*curl],armR:[-(b?15:24)*curl,0,5*curl],footL:[13*curl,0,4*curl],footR:[16*curl,0,-3*curl],tail:[-5*curl,6*peek,0]};},
  flop(t,b):CastPose {const relax=stay(t,.12,.38,.77,.99),flourish=bump(t,.28,.23);return {head:[-6*relax,5*relax,4*relax],armL:[-8*flourish,0,(b?19:12)*flourish],
    armR:[7*relax,0,-12*relax],footL:[-7*relax,0,4*relax],footR:[8*relax,0,-3*relax],tail:[0,7*flourish,0]};},
} satisfies Partial<Record<PetClipName,Acting>>;

// A separately named transform keeps body staging off the skin, ground shadows,
// and permanent drag orientation. The brain supplies the other jump trajectories.
export function ensembleStage(key:string,t:number,bird:boolean):{roll:number;pitch:number;rise:number;turn?:number;side?:number}|null {
  if(key==='social_startle_jump')return {roll:0,pitch:0,rise:.16*bump(t,.43,.32)};
  if(key==='social_play_roll'){
    const tuck=stay(t,.05,.36,.55,.89),catchStep=bump(t,.84,.15);
    // Gugugaga tumbles on her round flank. Jingjing does a playful sidestep
    // and dips her shoulder: a full cat roll reads as an up-skirt shot on her rig.
    return bird?{roll:-70*tuck+6*catchStep,pitch:4*bump(t,.66,.21),rise:0}:
      {roll:-21*tuck+6*catchStep,pitch:5*tuck,rise:.035*catchStep,turn:22*tuck,side:.09*tuck};
  }
  if(key==='flop'){const flop=stay(t,.10,.35,.75,.97);return {roll:(bird?61:23)*flop,pitch:bird?0:6*flop,rise:0,side:bird?0:-.06*flop};}
  return null;
}
