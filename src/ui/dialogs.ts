import { defaultEntitlementPeriod, entitlementYearHint } from '../core/categories';
import {
  civilDateOfInstant,
  daysFromHalves,
  offsetMinutesAt,
  timeOfInstant,
  type CivilDate,
} from '../core/time';
import type { Absence, Category, Entitlement, Pointage } from '../core/types';
import { dateWheels, timeWheels } from './wheels';
import { html, raw, secondsToHmValue, type RawHtml } from './dom';
import type { UiContext } from './context';

/** Couleurs proposées par défaut dans le formulaire de catégorie. */
export const SUGGESTED_COLORS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '#d946ef', label: 'Fuchsia' },
  { value: '#eab308', label: 'Jaune' },
  { value: '#0ea5e9', label: 'Bleu ciel' },
  { value: '#6366f1', label: 'Indigo' },
  { value: '#f59e0b', label: 'Ambre' },
  { value: '#ef4444', label: 'Rouge' },
  { value: '#000000', label: 'Noir' },
  { value: '#10b981', label: 'Vert' },
  { value: '#64748b', label: 'Ardoise' },
];

export type DialogState =
  | { kind: 'pointage-new' }
  | { kind: 'pointage-edit'; id: string }
  | { kind: 'absence-new' }
  | { kind: 'absence-edit'; id: string }
  | { kind: 'category-new' }
  | { kind: 'category-edit'; id: string }
  | { kind: 'entitlement-new'; categoryId: string }
  | { kind: 'entitlement-edit'; id: string }
  | { kind: 'confirm'; title: string; message: string; action: string; id: string };

function shell(title: string, body: RawHtml, actions: RawHtml): RawHtml {
  return html`<dialog id="app-dialog" aria-label="${title}">
    <div class="dialog-head">
      <h2>${title}</h2>
      <button class="icon-btn" data-action="close-dialog" aria-label="Fermer">×</button>
    </div>
    <div class="dialog-body">${body}</div>
    ${actions}
  </dialog>`;
}

function pointageDateValue(pointage: Pointage): CivilDate {
  return civilDateOfInstant(pointage.at, pointage.tzOffsetMinutes);
}

function pointageTimeValue(pointage: Pointage): string {
  return timeOfInstant(pointage.at, pointage.tzOffsetMinutes);
}

function pointageForm(ctx: UiContext, existing: Pointage | null): RawHtml {
  const now = ctx.now;
  const date = existing ? pointageDateValue(existing) : civilDateOfInstant(now, offsetMinutesAt(now));
  const time = existing ? pointageTimeValue(existing) : timeOfInstant(now, offsetMinutesAt(now));
  return html`<form data-form="pointage" data-id="${existing?.id ?? ''}">
    <div class="field">
      <span class="label">Date</span>
      ${dateWheels(date, { name: 'date' })}
    </div>
    <div class="field">
      <span class="label">Heure</span>
      ${timeWheels(time)}
    </div>
    <p class="hint">
      Faites défiler chaque roulette pour choisir le jour, le mois puis l’année. Les périodes sont
      recalculées automatiquement à partir de l’ensemble des pointages triés.
    </p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-secondary" data-action="close-dialog">Annuler</button>
      ${existing
        ? html`<button type="button" class="btn-danger" data-action="delete-pointage" data-id="${existing.id}">
            Supprimer
          </button>`
        : ''}
      <button type="submit" class="btn btn-primary">Enregistrer</button>
    </div>
  </form>`;
}

function absenceForm(ctx: UiContext, existing: Absence | null): RawHtml {
  const categories = ctx.data.categories
    .filter((category) => !category.archivedAt && !category.deletedAt)
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  // Une catégorie archivée peut rester attachée à une absence existante.
  const selectedCategoryId = existing?.categoryId ?? categories[0]?.id ?? '';
  if (existing && !categories.some((category) => category.id === existing.categoryId)) {
    const current = ctx.data.categories.find((category) => category.id === existing.categoryId);
    if (current) categories.unshift(current);
  }
  const fraction = existing?.fraction ?? 'full';
  const checked = (value: string): RawHtml => (value === fraction ? raw('checked') : raw(''));
  return html`<form data-form="absence" data-id="${existing?.id ?? ''}">
    <div class="field">
      <label for="absence-category">Catégorie</label>
      <select id="absence-category" name="categoryId" required>
        ${categories.map(
          (category) =>
            html`<option
              value="${category.id}"
              data-full="${category.allowsFullDay ? '1' : '0'}"
              data-half="${category.allowsHalfDay ? '1' : '0'}"
              ${category.id === selectedCategoryId ? raw('selected') : raw('')}
            >
              ${category.name}
            </option>`,
        )}
      </select>
    </div>
    <div class="field">
      <span class="label">Date</span>
      ${dateWheels(existing?.date ?? ctx.today, { name: 'date', idPrefix: 'absence-date' })}
    </div>
    <div class="field">
      <span class="label">Fraction de journée</span>
      <div class="segmented">
        <label><input type="radio" name="fraction" value="full" ${checked('full')} /><span>Journée</span></label>
        <label><input type="radio" name="fraction" value="half" ${checked('half')} /><span>Demi-journée</span></label>
      </div>
    </div>
    <p class="hint">
      Une journée complète représente deux demi-journées. Le temps travaillé et les absences peuvent coexister
      sur une même date. Une absence doit être posée dans la période du droit de la catégorie.
    </p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-secondary" data-action="close-dialog">Annuler</button>
      <button type="submit" class="btn btn-primary">${existing ? 'Enregistrer' : 'Ajouter'}</button>
    </div>
  </form>`;
}

