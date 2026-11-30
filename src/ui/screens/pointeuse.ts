import {
  buildPeriods,
  currentPeriod,
  type DayView,
  type Period,
} from '../../core/engine';
import {
  formatDecimalHours,
  formatDuration,
  formatHoursMinutes,
  monthLabel,
  timeOfInstant,
  weekdayName,
} from '../../core/time';
import type { Absence, Category } from '../../core/types';
import { html, type RawHtml } from '../dom';
import type { UiContext } from '../context';

export function absenceLabel(absence: Absence, categories: readonly Category[]): string {
  const category = categories.find((item) => item.id === absence.categoryId);
  const name = category?.name ?? 'Absence';
  return `${name} · ${absence.fraction === 'full' ? 'journée' : 'demi-journée'}`;
}

export function absenceTag(absence: Absence, categories: readonly Category[]): RawHtml {
  const category = categories.find((item) => item.id === absence.categoryId);
  const color = category?.color ?? '#64748b';
  const reducing = category?.reducesWeeklyTarget ?? true;
  return html`<span class="tag${reducing ? '' : ' muted'}" style="--tag-color: ${color}"
    >${absenceLabel(absence, categories)}</span
  >`;
}

export function statusPill(sync: UiContext['sync']): RawHtml {
  const labels: Record<string, string> = {
    local: 'Local',
    offline: 'Hors ligne',
    syncing: 'Synchro…',
    synced: 'Synchronisé',
    error: 'Erreur',
    'auth-required': 'Reconnexion',
  };
  return html`<span class="sync-pill" data-status="${sync.status}" title="${sync.message ?? ''}"
    ><span class="dot-state"></span>${labels[sync.status] ?? sync.status}${
      sync.pending > 0 ? html`<span class="count">${sync.pending}</span>` : ''
    }</span
  >`;
}

function periodRow(period: Period): RawHtml {
  const start = timeOfInstant(period.startAt, period.startOffsetMinutes);
  const end = period.endAt === null ? null : timeOfInstant(period.endAt, period.endOffsetMinutes ?? period.startOffsetMinutes);
  return html`<div class="period">
    <button
      class="time"
      data-action="edit-pointage"
      data-id="${period.startId}"
      aria-label="Modifier le pointage de ${start}"
    >
      ${start}
    </button>
    <span class="arrow" aria-hidden="true">→</span>
    ${end === null
      ? html`<span class="badge">en cours</span>`
      : html`<button
          class="time"
          data-action="edit-pointage"
          data-id="${period.endId}"
          aria-label="Modifier le pointage de ${end}"
          >${end}</button
        >`}
    <span class="dur" data-live-period="${period.key}">${formatDuration(period.seconds)}</span>
  </div>`;
}

function dayCard(day: DayView, ctx: UiContext): RawHtml {
  const dayNumber = Number(day.date.slice(8, 10));
  return html`<article class="day">
    <header class="day-head">
      <span class="day-date"
        ><span class="weekday">${weekdayName(day.date)}</span> ${dayNumber}
        <span class="month">${monthLabel(day.date.slice(0, 7)).split(' ')[0]}</span></span
      >
      <span class="day-total" data-live-day="${day.date}">${formatDuration(day.workedSeconds)}</span>
    </header>
    ${day.periods.length > 0
      ? html`<div class="periods">${day.periods.map(periodRow)}</div>`
      : ''}
    ${day.absences.length > 0
      ? html`<div class="day-absences">${day.absences.map((absence) => absenceTag(absence, ctx.data.categories))}</div>`
      : ''}
  </article>`;
}

export function renderPointeuse(ctx: UiContext): RawHtml {
  const periods = buildPeriods(ctx.data.pointages, ctx.now);
  const ongoing = currentPeriod(periods);
  const view = ctx.monthView;
  const counted = view.workedSeconds + view.absenceSeconds;
  const week = ctx.week;

  return html`<section class="screen" aria-label="Pointeuse">
    <div class="monthbar">
      <button class="icon-btn" data-action="month-prev" aria-label="Mois précédent">‹</button>
      <button class="month-label" data-action="month-today">${monthLabel(ctx.month)}</button>
      <button class="icon-btn" data-action="month-next" aria-label="Mois suivant">›</button>
    </div>

    <div class="card total-card">
      <div class="card-label">Total travaillé</div>
      <div class="total" data-live="month-total">${formatDuration(view.workedSeconds)}</div>
      <div class="total-sub">
        <span>Absences <strong data-live="month-absence">${formatHoursMinutes(view.absenceSeconds)}</strong></span>
        <span aria-hidden="true">·</span>
        <span>Comptabilisé <strong data-live="month-counted">${formatHoursMinutes(counted)}</strong></span>
      </div>
    </div>

    <div class="card week-card">
      <div class="week-head">
        <span class="card-label">Semaine du ${week.start.slice(8, 10)}/${week.start.slice(5, 7)} au ${week.end.slice(8, 10)}/${week.end.slice(5, 7)}</span>
        <span class="week-ratio" data-live-week-ratio
          >${formatDecimalHours(week.workedSeconds)} / ${formatDecimalHours(week.adjustedTargetSeconds)}</span
        >
      </div>
      <div class="week-status ${week.done ? 'ok' : 'pending'}" data-live-week-status>
        ${week.done ? 'Semaine effectuée' : `Reste ${formatHoursMinutes(week.remainingSeconds)}`}
      </div>
      <div class="week-details">
        <span>Travail <strong data-live-week-worked>${formatHoursMinutes(week.workedSeconds)}</strong></span>
        <span>Absences déduites ${formatHoursMinutes(week.absenceSeconds)}</span>
        <span>Objectif ajusté ${formatHoursMinutes(week.adjustedTargetSeconds)}</span>
      </div>
    </div>

    <button class="btn btn-primary${ongoing ? ' ongoing' : ''}" data-action="quick-punch">
      <span class="btn-title">Pointage rapide</span>
      <span class="btn-sub"
        >${ongoing
          ? `Terminer la période en cours · depuis ${timeOfInstant(ongoing.startAt, ongoing.startOffsetMinutes)}`
          : 'Démarrer une période maintenant'}</span
      >
    </button>
    <button class="btn btn-secondary" data-action="open-pointage-form">Insérer un pointage</button>

    ${view.days.length > 0
      ? html`<h2 class="section-title">Journées</h2>
          <div class="day-list">${view.days.map((day) => dayCard(day, ctx))}</div>`
      : html`<p class="empty">Aucun pointage sur ce mois.</p>`}
  </section>`;
}
