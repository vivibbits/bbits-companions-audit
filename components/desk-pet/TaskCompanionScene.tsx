import React from 'react';
import { ClipboardList, CircleCheck, CirclePause, GitFork, Hourglass, CircleHelp, Laptop, Eye, TriangleAlert } from 'lucide-react';
import { openTaskDeskSession, readTaskDeskSnapshot, saveTaskDeskDecision, type TaskDeskDecision, type TaskDeskRow } from '../../lib/desktop/pet/taskDeskLocal';
import { getPetKind, type PetKind } from '../../lib/desktop/pet/petKinds';
import type { PetClipName } from '../../lib/desktop/pet/petBrain';
import styles from './taskCompanionScene.module.css';

export type TaskCompanionMode = 'native' | 'demo';
type Phase = 'queued' | 'working' | 'checking' | 'waiting' | 'blocked' | 'quiet' | 'long' | 'delegating' | 'done' | 'ended' | 'unknown';
const EMPTY: TaskDeskRow[] = [];
const key = (mode: TaskCompanionMode) => 'lifequest.task-companions.' + mode + '.v1';
const demo = (): NonNullable<Awaited<ReturnType<typeof readTaskDeskSnapshot>>> => ({
  schema: 1, checkedAt: new Date().toISOString(),
  tasks: ([
    ['sample-work','Design the workshop','working'], ['sample-review','Check the item placement','ready'],
    ['sample-wait','Choose the roof material','waiting'], ['sample-done','Review mobile input','done'],
    ['sample-lead','Coordinator sends a work card','working'], ['sample-worker','Worker checks assigned part','working'],
  ] as const).map(([id,title,state]) => ({ id, title, state, group:'Demo', goal:'Sample task, not live work.', update:'Sample status.', next:'', health:{status:state==='working'?'active':'unknown',source:(id==='sample-lead'||id==='sample-review'?'Codex':id==='sample-work'||id==='sample-wait'?'Claude Code':'Antigravity'),workers:id==='sample-lead'?{linked:4,active:3,inactive:1,unknown:0}:undefined} })),
});

