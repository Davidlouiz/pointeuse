import {
  absencesInRange,
  buildPeriods,
  holidayAbsenceHalves,
  isHolidayCategory,
  isReducingCategory,
  periodsInRange,
  reducingAbsenceHalves,
  reducingAbsenceSeconds,
  type Period,
} from '../core/engine';
import {
  eachDay,
  endOfMonth,
  formatDuration,
  formatHalves,
  formatHoursMinutes,
  monthLabel,
  startOfMonth,
  timeOfInstant,
  weekdayName,
  type CivilDate,
  type Instant,
  type MonthKey,
  type Seconds,
} from '../core/time';
import type { Absence, Category, Fraction, Pointage, Settings } from '../core/types';
import { escapeHtml } from '../ui/dom';

export interface ReportOwner {
  name: string | null;
  email: string | null;
}

export interface MonthlyReportOptions {
  month: MonthKey;
  pointages: readonly Pointage[];
  absences: readonly Absence[];
  categories: readonly Category[];
  settings: Settings;
  now: Instant;
  generatedAt: Instant;
  owner?: ReportOwner | null;
}

export interface ReportPeriod {
  start: string;
  end: string | null;
  /** `true` lorsque la période se termine un autre jour civil. */
  endsNextDay: boolean;
  seconds: Seconds;
}

export interface ReportAbsence {
  name: string;
  color: string;
  fraction: Fraction;
  seconds: Seconds;
  /** Une absence sans impact sur l'objectif n'est pas déduite des totaux. */
  counted: boolean;
  /** Jour férié : compté à part, sans quantité dans la ligne du jour. */
  holiday: boolean;
}

export interface MonthlyReportDay {
  date: CivilDate;
  weekday: string;
  weekend: boolean;
  periods: ReportPeriod[];
  absences: ReportAbsence[];
  workedSeconds: Seconds;
}

export interface MonthlyReport {
  month: MonthKey;
  monthTitle: string;
  first: CivilDate;
  last: CivilDate;
  days: MonthlyReportDay[];
  /** Jours civils comportant au moins une période travaillée. */
  workedDays: number;
  periodCount: number;
  /** Nombre maximal de périodes sur une même journée (dimensionne la grille). */
  maxPeriodsPerDay: number;
  workedSeconds: Seconds;
  absenceSeconds: Seconds;
  absenceHalves: number;
  holidayHalves: number;
  weeklyTargetSeconds: Seconds;
  /** Absences listées mais non déduites de l'objectif hebdomadaire. */
  uncountedAbsenceCount: number;
  owner: ReportOwner | null;
  generatedAt: Instant;
}

