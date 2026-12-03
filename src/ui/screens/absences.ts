import { computeMonthView } from '../../core/engine';
import { monthLabel } from '../../core/time';
import { html, type RawHtml } from '../dom';
import { monthBar } from '../components';
import { absenceDaysLabel, absenceLabel } from './pointeuse';
import type { UiContext } from '../context';

export function renderAbsences(ctx: UiContext): RawHtml {
  const view = computeMonthView({
    month: ctx.month,
    pointages: ctx.data.pointages,
    absences: ctx.data.absences,
    categories: ctx.data.categories,
    weeklyTargetSeconds: ctx.data.settings.weeklyTargetSeconds,
    now: ctx.now,
  });

  const absences = ctx.data.absences
    .filter((absence) => absence.deletedAt === null && absence.date >= view.first && absence.date <= view.last)
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : b.date.localeCompare(a.date)));

  return html`<section class="screen" aria-label="Absences">
    ${monthBar(ctx.month)}

    <div class="card total-card">
      <div class="card-label">${monthLabel(ctx.month)}</div>
      <div class="total-compact">${absenceDaysLabel(view.absenceHalves)}</div>
      ${view.holidayHalves > 0
        ? html`<div class="row-sub">Fériés : ${absenceDaysLabel(view.holidayHalves)}</div>`
        : ''}
    </div>

    <button class="btn btn-primary" data-action="open-absence-form">Saisir une absence</button>

    <h2 class="section-title">Absences du mois</h2>

    ${absences.length === 0
      ? html`<p class="empty">Aucune absence enregistrée sur ce mois.</p>`
      : html`<div class="stack-list">
          ${absences.map((absence) => {
            const category = ctx.data.categories.find((item) => item.id === absence.categoryId);
            return html`<article class="card">
              <div class="item">
                <div class="row-item">
                  <span class="swatch" style="--swatch: ${category?.color ?? '#64748b'}"></span>
                  <div class="grow">
                    <div class="row-title">${absenceLabel(absence, ctx.data.categories)}</div>
                    <div class="row-sub">
                      ${absence.date.slice(8, 10)}/${absence.date.slice(5, 7)}
                      ${category && !category.reducesWeeklyTarget ? ' · sans impact sur l’objectif' : ''}
                    </div>
                  </div>
                </div>
                <div class="item-actions">
                  <button
                    class="btn btn-secondary btn-small"
                    data-action="edit-absence"
                    data-id="${absence.id}"
                    aria-label="Modifier cette absence"
                  >
                    Modifier
                  </button>
                  <button
                    class="btn-danger btn-small"
                    data-action="delete-absence"
                    data-id="${absence.id}"
                    aria-label="Supprimer cette absence"
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            </article>`;
          })}
        </div>`}
  </section>`;
}
