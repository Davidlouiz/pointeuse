import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleAuth } from '../src/auth/google';

type Behavior = 'silent' | 'callback' | 'error' | 'hang';

let behavior: Behavior;

beforeEach(() => {
  behavior = 'hang';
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
