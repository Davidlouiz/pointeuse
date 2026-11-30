import { formatDuration, formatHoursMinutes, monthLabel, weekdayName, type CivilDate, type MonthKey } from '../core/time';
import { html, type RawHtml } from './dom';

export function monthBar(month: MonthKey): RawHtml {
  return html`<div class="monthbar">
    <button class="icon-btn" data-action="month-prev" aria-label="Mois précédent">‹</button>
    <button class="month-label" data-action="month-today">${monthLabel(month)}</button>
    <button class="icon-btn" data-action="month-next" aria-label="Mois suivant">›</button>
  </div>`;
}

export function dayLabel(date: CivilDate): string {
  return `${weekdayName(date)} ${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

export function durationCell(seconds: number): string {
  return formatDuration(seconds);
}

export function hoursLabel(seconds: number): string {
  return formatHoursMinutes(seconds);
}
