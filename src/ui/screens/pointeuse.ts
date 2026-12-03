import {
  buildPeriods,
  currentPeriod,
  type DayView,
  type MonthView,
  type Period,
  type WeekSummary,
} from '../../core/engine';
import {
  civilDateOfInstant,
  diffDays,
  formatDuration,
  formatHalves,
  formatHoursMinutes,
  formatShortDate,
  monthLabel,
  startOfWeek,
  timeOfInstant,
  weekdayName,
  type CivilDate,
  type Instant,
} from '../../core/time';
import type { Absence, Category } from '../../core/types';
import { html, type RawHtml } from '../dom';
import { icon } from '../icons';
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

/** Nombre de demi-journées vers « 0 jour », « 1 jour » ou « 1,5 jours ». */
export function absenceDaysLabel(halves: number): string {
  return `${formatHalves(halves)} ${halves > 2 ? 'jours' : 'jour'}`;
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

/** Heure locale, précédée de sa date (JJ/MM) lorsque `withDate` est vrai. */
function localTime(at: Instant, offsetMinutes: number, withDate: boolean): string {
  const time = timeOfInstant(at, offsetMinutes);
  return withDate ? `${formatShortDate(civilDateOfInstant(at, offsetMinutes))} ${time}` : time;
}

function periodRow(period: Period): RawHtml {
  const crossesDay = period.endDate !== null && period.endDate !== period.startDate;
  const start = timeOfInstant(period.startAt, period.startOffsetMinutes);
  const end =
    period.endAt === null
      ? null
      : localTime(period.endAt, period.endOffsetMinutes ?? period.startOffsetMinutes, crossesDay);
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

export type WeekTone = 'ok' | 'pending' | 'late' | 'muted';

export interface WeekStatusView {
  label: string;
  tone: WeekTone;
}

/** Jour courant de la semaine (1 = lundi, 7 = dimanche), ou null hors de la semaine. */
export function weekDayIndex(week: WeekSummary, today: CivilDate): number | null {
  if (today < week.start || today > week.end) return null;
  return diffDays(week.start, today) + 1;
}

/** Note compacte affichée au-dessus des journées d'une semaine déjà pointée. */
export function weekNoteView(
  week: WeekSummary,
  today: CivilDate,
  categories: readonly Category[],
): WeekStatusView {
  if (week.done) {
    const names = week.absenceByCategory.map((item) => {
      const category = categories.find((candidate) => candidate.id === item.categoryId);
      return category?.name ?? 'absence';
    });
    const parts = week.workedSeconds > 0 ? ['Travail', ...names] : names;
    const coverage = `${formatHoursMinutes(week.countedSeconds)} / ${formatHoursMinutes(week.baseTargetSeconds)}`;
    return {
      label: `Complète · ${coverage}${parts.length > 0 ? ` · ${parts.join(' + ')}` : ''}`,
      tone: 'ok',
    };
  }
  if (today < week.start) return { label: 'À venir', tone: 'muted' };
  const remaining = `reste ${formatHoursMinutes(week.remainingSeconds)}`;
  const day = weekDayIndex(week, today);
  if (day !== null) return { label: `En cours · jour ${day} sur 7 · ${remaining}`, tone: 'pending' };
  return { label: `Incomplète · ${remaining}`, tone: 'late' };
}

function weekNote(week: WeekSummary, today: CivilDate, categories: readonly Category[]): RawHtml {
  const note = weekNoteView(week, today, categories);
  return html`<div class="week-note ${note.tone}" data-live-week-note-block="${week.start}">
    <span>Semaine du ${formatShortDate(week.start)} au ${formatShortDate(week.end)}</span>
    <span data-live-week-note="${week.start}">${note.label}</span>
  </div>`;
}

function renderDayList(view: MonthView, ctx: UiContext): RawHtml[] {
  const weeksByStart = new Map(view.weeks.map((week) => [week.start, week]));
  const items: RawHtml[] = [];
  let previousWeek: CivilDate | null = null;
  for (const day of view.days) {
    const weekStart = startOfWeek(day.date);
    if (weekStart !== previousWeek) {
      const week = weeksByStart.get(weekStart);
      if (week) items.push(weekNote(week, ctx.today, ctx.data.categories));
      previousWeek = weekStart;
    }
    items.push(dayCard(day, ctx));
  }
  return items;
}

export function renderPointeuse(ctx: UiContext): RawHtml {
  const periods = buildPeriods(ctx.data.pointages, ctx.now);
  const ongoing = currentPeriod(periods);
  const view = ctx.monthView;
  const counted = view.workedSeconds + view.absenceSeconds;

  return html`<section class="screen" aria-label="Pointeuse">
    <div class="monthbar">
      <button class="icon-btn" data-action="month-prev" aria-label="Mois précédent">‹</button>
      <button class="month-label" data-action="month-today">${monthLabel(ctx.month)}</button>
      <button class="icon-btn" data-action="month-next" aria-label="Mois suivant">›</button>
    </div>

    <div class="card month-summary">
      <div class="card-label">Récapitulatif du mois</div>
      <dl class="month-stats">
        <div>
          <dt>Travaillé</dt>
          <dd data-live="month-total">${formatHoursMinutes(view.workedSeconds)}</dd>
        </div>
        <div>
          <dt>Absences</dt>
          <dd data-live="month-absence">${absenceDaysLabel(view.absenceHalves)}</dd>
        </div>
        ${view.holidayHalves > 0
          ? html`<div>
              <dt>Fériés</dt>
              <dd data-live="month-holiday">${absenceDaysLabel(view.holidayHalves)}</dd>
            </div>`
          : ''}
        <div class="is-total">
          <dt>Total avec absences</dt>
          <dd data-live="month-counted">${formatHoursMinutes(counted)}</dd>
        </div>
      </dl>
      <div class="month-export-row">
        <button class="month-export" data-action="export-report">
          ${icon('download')} Exporter en PDF
        </button>
      </div>
    </div>

    <div class="punch-split">
      <button class="btn btn-primary${ongoing ? ' ongoing' : ''}" data-action="quick-punch">
        <span class="btn-title">${ongoing ? 'Terminer' : 'Démarrer'}</span>
      </button>
      <button
        class="btn btn-primary punch-toggle"
        data-action="toggle-punch-menu"
        data-split-menu-toggle
        aria-expanded="false"
        aria-controls="punch-menu"
        aria-label="Autres actions de pointage"
      >
        ${icon('chevron-down')}
      </button>
      <div class="punch-menu" id="punch-menu" data-split-menu hidden>
        <button type="button" data-action="open-pointage-form">Insérer un pointage</button>
      </div>
    </div>

    ${view.days.length > 0
      ? html`<h2 class="section-title">Journées</h2>
          <div class="day-list">${renderDayList(view, ctx)}</div>`
      : html`<p class="empty">Aucun pointage sur ce mois.</p>`}
  </section>`;
}
