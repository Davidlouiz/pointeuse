import type { Absence, Category, Entitlement, Pointage } from '../src/core/types';
import { DEFAULT_FULL_DAY_SECONDS, DEFAULT_HALF_DAY_SECONDS } from '../src/core/types';

export const TZ_PARIS = 60;
export const TZ_UTC = 0;

let sequence = 0;

export function resetSequence(): void {
  sequence = 0;
}

interface PointageOptions {
  id?: string;
  offset?: number;
  createdAt?: number;
  deletedAt?: number | null;
}

/** Construit un pointage à partir d'une date civile et d'une heure locale. */
export function pointage(
  date: string,
  hours: number,
  minutes: number,
  options: PointageOptions = {},
): Pointage {
  const offset = options.offset ?? TZ_PARIS;
  sequence += 1;
  const at = Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
    hours,
    minutes,
  ) - offset * 60_000;
  return {
    id: options.id ?? `p${String(sequence).padStart(4, '0')}`,
    at,
    tzOffsetMinutes: offset,
    createdAt: options.createdAt ?? at,
    updatedAt: options.createdAt ?? at,
    deletedAt: options.deletedAt ?? null,
  };
}

export function category(overrides: Partial<Category> & { id: string; name: string }): Category {
  return {
    id: overrides.id,
    name: overrides.name,
    color: overrides.color ?? '#6366f1',
    hasCounter: overrides.hasCounter ?? false,
    reducesWeeklyTarget: overrides.reducesWeeklyTarget ?? true,
    fullDaySeconds: overrides.fullDaySeconds ?? DEFAULT_FULL_DAY_SECONDS,
    halfDaySeconds: overrides.halfDaySeconds ?? DEFAULT_HALF_DAY_SECONDS,
    allowsFullDay: overrides.allowsFullDay ?? true,
    allowsHalfDay: overrides.allowsHalfDay ?? true,
    carryoverPolicy: 'lost',
    defaultQuantityDays: overrides.defaultQuantityDays ?? null,
    referenceStartMd: overrides.referenceStartMd ?? null,
    referenceEndMd: overrides.referenceEndMd ?? null,
    bookingStartMd: overrides.bookingStartMd ?? null,
    bookingEndMd: overrides.bookingEndMd ?? null,
    archivedAt: overrides.archivedAt ?? null,
    createdAt: overrides.createdAt ?? 0,
    updatedAt: overrides.updatedAt ?? 0,
    deletedAt: overrides.deletedAt ?? null,
  };
}

export function absence(
  id: string,
  categoryId: string,
  date: string,
  fraction: 'full' | 'half',
  fullDaySeconds = DEFAULT_FULL_DAY_SECONDS,
  halfDaySeconds = DEFAULT_HALF_DAY_SECONDS,
): Absence {
  return {
    id,
    categoryId,
    date,
    fraction,
    durationSeconds: fraction === 'full' ? fullDaySeconds : halfDaySeconds,
    createdAt: 0,
    updatedAt: 0,
    deletedAt: null,
  };
}

export function entitlement(
  id: string,
  categoryId: string,
  allocatedHalves: number,
  referenceStart: string,
  referenceEnd: string,
  bookingStart: string | null = null,
  bookingEnd: string | null = null,
): Entitlement {
  return {
    id,
    categoryId,
    allocatedHalves,
    referenceStart,
    referenceEnd,
    bookingStart,
    bookingEnd,
    createdAt: 0,
    updatedAt: 0,
    deletedAt: null,
  };
}
