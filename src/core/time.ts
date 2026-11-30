/**
 * Utilitaires de temps.
 *
 * Convention importante :
 * - une « durée » est toujours un nombre entier de secondes ;
 * - la granularité métier est la minute : un pointage est arrondi à la minute inférieure ;
 * - un « instant » est un timestamp epoch en millisecondes ;
 * - une « date civile » est une chaîne `YYYY-MM-DD` locale, indépendante de tout fuseau ;
 * - `tzOffsetMinutes` est le décalage en minutes *à l'est* de UTC (UTC+1 => 60).
 */

export type Seconds = number;
export type Instant = number;
export type CivilDate = string;
export type MonthKey = string; // YYYY-MM

export const MS_PER_DAY = 86_400_000;
export const SECONDS_PER_DAY = 86_400;

const CIVIL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;

export function assertCivilDate(value: string): CivilDate {
  if (!CIVIL_DATE_RE.test(value)) {
    throw new Error(`Date civile invalide : ${value}`);
  }
  return value;
}

export function assertMonthKey(value: string): MonthKey {
  if (!MONTH_RE.test(value)) {
    throw new Error(`Mois invalide : ${value}`);
  }
  return value;
}

/** Décalage en minutes à l'est de UTC pour un instant donné (UTC+1 => 60). */
export function offsetMinutesAt(instant: Instant): number {
  return -new Date(instant).getTimezoneOffset();
}

export function nowMs(): Instant {
  return Date.now();
}

/** Ramène un instant au début de sa minute (granularité de saisie des pointages). */
export function floorToMinute(instant: Instant): Instant {
  return Math.floor(instant / 60_000) * 60_000;
}

function utcMsFromCivil(date: CivilDate): number {
  assertCivilDate(date);
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return Date.UTC(year, month - 1, day);
}

