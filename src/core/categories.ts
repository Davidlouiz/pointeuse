import type { Absence, Category, Entitlement } from './types';
import { DEFAULT_FULL_DAY_SECONDS, DEFAULT_HALF_DAY_SECONDS } from './types';
import type { CivilDate, Instant } from './time';
import { addDays, addMonths, endOfMonth, startOfMonth } from './time';

export interface CategoryDraft {
  name: string;
  color: string;
  hasCounter: boolean;
  reducesWeeklyTarget: boolean;
  isHoliday: boolean;
  fullDaySeconds: number;
  halfDaySeconds: number;
  allowsFullDay: boolean;
  allowsHalfDay: boolean;
  defaultQuantityDays: number | null;
  periodStartMd: string | null;
  periodEndMd: string | null;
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
    isHoliday: draft.isHoliday ?? false,
    fullDaySeconds: draft.fullDaySeconds ?? DEFAULT_FULL_DAY_SECONDS,
    halfDaySeconds: draft.halfDaySeconds ?? DEFAULT_HALF_DAY_SECONDS,
    allowsFullDay: draft.allowsFullDay ?? true,
    allowsHalfDay: draft.allowsHalfDay ?? true,
    carryoverPolicy: 'lost',
    defaultQuantityDays: draft.defaultQuantityDays ?? null,
    periodStartMd: draft.periodStartMd ?? null,
    periodEndMd: draft.periodEndMd ?? null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

const CALENDAR_YEAR = { periodStartMd: '01-01', periodEndMd: '12-31' };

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
        isHoliday: true,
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
    category.isHoliday ? '1' : '0',
    category.fullDaySeconds,
    category.halfDaySeconds,
    category.allowsFullDay ? '1' : '0',
    category.allowsHalfDay ? '1' : '0',
    category.defaultQuantityDays ?? '',
    category.periodStartMd ?? '',
    category.periodEndMd ?? '',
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

/** Période de pose proposée pour un nouveau droit, d'après la catégorie et l'année. */
export function defaultEntitlementPeriod(
  category: Category,
  year: number,
): { start: CivilDate; end: CivilDate } {
  if (category.periodStartMd && category.periodEndMd) {
    return resolvePeriod({ start: category.periodStartMd, end: category.periodEndMd }, year);
  }
  return { start: startOfMonth(`${year}-01`), end: endOfMonth(`${year}-12`) };
}

/** Année de début à proposer pour la période de pose contenant (ou précédant) une date. */
export function entitlementYearHint(category: Category, date: CivilDate): number {
  const year = Number(date.slice(0, 4));
  const startMonth = category.periodStartMd ? Number(category.periodStartMd.slice(0, 2)) : 1;
  return Number(date.slice(5, 7)) < startMonth ? year - 1 : year;
}

function periodLabel(start: CivilDate, end: CivilDate): string {
  return `${start.slice(8, 10)}/${start.slice(5, 7)}/${start.slice(0, 4)} → ${end.slice(8, 10)}/${end.slice(
    5,
    7,
  )}/${end.slice(0, 4)}`;
}

/**
 * Refuse une absence hors de la période de pose du droit de sa catégorie.
 * Les catégories sans compteur ne portent pas de droits : aucune période ne
 * s'y applique. Retourne `null` si la date est acceptée.
 */
export function absencePeriodError(
  category: Category,
  entitlements: readonly Entitlement[],
  date: CivilDate,
): string | null {
  if (!category.hasCounter) return null;
  const periods = entitlements
    .filter((entitlement) => entitlement.deletedAt === null && entitlement.categoryId === category.id)
    .sort((a, b) => b.periodStart.localeCompare(a.periodStart));
  if (periods.length === 0) {
    return `Aucune période de pose pour « ${category.name} » : attribuez d’abord des droits`;
  }
  if (periods.some((entitlement) => date >= entitlement.periodStart && date <= entitlement.periodEnd)) {
    return null;
  }
  const windows = periods
    .map((entitlement) => periodLabel(entitlement.periodStart, entitlement.periodEnd))
    .join(', ');
  return `Hors période de pose pour « ${category.name} » (${windows})`;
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
