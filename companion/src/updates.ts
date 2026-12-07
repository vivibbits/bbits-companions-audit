import { invoke } from '@tauri-apps/api/core';
import { check, type Update } from '@tauri-apps/plugin-updater';

export function connectUpdates(): void {
  const panel = document.querySelector<HTMLElement>('#app-updates')!;
  const checkButton = document.querySelector<HTMLButtonElement>('#check-updates')!;
  const installButton = document.querySelector<HTMLButtonElement>('#install-update')!;
  const downloadsButton = document.querySelector<HTMLButtonElement>('#view-downloads')!;
  const status = document.querySelector<HTMLElement>('#update-status')!;
  let candidate: Update | null = null;
  let busy = false;

  function setBusy(value: boolean): void {
    busy = value;
    checkButton.disabled = value;
    installButton.disabled = value;
    downloadsButton.disabled = value;
  }

  async function openDownloads(): Promise<void> {
    try {
      await invoke('open_companion_releases');
      status.textContent = 'Opened the Companion downloads page.';
    } catch {
      status.textContent = 'Could not open GitHub. Try again.';
    }
  }

  checkButton.onclick = async () => {
    if (busy) return;
    setBusy(true);
    installButton.hidden = true;
    downloadsButton.hidden = true;
    status.textContent = 'Checking for updates…';
    try {
      await candidate?.close();
      candidate = null;
      if (!(await invoke<boolean>('companion_updates_configured'))) {
        await openDownloads();
        return;
      }
      candidate = await check({ timeout: 15_000 });
      installButton.hidden = !candidate;
      status.textContent = candidate
        ? 'Companion ' + candidate.version + ' is available.'
        : 'You’re up to date.';
    } catch {
      status.textContent = 'Could not check for updates.';
      downloadsButton.hidden = false;
    } finally {
      setBusy(false);
    }
  };

  downloadsButton.onclick = () => { if (!busy) void openDownloads(); };
  installButton.onclick = async () => {
    if (busy || !candidate) return;
    setBusy(true);
    status.textContent = 'Downloading update…';
    try {
      await candidate.downloadAndInstall(event => {
        if (event.event === 'Finished') status.textContent = 'Verifying and installing update…';
      });
    } catch {
      status.textContent = 'Could not install the update. Try again or view downloads.';
      downloadsButton.hidden = false;
    } finally {
      setBusy(false);
    }
  };
  panel.hidden = false;
}
