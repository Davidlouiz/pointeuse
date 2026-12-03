import './styles.css';
import './report/monthly.css';
import { registerSW } from 'virtual:pwa-register';
import { GoogleAuth } from './auth/google';
import { loadConfig } from './config';
import { LocalStore } from './store/db';
import { Repository } from './store/repository';
import { GoogleApi } from './sync/api';
import { SyncEngine } from './sync/sync';
import { App, loadStoredProfile, type UpdateCheckResult } from './ui/app';

const SW_INSTALL_TIMEOUT_MS = 10_000;

let updateServiceWorker: ((reloadPage?: boolean) => Promise<void>) | null = null;
let serviceWorkerRegistration: ServiceWorkerRegistration | null = null;
let updateAvailable = false;

function showFatal(root: HTMLElement, message: string): void {
  root.innerHTML = '';
  const paragraph = document.createElement('p');
  paragraph.className = 'boot';
  paragraph.textContent = message;
  root.appendChild(paragraph);
}

function showUpdateBanner(): void {
  // `onNeedRefresh` peut se déclencher plusieurs fois : une seule bannière suffit.
  if (document.querySelector('[data-update-banner]')) return;
  const banner = document.createElement('div');
  banner.className = 'banner update-banner';
  banner.dataset.updateBanner = '';
  banner.innerHTML = '';

  const text = document.createElement('span');
  text.className = 'grow';
  text.textContent = 'Une nouvelle version est disponible.';

  const button = document.createElement('button');
  button.className = 'btn btn-secondary btn-small';
  button.textContent = 'Mettre à jour';
  button.addEventListener('click', () => void updateServiceWorker?.(true));

  banner.append(text, button);

  // Sous l'en-tête et dans le flux : le contenu est poussé, jamais recouvert.
  const appbar = document.querySelector('.appbar');
  if (appbar) appbar.after(banner);
  else document.body.prepend(banner);
}

/** Attend qu'un service worker fraîchement installé passe à l'état « en attente ». */
async function waitForWaitingWorker(registration: ServiceWorkerRegistration): Promise<boolean> {
  if (registration.waiting) return true;
  const worker = registration.installing;
  if (!worker) return false;
  return new Promise((resolve) => {
    const finish = (installed: boolean) => {
      window.clearTimeout(timer);
      worker.removeEventListener('statechange', onChange);
      resolve(installed || Boolean(registration.waiting));
    };
    const onChange = () => {
      if (worker.state === 'installed') finish(true);
      else if (worker.state === 'redundant') finish(false);
    };
    const timer = window.setTimeout(() => finish(worker.state === 'installed'), SW_INSTALL_TIMEOUT_MS);
    worker.addEventListener('statechange', onChange);
    onChange();
  });
}

/** Force une vérification en ligne et signale si une nouvelle version attend. */
async function checkForUpdates(): Promise<UpdateCheckResult> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('La vérification des mises à jour n’est pas prise en charge par ce navigateur.');
  }
  const registration =
    serviceWorkerRegistration ?? (await navigator.serviceWorker.getRegistration()) ?? null;
  if (!registration) {
    throw new Error('Le service hors connexion n’est pas encore actif : rechargez l’application.');
  }
  if (updateAvailable || registration.waiting) {
    updateAvailable = true;
    showUpdateBanner();
    return 'available';
  }
  // Une vérification est déjà en cours : on attend son issue sans relancer `update()`,
  // qui échouerait tant que l'installation n'est pas terminée.
  if (registration.installing) {
    if (navigator.serviceWorker.controller && (await waitForWaitingWorker(registration))) {
      updateAvailable = true;
      showUpdateBanner();
      return 'available';
    }
    return 'up-to-date';
  }

  let found = false;
  const onUpdateFound = () => {
    found = true;
  };
  registration.addEventListener('updatefound', onUpdateFound);
  try {
    await registration.update();
  } catch {
    throw new Error('Impossible de vérifier les mises à jour : vérifiez votre connexion.');
  } finally {
    registration.removeEventListener('updatefound', onUpdateFound);
  }

  // Aucun nouveau service worker : la version en ligne est celle déjà installée.
  if (!found) return updateAvailable || registration.waiting ? 'available' : 'up-to-date';
  if (await waitForWaitingWorker(registration)) {
    updateAvailable = true;
    showUpdateBanner();
    return 'available';
  }
  return 'up-to-date';
}

async function bootstrap(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;

  if (typeof indexedDB === 'undefined') {
    showFatal(root, 'Ce navigateur ne prend pas en charge IndexedDB, requis pour le stockage local.');
    return;
  }

  try {
    const config = await loadConfig();
    const store = new LocalStore();
    await store.open();
    const repo = new Repository(store);

    const storedProfile = loadStoredProfile();
    await repo.load(storedProfile ? `g:${storedProfile.sub}` : 'local');

    const auth = config.googleClientId
      ? new GoogleAuth(config.googleClientId, storedProfile?.email ?? null)
      : null;
    const api = auth
      ? new GoogleApi({
          getToken: () => auth.ensureToken(),
          forceRefresh: () => auth.forceRefresh(),
        })
      : null;
    const syncEngine = api ? new SyncEngine(repo, api) : null;

    const app = new App(root, repo, config, auth, syncEngine, storedProfile, checkForUpdates);
    app.start();

    updateServiceWorker = registerSW({
      immediate: true,
      onRegisteredSW: (_swUrl, registration) => {
        serviceWorkerRegistration = registration ?? null;
      },
      onNeedRefresh: () => {
        updateAvailable = true;
        showUpdateBanner();
      },
      onOfflineReady: () => {
        // Rien à signaler : l'application est utilisable hors connexion.
      },
    });

    window.addEventListener('unhandledrejection', (event) => {
      console.error('Promesse rejetée non gérée', event.reason);
    });
  } catch (error) {
    console.error(error);
    showFatal(
      root,
      `Impossible de démarrer l’application : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
    );
  }
}

void bootstrap();