/** Assemblage du rapport : un jour par ligne, dans l'ordre chronologique. */
export function buildMonthlyReport(options: MonthlyReportOptions): MonthlyReport {
  const first = startOfMonth(options.month);
  const last = endOfMonth(options.month);
  const periods = periodsInRange(buildPeriods(options.pointages, options.now), first, last);
  const monthAbsences = absencesInRange(options.absences, first, last);
  const categories = new Map(options.categories.map((category) => [category.id, category]));
  const leaveAbsences = monthAbsences.filter(
    (absence) => !isHolidayCategory(categories.get(absence.categoryId)),
  );

  const periodsByDate = new Map<CivilDate, Period[]>();
  for (const period of periods) {
    const list = periodsByDate.get(period.startDate) ?? [];
    list.push(period);
    periodsByDate.set(period.startDate, list);
  }

  const absencesByDate = new Map<CivilDate, Absence[]>();
  for (const absence of monthAbsences) {
    const list = absencesByDate.get(absence.date) ?? [];
    list.push(absence);
    absencesByDate.set(absence.date, list);
  }

  const days = eachDay(first, last).map((date): MonthlyReportDay => {
    const dayPeriods = periodsByDate.get(date) ?? [];
    const dayAbsences = absencesByDate.get(date) ?? [];
    return {
      date,
      weekday: weekdayName(date),
      weekend: [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()),
      periods: dayPeriods.map((period) => ({
        start: timeOfInstant(period.startAt, period.startOffsetMinutes),
        end:
          period.endAt === null
            ? null
            : timeOfInstant(period.endAt, period.endOffsetMinutes ?? period.startOffsetMinutes),
        endsNextDay: period.endDate !== null && period.endDate !== period.startDate,
        seconds: period.seconds,
      })),
      absences: dayAbsences.map((absence) => {
        const category = categories.get(absence.categoryId);
        return {
          name: category?.name ?? 'Absence',
          color: category?.color ?? '#64748b',
          fraction: absence.fraction,
          seconds: absence.durationSeconds,
          counted: category ? isReducingCategory(category) : true,
          holiday: category ? isHolidayCategory(category) : false,
        };
      }),
      workedSeconds: dayPeriods.reduce((sum, period) => sum + period.seconds, 0),
    };
  });

  const workedSeconds = days.reduce((sum, day) => sum + day.workedSeconds, 0);
  const absenceSeconds = reducingAbsenceSeconds(leaveAbsences, options.categories);
  const absenceHalves = reducingAbsenceHalves(leaveAbsences, options.categories);
  const holidayHalves = holidayAbsenceHalves(monthAbsences, options.categories);

  return {
    month: options.month,
    monthTitle: monthLabel(options.month),
    first,
    last,
    days,
    workedDays: days.filter((day) => day.periods.length > 0).length,
    periodCount: periods.length,
    maxPeriodsPerDay: days.reduce((max, day) => Math.max(max, day.periods.length), 0),
    workedSeconds,
    absenceSeconds,
    absenceHalves,
    holidayHalves,
    weeklyTargetSeconds: options.settings.weeklyTargetSeconds,
    uncountedAbsenceCount: monthAbsences.filter(
      (absence) => !isReducingCategory(categories.get(absence.categoryId)),
    ).length,
    owner: options.owner ?? null,
    generatedAt: options.generatedAt,
  };
}

function shortDate(date: CivilDate): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

function fullDate(date: CivilDate): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}

