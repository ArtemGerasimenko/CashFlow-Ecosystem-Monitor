let deferredInstallPrompt = null;
const installButton = document.getElementById('installApp');
const themeMeta = document.getElementById('themeColorMeta');
const themeToggle = document.getElementById('themeToggle');
const root = document.documentElement;

const INSTALL_MARKER_KEY = 'cashflow-monitor-pwa-installed-v1';

function isStandaloneMode() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true;
}

function hasSavedInstallationMarker() {
  try { return localStorage.getItem(INSTALL_MARKER_KEY) === '1'; }
  catch (_) { return false; }
}

function rememberInstalled() {
  try { localStorage.setItem(INSTALL_MARKER_KEY, '1'); } catch (_) {}
}

async function detectInstalledApp() {
  // An installed PWA can reliably identify itself when launched from its icon.
  // Save that fact so a normal Chrome tab on the same origin can hide the button too.
  if (isStandaloneMode()) {
    rememberInstalled();
    return true;
  }
  if (hasSavedInstallationMarker()) return true;

  // Use the browser's related-apps API when it is available.
  if (typeof navigator.getInstalledRelatedApps === 'function') {
    try {
      const apps = await navigator.getInstalledRelatedApps();
      if (apps.some(app => app.platform === 'webapp')) {
        rememberInstalled();
        return true;
      }
    } catch (_) {}
  }
  return false;
}

async function updateInstallButton() {
  if (!installButton) return;
  installButton.hidden = await detectInstalledApp();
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
  rememberInstalled();
  updateInstallButton();
});
installButton?.addEventListener('click', async () => {
  if (!deferredInstallPrompt) {
    const message = 'Чтобы установить CashFlow Monitor, откройте меню браузера (⋮) и выберите «Установить приложение» или «Добавить на главный экран». Если такого пункта нет, откройте сайт через Chrome и повторите попытку.';
    window.alert(message);
    return;
  }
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

window.addEventListener('pageshow', updateInstallButton);
document.addEventListener('visibilitychange', () => { if (!document.hidden) updateInstallButton(); });