export function taskCompanionPhase(task?: TaskDeskRow, stale=false, sample=false): Phase {
  if (!task) return 'unknown';
  const h = task.health?.status;
  // Demo choreography is separate from native, which uses only verified active edges.
  if (sample && task.id==='sample-lead') return 'delegating';
  if (sample && task.id==='sample-worker') return 'checking';
  if (task.decision?.action==='done') return 'done';
  if (task.decision?.action==='ended') return 'ended';
  if (task.state==='done') return 'done';
  if (stale) return 'unknown';
  if (h==='interrupted') return 'blocked';
  if (task.state==='waiting' || h==='needs_review') return 'waiting';
  if (task.state==='ready' || h==='turn_complete') return 'checking';
  if (task.state==='working' && (trackedWorkers(task)?.active??0)>0) return 'delegating';
  if (task.state==='working' && h==='long') return 'long';
  if (task.state==='working' && h==='quiet') return 'quiet';
  if (task.state==='working') return 'working';
  return 'queued';
}
function trackedWorkers(task: TaskDeskRow) {
  return task.health?.workers;
}
function reasoningEffort(task: TaskDeskRow) {
  return task.health?.reasoningEffort;
}
const info = {
  queued: {label:'Queued', icon:Hourglass, color:'#857452'},
  working: {label:'Working', icon:Laptop, color:'#397568'},
  checking: {label:'Ready to check', icon:Eye, color:'#5279a0'},
  waiting: {label:'Waiting', icon:CirclePause, color:'#a8722d'},
  quiet: {label:'No recent activity', icon:Hourglass, color:'#746b65'},
  long: {label:'Still running', icon:Hourglass, color:'#a8722d'},
  delegating: {label:'Delegating', icon:GitFork, color:'#745483'},
  blocked: {label:'Interrupted', icon:TriangleAlert, color:'#a05247'},
  done: {label:'Done', icon:CircleCheck, color:'#427553'},
  ended: {label:'Tracking ended', icon:CirclePause, color:'#746b65'},
  unknown: {label:'No recent status', icon:CircleHelp, color:'#746b65'},
} satisfies Record<Phase,{label:string;icon:typeof ClipboardList;color:string}>;
export function taskCompanionCue(phase: Phase): PetClipName | null {
  if (phase==='done') return 'happy_hop';
  if (phase==='checking' || phase==='waiting' || phase==='working' || phase==='delegating') return 'look_around';
  return null;
}
const DIFFICULTY = { light: 'Light', normal: 'Normal', deep: 'Deep' } as const;
type Difficulty = keyof typeof DIFFICULTY;
type Link = { taskId: string; show: boolean; difficulty?: Difficulty };
type Links = Record<string,Link>;
type Snapshot = Awaited<ReturnType<typeof readTaskDeskSnapshot>>;
export function useTaskCompanionScene(mode?: TaskCompanionMode) {
  const [links,setLinks] = React.useState<Links>({});
  const [snapshot,setSnapshot] = React.useState<Snapshot>(null);
  const [loaded,setLoaded] = React.useState(false);
  const [opened,setOpened] = React.useState(false);
  React.useEffect(() => {
    if (!mode) return;
    try {
      const raw = JSON.parse(localStorage.getItem(key(mode)) ?? '{}');
      const out: Links = {};
      for (const [pet,value] of Object.entries(raw).slice(0,24)) {
        const v = value as Partial<Link> | null;
        if (/^[a-zA-Z0-9_-]{1,80}$/.test(pet) && v && typeof v.taskId==='string' && v.taskId.length<=128) out[pet] = { taskId:v.taskId, show:v.show===true, difficulty: v.difficulty && Object.prototype.hasOwnProperty.call(DIFFICULTY,v.difficulty) ? v.difficulty : undefined };
      }
      setLinks(out);
    } catch { setLinks({}); }
  },[mode]);
  const update = React.useCallback((petId: string, link: Link | undefined) => {
    if (!mode) return;
    setLinks(old=>{
      const next = {...old};
      if (link) next[petId]=link; else delete next[petId];
      try { localStorage.setItem(key(mode),JSON.stringify(next)); } catch { /* ephemeral */ }
      return next;
    });
  },[mode]);
  const activate = React.useCallback(()=>setOpened(true),[]);
  const active = opened || Object.keys(links).length>0;
  React.useEffect(() => {
    if (!mode || !active) return;
    let alive = true, busy=false;
    const poll=async()=>{
      if (busy) return; busy=true;
      try {
        const next = mode==='demo' ? demo() : await readTaskDeskSnapshot();
        if (alive) setSnapshot(next);
      } catch { if (alive) setSnapshot(null); }
      finally { busy=false; if(alive) setLoaded(true); }
    };
    void poll();
    const timer=window.setInterval(poll,45_000);
    return ()=>{ alive=false; window.clearInterval(timer); };
  },[mode,active]);
  const tasks = snapshot?.tasks ?? EMPTY;
  const checked = Date.parse(snapshot?.checkedAt ?? '');
  const stale = !Number.isFinite(checked) || Date.now()-checked>2*60*60*1000;
  const taskFor = (petId: string) => tasks.find(t=>t.id===links[petId]?.taskId);
  const acceptDecision = (id: string, decision: TaskDeskDecision | undefined) => {
    if (decision) setSnapshot(current=>current ? {...current,tasks:current.tasks.map(t=>t.id===id ? {...t,decision} : t)} : current);
  };
  return { links, tasks, taskFor, loaded, stale, activate, update, acceptDecision };
}
export type TaskScene = ReturnType<typeof useTaskCompanionScene>;
export function TaskWorkSignal({phase, sample, difficulty, agent, workers}: {phase:Phase;sample:boolean;difficulty?:Difficulty;agent?:string;workers?:number}) {
  const {label,icon:Icon,color}=info[phase];
  return <span className={styles.signal} data-task-work-phase={phase} data-task-work-sample={sample?'true':undefined}
    role="status" aria-label={(sample?'Demo: ':'')+(agent?agent+': ':'')+label+(workers?'; '+workers+' active workers':'')+(difficulty?'; '+DIFFICULTY[difficulty]+' difficulty (your setting)':'')} style={{'--task-ink':color} as React.CSSProperties}>
    <span className={styles.badge}><Icon size={19} strokeWidth={1.8} aria-hidden="true" /></span>
    {difficulty && <span aria-hidden="true" className={styles.difficulty}>{difficulty==="deep"?"•••":difficulty==="normal"?"••":"•"}</span>}
    <span className={styles.word}>{sample?'Demo · ':''}{agent?agent+' · ':''}{label}{workers?' +'+workers:''}</span>
  </span>;
}

