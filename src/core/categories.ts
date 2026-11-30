import type { Absence, Category, Entitlement } from './types';
import { DEFAULT_FULL_DAY_SECONDS, DEFAULT_HALF_DAY_SECONDS } from './types';
import type { CivilDate, Instant } from './time';
import { addDays, addMonths, endOfMonth, startOfMonth } from './time';

export interface CategoryDraft {
  name: string;
  color: string;
  hasCounter: boolean;
  reducesWeeklyTarget: boolean;
  fullDaySeconds: number;
  halfDaySeconds: number;
  allowsFullDay: boolean;
  allowsHalfDay: boolean;
  defaultQuantityDays: number | null;
  referenceStartMd: string | null;
  referenceEndMd: string | null;
  bookingStartMd: string | null;
  bookingEndMd: string | null;
}

let idFactory: () => string = () => crypto.randomUUID();

/** Injecte une fabrique d'identifiants (utilisé par les tests). */
export function setIdFactory(factory: () => string): void {
  idFactory = factory;
}

export function newId(): string {
  return idFactory();
}

export function createCategory(draft: Partial<CategoryDraft> & { name: string }, now: Instant): Category {
  return {
    id: newId(),
    name: draft.name,
    color: draft.color ?? '#64748b',
    hasCounter: draft.hasCounter ?? false,
    reducesWeeklyTarget: draft.reducesWeeklyTarget ?? true,
    fullDaySeconds: draft.fullDaySeconds ?? DEFAULT_FULL_DAY_SECONDS,
    halfDaySeconds: draft.halfDaySeconds ?? DEFAULT_HALF_DAY_SECONDS,
    allowsFullDay: draft.allowsFullDay ?? true,
    allowsHalfDay: draft.allowsHalfDay ?? true,
    carryoverPolicy: 'lost',
    defaultQuantityDays: draft.defaultQuantityDays ?? null,
    referenceStartMd: draft.referenceStartMd ?? null,
    referenceEndMd: draft.referenceEndMd ?? null,
    bookingStartMd: draft.bookingStartMd ?? null,
    bookingEndMd: draft.bookingEndMd ?? null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

const CALENDAR_YEAR = { referenceStartMd: '01-01', referenceEndMd: '12-31', bookingStartMd: '01-01', bookingEndMd: '12-31' };

/** Catégories fournies au premier lancement ; entièrement modifiables ensuite. */
export function seedCategories(now: Instant): Category[] {
  return [
    createCategory(
      {
        name: 'RTT',
        color: '#6366f1',
        hasCounter: true,
        reducesWeeklyTarget: true,
        defaultQuantityDays: 12,
        ...CALENDAR_YEAR,
      },
      now,
    ),
    createCategory(
      {
        name: 'Congés payés',
        color: '#0ea5e9',
        hasCounter: true,
        reducesWeeklyTarget: true,
        defaultQuantityDays: 25,
        ...CALENDAR_YEAR,
      },
      now,
    ),
    createCategory(
      {
        name: 'Férié',
        color: '#f59e0b',
        hasCounter: false,
        reducesWeeklyTarget: true,
        allowsHalfDay: false,
        defaultQuantityDays: null,
        ...CALENDAR_YEAR,
      },
      now,
    ),
    createCategory(
      {
        name: 'Arrêt maladie',
        color: '#ef4444',
        hasCounter: false,
        reducesWeeklyTarget: true,
        defaultQuantityDays: null,
        ...CALENDAR_YEAR,
      },
      now,
    ),
  ];
}

/**
 * Signature d'une catégorie : deux catégories de même signature sont
 * indiscernables pour l'utilisateur (nom, couleur et réglages identiques).
 */
function categorySignature(category: Category): string {
  return [
    category.name.trim().toLocaleLowerCase('fr'),
    category.color.toLowerCase(),
    category.hasCounter ? '1' : '0',
    category.reducesWeeklyTarget ? '1' : '0',
    category.fullDaySeconds,
    category.halfDaySeconds,
    category.allowsFullDay ? '1' : '0',
    category.allowsHalfDay ? '1' : '0',
    category.defaultQuantityDays ?? '',
    category.referenceStartMd ?? '',
    category.referenceEndMd ?? '',
    category.bookingStartMd ?? '',
    category.bookingEndMd ?? '',
  ].join('|');
}

export interface CategoryRepair {
  categories: Category[];
  absences: Absence[];
  entitlements: Entitlement[];
}

/**
 * Répare les doublons stricts créés lorsque plusieurs appareils ont semé leurs
 * propres catégories initiales avant la première synchronisation : la plus
 * ancienne est conservée, les autres deviennent des tombstones et leurs
 * absences/droits sont réaffectés. Le choix du survivant ne dépend que de
 * `createdAt` (puis de l'identifiant), donc identique sur tous les appareils.
 */
export function dedupeCategories(
  categories: readonly Category[],
  absences: readonly Absence[],
  entitlements: readonly Entitlement[],
  now: Instant = Date.now(),
): CategoryRepair {
  const groups = new Map<string, Category[]>();
  categories.forEach((category) => {
    if (category.deletedAt !== null) return;
    const key = categorySignature(category);
    const group = groups.get(key);
    if (group) group.push(category);
    else groups.set(key, [category]);
  });

  const superseded = new Map<string, string>();
  groups.forEach((group) => {
    if (group.length < 2) return;
    const [survivor] = [...group].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    group.forEach((category) => {
      if (category.id !== survivor!.id) superseded.set(category.id, survivor!.id);
    });
  });

  if (superseded.size === 0) {
    return { categories: [...categories], absences: [...absences], entitlements: [...entitlements] };
  }

  return {
    categories: categories.map((category) =>
      superseded.has(category.id) ? { ...category, deletedAt: now, updatedAt: now } : category,
    ),
    absences: absences.map((absence) => {
      const categoryId = superseded.get(absence.categoryId);
      return categoryId ? { ...absence, categoryId, updatedAt: now } : absence;
    }),
    entitlements: entitlements.map((entitlement) => {
      const categoryId = superseded.get(entitlement.categoryId);
      return categoryId ? { ...entitlement, categoryId, updatedAt: now } : entitlement;
    }),
  };
}

/**
 * Calcule les dates civiles d'une période décrite en `MM-DD`, pour l'année de
 * début voulue. Une période dont la fin précède le début se termine l'année
 * suivante (ex. 06-01 → 05-31).
 */
export function resolvePeriod(md: { start: string; end: string }, year: number): { start: CivilDate; end: CivilDate } {
  const start: CivilDate = `${year}-${md.start}`;
  const startMonth = Number(md.start.slice(0, 2));
  const endMonth = Number(md.end.slice(0, 2));
  const endYear = endMonth < startMonth ? year + 1 : year;
  return { start, end: `${endYear}-${md.end}` };
}

/** Dates proposées pour un nouveau droit, d'après la catégorie et l'année. */
export function defaultEntitlementDates(
  category: Category,
  year: number,
): { referenceStart: CivilDate; referenceEnd: CivilDate; bookingStart: CivilDate | null; bookingEnd: CivilDate | null } {
  if (category.referenceStartMd && category.referenceEndMd) {
    const reference = resolvePeriod(
      { start: category.referenceStartMd, end: category.referenceEndMd },
      year,
    );
    const booking =
      category.bookingStartMd && category.bookingEndMd
        ? resolvePeriod({ start: category.bookingStartMd, end: category.bookingEndMd }, year)
        : null;
    return {
      referenceStart: reference.start,
      referenceEnd: reference.end,
      bookingStart: booking?.start ?? null,
      bookingEnd: booking?.end ?? null,
    };
  }
  return {
    referenceStart: startOfMonth(`${year}-01`),
    referenceEnd: endOfMonth(`${year}-12`),
    bookingStart: null,
    bookingEnd: null,
  };
}

/** Période de référence suggérée pour l'année civile en cours d'une date. */
export function entitlementYearHint(date: CivilDate): number {
  const year = Number(date.slice(0, 4));
  // Une période 06-01 → 05-31 déjà commencée reste celle de l'année précédente.
  return Number(date.slice(5, 7)) < 6 ? year - 1 : year;
}

/** Utilitaire : liste des mois civils couverts par une période. */
export function monthKeysBetween(start: CivilDate, end: CivilDate): string[] {
  const keys: string[] = [];
  let cursor = startOfMonth(start.slice(0, 7));
  let guard = 0;
  const paddedEnd = addDays(end, 1);
  while (cursor < paddedEnd && guard < 600) {
    keys.push(cursor.slice(0, 7));
    cursor = `${addMonths(cursor.slice(0, 7), 1)}-01`;
    guard += 1;
  }
  return keys;
}
