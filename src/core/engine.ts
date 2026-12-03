import type { Absence, Category, Entitlement, Pointage } from './types';
import type { CivilDate, Instant, MonthKey, Seconds } from './time';
import {
  addDays,
  civilDateOfInstant,
  endOfMonth,
  endOfWeek,
  eachDay,
  monthOf,
  startOfMonth,
  startOfWeek,
} from './time';

/* ------------------------------------------------------------------ */
/* Pointages et périodes                                               */
/* ------------------------------------------------------------------ */

export function isActive<T extends { deletedAt: Instant | null }>(item: T): boolean {
  return item.deletedAt === null;
}

/** Tri stable : horodatage, puis date de création, puis identifiant (cf. §5.5). */
export function comparePointages(a: Pointage, b: Pointage): number {
  if (a.at !== b.at) return a.at - b.at;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id.localeCompare(b.id);
}

export function sortPointages(pointages: readonly Pointage[]): Pointage[] {
  return pointages.filter(isActive).sort(comparePointages);
}

export interface Period {
  key: string;
  startId: string;
  endId: string | null;
  startAt: Instant;
  endAt: Instant | null;
  startOffsetMinutes: number;
  endOffsetMinutes: number | null;
  startDate: CivilDate;
  endDate: CivilDate | null;
  seconds: Seconds;
  ongoing: boolean;
}

/**
 * Interprète les pointages comme une succession début/fin.
 * Un nombre impair de pointages laisse la dernière période « en cours ».
 * Une période est rattachée à la journée civile de son début.
 */
export function buildPeriods(pointages: readonly Pointage[], now: Instant): Period[] {
  const sorted = sortPointages(pointages);
  const periods: Period[] = [];
  for (let i = 0; i < sorted.length; i += 2) {
    const start = sorted[i];
    if (!start) break;
    const end = sorted[i + 1] ?? null;
    const ongoing = end === null;
    const endAt = end ? end.at : null;
    const elapsed = endAt === null ? now - start.at : endAt - start.at;
    // Granularité minute : les secondes ne sont jamais comptabilisées.
    const elapsedMinutes = Math.floor(elapsed / 60_000);
    periods.push({
      key: `${start.id}|${end ? end.id : ''}`,
      startId: start.id,
      endId: end ? end.id : null,
      startAt: start.at,
      endAt,
      startOffsetMinutes: start.tzOffsetMinutes,
      endOffsetMinutes: end ? end.tzOffsetMinutes : null,
      startDate: civilDateOfInstant(start.at, start.tzOffsetMinutes),
      endDate: end ? civilDateOfInstant(end.at, end.tzOffsetMinutes) : null,
      seconds: Math.max(0, elapsedMinutes * 60),
      ongoing,
    });
  }
  return periods;
}

/** Période en cours (pointage impair), si elle existe. */
export function currentPeriod(periods: readonly Period[]): Period | null {
  const last = periods[periods.length - 1];
  return last && last.ongoing ? last : null;
}

export function periodsInRange(periods: readonly Period[], from: CivilDate, to: CivilDate): Period[] {
  return periods.filter((period) => period.startDate >= from && period.startDate <= to);
}

export function totalSeconds(periods: readonly Period[]): Seconds {
  return periods.reduce((sum, period) => sum + period.seconds, 0);
}

/* ------------------------------------------------------------------ */
/* Absences                                                            */
/* ------------------------------------------------------------------ */

export function activeAbsences(absences: readonly Absence[]): Absence[] {
  return absences.filter(isActive);
}

export function absencesInRange(absences: readonly Absence[], from: CivilDate, to: CivilDate): Absence[] {
  return activeAbsences(absences)
    .filter((absence) => absence.date >= from && absence.date <= to)
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)));
}

export function isReducingCategory(category: Category | undefined): boolean {
  return Boolean(category && category.reducesWeeklyTarget && isActive(category));
}

