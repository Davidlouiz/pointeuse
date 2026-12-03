import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoogleAuth, GoogleProfile, GoogleSession } from '../src/auth/google';
import type { AppConfig } from '../src/config';
import { LocalStore } from '../src/store/db';
import { Repository } from '../src/store/repository';
import type { SyncEngine } from '../src/sync/sync';
import { App } from '../src/ui/app';

const config: AppConfig = { googleClientId: 'client-id', appName: 'Pointeuse', version: '1.1.0' };
const profile: GoogleProfile = {
  sub: 'sub-1',
  email: 'david@example.com',
  name: 'David',
  picture: null,
};

let store: LocalStore;
let repo: Repository;

beforeEach(async () => {
  store?.close();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('pointeuse');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
  store = new LocalStore();
  repo = new Repository(store);
  await repo.load('g:sub-1');
  document.body.innerHTML = '<div id="app"></div>';
});

afterEach(() => {
  store?.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('reconnexion silencieuse', () => {
  it('retente sans interaction au retour en ligne puis synchronise', async () => {
    vi.useFakeTimers();
    let currentProfile: GoogleProfile | null = null;
    let attempts = 0;
    const session: GoogleSession = { accessToken: 'token-1', expiresAt: Date.now() + 3_600_000, profile };
    const refreshSilently = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('hors ligne');
      currentProfile = profile;
      return session;
    });
    const auth = {
      get profile() {
        return currentProfile;
      },
      restore: vi.fn(() => false),
      refreshSilently,
      signIn: vi.fn(),
      signOut: vi.fn(() => {
        currentProfile = null;
      }),
    } as unknown as GoogleAuth;
    const sync = vi.fn(async () => {});
    const engine = { sync } as unknown as SyncEngine;
    const root = document.querySelector<HTMLElement>('#app')!;
    const app = new App(root, repo, config, auth, engine, profile);

    app.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(repo.sync().status).toBe('auth-required');

    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(5_000);
    await vi.advanceTimersByTimeAsync(10);

    expect(refreshSilently).toHaveBeenCalledTimes(2);
    expect(sync).toHaveBeenCalled();
    expect(repo.sync().status).toBe('synced');
    app.stop();
  });
});
