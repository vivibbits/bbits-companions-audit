import { AnimationClip, Group, Matrix4, MathUtils, Mesh, Object3D, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three';
import { ensembleStage } from './castEnsembleMotions';
import { CLIP_DURATIONS_SEC, type PetClipName } from './petBrain';

export function createCastStage(root:Object3D,bird:boolean){
  // Keep the GLTF scene itself in place (including any imported root scale).
  let mount=root.children.find(n=>n.name==='CastActingMount');
  if(!mount){ mount=new Group();mount.name='CastActingMount';const children=[...root.children];root.add(mount);for(const c of children)mount.add(c); }
  root.updateWorldMatrix(true,true);
  const points:Vector3[]=[], v=new Vector3(), inverseMount=new Matrix4().copy(mount.matrixWorld).invert();
  mount.traverse(n=>{
    const m=n as Mesh; const attr=m.geometry?.getAttribute('position');if(!m.isMesh||!attr)return;
    // A sparse support hull is enough for the once-per-spawn precomputation.
    // It is discarded after baking the three movement tracks, never scanned per frame.
    const step=Math.max(1,Math.ceil(attr.count/160));
    for(let i=0;i<attr.count;i+=step){
      m.getVertexPosition(i,v);v.applyMatrix4(m.matrixWorld).applyMatrix4(inverseMount);
      if(Number.isFinite(v.x+v.y+v.z))points.push(v.clone());
    }
  });
  const min=points.reduce((y,p)=>Math.min(y,p.y),Infinity),max=points.reduce((y,p)=>Math.max(y,p.y),-Infinity);
  const height=points.length?max-min:1;
  return (name:string,times:number[],duration:number)=>{
    if(!ensembleStage(name,0,bird))return [];
    const qs:number[]=[],xyz:number[]=[],q=new Quaternion(),xaxis=new Vector3(1,0,0),yaxis=new Vector3(0,1,0),zaxis=new Vector3(0,0,1),aux=new Quaternion();
    for(const at of times){
      const {roll,pitch,rise,turn=0,side=0}=ensembleStage(name,at/duration,bird)!;
      q.setFromAxisAngle(zaxis,MathUtils.degToRad(roll)).multiply(aux.setFromAxisAngle(xaxis,MathUtils.degToRad(pitch))).multiply(aux.setFromAxisAngle(yaxis,MathUtils.degToRad(turn)));
      qs.push(...q.toArray());
      let foot=0;
      if(points.length && (roll||pitch)){
        const low=points.reduce((y,p)=>Math.min(y,v.copy(p).applyQuaternion(q).y),Infinity);foot=min-low;
      }
      xyz.push(height*side,foot+height*rise,0);
    }
    return [new QuaternionKeyframeTrack('CastActingMount.quaternion',times,qs),new VectorKeyframeTrack('CastActingMount.position',times,xyz)];
  };
}

// Seated poses are the two characters' own art: Jingjing has an authored chair
// pose, while Gugugaga's floor rest is a folded, upright nest. Do not replace
// the mattress choreography or expose closed-eye faces during an awake sit.
export function createCastLocomotion(root:Object3D,bird:boolean,source:readonly AnimationClip[]):AnimationClip[] {
  const clips:AnimationClip[]=[],lookup=(name:string)=>source.find(c=>c.name===name);
  const walk=lookup('walk'),run=lookup('run');
  function gait(clip:AnimationClip|undefined,id:'trot'|'run',rate:number) {
    if(!clip||lookup(id))return;
    const out=clip.clone();out.name=id;
    // Preserve the rig's foot-plant phases; only change cadence. A non-loop
    // duration from the generic brain should not truncate a quadruped gait.
    for(const tr of out.tracks)tr.scale(1/rate);
    out.resetDuration();clips.push(out);
  }
  gait(walk,'trot',1.32);if(!run)gait(walk,'run',1.73);
  const sourceSeat=bird?lookup('sleep'):lookup('sit');
  if(!sourceSeat)return clips;
  const seat=sourceSeat.clone();seat.name='cast_seated_idle';clips.push(seat);
  for(const name of ['sit_down','stand_up'] as const){
    if(lookup(name))continue;
    const duration=CLIP_DURATIONS_SEC[name],timings=[0,.14,.39,.68,.89,1],times=timings.map(t=>t*duration);
    const tracks=seat.tracks.flatMap(tr=>{
      const split=tr.name.lastIndexOf('.');const n=root.getObjectByName(tr.name.slice(0,split));const prop=tr.name.slice(split+1);
      if(!n||(prop!=='quaternion'&&prop!=='position'&&prop!=='scale'))return [];
      const values:number[]=[];
      for(const phase of timings){
        const u=name==='sit_down'?phase:1-phase,v=u*u*(3-2*u);
        if(prop==='quaternion'){const q=n.quaternion.clone().slerp(new Quaternion().fromArray(tr.values),v);values.push(...q.toArray());}
        else {const a=n[prop].clone().lerp(new Vector3().fromArray(tr.values),v);values.push(...a.toArray());}
      }
      return [prop==='quaternion'?new QuaternionKeyframeTrack(tr.name,times,values):new VectorKeyframeTrack(tr.name,times,values)];
    });
    if(tracks.length)clips.push(new AnimationClip(name,duration,tracks));
  }
  return clips;
}
