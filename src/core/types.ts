import type { CivilDate, Instant, Seconds } from './time';

export const SCHEMA_VERSION = 2;

export const DEFAULT_WEEKLY_TARGET_SECONDS: Seconds = 36.5 * 3600; // 131 400 s
export const DEFAULT_FULL_DAY_SECONDS: Seconds = 7 * 3600 + 18 * 60; // 26 280 s
export const DEFAULT_HALF_DAY_SECONDS: Seconds = 3 * 3600 + 39 * 60; // 13 140 s

export type Fraction = 'full' | 'half';

/**
 * Seule politique supportée : les droits non utilisés sont perdus à la fin de
 * la période de pose. Le champ existe pour permettre des évolutions
 * ultérieures du schéma sans migration destructive.
 */
export type CarryoverPolicy = 'lost';

export interface Pointage {
  id: string;
  /** Horodatage précis de l'événement (epoch ms). */
  at: Instant;
  /** Décalage du fuseau local au moment de l'événement, en minutes à l'est de UTC. */
  tzOffsetMinutes: number;
  createdAt: Instant;
  updatedAt: Instant;
  deletedAt: Instant | null;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  hasCounter: boolean;
  reducesWeeklyTarget: boolean;
  /** Jour férié : compté séparément des absences dans les récapitulatifs. */
  isHoliday: boolean;
  fullDaySeconds: Seconds;
  halfDaySeconds: Seconds;
  allowsFullDay: boolean;
  allowsHalfDay: boolean;
  carryoverPolicy: CarryoverPolicy;
  /** Quantité attribuée par défaut pour une nouvelle période (en jours). */
  defaultQuantityDays: number | null;
  /** Modèle de période de pose au format `MM-DD` (année calculée lors de la création d'un droit). */
  periodStartMd: string | null;
  periodEndMd: string | null;
  archivedAt: Instant | null;
  createdAt: Instant;
  updatedAt: Instant;
  deletedAt: Instant | null;
}

export interface Absence {
  id: string;
  categoryId: string;
  date: CivilDate;
  fraction: Fraction;
  /** Valeur horaire figée au moment de la saisie, issue de la catégorie. */
  durationSeconds: Seconds;
  createdAt: Instant;
  updatedAt: Instant;
  deletedAt: Instant | null;
}

export interface Entitlement {
  id: string;
  categoryId: string;
  /**
   * Quantité attribuée, en demi-journées (24 = 12 jours). Peut être fractionnaire
   * pour une saisie au centième de jour (2,08 jours = 4,16 demi-journées).
   */
  allocatedHalves: number;
  /** Période de pose : seules les absences comprises dans cet intervalle sont acceptées. */
  periodStart: CivilDate;
  periodEnd: CivilDate;
  createdAt: Instant;
  updatedAt: Instant;
  deletedAt: Instant | null;
}

export interface Settings {
  schemaVersion: number;
  weeklyTargetSeconds: Seconds;
  defaultFullDaySeconds: Seconds;
  defaultHalfDaySeconds: Seconds;
  spreadsheetId: string | null;
  createdAt: Instant;
  updatedAt: Instant;
}

export type EntityName = 'pointage' | 'absence' | 'category' | 'entitlement';

export interface OutboxEntry {
  id: string;
  accountId: string;
  entity: EntityName;
  entityId: string;
  op: 'upsert' | 'delete';
  createdAt: Instant;
  status: 'pending' | 'error';
  error: string | null;
  attempts: number;
}

export interface HistoryEntry {
  id: string;
  accountId: string;
  opId: string;
  type: 'upsert' | 'delete';
  entity: EntityName;
  entityId: string;
  at: Instant;
  result: string | null;
}

export interface DataSet {
  pointages: Pointage[];
  absences: Absence[];
  categories: Category[];
  entitlements: Entitlement[];
  settings: Settings;
}

export function createSettings(now: Instant): Settings {
  return {
    schemaVersion: SCHEMA_VERSION,
    weeklyTargetSeconds: DEFAULT_WEEKLY_TARGET_SECONDS,
    defaultFullDaySeconds: DEFAULT_FULL_DAY_SECONDS,
    defaultHalfDaySeconds: DEFAULT_HALF_DAY_SECONDS,
    spreadsheetId: null,
    createdAt: now,
    updatedAt: now,
  };
}
