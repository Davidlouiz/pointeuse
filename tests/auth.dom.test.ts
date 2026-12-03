import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleAuth } from '../src/auth/google';

type Behavior = 'silent' | 'callback' | 'error' | 'hang';

let behavior: Behavior;

beforeEach(() => {
  behavior = 'hang';
  sessionStorage.clear();
  vi.useFakeTimers();
  Object.defineProperty(window, 'google', {
    configurable: true,
    value: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            callback: (response: Record<string, unknown>) => void;
            error_callback?: (error: unknown) => void;
          }) {
            return {
              requestAccessToken() {
                if (behavior === 'callback') {
                  config.callback({ access_token: 'token-1', expires_in: 3600 });
                } else if (behavior === 'error') {
                  config.error_callback?.({ type: 'popup_failed_to_open' });
                }
              },
            };
          },
          revoke() {},
        },
      },
    },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ sub: 'sub-1', email: 'david@example.com', name: 'David' }),
    })),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('renouvellement silencieux', () => {
  it('échoue au lieu d’attendre indéfiniment une popup bloquée', async () => {
    const auth = new GoogleAuth('client-id');
    const pending = auth.refreshSilently();
    const assertion = expect(pending).rejects.toThrow(/bloquée/);
    await vi.advanceTimersByTimeAsync(12_000);
    await assertion;
    expect(auth.profile).toBeNull();
  });

  it('aboutit quand Google répond', async () => {
    behavior = 'callback';
    const auth = new GoogleAuth('client-id');
    const session = await auth.refreshSilently();
    expect(session.accessToken).toBe('token-1');
    expect(session.profile.email).toBe('david@example.com');
  });

  it('remonte le refus de Google', async () => {
    behavior = 'error';
    const auth = new GoogleAuth('client-id');
    await expect(auth.refreshSilently()).rejects.toThrow(/popup_failed_to_open/);
  });
});

describe('chargement du script Google', () => {
  it('réessaie après un échec réseau au lieu de mémoriser l’échec', async () => {
    vi.resetModules();
    Object.defineProperty(window, 'google', { configurable: true, value: undefined });
    const { loadGoogleScript } = await import('../src/auth/google');

    const first = loadGoogleScript();
    const script = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    expect(script).not.toBeNull();
    script!.dispatchEvent(new Event('error'));
    await expect(first).rejects.toThrow(/impossible/);

    const second = loadGoogleScript();
    Object.defineProperty(window, 'google', {
      configurable: true,
      value: { accounts: { oauth2: {} } },
    });
    script!.dispatchEvent(new Event('load'));
    await expect(second).resolves.toBeUndefined();
  });
});

describe('session conservée pour l’onglet', () => {
  it('restaure le jeton après un rechargement, sans popup', async () => {
    behavior = 'callback';
    const first = new GoogleAuth('client-id');
    const session = await first.refreshSilently();

    behavior = 'hang';
    const reloaded = new GoogleAuth('client-id');
    expect(reloaded.restore(session.profile)).toBe(true);
    expect(await reloaded.ensureToken()).toBe('token-1');
    expect(reloaded.profile?.email).toBe('david@example.com');
  });

  it('ignore un jeton expiré', async () => {
    behavior = 'callback';
    const first = new GoogleAuth('client-id');
    const session = await first.refreshSilently();
    await vi.advanceTimersByTimeAsync(3_600_000);

    const reloaded = new GoogleAuth('client-id');
    expect(reloaded.restore(session.profile)).toBe(false);
  });

  it('efface le jeton conservé à la déconnexion', async () => {
    behavior = 'callback';
    const auth = new GoogleAuth('client-id');
    const session = await auth.refreshSilently();
    auth.signOut();

    expect(auth.restore(session.profile)).toBe(false);
  });
});
