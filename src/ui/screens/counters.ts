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
      const previous = section.lines.filter((line) => !line.isCurrent);
      return html`<article class="card">
        <div class="row-item">
          <span class="swatch" style="--swatch: ${section.color}"></span>
          <div class="grow">
            <div class="row-title">${section.categoryName}</div>
            <div class="row-sub">
              ${current ? periodLabel(current.referenceStart, current.referenceEnd) : 'Aucune période en cours'}
            </div>
          </div>
          <button
            class="btn btn-secondary btn-small"
            data-action="open-entitlement-form"
            data-category="${section.categoryId}"
          >
            Attribuer
          </button>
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
                <span>Référence : <strong>${periodLabel(current.referenceStart, current.referenceEnd)}</strong></span>
                <span>
                  Pose :
                  <strong
                    >${current.bookingStart && current.bookingEnd
                      ? periodLabel(current.bookingStart, current.bookingEnd)
                      : 'non définie (période de référence)'}</strong
                  >
                </span>
                ${current.consumedHalves > current.allocatedHalves
                  ? html`<span style="color: var(--danger)"
                      >Solde dépassé de ${formatHalves(current.consumedHalves - current.allocatedHalves)} jour(s).</span
                    >`
                  : ''}
              </div>`
          : html`<p class="hint">
              Aucun droit attribué pour la période en cours. Utilisez « Attribuer » pour définir une quantité et
              des dates.
            </p>`}

        ${previous.length > 0
          ? html`<details class="advanced">
              <summary>Périodes précédentes (${previous.length})</summary>
              ${previous.map(
                (line) => html`<div class="kv">
                  <span>${periodLabel(line.referenceStart, line.referenceEnd)}</span>
                  <strong
                    >${formatHalves(line.consumedHalves)} / ${formatHalves(line.allocatedHalves)} posés</strong
                  >
                  <button
                    class="btn-danger btn-small"
                    data-action="delete-entitlement"
                    data-id="${line.entitlementId}"
                    aria-label="Supprimer ce droit"
                  >
                    ×
                  </button>
                </div>`,
              )}
            </details>`
          : ''}
      </article>`;
    })}
  </section>`;
}
