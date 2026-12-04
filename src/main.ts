import { player } from './audio';
import { initCopyView } from './views/copy';
import { initIcrView } from './views/icr';
import { initProgressView } from './views/progress';
import { initSettingsView } from './views/settings';

const tabs = document.querySelectorAll<HTMLButtonElement>('#tabs button');
tabs.forEach((btn) => {
  btn.addEventListener('click', () => {
    player.stop();
    tabs.forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${btn.dataset.tab}`));
  });
});

initCopyView();
initIcrView();
initProgressView();
initSettingsView();