type Choice='reviewed'|'continue'|'keep_going'|'done'|'ended';
const decisions: ReadonlyArray<[Choice,string]> = [
  ['reviewed','Mark reviewed'], ['continue','Continue'], ['keep_going','Keep going'], ['done','Mark done'], ['ended','End tracking'],
];
export function TaskCompanionControls({scene,mode,pets,preferred,onSpawn,spawnKinds}: {
  scene:TaskScene;mode:TaskCompanionMode;pets:{id:string;label:string}[];preferred:string;
  onSpawn?:(kind:PetKind)=>string | undefined;spawnKinds?:readonly PetKind[];
}) {
  const [open,setOpen] = React.useState(false);
  const [pet,setPet] = React.useState(preferred);
  const [chosen,setChosen] = React.useState('');
  const [kind,setKind] = React.useState<PetKind>('little-vivi');
  const [decision,setDecision] = React.useState<Choice>('reviewed');
  const [note,setNote] = React.useState('');
  const [busy,setBusy] = React.useState(false);
  const [feedback,setFeedback] = React.useState('');
  const id=pets.some(p=>p.id===pet)?pet:pets[0]?.id ?? '';
  const link=scene.links[id], task=scene.taskFor(id), selected=chosen||task?.id||'';
  const button="rounded border border-[var(--sk-border)] px-2 py-1 hover:bg-[var(--sk-surface-raised)] disabled:opacity-50";
  const field="min-w-0 w-full rounded border border-[var(--sk-border)] bg-[var(--sk-surface)] px-1 py-1.5";
  return <section className="my-1.5 rounded-lg border border-[var(--sk-border)] px-2 py-1.5">
    <button type="button" role="menuitem" aria-expanded={open} className="flex min-h-8 w-full items-center gap-2 text-left font-semibold"
      onClick={()=>{scene.activate();setOpen(v=>!v);}}>
      <ClipboardList size={16} aria-hidden="true"/> Task companion
    </button>
    {open && <div className="space-y-2">
      <p className="text-[11px] opacity-80">{mode==='demo'?'Sample tasks. No real tracking or replies.':'Private, on this PC. The scene shows status, not task titles.'}</p>
      <label className="block">Companion<select className={field} value={id} onChange={e=>{setPet(e.target.value);setChosen('');setFeedback('');}}>
        {pets.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      {!scene.loaded && <p role="status">Reading Task Desk…</p>}
      {scene.loaded && !scene.tasks.length && <p role="status">No local Task Desk tasks are available.</p>}
      {!!scene.tasks.length && <label className="block">Task<select className={field} value={selected} onChange={e=>setChosen(e.target.value)}>
        <option value="">Choose a task</option>{scene.tasks.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
      </select></label>}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={button} disabled={!id||!selected} onClick={()=>scene.update(id,{taskId:selected,show:true,difficulty:link?.taskId===selected?link.difficulty:undefined})}>Assign &amp; show</button>
        {link && <><button type="button" className={button} onClick={()=>scene.update(id,{...link,show:!link.show})}>{link.show?'Hide work':'Show work'}</button>
          <button type="button" className={button} onClick={()=>{scene.update(id,undefined);setChosen('');setFeedback('');}}>Unlink</button></>}
      </div>
      {onSpawn && !!spawnKinds?.length && <div className="space-y-1">
        <label className="block">New companion<select className={field} value={kind} onChange={e=>setKind(e.target.value as PetKind)}>
          {spawnKinds.map(p=><option key={p} value={p}>{getPetKind(p).label}</option>)}
        </select></label>
        <button type="button" className={button} disabled={!selected} onClick={()=>{const newId=onSpawn(kind);if(newId){scene.update(newId,{taskId:selected,show:true});setPet(newId);}}}>Spawn &amp; assign</button>
      </div>}
      {link && <div className="rounded border border-[var(--sk-border)] px-2 py-1.5">
        <strong>{info[taskCompanionPhase(task,scene.stale,mode==='demo')].label}</strong>
        <label className="block">Difficulty (optional)<select className={field} value={link.difficulty??''} onChange={e=>scene.update(id,{...link,difficulty:(e.target.value||undefined) as Difficulty | undefined})}><option value="">Not set</option>{Object.entries(DIFFICULTY).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        {task && <><p className="break-words">{task.update}</p>{task.health?.last && <small>Activity: {new Date(task.health.last).toLocaleString()}{task.health.source ? ' · '+task.health.source : ''}</small>}{task.decision && <small className="block">Your decision: {task.decision.action.replace(/_/g,' ')}</small>}{mode==='native' && <><small className="block">Provider reasoning effort (not difficulty): {reasoningEffort(task) || 'not reported'}</small><small className="block">{trackedWorkers(task) ? `${trackedWorkers(task)!.active} active of ${trackedWorkers(task)!.linked} linked workers` : 'Team links: not reported'}</small></>}</>}
      </div>}
      {mode==='native' && task?.sessionUrl && <button type="button" className={button} onClick={async()=>{
        setFeedback('');
        try { await openTaskDeskSession(task.id); }
        catch {setFeedback('Could not open the linked Codex session.');}
      }}>Open Codex session</button>}
      {feedback && <p role="status" className="mt-1">{feedback}</p>}
      {task && mode==='native' && <details className="rounded border border-[var(--sk-border)] p-2">
        <summary className="cursor-pointer">Send status back to Task Desk</summary>
        <p className="mb-2 text-[11px]">Records your decision locally. It does not run or message an AI.</p>
        <label className="block">Decision<select className={field} value={decision} onChange={e=>setDecision(e.target.value as Choice)}>
          {decisions.map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="mt-1 block">Note<textarea className={field} maxLength={320} value={note} onChange={e=>setNote(e.target.value)}/></label>
        <button type="button" className={button} disabled={busy} onClick={async()=>{
          setBusy(true);setFeedback('');
          try { const saved=await saveTaskDeskDecision({id:task.id,action:decision,note:note.trim()});scene.acceptDecision(task.id,saved);setFeedback('Saved in Task Desk.');setNote(''); }
          catch { setFeedback('Open Task Desk Triage, then try saving again.'); }
          finally {setBusy(false);}
        }}>Save in Task Desk</button>

      </details>}
    </div>}
  </section>;
}
