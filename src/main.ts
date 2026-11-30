import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { GoogleAuth } from './auth/google';
import { loadConfig } from './config';
import { LocalStore } from './store/db';
import { Repository } from './store/repository';
import { GoogleApi } from './sync/api';
import { SyncEngine } from './sync/sync';
import { App, loadStoredProfile } from './ui/app';

function showFatal(root: HTMLElement, message: string): void {
  root.innerHTML = '';
  const paragraph = document.createElement('p');
  paragraph.className = 'boot';
  paragraph.textContent = message;
  root.appendChild(paragraph);
}

function showUpdateBanner(reload: () => Promise<void>): void {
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
  button.addEventListener('click', () => void reload());

  banner.append(text, button);
  document.body.appendChild(banner);

  // Réserve la hauteur de la bannière dans le défilement pour ne rien masquer.
  const reserveSpace = (): void => {
    const space = `${Math.ceil(banner.offsetHeight) + 12}px`;
    document.documentElement.style.setProperty('--update-banner-space', space);
  };
  reserveSpace();
  window.addEventListener('resize', reserveSpace, { passive: true });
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

    const app = new App(root, repo, config, auth, syncEngine, storedProfile);
    app.start();

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh: () => {
        showUpdateBanner(async () => {
          await updateSW(true);
        });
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