function categoryForm(ctx: UiContext, existing: Category | null): RawHtml {
  const settings = ctx.data.settings;
  const md = (value: string | null | undefined, fallback: string): string => value ?? fallback;
  const fullDay = existing ? existing.fullDaySeconds : settings.defaultFullDaySeconds;
  const halfDay = existing ? existing.halfDaySeconds : settings.defaultHalfDaySeconds;
  const checked = (value: boolean): RawHtml => (value ? raw('checked') : raw(''));
  return html`<form data-form="category" data-id="${existing?.id ?? ''}">
    <div class="field">
      <label for="category-name">Nom</label>
      <input id="category-name" name="name" type="text" value="${existing?.name ?? ''}" required maxlength="60" />
    </div>
    <div class="field-grid">
      <div class="field">
        <label for="category-color">Couleur</label>
        <input id="category-color" name="color" type="color" value="${existing?.color ?? '#6366f1'}" />
        <div class="color-palette" role="group" aria-label="Couleurs proposées">
          ${SUGGESTED_COLORS.map(
            (color) => html`<button
              type="button"
              class="color-chip"
              data-action="pick-category-color"
              data-color="${color.value}"
              aria-label="${color.label}"
              title="${color.label}"
              aria-pressed="${(existing?.color ?? '#6366f1') === color.value ? 'true' : 'false'}"
              style="--swatch: ${color.value}"
            ></button>`,
          )}
        </div>
      </div>
      <div class="field">
        <label for="category-quantity">Quantité annuelle (jours)</label>
        <input
          id="category-quantity"
          name="quantity"
          type="number"
          step="0.01"
          min="0"
          value="${existing?.defaultQuantityDays ?? 0}"
          ${existing?.hasCounter ? raw('') : raw('')}
        />
      </div>
    </div>

    <label class="check">
      <input type="checkbox" name="hasCounter" ${checked(existing?.hasCounter ?? false)} />
      <span>Compteur de droits<small>Quantité attribuée, solde restant et période de pose.</small></span>
    </label>
    <label class="check">
      <input type="checkbox" name="reducesWeeklyTarget" ${checked(existing?.reducesWeeklyTarget ?? true)} />
      <span>Diminue l’objectif hebdomadaire<small>La valeur de l’absence est déduite de l’objectif de la semaine.</small></span>
    </label>
    <label class="check">
      <input type="checkbox" name="isHoliday" ${checked(existing?.isHoliday ?? false)} />
      <span>Jour férié<small>Compté séparément des absences dans le récapitulatif.</small></span>
    </label>

    <details class="advanced" ${raw('open')}>
      <summary>Valeurs horaires et fractions</summary>
      <div class="field-grid" style="margin-top: 0.6rem">
        <div class="field">
          <label for="category-full">Journée complète</label>
          <input id="category-full" name="fullDay" type="text" inputmode="numeric" value="${secondsToHmValue(fullDay)}" />
        </div>
        <div class="field">
          <label for="category-half">Demi-journée</label>
          <input id="category-half" name="halfDay" type="text" inputmode="numeric" value="${secondsToHmValue(halfDay)}" />
        </div>
      </div>
      <label class="check">
        <input type="checkbox" name="allowsFullDay" ${checked(existing?.allowsFullDay ?? true)} />
        <span>Journée complète autorisée</span>
      </label>
      <label class="check">
        <input type="checkbox" name="allowsHalfDay" ${checked(existing?.allowsHalfDay ?? true)} />
        <span>Demi-journée autorisée</span>
      </label>
    </details>

    <details class="advanced">
      <summary>Période de pose</summary>
      <p class="hint">Format MM-JJ. Une fin antérieure au début termine l’année suivante (ex. 06-01 → 05-31).</p>
      <div class="field-grid" style="margin-top: 0.6rem">
        <div class="field">
          <label for="period-start">Début</label>
          <input id="period-start" name="periodStartMd" type="text" value="${md(existing?.periodStartMd, '01-01')}" />
        </div>
        <div class="field">
          <label for="period-end">Fin</label>
          <input id="period-end" name="periodEndMd" type="text" value="${md(existing?.periodEndMd, '12-31')}" />
        </div>
      </div>
      <p class="hint">
        Les absences de la catégorie doivent être posées dans cette période. Les droits non utilisés sont perdus
        à son terme : aucun report automatique n’est effectué.
      </p>
    </details>

    <div class="dialog-actions">
      <button type="button" class="btn btn-secondary" data-action="close-dialog">Annuler</button>
      <button type="submit" class="btn btn-primary">Enregistrer</button>
    </div>
  </form>`;
}

