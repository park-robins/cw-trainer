import { $ } from '../dom';
import { onSyncStatus, runSync, syncStatus } from '../state';
import { loadSyncConfig, saveSyncConfig, TOKEN_URL } from '../sync';

export function initSyncView(): void {
  const setup = $('sync-setup');
  const connected = $('sync-connected');
  const tokenInput = $<HTMLInputElement>('sync-token');
  const status = $('sync-status');
  $<HTMLAnchorElement>('token-link').href = TOKEN_URL;

  function render(): void {
    const on = loadSyncConfig() !== null;
    setup.classList.toggle('hidden', on);
    connected.classList.toggle('hidden', !on);
    status.className = 'status ' + (syncStatus.state === 'error' ? 'poor' : syncStatus.state === 'ok' ? 'good' : '');
    status.textContent = on ? syncStatus.message || 'Connected' : '';
  }

  $('sync-connect').onclick = async () => {
    const token = tokenInput.value.trim();
    if (!token) return;
    saveSyncConfig({ token });
    tokenInput.value = '';
    render();
    await runSync();
    if (syncStatus.state === 'error' && /token/i.test(syncStatus.message)) {
      saveSyncConfig(null); // bad token: drop it so the setup form comes back
      render();
      status.className = 'status poor';
      status.textContent = syncStatus.message;
    }
  };

  $('sync-now').onclick = () => void runSync();

  $('sync-disconnect').onclick = () => {
    if (!confirm('Stop syncing on this device? Your progress stays here and in the gist.')) return;
    saveSyncConfig(null);
    syncStatus.state = 'off';
    syncStatus.message = '';
    render();
  };

  onSyncStatus(render);
  render();
}
