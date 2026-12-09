import type { PetKind } from './petKinds';
import { MAX_DESK_PETS, type DeskPetEntry } from './settings';
import type { TaskDeskRow } from './taskDeskLocal';

export const STAGE_SOURCES = { manual:'Selected Task Desk tasks', codex:'Codex / OpenAI', claude:'Claude Code', agy:'Antigravity (when reported)' } as const;
export type StageSource = keyof typeof STAGE_SOURCES;
export type StageSlot = { id: number; name: string; source: StageSource; kind?: PetKind; pinned: string[] };
export type StagePrefs = { on: boolean; activeOnly: boolean; slots: StageSlot[] };
const prefixes = ['stage-auto-'];
export const isStagePetId = (id: string) => prefixes.some(p=>id.startsWith(p));
export const initialStage: StagePrefs = {
  on:false, activeOnly:false, slots:[
    {id:0,name:'Claude',source:'claude',pinned:[]},
    {id:1,name:'OpenAI / Codex',source:'codex',pinned:[]},
    {id:2,name:'Antigravity',source:'agy',pinned:[]},
    {id:3,name:'Local model / DeepSeek',source:'manual',pinned:[]},
  ],
};
export function normalizeStage(raw: unknown): StagePrefs {
  if (!raw || typeof raw !== 'object') return initialStage;
  const v = raw as Partial<StagePrefs>;
  if (!Array.isArray(v.slots)) return initialStage;
  const seen=new Set<number>();
  const slots:StageSlot[]=[];
  for (const s of v.slots.slice(0,8)) {
    if (!s || !Number.isInteger(s.id) || s.id<0 || s.id>99 || seen.has(s.id) ||
      typeof s.name!=='string' || !Object.prototype.hasOwnProperty.call(STAGE_SOURCES,s.source)) continue;
    seen.add(s.id);
    const kind = typeof s.kind==='string' && /^(?:little-vivi|doro|creator-[a-z0-9_-]{1,90})$/i.test(s.kind) ? s.kind : undefined;
    slots.push({id:s.id,name:s.name.trim().slice(0,36)||'Agent',source:s.source,kind,
      pinned:Array.isArray(s.pinned)?Array.from(new Set(s.pinned.filter(v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v)))).slice(0,20):[]});
  }
  return {on:v.on===true,activeOnly:v.activeOnly===true,slots};
}
type Mood = 'working'|'waiting'|'review'|'queued'|'done'|'unknown'|'interrupted';
const priority:Record<Mood,number>={working:0,interrupted:1,waiting:2,review:3,queued:4,done:5,unknown:6};
export function stageTaskEvidence(task: TaskDeskRow | undefined, stale: boolean, now=Date.now()) {
  const h=task?.health;
  const seen=Date.parse(h?.last??'');
  const fresh=Boolean(task && h && (h.source==='Codex'||h.source==='Claude Code'||h.source==='Antigravity')
    && Number.isFinite(seen) && seen<=now+30_000 && now-seen<=2*60*60*1000);
  if(!task||!fresh||task.state==='done'||task.decision?.action==='done'||task.decision?.action==='ended')
    return {task,stale};
  const state=h!.status==='active'||h!.status==='quiet'||h!.status==='long'?'working':
    h!.status==='needs_review'?'waiting':h!.status==='turn_complete'?'ready':task.state;
  return {task:{...task,state} as TaskDeskRow,stale:false};
}
function mood(task:TaskDeskRow,stale:boolean):Mood {
  const prior=stageTaskEvidence(task,stale);
  task=prior.task!;stale=prior.stale;
  if (task.decision?.action==='ended') return 'unknown';
  if (task.decision?.action==='done'||task.state==='done') return 'done';
  if (stale) return 'unknown';
  if (task.health?.status==='interrupted') return 'interrupted';
  if (task.state==='waiting'||task.health?.status==='needs_review') return 'waiting';
  if (task.state==='ready'||task.health?.status==='turn_complete') return 'review';
  if (task.state==='working') return 'working';
  return 'queued';
}
export function stageRows(prefs:StagePrefs,tasks:readonly TaskDeskRow[],stale:boolean) {
  const claimed=new Set<string>();
  const pins = new Map<string,number>();
  for(const slot of prefs.slots) for(const id of slot.pinned) if(!pins.has(id)) pins.set(id,slot.id);
  return prefs.slots.map(slot=>{
    const source=slot.source==='codex'?'Codex':slot.source==='claude'?'Claude Code':slot.source==='agy'?'Antigravity':null;
    const related=tasks.filter(t=>{
      if (claimed.has(t.id)||t.decision?.action==='ended') return false;
      const explicit = pins.get(t.id);
      if (explicit!==undefined ? explicit!==slot.id : (!source || t.health?.source!==source)) return false;
      claimed.add(t.id);
      return true;
    });
    const counts:Record<Mood,number>={working:0,waiting:0,review:0,queued:0,done:0,unknown:0,interrupted:0};
    for(const t of related) counts[mood(t,stale)]++;
    const activeWorkers=related.reduce((n,t)=>n+(mood(t,stale)==='working'?(t.health?.workers?.active??0):0),0);
    const representative=[...related].sort((a,b)=>
      priority[mood(a,stale)]-priority[mood(b,stale)] ||
      (b.health?.last??b.updatedAt??'').localeCompare(a.health?.last??a.updatedAt??''))[0];
    return {slot,related,counts,activeWorkers,representative};
  });
}
export function placeStagePets(rows:ReturnType<typeof stageRows>,prefs:StagePrefs,normal:readonly DeskPetEntry[],
    manualReserved:ReadonlySet<string>,allowed:readonly PetKind[]) {
  const seat=new Map<string,ReturnType<typeof stageRows>[number]>();
  const extra:DeskPetEntry[]=[];
  const inScene=new Set<number>();
  if (!prefs.on) return {seat,extra,inScene};
  const order=[...rows].sort((a,b)=>Number(b.counts.working+b.counts.waiting+b.counts.review+b.counts.interrupted>0)-Number(a.counts.working+a.counts.waiting+a.counts.review+a.counts.interrupted>0));
  for(const row of order) {
    const {slot,counts}=row;
    if(!slot.kind||!allowed.includes(slot.kind)) continue;
    if(prefs.activeOnly && !(counts.working+counts.waiting+counts.review+counts.interrupted)) continue;
    const match=normal.find(p=>p.kind===slot.kind&&!manualReserved.has(p.id)&&!seat.has(p.id));
    const id=match?.id ?? 'stage-auto-'+slot.id;
    if(!match) {
      if(normal.length+extra.length>=MAX_DESK_PETS||normal.some(p=>p.id===id)) continue;
      extra.push({id,kind:slot.kind});
    }
    seat.set(id,row);inScene.add(slot.id);
  }
  return {seat,extra,inScene};
}
