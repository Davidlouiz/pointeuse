import { formatHalves } from '../../core/time';
import { html, type RawHtml } from '../dom';
import { monthBar } from '../components';
import type { UiContext } from '../context';

function periodLabel(start: string, end: string): string {
  return `${start.slice(8, 10)}/${start.slice(5, 7)}/${start.slice(0, 4)} → ${end.slice(8, 10)}/${end.slice(
    5,
    7,
  )}/${end.slice(0, 4)}`;
}

export function renderCounters(ctx: UiContext): RawHtml {
  const sections = ctx.counters;

  if (sections.length === 0) {
    return html`<section class="screen" aria-label="Compteurs">
      ${monthBar(ctx.month)}
      <p class="empty">
        Aucune catégorie ne dispose d’un compteur de droits. Activez un compteur depuis les réglages d’une
        catégorie.
      </p>
    </section>`;
  }

  return html`<section class="screen" aria-label="Compteurs">
    ${monthBar(ctx.month)}
    <p class="hint" style="padding: 0 0.2rem">
      Les soldes sont calculés à partir des absences enregistrées. Les droits non utilisés sont perdus à la fin
      de la période.
    </p>
    ${sections.map((section) => {
      const current = section.current;
      const others = section.lines.filter((line) => !line.isCurrent);
      return html`<article class="card">
        <div class="row-item">
          <span class="swatch" style="--swatch: ${section.color}"></span>
          <div class="grow">
            <div class="row-title counter-title">${section.categoryName}</div>
            <div class="row-sub">
              ${current ? periodLabel(current.periodStart, current.periodEnd) : 'Aucune période en cours'}
            </div>
          </div>
        </div>

        ${current
          ? html`<div class="counter-hero">
                <span class="counter-value">${formatHalves(current.availableHalves)}</span>
                <span class="counter-unit">jours restants</span>
              </div>
              <dl class="counter-grid">
                <div>
                  <dt>Attribués</dt>
                  <dd>${formatHalves(current.allocatedHalves)}</dd>
                </div>
                <div>
                  <dt>Posés</dt>
                  <dd>${formatHalves(current.consumedHalves)}</dd>
                </div>
                <div>
                  <dt>Restants</dt>
                  <dd>${formatHalves(current.remainingHalves)}</dd>
                </div>
              </dl>
              <div class="periods-info">
                <span>Période de pose : <strong>${periodLabel(current.periodStart, current.periodEnd)}</strong></span>
                ${current.consumedHalves > current.allocatedHalves
                  ? html`<span style="color: var(--danger)"
                      >Solde dépassé de ${formatHalves(current.consumedHalves - current.allocatedHalves)} jour(s).</span
                    >`
                  : ''}
              </div>
              <div class="item-actions" style="margin-top: 0.75rem">
                <button
                  class="btn btn-secondary btn-small"
                  data-action="open-entitlement-form"
                  data-category="${section.categoryId}"
                >
                  Attribuer
                </button>
                <button
                  class="btn btn-secondary btn-small"
                  data-action="edit-entitlement"
                  data-id="${current.entitlementId}"
                >
                  Modifier
                </button>
                <button
                  class="btn-danger btn-small"
                  data-action="delete-entitlement"
                  data-id="${current.entitlementId}"
                >
                  Supprimer
                </button>
              </div>`
          : html`<p class="hint">
              Aucun droit attribué pour la période en cours. Utilisez « Attribuer » pour définir une quantité et
              des dates.
            </p>
            <div class="item-actions" style="margin-top: 0.5rem">
              <button
                class="btn btn-secondary btn-small"
                data-action="open-entitlement-form"
                data-category="${section.categoryId}"
              >
                Attribuer
              </button>
            </div>`}

        ${others.length > 0
          ? html`<details class="advanced">
              <summary>Autres périodes (${others.length})</summary>
              ${others.map((line) => {
                const status = line.expired
                  ? 'terminée'
                  : line.periodStart > ctx.today
                    ? 'à venir'
                    : '';
                return html`<div class="kv">
                  <span>
                    ${periodLabel(line.periodStart, line.periodEnd)}${status ? ` · ${status}` : ''}
                  </span>
                  <strong
                    >${formatHalves(line.consumedHalves)} / ${formatHalves(line.allocatedHalves)} posés</strong
                  >
                  <span class="kv-actions">
                    <button
                      class="btn btn-secondary btn-small"
                      data-action="edit-entitlement"
                      data-id="${line.entitlementId}"
                      aria-label="Modifier ce droit"
                    >
                      Modifier
                    </button>
                    <button
                      class="btn-danger btn-small"
                      data-action="delete-entitlement"
                      data-id="${line.entitlementId}"
                      aria-label="Supprimer ce droit"
                    >
                      ×
                    </button>
                  </span>
                </div>`;
              })}
            </details>`
          : ''}
      </article>`;
    })}
  </section>`;
}