function civilFromUtcMs(ms: number): CivilDate {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Date civile observée à cet instant, dans le fuseau indiqué. */
export function civilDateOfInstant(instant: Instant, offsetMinutes: number): CivilDate {
  return civilFromUtcMs(instant + offsetMinutes * 60_000);
}

/** Heure locale (HH:MM) observée à cet instant, dans le fuseau indiqué. */
export function timeOfInstant(instant: Instant, offsetMinutes: number): string {
  const shifted = new Date(instant + offsetMinutes * 60_000);
  return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
}

/** Instant correspondant à une date civile, une heure locale et un décalage donné. */
export function instantFromCivil(
  date: CivilDate,
  hours: number,
  minutes: number,
  offsetMinutes: number,
): Instant {
  return utcMsFromCivil(date) + (hours * 60 + minutes) * 60_000 - offsetMinutes * 60_000;
}

export function addDays(date: CivilDate, days: number): CivilDate {
  return civilFromUtcMs(utcMsFromCivil(date) + days * MS_PER_DAY);
}

export function diffDays(from: CivilDate, to: CivilDate): number {
  return Math.round((utcMsFromCivil(to) - utcMsFromCivil(from)) / MS_PER_DAY);
}

/** 0 = dimanche, 1 = lundi, ... 6 = samedi. */
export function dayOfWeek(date: CivilDate): number {
  return new Date(utcMsFromCivil(date)).getUTCDay();
}

/** Lundi de la semaine contenant `date`. */
export function startOfWeek(date: CivilDate): CivilDate {
  const shift = (dayOfWeek(date) + 6) % 7;
  return addDays(date, -shift);
}

export function endOfWeek(date: CivilDate): CivilDate {
  return addDays(startOfWeek(date), 6);
}

export function monthOf(date: CivilDate): MonthKey {
  return date.slice(0, 7);
}

export function startOfMonth(month: MonthKey): CivilDate {
  assertMonthKey(month);
  return `${month}-01`;
}

export function daysInMonth(month: MonthKey): number {
  assertMonthKey(month);
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
}

export function endOfMonth(month: MonthKey): CivilDate {
  return `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
}

export function addMonths(month: MonthKey, delta: number): MonthKey {
  assertMonthKey(month);
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + delta;
  const normalizedYear = year + Math.floor(m / 12);
  const normalizedMonth = ((m % 12) + 12) % 12;
  return `${normalizedYear}-${String(normalizedMonth + 1).padStart(2, '0')}`;
}

/** Liste des dates civiles entre deux bornes incluses. */
export function eachDay(from: CivilDate, to: CivilDate): CivilDate[] {
  const days: CivilDate[] = [];
  const count = diffDays(from, to);
  for (let i = 0; i <= count; i += 1) {
    days.push(addDays(from, i));
  }
  return days;
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Durée au format `HH:MM`, à la minute inférieure (heures non bornées : 120:30 est valide). */
export function formatDuration(seconds: Seconds): string {
  const negative = seconds < 0;
  const totalMinutes = Math.floor(Math.abs(Math.trunc(seconds)) / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${negative ? '-' : ''}${pad2(hours)}:${pad2(minutes)}`;
}

/** Heures décimales à la française : 131400 s => « 36,5 ». */
export function formatDecimalHours(seconds: Seconds, digits = 1): string {
  const value = seconds / 3600;
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return rounded.toFixed(digits).replace('.', ',');
}

/** Durée lisible : 26280 s => « 7 h 18 ». */
export function formatHoursMinutes(seconds: Seconds): string {
  const negative = seconds < 0;
  const total = Math.abs(Math.trunc(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (minutes === 0) return `${negative ? '-' : ''}${hours} h`;
  return `${negative ? '-' : ''}${hours} h ${pad2(minutes)}`;
}

/** Quantité en jours vers un nombre de demi-journées, arrondi au centième de jour. */
export function halvesFromDays(days: number): number {
  return Math.round(days * 100) / 50;
}

/** Nombre de demi-journées vers une quantité en jours, arrondie au centième. */
export function daysFromHalves(halves: number): number {
  return Math.round(halves * 50) / 100;
}

/** Nombre de demi-journées vers « 12 », « 4,5 » ou « 2,08 ». */
export function formatHalves(halves: number): string {
  return String(daysFromHalves(halves)).replace('.', ',');
}

/** Formatte un instant en ISO 8601 avec son décalage (2026-11-30T08:00:00+01:00). */
export function formatIsoWithOffset(instant: Instant, offsetMinutes: number): string {
  const shifted = new Date(instant + offsetMinutes * 60_000);
  const date = shifted.toISOString().slice(0, 10);
  const millis = shifted.getUTCMilliseconds();
  const time = `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}:${pad2(
    shifted.getUTCSeconds(),
  )}${millis === 0 ? '' : `.${String(millis).padStart(3, '0')}`}`;
  const sign = offsetMinutes < 0 ? '-' : '+';
  const abs = Math.abs(offsetMinutes);
  return `${date}T${time}${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

export interface ParsedTimestamp {
  at: Instant;
  offsetMinutes: number;
}

/**
 * Analyse un horodatage ISO 8601.
 * - avec décalage (`...+02:00` ou `...Z`) : le décalage est conservé ;
 * - sans décalage (`2026-11-30T08:00:00`) : l'heure est interprétée dans le fuseau de l'appareil.
 */
export function parseIsoTimestamp(value: string): ParsedTimestamp {
  const trimmed = value.trim();
  const at = Date.parse(trimmed);
  if (Number.isNaN(at)) throw new Error(`Horodatage invalide : ${value}`);
  const match = /(Z|[+-]\d{2}:?\d{2})$/.exec(trimmed);
  if (!match) return { at, offsetMinutes: offsetMinutesAt(at) };
  const suffix = match[1];
  if (suffix === 'Z') return { at, offsetMinutes: 0 };
  const sign = suffix.startsWith('-') ? -1 : 1;
  const digits = suffix.slice(1).replace(':', '');
  const hours = Number(digits.slice(0, 2));
  const minutes = Number(digits.slice(2, 4));
  return { at, offsetMinutes: sign * (hours * 60 + minutes) };
}

/** Analyse une date civile + une heure locale saisies dans un formulaire. */
export function parseLocalDateTime(date: CivilDate, time: string): ParsedTimestamp | null {
  if (!CIVIL_DATE_RE.test(date)) return null;
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? 0);
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  const at = new Date(
    `${date}T${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`,
  ).getTime();
  if (Number.isNaN(at)) return null;
  return { at, offsetMinutes: offsetMinutesAt(at) };
}

/** Époque -> « JJ/MM » pour l'affichage. */
export function formatShortDate(date: CivilDate): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

export function weekdayName(date: CivilDate): string {
  return WEEKDAYS[dayOfWeek(date)] ?? '';
}

export function monthLabel(month: MonthKey): string {
  assertMonthKey(month);
  const index = Number(month.slice(5, 7)) - 1;
  return `${MONTHS[index] ?? ''} ${month.slice(0, 4)}`;
}

export function isoDateOf(date: CivilDate): string {
  return date;
}