function dateTime(instant: Instant): string {
  const date = new Date(instant);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()} à ${hours}:${minutes}`;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function periodCell(period: ReportPeriod): string {
  const end = period.end === null ? 'en cours' : `${period.end}${period.endsNextDay ? ' +1' : ''}`;
  return `<span class="rp-period">
      <span class="rp-period-times">${escapeHtml(period.start)}–${escapeHtml(end)}</span>
      <span class="rp-period-duration">${formatDuration(period.seconds)}</span>
    </span>`;
}

function periodCells(periods: readonly ReportPeriod[], maxPeriods: number): string {
  if (periods.length === 0) return '<span class="rp-empty">—</span>';
  const layout = maxPeriods >= 3 ? ' rp-periods--three' : '';
  return `<span class="rp-periods${layout}">${periods.map(periodCell).join('')}</span>`;
}

function absenceCells(absences: readonly ReportAbsence[]): string {
  if (absences.length === 0) return '<span class="rp-empty">—</span>';
  return `<span class="rp-absences">${absences
    .map(
      (absence) => `<span class="rp-absence" title="${escapeHtml(absence.name)}">
        <span class="rp-absence-dot" style="--rp-absence-color: ${escapeHtml(absence.color)}"></span>
        <span class="rp-absence-name">${escapeHtml(absence.name)}</span>
        ${absence.holiday ? '' : `<span class="rp-absence-quantity">${absence.fraction === 'full' ? '1 j' : '½ j'}</span>`}
      </span>`,
    )
    .join('')}</span>`;
}

/**
 * Rendu du rapport sous forme de feuille A4 autonome.
 * Le mois entier est listé jour par jour ; la découpe en pages A4 est ensuite
 * assurée par `report-pages.ts`, qui répète l'en-tête du tableau si nécessaire.
 */
export function renderMonthlyReport(report: MonthlyReport): string {
  const ownerName = report.owner?.name?.trim() || report.owner?.email || null;
  const ownerEmail = report.owner?.name?.trim() ? report.owner.email : null;
  const absenceValue = `${formatHalves(report.absenceHalves)} j`;
  const holidayValue = `${formatHalves(report.holidayHalves)} j`;
  const hasHolidays = report.holidayHalves > 0;
  const absenceHeader = hasHolidays ? 'Absence / férié' : 'Absence';
  const rows = report.days
    .map(
      (day) => `<tr class="rp-day${day.weekend ? ' rp-day--weekend' : ''}${
        day.periods.length === 0 && day.absences.length === 0 ? ' rp-day--empty' : ''
      }">
      <td class="rp-weekday">${escapeHtml(capitalize(day.weekday))}</td>
      <td class="rp-date">${shortDate(day.date)}</td>
      <td>${periodCells(day.periods, report.maxPeriodsPerDay)}</td>
      <td>${absenceCells(day.absences)}</td>
      <td class="rp-number rp-day-total">${
        day.workedSeconds > 0 ? formatDuration(day.workedSeconds) : '<span class="rp-empty">—</span>'
      }</td>
    </tr>`,
    )
    .join('');

  return `<article class="rp-sheet" aria-label="Relevé mensuel d’heures">
    <header class="rp-header">
      <div>
        <span class="rp-eyebrow">Relevé mensuel d’heures</span>
        <h1 class="rp-title">${escapeHtml(report.monthTitle)}</h1>
      </div>
      <div class="rp-meta">
        ${
          ownerName
            ? `<div class="rp-meta-row"><span class="rp-meta-label">Salarié</span><span class="rp-meta-value">${escapeHtml(ownerName)}</span></div>`
            : ''
        }
        ${
          ownerEmail
            ? `<div class="rp-meta-row"><span class="rp-meta-label">Compte</span><span class="rp-meta-value">${escapeHtml(ownerEmail)}</span></div>`
            : ''
        }
        <div class="rp-meta-row"><span class="rp-meta-label">Période</span><span class="rp-meta-value">${fullDate(report.first)} – ${fullDate(report.last)}</span></div>
      </div>
    </header>

    <section class="rp-kpis${hasHolidays ? ' rp-kpis--four' : ''}" aria-label="Synthèse du mois">
      <div class="rp-kpi">
        <span class="rp-kpi-label">Jours travaillés</span>
        <span class="rp-kpi-value">${report.workedDays}</span>
      </div>
      <div class="rp-kpi">
        <span class="rp-kpi-label">Temps travaillé</span>
        <span class="rp-kpi-value">${formatHoursMinutes(report.workedSeconds)}</span>
      </div>
      <div class="rp-kpi">
        <span class="rp-kpi-label">Absences</span>
        <span class="rp-kpi-value">${absenceValue}</span>
      </div>
      ${
        hasHolidays
          ? `<div class="rp-kpi">
        <span class="rp-kpi-label">Fériés</span>
        <span class="rp-kpi-value">${holidayValue}</span>
      </div>`
          : ''
      }
    </section>

    <table class="rp-table">
      <thead>
        <tr>
          <th class="rp-col-weekday">Jour</th>
          <th class="rp-col-date">Date</th>
          <th>Horaires</th>
          <th class="rp-col-absence">${absenceHeader}</th>
          <th class="rp-col-total rp-number">Total</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr>
          <td colspan="2">Total du mois</td>
          <td class="rp-foot-summary">${report.workedDays} jour${report.workedDays > 1 ? 's' : ''} travaillé${report.workedDays > 1 ? 's' : ''}</td>
          <td class="rp-number">${report.absenceHalves > 0 ? absenceValue : '—'}</td>
          <td class="rp-number">${formatDuration(report.workedSeconds)}</td>
        </tr>
      </tfoot>
    </table>

    <footer class="rp-footer">
      <div class="rp-footnote">
        <div>Document généré le ${dateTime(report.generatedAt)} · Base hebdomadaire : ${formatHoursMinutes(report.weeklyTargetSeconds)}</div>
        ${
          report.uncountedAbsenceCount > 0
            ? '<div>Les absences sans impact sur l’objectif ne sont pas déduites du total.</div>'
            : ''
        }
      </div>
    </footer>
  </article>`;
}
