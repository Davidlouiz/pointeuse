export interface AppConfig {
  googleClientId: string;
  appName: string;
  version: string;
}

const EMPTY: AppConfig = { googleClientId: '', appName: 'Pointeuse', version: '1.0.0' };

/**
 * Configuration publique de l'application.
 * Le client OAuth est public par nature : aucun secret n'est présent ici.
 */
export async function loadConfig(): Promise<AppConfig> {
  try {
    const response = await fetch(new URL('config.json', document.baseURI).toString(), {
      cache: 'no-cache',
    });
    if (!response.ok) return EMPTY;
    const payload = (await response.json()) as Partial<AppConfig>;
    return {
      googleClientId: typeof payload.googleClientId === 'string' ? payload.googleClientId.trim() : '',
      appName: typeof payload.appName === 'string' && payload.appName ? payload.appName : EMPTY.appName,
      version: typeof payload.version === 'string' ? payload.version : EMPTY.version,
    };
  } catch {
    return EMPTY;
  }
}

const ALLOWED_KEY = 'pointeuse.allowedEmails';

/** Liste locale d'adresses autorisées (null = tous les comptes). */
export function loadAllowedEmails(): string[] | null {
  try {
    const value = localStorage.getItem(ALLOWED_KEY);
    if (!value) return null;
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return null;
    const emails = parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
    return emails.length > 0 ? emails : null;
  } catch {
    return null;
  }
}

export function saveAllowedEmails(emails: string[] | null): void {
  if (!emails || emails.length === 0) localStorage.removeItem(ALLOWED_KEY);
  else localStorage.setItem(ALLOWED_KEY, JSON.stringify(emails));
}