function entitlementForm(ctx: UiContext, category: Category, existing: Entitlement | null): RawHtml {
  const defaults = defaultEntitlementPeriod(category, entitlementYearHint(category, ctx.today));
  const periodStart = existing?.periodStart ?? defaults.start;
  const periodEnd = existing?.periodEnd ?? defaults.end;
  const quantity = existing ? daysFromHalves(existing.allocatedHalves) : (category.defaultQuantityDays ?? 0);
  return html`<form data-form="entitlement" data-category="${category.id}" data-id="${existing?.id ?? ''}">
    <p class="hint">Catégorie : ${category.name}</p>
    <div class="field">
      <label for="entitlement-quantity">Quantité attribuée (jours)</label>
      <input
        id="entitlement-quantity"
        name="quantity"
        type="number"
        step="0.01"
        min="0"
        value="${quantity}"
        required
      />
    </div>
    <div class="field-grid">
      <div class="field">
        <label for="entitlement-start">Période — début</label>
        <input id="entitlement-start" name="periodStart" type="date" value="${periodStart}" required />
      </div>
      <div class="field">
        <label for="entitlement-end">Période — fin</label>
        <input id="entitlement-end" name="periodEnd" type="date" value="${periodEnd}" required />
      </div>
    </div>
    <p class="hint">
      Deux décimales sont acceptées (par exemple 2,08 jours). Les absences de la catégorie doivent être posées
      dans cette période, où elles sont décomptées ; les droits non utilisés y sont perdus.
    </p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-secondary" data-action="close-dialog">Annuler</button>
      <button type="submit" class="btn btn-primary">${existing ? 'Enregistrer' : 'Attribuer'}</button>
    </div>
  </form>`;
}

export function renderDialog(state: DialogState | null, ctx: UiContext): RawHtml {
  if (!state) return html``;
  switch (state.kind) {
    case 'pointage-new':
      return shell('Insérer un pointage', pointageForm(ctx, null), html``);
    case 'pointage-edit': {
      const pointage = ctx.data.pointages.find((item) => item.id === state.id);
      if (!pointage) return html``;
      return shell('Modifier le pointage', pointageForm(ctx, pointage), html``);
    }
    case 'absence-new':
      return shell('Ajouter une absence', absenceForm(ctx, null), html``);
    case 'absence-edit': {
      const absence = ctx.data.absences.find((item) => item.id === state.id);
      if (!absence || absence.deletedAt !== null) return html``;
      return shell('Modifier l’absence', absenceForm(ctx, absence), html``);
    }
    case 'category-new':
      return shell('Nouvelle catégorie', categoryForm(ctx, null), html``);
    case 'category-edit': {
      const category = ctx.data.categories.find((item) => item.id === state.id);
      if (!category) return html``;
      return shell('Modifier la catégorie', categoryForm(ctx, category), html``);
    }
    case 'entitlement-new': {
      const category = ctx.data.categories.find((item) => item.id === state.categoryId);
      if (!category) return html``;
      return shell('Attribuer des droits', entitlementForm(ctx, category, null), html``);
    }
    case 'entitlement-edit': {
      const entitlement = ctx.data.entitlements.find((item) => item.id === state.id);
      if (!entitlement || entitlement.deletedAt !== null) return html``;
      const category = ctx.data.categories.find((item) => item.id === entitlement.categoryId);
      if (!category) return html``;
      return shell('Modifier les droits', entitlementForm(ctx, category, entitlement), html``);
    }
    case 'confirm':
      return shell(
        state.title,
        html`<p>${state.message}</p>`,
        html`<div class="dialog-actions">
          <button type="button" class="btn btn-secondary" data-action="close-dialog">Annuler</button>
          <button
            type="button"
            class="btn-danger"
            data-action="${state.action}"
            data-id="${state.id}"
            data-confirmed="1"
          >
            Confirmer
          </button>
        </div>`,
      );
    default:
      return html``;
  }
}
