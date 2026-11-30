import { afterEach, describe, expect, it, vi } from 'vitest';
import { GoogleApi, GoogleApiError } from '../src/sync/api';

interface Call {
  url: string;
  init: RequestInit | undefined;
}

function installFetch(handler: (call: Call, index: number) => Response): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const call = { url: String(url), init };
      calls.push(call);
      return handler(call, calls.length - 1);
    }),
  );
  return calls;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const tokens = {
  getToken: async () => 'token-1',
  forceRefresh: async () => 'token-2',
};

describe('client Google', () => {
  it('renomme la première feuille et crée les onglets manquants', async () => {
    const calls = installFetch((_call, index) => {
      if (index === 0) {
        return jsonResponse({ sheets: [{ properties: { title: 'Sheet1', sheetId: 0 } }] });
      }
      return jsonResponse({});
    });

    const api = new GoogleApi(tokens);
    await api.ensureSheets('spreadsheet-1', ['Configuration', 'Pointages']);

    expect(calls).toHaveLength(2);
    const body = JSON.parse(String(calls[1]!.init?.body)) as {
      requests: Array<Record<string, unknown>>;
    };
    expect(body.requests[0]).toEqual({
      updateSheetProperties: { properties: { sheetId: 0, title: 'Configuration' }, fields: 'title' },
    });
    expect(body.requests[1]).toEqual({ addSheet: { properties: { title: 'Pointages' } } });
  });

  it('ne modifie rien quand tous les onglets existent', async () => {
    const calls = installFetch(() =>
      jsonResponse({
        sheets: [{ properties: { title: 'Configuration', sheetId: 0 } }, { properties: { title: 'Pointages', sheetId: 1 } }],
      }),
    );
    const api = new GoogleApi(tokens);
    await api.ensureSheets('spreadsheet-1', ['Configuration', 'Pointages']);
    expect(calls).toHaveLength(1);
  });

  it('recherche le classeur de l’application avec une propriété dédiée', async () => {
    const calls = installFetch(() => jsonResponse({ files: [{ id: 'abc' }] }));
    const api = new GoogleApi(tokens);
    const found = await api.findSpreadsheet();
    expect(found).toBe('abc');
    const url = new URL(calls[0]!.url);
    expect(url.searchParams.get('q')).toContain("appProperties has { key='pointeuse'");
    expect(url.searchParams.get('q')).toContain("mimeType = 'application/vnd.google-apps.spreadsheet'");
  });

  it('renouvelle le jeton après un 401', async () => {
    let refreshCalls = 0;
    const calls = installFetch((_call, index) => {
      if (index === 0) return jsonResponse({ error: 'expired' }, 401);
      return jsonResponse({ id: 'created' });
    });
    const api = new GoogleApi({
      getToken: async () => 'expired-token',
      forceRefresh: async () => {
        refreshCalls += 1;
        return 'fresh-token';
      },
    });
    const id = await api.createSpreadsheet();
    expect(id).toBe('created');
    expect(refreshCalls).toBe(1);
    expect(calls).toHaveLength(2);
    const headers = calls[1]!.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer fresh-token');
  });

  it('expose le statut HTTP dans l’erreur', async () => {
    installFetch(() => jsonResponse({ error: 'forbidden' }, 403));
    const api = new GoogleApi(tokens);
    await expect(api.getSpreadsheet('x')).rejects.toBeInstanceOf(GoogleApiError);
    await expect(api.getSpreadsheet('x')).rejects.toMatchObject({ status: 403 });
  });

  it('lit et écrit les valeurs d’un onglet', async () => {
    const calls = installFetch((call) => {
      if (call.init?.method === 'PUT') return jsonResponse({});
      return jsonResponse({ values: [['a', 'b']] });
    });
    const api = new GoogleApi(tokens);
    const values = await api.getValues('sheet', 'Pointages');
    expect(values).toEqual([['a', 'b']]);
    await api.updateValues('sheet', 'Pointages!A1', [['x']]);
    const putCall = calls.find((call) => call.init?.method === 'PUT');
    expect(putCall).toBeDefined();
    expect(String(putCall!.url)).toContain('valueInputOption=RAW');
    expect(JSON.parse(String(putCall!.init?.body))).toMatchObject({
      range: 'Pointages!A1',
      values: [['x']],
    });
  });
});
