import React from 'react';
import { UsersRound, GitFork, Plus } from 'lucide-react';
import { getPetKind, type PetKind } from '../../lib/desktop/pet/petKinds';
import { initialStage, normalizeStage, stageTaskEvidence, STAGE_SOURCES, type StagePrefs, type StageSlot } from '../../lib/desktop/pet/taskAgentStage';
import { taskCompanionPhase, type TaskCompanionMode, type TaskScene } from './TaskCompanionScene';
import type { stageRows } from '../../lib/desktop/pet/taskAgentStage';

export function useTaskAgentStage(mode?:TaskCompanionMode) {
  const [prefs,setPrefs]=React.useState<StagePrefs>(initialStage);
  const key='lifequest.task-agent-stage.'+mode+'.v1';
  React.useEffect(()=>{
    if (!mode) return;
    try { setPrefs(normalizeStage(JSON.parse(localStorage.getItem(key)??'null'))); }
    catch { setPrefs(initialStage); }
  },[mode,key]);
  const change = (apply:(prev:StagePrefs)=>StagePrefs) => {
    if(!mode) return;
    setPrefs(prev=>{
      const next=apply(prev);
      try{localStorage.setItem(key,JSON.stringify(next));}catch{/* local state still works */}
      return next;
    });
  };
  return {prefs,change};
}