export function isHolidayCategory(category: Category | undefined): boolean {
  return Boolean(category && category.isHoliday && isActive(category));
}

/** Nombre de demi-journées de jours fériés enregistrés. */
export function holidayAbsenceHalves(
  absences: readonly Absence[],
  categories: readonly Category[],
): number {
  const byId = new Map(categories.map((category) => [category.id, category]));
  return absences.reduce(
    (sum, absence) =>
      isHolidayCategory(byId.get(absence.categoryId)) ? sum + fractionHalves(absence.fraction) : sum,
    0,
  );
}

export interface AbsenceBreakdown {
  categoryId: string;
  seconds: Seconds;
}

/** Détail, par catégorie, des absences qui diminuent l'objectif hebdomadaire. */
export function reducingAbsenceBreakdown(
  absences: readonly Absence[],
  categories: readonly Category[],
): AbsenceBreakdown[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const totals = new Map<string, Seconds>();
  for (const absence of absences) {
    if (!isReducingCategory(byId.get(absence.categoryId))) continue;
    totals.set(absence.categoryId, (totals.get(absence.categoryId) ?? 0) + absence.durationSeconds);
  }
  return categories
    .filter((category) => totals.has(category.id))
    .map((category) => ({ categoryId: category.id, seconds: totals.get(category.id) ?? 0 }));
}

/** Somme des valeurs horaires des absences qui diminuent l'objectif hebdomadaire. */
export function reducingAbsenceSeconds(
  absences: readonly Absence[],
  categories: readonly Category[],
): Seconds {
  return reducingAbsenceBreakdown(absences, categories).reduce((sum, item) => sum + item.seconds, 0);
}

/** Nombre de demi-journées d'absence qui diminuent l'objectif hebdomadaire. */
export function reducingAbsenceHalves(
  absences: readonly Absence[],
  categories: readonly Category[],
): number {
  const byId = new Map(categories.map((category) => [category.id, category]));
  return absences.reduce(
    (sum, absence) =>
      isReducingCategory(byId.get(absence.categoryId)) ? sum + fractionHalves(absence.fraction) : sum,
    0,
  );
}

/* ------------------------------------------------------------------ */
/* Journée                                                             */
/* ------------------------------------------------------------------ */

export interface DayView {
  date: CivilDate;
  periods: Period[];
  absences: Absence[];
  workedSeconds: Seconds;
  ongoingSeconds: Seconds;
  absenceSeconds: Seconds;
}

export function computeDayView(
  date: CivilDate,
  periods: readonly Period[],
  absences: readonly Absence[],
  categories: readonly Category[],
): DayView {
  const dayPeriods = periods.filter((period) => period.startDate === date);
  const dayAbsences = absencesInRange(absences, date, date);
  return {
    date,
    periods: dayPeriods,
    absences: dayAbsences,
    workedSeconds: totalSeconds(dayPeriods),
    ongoingSeconds: totalSeconds(dayPeriods.filter((period) => period.ongoing)),
    absenceSeconds: reducingAbsenceSeconds(dayAbsences, categories),
  };
}

/* ------------------------------------------------------------------ */
/* Semaine                                                             */
/* ------------------------------------------------------------------ */

export interface WeekSummary {
  start: CivilDate;
  end: CivilDate;
  workedSeconds: Seconds;
  ongoingSeconds: Seconds;
  /** Temps assimilé aux absences ayant un impact sur l'objectif. */
  absenceSeconds: Seconds;
  /** Détail des absences déductibles, par catégorie. */
  absenceByCategory: AbsenceBreakdown[];
  baseTargetSeconds: Seconds;
  /** Objectif diminué des absences (cf. §7.2). */
  adjustedTargetSeconds: Seconds;
  /** Travail + absences (§7.2). */
  countedSeconds: Seconds;
  /** Travail - objectif ajusté (négatif = reste à faire). */
  balanceSeconds: Seconds;
  remainingSeconds: Seconds;
  done: boolean;
}

