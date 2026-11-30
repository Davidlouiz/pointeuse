import { formatHoursMinutes, offsetMinutesAt, timeOfInstant } from '../../core/time';
import { DEFAULT_FULL_DAY_SECONDS, DEFAULT_HALF_DAY_SECONDS } from '../../core/types';
import { html, raw, secondsToHmValue, type RawHtml } from '../dom';
import type { UiContext } from '../context';

function accountCard(ctx: UiContext): RawHtml {
  const profile = ctx.auth?.profile ?? null;
  if (profile) {
    return html`<div class="card">
      <div class="card-label">Compte Google</div>
      <div class="account" style="margin-top: 0.6rem">
        <span class="avatar"
          >${profile.picture
            ? raw(`<img src="${profile.picture}" alt="" referrerpolicy="no-referrer" />`)
            : profile.email.slice(0, 1).toUpperCase()}</span
        >
        <div class="grow">
          <div class="row-title">${profile.name ?? profile.email}</div>
          <div class="row-sub">${profile.email}</div>
        </div>
      </div>
      <div style="display: flex; gap: 0.5rem; margin-top: 0.8rem">
        <button class="btn btn-secondary btn-small" data-action="google-signout">Se déconnecter</button>
        ${ctx.data.settings.spreadsheetId
          ? raw(
              `<a class="btn btn-secondary btn-small" href="https://docs.google.com/spreadsheets/d/${encodeURIComponent(
                ctx.data.settings.spreadsheetId,
              )}/edit" target="_blank" rel="noopener noreferrer">Ouvrir le classeur</a>`,
            )
          : ''}
      </div>
    </div>`;
  }
  return html`<div class="card">
    <div class="card-label">Compte Google</div>
    ${ctx.config.googleClientId
      ? html`<p class="hint">
            Connectez-vous pour créer ou retrouver votre classeur Google Sheets. Vos données restent dans votre
            Drive personnel.
          </p>
          <button class="btn btn-secondary" data-action="google-signin">Se connecter avec Google</button>`
      : html`<p class="hint">
          Aucun identifiant client OAuth n’est configuré : l’application fonctionne en mode local uniquement.
          Renseignez <code>googleClientId</code> dans <code>config.json</code> pour activer la synchronisation.
        </p>`}
  </div>`;
}

function syncCard(ctx: UiContext): RawHtml {
  const labels: Record<string, string> = {
    local: 'Local (non connecté)',
    offline: 'Hors connexion',
    syncing: 'Synchronisation en cours',
    synced: 'Synchronisé',
    error: 'Erreur de synchronisation',
    'auth-required': 'Reconnexion Google nécessaire',
  };
  return html`<div class="card">
    <div class="card-label">Synchronisation</div>
    <div class="kv"><span>État</span><strong>${labels[ctx.sync.status] ?? ctx.sync.status}</strong></div>
    <div class="kv"><span>Opérations en attente</span><strong>${ctx.sync.pending}</strong></div>
    <div class="kv">
      <span>Dernière synchronisation</span>
      <strong
        >${ctx.sync.lastSyncAt
          ? `${timeOfInstant(ctx.sync.lastSyncAt, offsetMinutesAt(ctx.sync.lastSyncAt))}`
          : '—'}</strong
      >
    </div>
    ${ctx.sync.message ? html`<div class="banner ${ctx.sync.status === 'error' ? 'error' : 'warning'}" style="margin-top: 0.6rem">${ctx.sync.message}</div>` : ''}
    ${ctx.connected
      ? html`<button class="btn btn-secondary" style="margin-top: 0.7rem" data-action="sync-now">
          Synchroniser maintenant
        </button>`
      : ''}
  </div>`;
}

function targetCard(ctx: UiContext): RawHtml {
  const settings = ctx.data.settings;
  return html`<div class="card">
    <div class="card-label">Temps de travail</div>
    <form data-form="settings-target">
      <div class="field" style="margin-top: 0.6rem">
        <label for="weekly-target">Objectif hebdomadaire (heures)</label>
        <input
          id="weekly-target"
          name="weekly"
          type="number"
          inputmode="decimal"
          step="0.1"
          min="0"
          max="80"
          value="${(settings.weeklyTargetSeconds / 3600).toFixed(1)}"
          required
        />
        <small class="hint"
          >${formatHoursMinutes(settings.weeklyTargetSeconds)} — lundi à dimanche, sans planning de jours
          travaillés.</small
        >
      </div>
      <div class="field-grid">
        <div class="field">
          <label for="full-day">Journée de référence</label>
          <input id="full-day" name="fullDay" type="text" inputmode="numeric" value="${secondsToHmValue(settings.defaultFullDaySeconds)}" />
        </div>
        <div class="field">
          <label for="half-day">Demi-journée</label>
          <input id="half-day" name="halfDay" type="text" inputmode="numeric" value="${secondsToHmValue(settings.defaultHalfDaySeconds)}" />
        </div>
      </div>
      <p class="hint">
        Valeurs proposées par défaut lors de la création d’une catégorie (7:18 et 3:39 pour un objectif de 36,5 h).
      </p>
      <button class="btn btn-secondary" type="submit">Enregistrer</button>
    </form>
  </div>`;
}

function categoriesCard(ctx: UiContext): RawHtml {
  const categories = ctx.data.categories
    .filter((category) => category.deletedAt === null)
    .sort((a, b) => {
      if (a.archivedAt !== b.archivedAt) return a.archivedAt ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
  return html`<div class="card">
    <div class="card-label">Catégories d’absence</div>
    <p class="hint">
      Chaque catégorie est générique : compteur de droits, impact sur l’objectif hebdomadaire et valeurs horaires
      sont indépendants.
    </p>
    <div class="stack-list" style="margin-top: 0.5rem">
      ${categories.map(
        (category) => html`<div class="item">
          <div class="row-item">
            <span class="swatch" style="--swatch: ${category.color}"></span>
            <div class="grow">
              <div class="row-title">${category.name}</div>
              <div class="row-sub">
                ${formatHoursMinutes(category.fullDaySeconds)} / ${formatHoursMinutes(category.halfDaySeconds)}
                ${category.hasCounter ? ' · compteur' : ''}
                ${category.reducesWeeklyTarget ? ' · objectif' : ''}
                ${category.archivedAt ? ' · archivée' : ''}
              </div>
            </div>
          </div>
          <div class="item-actions">
            <button
              class="btn btn-secondary btn-small"
              data-action="edit-category"
              data-id="${category.id}"
              aria-label="Modifier ${category.name}"
            >
              Modifier
            </button>
            <button
              class="btn btn-secondary btn-small"
              data-action="toggle-category-archive"
              data-id="${category.id}"
              data-archived="${category.archivedAt ? '1' : '0'}"
            >
              ${category.archivedAt ? 'Réactiver' : 'Archiver'}
            </button>
          </div>
        </div>`,
      )}
    </div>
    <button class="btn btn-secondary" style="margin-top: 0.8rem" data-action="open-category-form">
      Nouvelle catégorie
    </button>
  </div>`;
}

function accessCard(ctx: UiContext): RawHtml {
  const emails = ctx.allowedEmails;
  return html`<div class="card">
    <div class="card-label">Comptes autorisés</div>
    <form data-form="allowed-emails">
      <div class="field" style="margin-top: 0.6rem">
        <label for="allowed-emails">Adresses Google autorisées (une par ligne)</label>
        <textarea id="allowed-emails" name="emails" rows="3" placeholder="laisser vide pour autoriser tous les comptes"
          >${emails ? emails.join('\n') : ''}</textarea>
      </div>
      <p class="hint">
        Filtre local appliqué à la connexion. La restriction forte se configure côté Google Cloud (écran de
        consentement en mode test ou validation de l’application).
      </p>
      <button class="btn btn-secondary" type="submit">Enregistrer</button>
    </form>
  </div>`;
}

export function renderSettings(ctx: UiContext): RawHtml {
  const settings = ctx.data.settings;
  return html`<section class="screen" aria-label="Réglages">
    ${accountCard(ctx)} ${syncCard(ctx)} ${targetCard(ctx)} ${categoriesCard(ctx)} ${accessCard(ctx)}
    <div class="card">
      <div class="card-label">À propos</div>
      <div class="kv"><span>Version de l’application</span><strong>${ctx.config.version}</strong></div>
      <div class="kv"><span>Version du schéma</span><strong>${settings.schemaVersion}</strong></div>
      <div class="kv">
        <span>Journée / demi-journée</span>
        <strong>${formatHoursMinutes(settings.defaultFullDaySeconds)} / ${formatHoursMinutes(settings.defaultHalfDaySeconds)}</strong>
      </div>
      <div class="kv"><span>Valeurs par défaut constructeur</span><strong>${formatHoursMinutes(DEFAULT_FULL_DAY_SECONDS)} / ${formatHoursMinutes(DEFAULT_HALF_DAY_SECONDS)}</strong></div>
      <p class="hint">
        Les données sont enregistrées dans ce navigateur (IndexedDB) puis synchronisées dans un Google Sheets de
        votre Drive. Aucun serveur applicatif ne reçoit vos données.
      </p>
    </div>
  </section>`;
}
