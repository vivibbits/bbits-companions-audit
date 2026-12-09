import { invoke } from '@tauri-apps/api/core';

export type TaskDeskState = 'queued' | 'working' | 'ready' | 'waiting' | 'done';
export type TaskDeskAction = 'reviewed' | 'done' | 'ended' | 'keep_going' | 'continue' | 'reopen';
export type TaskDeskWorkers = {linked:number;active:number;inactive:number;unknown:number};
export type TaskDeskReasoningEffort = 'minimal'|'low'|'medium'|'high'|'xhigh'|'max'|'ultra';
export type TaskDeskHealth = {reasoningEffort?:TaskDeskReasoningEffort;workers?:TaskDeskWorkers;status:'unknown'|'quiet'|'long'|'active'|'turn_complete'|'interrupted'|'needs_review';last?:string|null;start?:string|null;source?:'Codex'|'Claude Code'|'Antigravity'|'Archive verifier'|null};
export type TaskDeskDecision = {action:TaskDeskAction;note:string;at:string};
export type TaskDeskRow = {id:string;group:string;title:string;goal:string;state:TaskDeskState;update:string;next:string;updatedAt?:string;statusSince?:string;health?:TaskDeskHealth;decision?:TaskDeskDecision;sessionUrl?:string};
export type TaskDeskSnapshot = {schema:1;checkedAt:string;tasks:TaskDeskRow[]};

export async function readTaskDeskSnapshot(): Promise<TaskDeskSnapshot|null> {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return null;
  return invoke('read_task_desk_snapshot');
}

// Records the user's decision in the existing Task Desk, without contacting or resuming an agent.
export function saveTaskDeskDecision(request: {id:string;action:TaskDeskAction;note:string}): Promise<TaskDeskDecision> {
  return invoke('save_task_desk_local_decision', request);
}

// The native command accepts a tracked task ID, never an arbitrary URL or input.
export function openTaskDeskSession(id: string): Promise<void> {
  return invoke('open_task_desk_session', {id});
}
