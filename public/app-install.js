let deferredInstallPrompt = null;
const installButton = document.getElementById('installApp');
const themeMeta = document.getElementById('themeColorMeta');
const themeToggle = document.getElementById('themeToggle');
const root = document.documentElement;

function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
function updateInstallButton() {
  if (!installButton) return;
  installButton.hidden = isInstalled() || !deferredInstallPrompt;
}
function applyTheme(theme, persist = false) {
  const selected = theme === 'light' ? 'light' : 'dark';
  root.dataset.theme = selected;
  if (themeToggle) {
    themeToggle.textContent = selected === 'dark' ? '☼' : '◐';
    themeToggle.setAttribute('aria-label', selected === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
    themeToggle.title = selected === 'dark' ? 'Светлая тема' : 'Тёмная тема';
  }
  if (themeMeta) themeMeta.content = selected === 'dark' ? '#11151b' : '#eef0f3';
  if (persist) {
    try { localStorage.setItem('cashflow-monitor-theme', selected); } catch (_) {}
  }
}
let initialTheme = 'dark';
try {
  const saved = localStorage.getItem('cashflow-monitor-theme');
  if (saved === 'light' || saved === 'dark') initialTheme = saved;
} catch (_) {}
applyTheme(initialTheme);
themeToggle?.addEventListener('click', () => applyTheme(root.dataset.theme === 'dark' ? 'light' : 'dark', true));

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallButton();
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  updateInstallButton();
});
installButton?.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  updateInstallButton();
});
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      await registration.update();
    } catch (error) {
      console.warn('PWA offline support unavailable:', error);
    }
  });
}
updateInstallButton();
