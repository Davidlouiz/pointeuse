export interface AppConfig {
  googleClientId: string;
  appName: string;
  version: string;
}

const EMPTY: AppConfig = { googleClientId: '', appName: 'Pointeuse', version: '1.0.0' };
const CACHE_KEY = 'pointeuse.config';

function readCachedConfig(): AppConfig | null {
  try {
    const value = localStorage.getItem(CACHE_KEY);
    if (!value) return null;
    const parsed = JSON.parse(value) as Partial<AppConfig>;
    if (typeof parsed.googleClientId !== 'string') return null;
    return {
      googleClientId: parsed.googleClientId,
      appName: typeof parsed.appName === 'string' ? parsed.appName : EMPTY.appName,
      version: typeof parsed.version === 'string' ? parsed.version : EMPTY.version,
    };
  } catch {
    return null;
  }
}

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
    const config: AppConfig = {
      googleClientId: typeof payload.googleClientId === 'string' ? payload.googleClientId.trim() : '',
      appName: typeof payload.appName === 'string' && payload.appName ? payload.appName : EMPTY.appName,
      version: typeof payload.version === 'string' ? payload.version : EMPTY.version,
    };
    // Repli hors connexion : la dernière configuration connue est conservée.
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(config));
    } catch {
      // stockage indisponible : le mode local reste utilisable
    }
    return config;
  } catch {
    return readCachedConfig() ?? EMPTY;
  }
}
