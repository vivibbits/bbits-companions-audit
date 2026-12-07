import { useCallback, useEffect, useRef, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { check as checkSignedUpdate, type Update } from '@tauri-apps/plugin-updater';

export const RELEASES = 'https://github.com/vivibbits/bbits-companions-audit/releases';
const LATEST_API = 'https://api.github.com/repos/vivibbits/bbits-companions-audit/releases/latest';
const POLL_INTERVAL = 6 * 60 * 60 * 1000;

function stableVersion(value: unknown): number[] | null {
  if (typeof value !== 'string') return null;
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value);
  if (!match) return null;
  const segments = match.slice(1).map(Number);
  return segments.every(Number.isSafeInteger) ? segments : null;
}

export function newerStableVersion(current: string, latest: unknown): string | null {
  const a = stableVersion(current);
  const b = stableVersion(latest);
  if (!a || !b) return null;
  for (let i = 0; i < 3; i++) if (b[i] !== a[i]) return b[i] > a[i] ? b.join('.') : null;
  return null;
}

export function availableRelease(current: string, data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const { tag_name, draft, prerelease, assets } = data as Record<string, unknown>;
  const version = newerStableVersion(current, tag_name);
  return version && draft === false && prerelease === false && Array.isArray(assets) &&
    assets.some(asset => typeof asset?.name === 'string' &&
      /^BBits[ .]Companions_\d+\.\d+\.\d+_x64-setup\.exe$/i.test(asset.name) &&
      asset.name.includes('_' + version + '_')) ? version : null;
}

export function useCompanionUpdates() {
  const enabled = isTauri();
  const candidate = useRef<Update | null>(null);
  const acting = useRef(false);
  const [installed, setInstalled] = useState('');
  const [latest, setLatest] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [canInstall, setCanInstall] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const check = useCallback(async (manual = false) => {
    if (!enabled || acting.current) return;
    acting.current = true;
    setBusy(true);
    if (manual) { setNotice('Checking for updates…'); setDismissed(null); }
    try {
      const current = await getVersion();
      setInstalled(current);
      let next: string | null = null;
      let feedChecked = false;
      try {
        const response = await fetch(LATEST_API, {
          cache: 'no-store', headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error('Release feed unavailable');
        next = availableRelease(current, await response.json());
        feedChecked = true;
      } catch { /* A signed manifest can still be reachable if GitHub's API is rate-limited. */ }
      const signed = await invoke<boolean>('companion_updates_configured').catch(() => false);
      if (signed && (next || !feedChecked || manual)) {
        try {
          const previous = candidate.current;
          candidate.current = null;
          setCanInstall(false);
          await previous?.close();
          const update = await checkSignedUpdate({ timeout: 12000 });
          const version = newerStableVersion(current, update?.version);
          if (update && version && (!next || next === version)) {
            candidate.current = update;
            next = version;
            setCanInstall(true);
          } else { await update?.close(); }
          feedChecked = true;
        } catch { /* A release may be public before its signed updater assets are attached. */ }
      }
      if (feedChecked) {
        if (!next) {
          await candidate.current?.close().catch(() => {});
          candidate.current = null;
          setCanInstall(false);
        }
        setLatest(next);
        setNotice(next ? 'Version ' + next + ' is available.' : 'You’re up to date.');
      } else if (manual) setNotice('Could not check for updates. Try again or open GitHub.');
    } catch {
      if (manual) setNotice('Could not check for updates. Try again or open GitHub.');
    } finally { acting.current = false; setBusy(false); }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const startup = window.setTimeout(() => void check(), 3500);
    const periodic = window.setInterval(() => void check(), POLL_INTERVAL);
    return () => { clearTimeout(startup); clearInterval(periodic); void candidate.current?.close().catch(() => {}); };
  }, [check, enabled]);

  const openDownloads = async () => {
    try { await invoke('open_companion_releases'); }
    catch { setNotice('Could not open GitHub. Try again.'); }
  };
  const install = async () => {
    const update = candidate.current;
    if (acting.current || !update) return;
    acting.current = true;
    setBusy(true);
    setNotice('Downloading the signed update…');
    let received = 0;
    let total: number | undefined;
    try {
      await update.downloadAndInstall(event => {
        if (event.event === 'Started') total = event.data.contentLength;
        if (event.event === 'Progress') {
          received += event.data.chunkLength;
          if (total) setNotice('Downloading update… ' + Math.min(100, Math.floor(100 * received / total)) + '%');
        }
        if (event.event === 'Finished') setNotice('Verifying and installing the update…');
      });
    } catch { setNotice('Could not install safely. Try again or open GitHub.'); }
    finally { acting.current = false; setBusy(false); }
  };

  return { enabled, installed, latest, showBadge: Boolean(latest && dismissed !== latest), canInstall, busy, notice,
    check, openDownloads, install, dismiss: () => setDismissed(latest) };
}

export type CompanionUpdateState = ReturnType<typeof useCompanionUpdates>;
