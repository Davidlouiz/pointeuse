import type { CellValue } from './schema';

const DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files';
const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const SPREADSHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const APP_PROPERTY = 'pointeuse';
const APP_PROPERTY_VALUE = '1';

export class GoogleApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'GoogleApiError';
  }
}

export interface TokenProvider {
  getToken(): Promise<string>;
  forceRefresh(): Promise<string>;
}

export interface SpreadsheetInfo {
  sheets: Array<{ title: string; sheetId: number }>;
}

interface FetchOptions {
  method?: string;
  body?: unknown;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GoogleApi {
  constructor(private readonly tokens: TokenProvider) {}

  private async request<T>(url: string, options: FetchOptions = {}, attempt = 0): Promise<T> {
    let token = await this.tokens.getToken();
    let response = await fetch(url, {
      method: options.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });

    if (response.status === 401 && attempt === 0) {
      token = await this.tokens.forceRefresh();
      response = await fetch(url, {
        method: options.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      });
    }

    if ((response.status === 429 || response.status >= 500) && attempt < 2) {
      await sleep(600 * (attempt + 1));
      return this.request<T>(url, options, attempt + 1);
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new GoogleApiError(
        `Google API ${response.status} : ${text.slice(0, 300) || response.statusText}`,
        response.status,
      );
    }
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
  }

  async findSpreadsheet(): Promise<string | null> {
    const params = new URLSearchParams({
      q: `trashed = false and mimeType = '${SPREADSHEET_MIME}' and appProperties has { key='${APP_PROPERTY}' and value='${APP_PROPERTY_VALUE}' }`,
      fields: 'files(id,name,createdTime)',
      pageSize: '10',
      spaces: 'drive',
      orderBy: 'createdTime',
    });
    const result = await this.request<{ files?: Array<{ id: string }> }>(`${DRIVE_FILES}?${params.toString()}`);
    const file = result.files?.[0];
    return file ? file.id : null;
  }

  async createSpreadsheet(name = 'Pointeuse'): Promise<string> {
    const result = await this.request<{ id: string }>(`${DRIVE_FILES}?fields=id`, {
      method: 'POST',
      body: {
        name,
        mimeType: SPREADSHEET_MIME,
        appProperties: { [APP_PROPERTY]: APP_PROPERTY_VALUE },
      },
    });
    return result.id;
  }

  async getSpreadsheet(spreadsheetId: string): Promise<SpreadsheetInfo> {
    const result = await this.request<{
      sheets?: Array<{ properties?: { title?: string; sheetId?: number } }>;
    }>(`${SHEETS_API}/${spreadsheetId}?fields=sheets.properties`);
    return {
      sheets: (result.sheets ?? [])
        .map((sheet) => ({
          title: sheet.properties?.title ?? '',
          sheetId: sheet.properties?.sheetId ?? -1,
        }))
        .filter((sheet) => sheet.title !== ''),
    };
  }

  /**
   * Garantit la présence de tous les onglets attendus.
   * Le premier onglet vide créé par Google est renommé plutôt que supprimé.
   */
  async ensureSheets(spreadsheetId: string, titles: readonly string[]): Promise<void> {
    const { sheets } = await this.getSpreadsheet(spreadsheetId);
    const existing = new Set(sheets.map((sheet) => sheet.title));
    const missing = titles.filter((title) => !existing.has(title));
    if (missing.length === 0) return;

    const requests: unknown[] = [];
    let defaultSheetId: number | null = null;
    if (!existing.has(titles[0] ?? 'Configuration')) {
      const defaultSheet = sheets.find((sheet) => sheet.title === 'Sheet1' || sheet.title === 'Feuille 1');
      if (defaultSheet) defaultSheetId = defaultSheet.sheetId;
    }

    let pending = missing;
    if (defaultSheetId !== null && pending.length > 0) {
      const [first, ...rest] = pending;
      requests.push({
        updateSheetProperties: {
          properties: { sheetId: defaultSheetId, title: first },
          fields: 'title',
        },
      });
      pending = rest;
    }
    for (const title of pending) {
      requests.push({ addSheet: { properties: { title } } });
    }
    if (requests.length > 0) {
      await this.request(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
        method: 'POST',
        body: { requests },
      });
    }
  }

  async getValues(spreadsheetId: string, range: string): Promise<CellValue[][]> {
    const encoded = encodeURIComponent(range);
    const result = await this.request<{ values?: CellValue[][] }>(
      `${SHEETS_API}/${spreadsheetId}/values/${encoded}?valueRenderOption=UNFORMATTED_VALUE`,
    );
    return result.values ?? [];
  }

  async updateValues(spreadsheetId: string, range: string, values: CellValue[][]): Promise<void> {
    const encoded = encodeURIComponent(range);
    await this.request(`${SHEETS_API}/${spreadsheetId}/values/${encoded}?valueInputOption=RAW`, {
      method: 'PUT',
      body: { range, majorDimension: 'ROWS', values },
    });
  }

  async clearValues(spreadsheetId: string, sheetName: string): Promise<void> {
    const encoded = encodeURIComponent(`${sheetName}!A1:ZZ`);
    await this.request(`${SHEETS_API}/${spreadsheetId}/values/${encoded}:clear`, { method: 'POST' });
  }

  async appendValues(spreadsheetId: string, sheetName: string, values: CellValue[][]): Promise<void> {
    const encoded = encodeURIComponent(`${sheetName}!A1`);
    await this.request(
      `${SHEETS_API}/${spreadsheetId}/values/${encoded}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      { method: 'POST', body: { values } },
    );
  }
}