const field='w-full min-w-0 rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface)] px-2 py-1.5 text-[12px]';
const button='min-h-8 rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface)] px-2 text-[12px] font-medium hover:bg-[var(--sk-surface-raised)]';
const words={ working:'Working', waiting:'Waiting', review:'Ready for review', interrupted:'Interrupted', queued:'Queued', done:'Done', unknown:'Unverified' } as const;
export function TaskAgentStage({mode,scene,stage,rows,onScreen,kinds,enablePets}:{
  mode:TaskCompanionMode;scene:TaskScene;stage:ReturnType<typeof useTaskAgentStage>;
  rows:ReturnType<typeof stageRows>;onScreen:ReadonlySet<number>;kinds:readonly PetKind[];enablePets:()=>void;
}) {
  const {prefs,change}=stage;
  const [expanded,setExpanded]=React.useState<number|null>(null);
  React.useEffect(()=>{scene.activate();},[scene.activate]);
  const totals=rows.reduce((a,row)=>{
    a.work+=row.counts.working;a.blocked+=row.counts.waiting+row.counts.interrupted;a.review+=row.counts.review;a.workers+=row.activeWorkers;
    return a;
  },{work:0,blocked:0,review:0,workers:0});
  const patch=(id:number,v:Partial<StageSlot>)=>change(p=>({...p,slots:p.slots.map(s=>s.id===id?{...s,...v}:s)}));
  const allPinned=new Set(prefs.slots.flatMap(s=>s.pinned));
  return <section className="space-y-2 p-2 text-[12px]" data-task-agent-stage>
    <header className="rounded-xl border border-[var(--sk-border)] bg-[var(--sk-surface-raised)] p-2">
      <h3 className="flex items-center gap-1 text-sm font-semibold"><UsersRound size={16} aria-hidden="true"/> Agent Stage</h3>
      <p>{totals.work} working · {totals.blocked} waiting/interrupted · {totals.review} to review</p>
      {!!totals.workers&&<p className="flex items-center gap-1 text-[var(--sk-ink-soft)]"><GitFork size={13} aria-hidden="true"/>{totals.workers} active linked workers, grouped under their leads</p>}
      <p className="text-[11px] text-[var(--sk-ink-soft)]">{mode==='demo'?'Sample data only.':!scene.loaded?'Reading the local Task Desk…':scene.stale?'Saved task list is older. Fresh connected status is shown where available.':'Uses local Task Desk status. It does not start or control agents.'}</p>
    </header>
    <label className="flex min-h-8 items-center gap-2 font-semibold"><input type="checkbox" checked={prefs.on} onChange={e=>{
      const on=e.target.checked;if(on)enablePets();change(p=>({...p,on}));
    }}/> Auto-spawn agent characters</label>
    <label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={prefs.activeOnly}
      onChange={e=>{const activeOnly=e.target.checked;change(p=>({...p,activeOnly}));}}/> Only show agents with work or review</label>
    <p className="text-[11px] text-[var(--sk-ink-soft)]">Up to four characters on screen. Existing companions can represent an agent; extra workers stay in the counts.</p>
    {rows.map(row=>{
      const {slot,counts,activeWorkers,representative}=row;
      const label=slot.name.trim()||'Agent';
      const evidence=stageTaskEvidence(representative,scene.stale);
      const phase=taskCompanionPhase(evidence.task,evidence.stale,mode==='demo');
      const countsText=Object.entries(counts).filter(([,n])=>n>0).map(([k,n])=>n+' '+words[k as keyof typeof words].toLowerCase()).join(' · ');
      return <div key={slot.id} data-task-agent-row={slot.id} className="rounded-xl border border-[var(--sk-border)] p-2">
        <button type="button" aria-expanded={expanded===slot.id} className="flex w-full items-center justify-between gap-2 text-left font-semibold"
          onClick={()=>setExpanded(v=>v===slot.id?null:slot.id)}>
          <span className="min-w-0 break-words">{label}</span><span className="shrink-0 text-[10px] font-medium">{onScreen.has(slot.id)?'On screen':slot.kind?'Not on screen':'Choose character'}</span>
        </button>
        <p className="break-words text-[11px]" data-agent-status={phase}>{countsText||'No linked work'}{activeWorkers?' · '+activeWorkers+' active worker'+(activeWorkers===1?'':'s'):''}</p>
        {expanded===slot.id&&<div className="mt-2 space-y-1.5">
          <label className="block">Agent or model name<input className={field} maxLength={36} value={slot.name} onChange={e=>patch(slot.id,{name:e.target.value})}/></label>
          <label className="block">Character<select className={field} value={slot.kind??''} onChange={e=>patch(slot.id,{kind:(e.target.value||undefined) as PetKind|undefined})}>
            <option value="">Choose character</option>
            {slot.kind&&!kinds.includes(slot.kind)&&<option value={slot.kind}>Character no longer installed</option>}
            {kinds.map(k=><option key={k} value={k}>{getPetKind(k).label}</option>)}
          </select></label>
          <label className="block">Match tasks from<select className={field} value={slot.source} onChange={e=>patch(slot.id,{source:e.target.value as StageSlot['source']})}>
            {Object.entries(STAGE_SOURCES).map(([key,word])=><option key={key} value={key}>{word}</option>)}
          </select></label>
          <label className="block">Link a specific task<select className={field} value="" onChange={e=>{if(e.target.value)patch(slot.id,{pinned:[...slot.pinned,e.target.value]});}}>
            <option value="">Choose a Task Desk task</option>
            {scene.tasks.filter(t=>!allPinned.has(t.id)).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
          </select></label>
          {slot.pinned.map(id=><div key={id} className="flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate">{scene.tasks.find(t=>t.id===id)?.title??'Task not in snapshot'}</span>
            <button type="button" className={button} onClick={()=>patch(slot.id,{pinned:slot.pinned.filter(t=>t!==id)})}>Unlink</button>
          </div>)}
          <button type="button" className={button} onClick={()=>{change(p=>({...p,slots:p.slots.filter(s=>s.id!==slot.id)}));setExpanded(null);}}>Remove mapping</button>
        </div>}
      </div>;
    })}
    <button type="button" className={button+' inline-flex items-center gap-1'} disabled={prefs.slots.length>=8}
      onClick={()=>{const id=Array.from({length:100},(_,i)=>i).find(i=>!prefs.slots.some(s=>s.id===i));if(id===undefined)return;change(p=>({...p,slots:[...p.slots,{id,name:'New agent',source:'manual',pinned:[]}]}));setExpanded(id);}}>
      <Plus size={14} aria-hidden="true"/> Add agent or model
    </button>
  </section>;
}
