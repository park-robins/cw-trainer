import { audioRunning, installAudioKeepAlive, onAudioState, player, resetAudio } from './audio';
import { requestSync, runSync, toneOpts } from './state';
import { initCopyView } from './views/copy';
import { initIcrView } from './views/icr';
import { initProgressView } from './views/progress';
import { initSettingsView } from './views/settings';
import { initSyncView } from './views/sync';
import { initSendView } from './views/send';

const tabs = document.querySelectorAll<HTMLButtonElement>('#tabs button');
tabs.forEach((btn) => {
  btn.addEventListener('click', () => {
    player.stop();
    (document.activeElement as HTMLElement | null)?.blur(); // e.g. leave Copy's text box so paddle keys work
    tabs.forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${btn.dataset.tab}`));
    document.dispatchEvent(new CustomEvent('tabchange', { detail: btn.dataset.tab }));
  });
});

initCopyView();
initIcrView();
initProgressView();
initSettingsView();
initSyncView();
initSendView();

// Sync on open, when returning to the app, and when connectivity comes back.
void runSync();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') requestSync(0);
});
window.addEventListener('online', () => requestSync(0));

// Sound: wake audio on any tap, show a "tap to turn sound on" bar while it's off, offer a hard reset.
installAudioKeepAlive();
const soundBar = document.getElementById('sound-bar')!;
let everStarted = false;
let soundTapped = false;
const renderSound = () => {
  if (audioRunning()) everStarted = true;
  // Before the first tap audio is always off; only nag once it has worked and then dropped,
  // or if the first taps didn't bring it up.
  soundBar.classList.toggle('hidden', audioRunning() || (!everStarted && !soundTapped));
};
document.addEventListener('pointerup', () => {
  soundTapped = true;
  setTimeout(renderSound, 400); // give resume() a moment before deciding sound is stuck
}, { capture: true, passive: true });
onAudioState(renderSound);
// Audio is released whenever the app is hidden and rebuilt on the first tap back, so don't nag on return.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') everStarted = soundTapped = false;
  renderSound();
});
const doReset = () => {
  resetAudio(toneOpts());
  setTimeout(renderSound, 400);
};
soundBar.onclick = doReset;
document.getElementById('sound-reset')!.onclick = doReset;

// Updates. The service worker activates new versions by itself; when one takes over we offer a
// one-tap reload rather than reloading under you mid-session. We also check for updates every time
// the app is opened or brought back (iOS otherwise needs a couple of full relaunches).
const updateBar = document.getElementById('update-bar')!;
updateBar.onclick = () => location.reload();
document.getElementById('app-version')!.textContent = `Version ${__APP_VERSION__}`;

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) updateBar.classList.remove('hidden'); // first install isn't an "update"
  });
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void reg.update();
    });
  });
}

// iOS Safari ignores user-scalable=no for pinch; block the gesture events directly.
for (const ev of ['gesturestart', 'gesturechange'] as const) {
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
}