export function computeWeekSummary(args: {
  date: CivilDate;
  periods: readonly Period[];
  absences: readonly Absence[];
  categories: readonly Category[];
  weeklyTargetSeconds: Seconds;
}): WeekSummary {
  const start = startOfWeek(args.date);
  const end = endOfWeek(args.date);
  const weekPeriods = periodsInRange(args.periods, start, end);
  const weekAbsences = absencesInRange(args.absences, start, end);
  const workedSeconds = totalSeconds(weekPeriods);
  const ongoingSeconds = totalSeconds(weekPeriods.filter((period) => period.ongoing));
  const absenceSeconds = reducingAbsenceSeconds(weekAbsences, args.categories);
  const adjustedTargetSeconds = Math.max(0, args.weeklyTargetSeconds - absenceSeconds);
  const balanceSeconds = workedSeconds - adjustedTargetSeconds;
  return {
    start,
    end,
    workedSeconds,
    ongoingSeconds,
    absenceSeconds,
    absenceByCategory: reducingAbsenceBreakdown(weekAbsences, args.categories),
    baseTargetSeconds: args.weeklyTargetSeconds,
    adjustedTargetSeconds,
    countedSeconds: workedSeconds + absenceSeconds,
    balanceSeconds,
    remainingSeconds: Math.max(0, adjustedTargetSeconds - workedSeconds),
    done: workedSeconds >= adjustedTargetSeconds,
  };
}

/* ------------------------------------------------------------------ */
/* Mois                                                                */
/* ------------------------------------------------------------------ */

export interface MonthView {
  month: MonthKey;
  first: CivilDate;
  last: CivilDate;
  days: DayView[];
  workedSeconds: Seconds;
  ongoingSeconds: Seconds;
  absenceSeconds: Seconds;
  /** Nombre de demi-journées d'absence déductibles du mois (hors fériés). */
  absenceHalves: number;
  /** Nombre de demi-journées de jours fériés du mois. */
  holidayHalves: number;
  weeks: WeekSummary[];
}

export function weeksOfMonth(month: MonthKey): Array<{ start: CivilDate; end: CivilDate }> {
  const first = startOfMonth(month);
  const last = endOfMonth(month);
  const weeks: Array<{ start: CivilDate; end: CivilDate }> = [];
  let cursor = startOfWeek(first);
  while (cursor <= last) {
    weeks.push({ start: cursor, end: endOfWeek(cursor) });
    cursor = addDays(cursor, 7);
  }
  return weeks;
}

export function computeMonthView(args: {
  month: MonthKey;
  pointages: readonly Pointage[];
  absences: readonly Absence[];
  categories: readonly Category[];
  weeklyTargetSeconds: Seconds;
  now: Instant;
}): MonthView {
  const periods = buildPeriods(args.pointages, args.now);
  const first = startOfMonth(args.month);
  const last = endOfMonth(args.month);
  const monthPeriods = periodsInRange(periods, first, last);
  const monthAbsences = absencesInRange(args.absences, first, last);
  const byId = new Map(args.categories.map((category) => [category.id, category]));
  const leaveAbsences = monthAbsences.filter(
    (absence) => !isHolidayCategory(byId.get(absence.categoryId)),
  );

  const dates = new Set<CivilDate>();
  monthPeriods.forEach((period) => dates.add(period.startDate));
  monthAbsences.forEach((absence) => dates.add(absence.date));

  const days = [...dates]
    .sort((a, b) => b.localeCompare(a))
    .map((date) => computeDayView(date, periods, args.absences, args.categories));

  const weeks = weeksOfMonth(args.month).map((week) =>
    computeWeekSummary({
      date: week.start,
      periods,
      absences: args.absences,
      categories: args.categories,
      weeklyTargetSeconds: args.weeklyTargetSeconds,
    }),
  );

  return {
    month: args.month,
    first,
    last,
    days,
    workedSeconds: totalSeconds(monthPeriods),
    ongoingSeconds: totalSeconds(monthPeriods.filter((period) => period.ongoing)),
    absenceSeconds: reducingAbsenceSeconds(leaveAbsences, args.categories),
    absenceHalves: reducingAbsenceHalves(leaveAbsences, args.categories),
    holidayHalves: holidayAbsenceHalves(monthAbsences, args.categories),
    weeks,
  };
}

