/**
 * Authentification Google Identity Services (modèle « token », sans secret).
 *
 * Le jeton d'accès vit en mémoire et, pour survivre à un rechargement, dans le
 * `sessionStorage` de l'onglet (effacé à la fermeture de l'onglet, jamais
 * partagé entre onglets). Si aucun jeton valable n'est retrouvé, l'application
 * tente un renouvellement silencieux ; si Google exige une interaction,
 * l'utilisateur est invité à se reconnecter sans perdre ses données locales.
 */

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.file',
].join(' ');

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string | null;
  picture: string | null;
}

export interface GoogleSession {
  accessToken: string;
  expiresAt: number;
  profile: GoogleProfile;
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken(options?: { prompt?: string; hint?: string }): void;
}

interface GoogleOauth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: unknown) => void;
  }): TokenClient;
  revoke(token: string, done?: () => void): void;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOauth2 } };
  }
}

const GIS_SCRIPT = 'https://accounts.google.com/gsi/client';
const USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
/** Marge avant expiration pour éviter un appel avec un jeton expiré. */
const EXPIRY_MARGIN_MS = 60_000;
/**
 * Délai maximal d'une tentative silencieuse : lorsqu'une popup est bloquée par
 * le navigateur, Google Identity Services ne rappelle jamais son client et la
 * promesse resterait en attente indéfiniment (l'écran afficherait « Local »
 * sans jamais inviter à se reconnecter).
 */
const SILENT_TIMEOUT_MS = 12_000;
const SESSION_KEY = 'pointeuse.google-token';

interface StoredToken {
  accessToken: string;
  expiresAt: number;
}

function readStoredToken(): StoredToken | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredToken>;
    if (typeof parsed.accessToken !== 'string' || typeof parsed.expiresAt !== 'number') return null;
    return { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

function writeStoredToken(token: StoredToken | null): void {
  try {
    if (token) sessionStorage.setItem(SESSION_KEY, JSON.stringify(token));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Stockage indisponible (navigation privée stricte) : la session reste en mémoire.
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

let scriptPromise: Promise<void> | null = null;

export function loadGoogleScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Environnement navigateur requis'));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT}"]`);
    const script = existing ?? document.createElement('script');
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener(
      'error',
      () => {
        // Autorise une nouvelle tentative lorsque le réseau revient.
        scriptPromise = null;
        reject(new Error('Chargement de Google Identity Services impossible'));
      },
      { once: true },
    );
    if (!existing) {
      script.src = GIS_SCRIPT;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  });
  return scriptPromise;
}

export class GoogleAuth {
  private session: GoogleSession | null = null;
  private pendingProfile: Promise<GoogleProfile> | null = null;

  constructor(
    private readonly clientId: string,
    private readonly cookieHintEmail: string | null = null,
  ) {}

  get current(): GoogleSession | null {
    return this.session;
  }

  get profile(): GoogleProfile | null {
    return this.session?.profile ?? null;
  }

  private async requestToken(
    prompt: '' | 'consent' | 'select_account',
  ): Promise<{ accessToken: string; expiresInSeconds: number }> {
    await loadGoogleScript();
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) throw new Error('Google Identity Services indisponible');
    return new Promise((resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: this.clientId,
        scope: GOOGLE_SCOPES,
        callback: (response) => {
          if (response.error || !response.access_token) {
            reject(new Error(response.error_description ?? response.error ?? 'Autorisation refusée'));
            return;
          }
          resolve({
            accessToken: response.access_token,
            expiresInSeconds: Number(response.expires_in ?? 3600),
          });
        },
        error_callback: (error) => {
          const type = (error as { type?: string })?.type ?? 'unknown';
          reject(new Error(`Connexion Google impossible (${type})`));
        },
      });
      const options: { prompt: string; hint?: string } = { prompt };
      if (prompt === '' && this.cookieHintEmail) options.hint = this.cookieHintEmail;
      client.requestAccessToken(options);
    });
  }

  private async fetchProfile(accessToken: string): Promise<GoogleProfile> {
    const response = await fetch(USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) throw new Error(`Profil Google indisponible (${response.status})`);
    const payload = (await response.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
    };
    if (!payload.sub || !payload.email) throw new Error('Profil Google incomplet');
    return {
      sub: payload.sub,
      email: payload.email,
      name: payload.name ?? null,
      picture: payload.picture ?? null,
    };
  }

  private async establish(accessToken: string, expiresInSeconds: number): Promise<GoogleSession> {
    this.pendingProfile ??= this.fetchProfile(accessToken);
    const profile = await this.pendingProfile;
    this.pendingProfile = null;
    this.session = {
      accessToken,
      expiresAt: Date.now() + Math.max(0, expiresInSeconds - EXPIRY_MARGIN_MS / 1000) * 1000,
      profile,
    };
    writeStoredToken({ accessToken: this.session.accessToken, expiresAt: this.session.expiresAt });
    return this.session;
  }

  /**
   * Réutilise le jeton conservé pour cet onglet, sans repasser par Google.
   * Évite de dépendre d'une popup (souvent bloquée) à chaque rechargement.
   */
  restore(profile: GoogleProfile | null): boolean {
    const stored = readStoredToken();
    if (!stored || stored.expiresAt <= Date.now()) {
      writeStoredToken(null);
      return false;
    }
    const known = profile ?? this.session?.profile ?? null;
    if (!known) return false;
    this.session = { accessToken: stored.accessToken, expiresAt: stored.expiresAt, profile: known };
    return true;
  }

  /** Connexion interactive (consentement explicite). */
  async signIn(options: { silent?: boolean } = {}): Promise<GoogleSession> {
    const session = options.silent
      ? await this.requestSilentToken()
      : await this.requestToken('select_account');
    return this.establish(session.accessToken, session.expiresInSeconds);
  }

  /** Renouvellement silencieux, sans interaction utilisateur. */
  async refreshSilently(): Promise<GoogleSession> {
    const session = await this.requestSilentToken();
    return this.establish(session.accessToken, session.expiresInSeconds);
  }

  /** Jeton silencieux borné dans le temps (voir SILENT_TIMEOUT_MS). */
  private requestSilentToken(): Promise<{ accessToken: string; expiresInSeconds: number }> {
    return withTimeout(
      this.requestToken(''),
      SILENT_TIMEOUT_MS,
      'Connexion Google silencieuse impossible : la fenêtre a été bloquée par le navigateur.',
    );
  }

  /** Jeton valide, renouvelé si nécessaire. Lève une erreur si une interaction est requise. */
  async ensureToken(): Promise<string> {
    if (this.session && this.session.expiresAt > Date.now()) return this.session.accessToken;
    const session = await this.refreshSilently();
    return session.accessToken;
  }

  /** Nouveau jeton demandé à la suite d'un 401 distant. */
  async forceRefresh(): Promise<string> {
    const session = await this.refreshSilently();
    return session.accessToken;
  }

  signOut(): void {
    const token = this.session?.accessToken;
    this.session = null;
    this.pendingProfile = null;
    writeStoredToken(null);
    if (token && window.google?.accounts?.oauth2) {
      window.google.accounts.oauth2.revoke(token);
    }
  }

  /** Le jeton est-il encore valablement utilisable ? */
  hasValidToken(): boolean {
    return Boolean(this.session && this.session.expiresAt > Date.now());
  }
}
