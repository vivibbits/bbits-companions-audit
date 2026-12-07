import React from 'react';
import { ClipboardList, ExternalLink } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';

export type TaskDeskStatus = { enabled: boolean; installed: boolean };
export interface TaskDeskTransport {
  status(): Promise<TaskDeskStatus>;
  setEnabled(enabled: boolean): Promise<TaskDeskStatus>;
  open(): Promise<void>;
}

const nativeTransport: TaskDeskTransport = {
  status: () => invoke('agent_task_desk_status'),
  setEnabled: (enabled) => invoke('agent_task_desk_set_enabled', { enabled }),
  open: () => invoke('agent_task_desk_open'),
};

export function AgentTaskDeskAddon({ transport = nativeTransport }: { transport?: TaskDeskTransport }) {
  const [status, setStatus] = React.useState<TaskDeskStatus | null>(null);
  const [expanded, setExpanded] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState('');
  const inFlight = React.useRef(false);

  React.useEffect(() => {
    let alive = true;
    transport.status().then((result) => {
      if (alive) setStatus(result);
    }).catch(() => {
      // An older (or browser-only) host doesn't expose the native handoff.
      if (alive) setStatus(null);
    });
    return () => { alive = false; };
  }, [transport]);

  const run = async (action: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFeedback('');
    try {
      await action();
    } catch (error) {
      setFeedback(typeof error === 'string' ? error : error instanceof Error ? error.message : 'Task Desk is unavailable.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  if (!status) return null;
  const row = 'flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--sk-accent)] disabled:opacity-60';
  const open = async () => {
    await transport.open();
    setFeedback('Opening Agent Companions.');
  };
  return <div className="my-1.5 rounded-xl border border-[var(--sk-border)] bg-[var(--sk-surface)]">
    <button type="button" role="menuitem" className={row} disabled={busy}
      aria-expanded={status.enabled && status.installed ? undefined : expanded}
      onClick={() => { if (status.enabled && status.installed) void run(open); else setExpanded(value => !value); }}>
      <ClipboardList size={17} aria-hidden="true" />
      <span className="flex-1 font-semibold">{status.enabled && status.installed ? 'Open Task Desk' : 'Task Desk'}</span>
      {status.enabled && status.installed ? <ExternalLink size={15} aria-hidden="true" /> :
        <span className="text-xs text-[var(--sk-ink-soft)]">{status.installed ? 'Connect' : 'Setup'}</span>}
    </button>
    {expanded && <div className="space-y-1 px-2 pb-2">
      <p className="text-[11px] text-[var(--sk-ink-soft)]">{status.installed
        ? 'Connect a shortcut to your private Agent Companions Task Desk. No task data is shared with BBits.'
        : 'Install Agent Companions for Windows, then reopen this menu.'}</p>
      {status.installed && !status.enabled && <button type="button" role="menuitem" className={row} disabled={busy}
        onClick={() => { void run(async () => {
          const next = await transport.setEnabled(true);
          setStatus(next);
          if (next.enabled) { setExpanded(false); await open(); }
        }); }}>Connect &amp; open</button>}
    </div>}
    {status.enabled && <button type="button" role="menuitem" className="mx-2 mb-1 rounded px-1 py-1 text-[11px] text-[var(--sk-ink-soft)] hover:underline" disabled={busy}
      onClick={() => { void run(async () => { setStatus(await transport.setEnabled(false)); setExpanded(false); setFeedback('Task Desk disconnected.'); }); }}>
      Disconnect shortcut
    </button>}
    {feedback && <p role="status" className="px-2.5 pb-1 text-[11px] text-[var(--sk-ink-soft)]">{feedback}</p>}
  </div>;
}