/* ------------------------------------------------------------------ */
/* Compteurs de droits                                                 */
/* ------------------------------------------------------------------ */

export interface CounterLine {
  entitlementId: string;
  categoryId: string;
  categoryName: string;
  color: string;
  allocatedHalves: number;
  consumedHalves: number;
  /** Solde restant brut (peut être positif sur une période terminée). */
  remainingHalves: number;
  /** Solde réellement disponible : 0 si la période est terminée (droits perdus). */
  availableHalves: number;
  /** Période de pose : fenêtre de saisie et de décompte des absences. */
  periodStart: CivilDate;
  periodEnd: CivilDate;
  isCurrent: boolean;
  expired: boolean;
}

function fractionHalves(fraction: Absence['fraction']): number {
  return fraction === 'full' ? 2 : 1;
}

/**
 * Décompte les absences d'un droit sur sa période de pose : seules comptent
 * les absences dont la date tombe dans l'intervalle.
 */
export function computeCounterLine(
  entitlement: Entitlement,
  absences: readonly Absence[],
  category: Category,
  asOf: CivilDate,
): CounterLine {
  const consumedHalves = activeAbsences(absences)
    .filter(
      (absence) =>
        absence.categoryId === entitlement.categoryId &&
        absence.date >= entitlement.periodStart &&
        absence.date <= entitlement.periodEnd,
    )
    .reduce((sum, absence) => sum + fractionHalves(absence.fraction), 0);
  const remainingHalves = entitlement.allocatedHalves - consumedHalves;
  const expired = asOf > entitlement.periodEnd;
  return {
    entitlementId: entitlement.id,
    categoryId: entitlement.categoryId,
    categoryName: category.name,
    color: category.color,
    allocatedHalves: entitlement.allocatedHalves,
    consumedHalves,
    remainingHalves,
    availableHalves: expired ? 0 : Math.max(0, remainingHalves),
    periodStart: entitlement.periodStart,
    periodEnd: entitlement.periodEnd,
    isCurrent:
      asOf >= entitlement.periodStart &&
      asOf <= entitlement.periodEnd,
    expired,
  };
}

export interface CounterSection {
  categoryId: string;
  categoryName: string;
  color: string;
  lines: CounterLine[];
  /** Droit couvrant la date du jour, s'il existe. */
  current: CounterLine | null;
}

export function computeCounters(args: {
  categories: readonly Category[];
  entitlements: readonly Entitlement[];
  absences: readonly Absence[];
  asOf: CivilDate;
}): CounterSection[] {
  const sections: CounterSection[] = [];
  for (const category of args.categories) {
    if (!category.hasCounter || !isActive(category)) continue;
    const lines = args.entitlements
      .filter((entitlement) => isActive(entitlement) && entitlement.categoryId === category.id)
      .sort((a, b) => b.periodStart.localeCompare(a.periodStart))
      .map((entitlement) => computeCounterLine(entitlement, args.absences, category, args.asOf));
    sections.push({
      categoryId: category.id,
      categoryName: category.name,
      color: category.color,
      lines,
      current: lines.find((line) => line.isCurrent) ?? null,
    });
  }
  return sections;
}

/** Mois d'une date civile (raccourci lisible pour l'UI). */
export function monthOfDate(date: CivilDate): MonthKey {
  return monthOf(date);
}

/** Nombre de jours civils entre deux bornes, bornes incluses. */
export function dayCount(from: CivilDate, to: CivilDate): number {
  return eachDay(from, to).length;
}
