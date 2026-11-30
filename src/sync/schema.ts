import type { Absence, Category, Entitlement, HistoryEntry, Pointage, Settings } from '../core/types';
import { SCHEMA_VERSION, createSettings } from '../core/types';
import type { CivilDate, Instant } from '../core/time';
import {
  daysFromHalves,
  formatIsoWithOffset,
  halvesFromDays,
  offsetMinutesAt,
  parseIsoTimestamp,
} from '../core/time';

export type CellValue = string | number | boolean | null;
export type SheetKey = 'configuration' | 'pointages' | 'absences' | 'categories' | 'droits' | 'historique';

export const SHEETS: Record<SheetKey, string> = {
  configuration: 'Configuration',
  pointages: 'Pointages',
  absences: 'Absences',
  categories: 'Catégories',
  droits: 'Droits',
  historique: 'Historique',
};

export const SHEET_ORDER: SheetKey[] = [
  'configuration',
  'pointages',
  'absences',
  'categories',
  'droits',
  'historique',
];

export const HEADERS: Record<SheetKey, string[]> = {
  configuration: ['key', 'value', 'updated_at'],
  pointages: ['id', 'timestamp', 'tz_offset_minutes', 'created_at', 'updated_at', 'deleted_at'],
  absences: ['id', 'category_id', 'date', 'fraction', 'duration_seconds', 'created_at', 'updated_at', 'deleted_at'],
  categories: [
    'id',
    'name',
    'color',
    'has_counter',
    'reduces_weekly_target',
    'full_day_seconds',
    'half_day_seconds',
    'allows_full_day',
    'allows_half_day',
    'carryover_policy',
    'default_quantity_days',
    'reference_start_md',
    'reference_end_md',
    'booking_start_md',
    'booking_end_md',
    'archived_at',
    'created_at',
    'updated_at',
    'deleted_at',
  ],
  droits: [
    'id',
    'category_id',
    'quantity_allocated',
    'reference_start',
    'reference_end',
    'booking_start',
    'booking_end',
    'created_at',
    'updated_at',
    'deleted_at',
  ],
  historique: ['op_id', 'type', 'entity', 'entity_id', 'at', 'result'],
};

/* ------------------------------------------------------------------ */
/* Conversions de cellules                                             */
/* ------------------------------------------------------------------ */

export function toRecord(headers: readonly string[], row: readonly CellValue[]): Record<string, string> {
  const record: Record<string, string> = {};
  headers.forEach((header, index) => {
    const cell = row[index];
    record[header] = cell === null || cell === undefined ? '' : String(cell).trim();
  });
  return record;
}

function parseNumber(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const normalized = value.replace(/\s/g, '').replace(',', '.');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseNullableNumber(value: string | undefined): number | null {
  if (value === undefined || value === '') return null;
  const normalized = value.replace(/\s/g, '').replace(',', '.');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  const normalized = value.toLowerCase();
  if (['true', 'vrai', '1', 'oui', 'yes'].includes(normalized)) return true;
  if (['false', 'faux', '0', 'non', 'no'].includes(normalized)) return false;
  return fallback;
}

function parseOptionalString(value: string | undefined): string | null {
  return value === undefined || value === '' ? null : value;
}

/**
 * Lit un horodatage écrit dans une feuille.
 * Accepte l'ISO 8601 avec décalage, une date ISO, un nombre epoch (ms) et,
 * par tolérance, un numéro de série Google Sheets.
 */
export function parseSheetInstant(value: string | undefined): Instant | null {
  if (value === undefined || value === '') return null;
  const numeric = Number(value.replace(',', '.'));
  if (Number.isFinite(numeric) && /^-?\d+(?:[.,]\d+)?$/.test(value)) {
    if (numeric > 1e11) return Math.round(numeric);
    // Numéro de série Sheets : jours depuis le 30/12/1899.
    return Math.round((numeric - 25569) * 86_400_000);
  }
  try {
    return parseIsoTimestamp(value).at;
  } catch {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
}

function isoCell(instant: Instant | null, offsetMinutes: number): string {
  return instant === null ? '' : formatIsoWithOffset(instant, offsetMinutes);
}

/* ------------------------------------------------------------------ */
/* Pointages                                                           */
/* ------------------------------------------------------------------ */

export function pointageToRow(pointage: Pointage): CellValue[] {
  return [
    pointage.id,
    formatIsoWithOffset(pointage.at, pointage.tzOffsetMinutes),
    pointage.tzOffsetMinutes,
    isoCell(pointage.createdAt, pointage.tzOffsetMinutes),
    isoCell(pointage.updatedAt, pointage.tzOffsetMinutes),
    isoCell(pointage.deletedAt, pointage.tzOffsetMinutes),
  ];
}

export function pointageFromRecord(record: Record<string, string>): Pointage | null {
  const id = record['id'];
  if (!id) return null;
  const timestamp = record['timestamp'];
  if (!timestamp) return null;
  const parsed = parseIsoTimestamp(timestamp);
  const offset = parseNullableNumber(record['tz_offset_minutes']);
  const tzOffsetMinutes = offset ?? parsed.offsetMinutes;
  const createdAt = parseSheetInstant(record['created_at']) ?? parsed.at;
  const updatedAt = parseSheetInstant(record['updated_at']) ?? createdAt;
  return {
    id,
    at: parsed.at,
    tzOffsetMinutes,
    createdAt,
    updatedAt,
    deletedAt: parseSheetInstant(record['deleted_at']),
  };
}

/* ------------------------------------------------------------------ */
/* Absences                                                            */
/* ------------------------------------------------------------------ */

export function absenceToRow(absence: Absence): CellValue[] {
  return [
    absence.id,
    absence.categoryId,
    absence.date,
    absence.fraction,
    absence.durationSeconds,
    isoCell(absence.createdAt, offsetMinutesAt(absence.createdAt)),
    isoCell(absence.updatedAt, offsetMinutesAt(absence.updatedAt)),
    isoCell(absence.deletedAt, offsetMinutesAt(absence.deletedAt ?? 0)),
  ];
}

export function absenceFromRecord(record: Record<string, string>): Absence | null {
  const id = record['id'];
  const categoryId = record['category_id'];
  const date = record['date'];
  if (!id || !categoryId || !date) return null;
  const fraction = record['fraction'] === 'half' ? 'half' : 'full';
  const durationSeconds = parseNumber(record['duration_seconds'], fraction === 'full' ? 26_280 : 13_140);
  const createdAt = parseSheetInstant(record['created_at']) ?? Date.now();
  return {
    id,
    categoryId,
    date,
    fraction,
    durationSeconds: Math.round(durationSeconds),
    createdAt,
    updatedAt: parseSheetInstant(record['updated_at']) ?? createdAt,
    deletedAt: parseSheetInstant(record['deleted_at']),
  };
}

/* ------------------------------------------------------------------ */
/* Catégories                                                          */
/* ------------------------------------------------------------------ */

export function categoryToRow(category: Category): CellValue[] {
  return [
    category.id,
    category.name,
    category.color,
    category.hasCounter,
    category.reducesWeeklyTarget,
    category.fullDaySeconds,
    category.halfDaySeconds,
    category.allowsFullDay,
    category.allowsHalfDay,
    category.carryoverPolicy,
    category.defaultQuantityDays,
    category.referenceStartMd ?? '',
    category.referenceEndMd ?? '',
    category.bookingStartMd ?? '',
    category.bookingEndMd ?? '',
    isoCell(category.archivedAt, offsetMinutesAt(category.archivedAt ?? 0)),
    isoCell(category.createdAt, offsetMinutesAt(category.createdAt)),
    isoCell(category.updatedAt, offsetMinutesAt(category.updatedAt)),
    isoCell(category.deletedAt, offsetMinutesAt(category.deletedAt ?? 0)),
  ];
}

function parseMd(value: string | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{1,2})-(\d{1,2})$/.exec(value);
  if (!match) return null;
  return `${(match[1] ?? '').padStart(2, '0')}-${(match[2] ?? '').padStart(2, '0')}`;
}

export function categoryFromRecord(record: Record<string, string>): Category | null {
  const id = record['id'];
  const name = record['name'];
  if (!id || !name) return null;
  const createdAt = parseSheetInstant(record['created_at']) ?? Date.now();
  return {
    id,
    name,
    color: record['color'] || '#64748b',
    hasCounter: parseBool(record['has_counter'], false),
    reducesWeeklyTarget: parseBool(record['reduces_weekly_target'], true),
    fullDaySeconds: Math.round(parseNumber(record['full_day_seconds'], 26_280)),
    halfDaySeconds: Math.round(parseNumber(record['half_day_seconds'], 13_140)),
    allowsFullDay: parseBool(record['allows_full_day'], true),
    allowsHalfDay: parseBool(record['allows_half_day'], true),
    carryoverPolicy: 'lost',
    defaultQuantityDays: parseNullableNumber(record['default_quantity_days']),
    referenceStartMd: parseMd(record['reference_start_md']),
    referenceEndMd: parseMd(record['reference_end_md']),
    bookingStartMd: parseMd(record['booking_start_md']),
    bookingEndMd: parseMd(record['booking_end_md']),
    archivedAt: parseSheetInstant(record['archived_at']),
    createdAt,
    updatedAt: parseSheetInstant(record['updated_at']) ?? createdAt,
    deletedAt: parseSheetInstant(record['deleted_at']),
  };
}

/* ------------------------------------------------------------------ */
/* Droits                                                              */
/* ------------------------------------------------------------------ */

export function entitlementToRow(entitlement: Entitlement): CellValue[] {
  return [
    entitlement.id,
    entitlement.categoryId,
    daysFromHalves(entitlement.allocatedHalves),
    entitlement.referenceStart,
    entitlement.referenceEnd,
    entitlement.bookingStart ?? '',
    entitlement.bookingEnd ?? '',
    isoCell(entitlement.createdAt, offsetMinutesAt(entitlement.createdAt)),
    isoCell(entitlement.updatedAt, offsetMinutesAt(entitlement.updatedAt)),
    isoCell(entitlement.deletedAt, offsetMinutesAt(entitlement.deletedAt ?? 0)),
  ];
}

export function entitlementFromRecord(record: Record<string, string>): Entitlement | null {
  const id = record['id'];
  const categoryId = record['category_id'];
  const referenceStart = record['reference_start'];
  const referenceEnd = record['reference_end'];
  if (!id || !categoryId || !referenceStart || !referenceEnd) return null;
  const quantityDays = parseNumber(record['quantity_allocated'], 0);
  const createdAt = parseSheetInstant(record['created_at']) ?? Date.now();
  return {
    id,
    categoryId,
    allocatedHalves: halvesFromDays(quantityDays),
    referenceStart: referenceStart as CivilDate,
    referenceEnd: referenceEnd as CivilDate,
    bookingStart: parseOptionalString(record['booking_start']),
    bookingEnd: parseOptionalString(record['booking_end']),
    createdAt,
    updatedAt: parseSheetInstant(record['updated_at']) ?? createdAt,
    deletedAt: parseSheetInstant(record['deleted_at']),
  };
}

/* ------------------------------------------------------------------ */
/* Historique                                                          */
/* ------------------------------------------------------------------ */

export function historyToRow(entry: HistoryEntry): CellValue[] {
  return [entry.opId, entry.type, entry.entity, entry.entityId, entry.at, entry.result ?? ''];
}

/* ------------------------------------------------------------------ */
/* Configuration                                                       */
/* ------------------------------------------------------------------ */

export const CONFIG_KEYS = {
  schemaVersion: 'schema_version',
  weeklyTargetSeconds: 'weekly_target_seconds',
  defaultFullDaySeconds: 'default_full_day_seconds',
  defaultHalfDaySeconds: 'default_half_day_seconds',
  createdAt: 'created_at',
} as const;

export interface ConfigRow {
  key: string;
  value: string;
  updatedAt: Instant;
}

export function settingsToConfigRows(settings: Settings): ConfigRow[] {
  const updatedAt = settings.updatedAt;
  return [
    { key: CONFIG_KEYS.schemaVersion, value: String(settings.schemaVersion || SCHEMA_VERSION), updatedAt },
    { key: CONFIG_KEYS.weeklyTargetSeconds, value: String(settings.weeklyTargetSeconds), updatedAt },
    { key: CONFIG_KEYS.defaultFullDaySeconds, value: String(settings.defaultFullDaySeconds), updatedAt },
    { key: CONFIG_KEYS.defaultHalfDaySeconds, value: String(settings.defaultHalfDaySeconds), updatedAt },
    {
      key: CONFIG_KEYS.createdAt,
      value: formatIsoWithOffset(settings.createdAt, offsetMinutesAt(settings.createdAt)),
      updatedAt,
    },
  ];
}

export function configRowToRow(row: ConfigRow): CellValue[] {
  return [row.key, row.value, formatIsoWithOffset(row.updatedAt, offsetMinutesAt(row.updatedAt))];
}

export function configRowFromRecord(record: Record<string, string>): ConfigRow | null {
  const key = record['key'];
  if (!key) return null;
  return {
    key,
    value: record['value'] ?? '',
    updatedAt: parseSheetInstant(record['updated_at']) ?? 0,
  };
}

/** Fusionne la configuration distante dans les paramètres locaux (la plus récente gagne). */
export function mergeSettings(local: Settings, remoteRows: readonly ConfigRow[]): Settings {
  const next: Settings = { ...local };
  const byKey = new Map(remoteRows.map((row) => [row.key, row]));
  const remoteNewer = (key: string): ConfigRow | null => {
    const row = byKey.get(key);
    if (!row) return null;
    return row.updatedAt > local.updatedAt ? row : null;
  };
  const schema = remoteNewer(CONFIG_KEYS.schemaVersion);
  if (schema && Number(schema.value) > 0) next.schemaVersion = Number(schema.value);
  const weekly = remoteNewer(CONFIG_KEYS.weeklyTargetSeconds);
  if (weekly) next.weeklyTargetSeconds = Math.round(parseNumber(weekly.value, local.weeklyTargetSeconds));
  const full = remoteNewer(CONFIG_KEYS.defaultFullDaySeconds);
  if (full) next.defaultFullDaySeconds = Math.round(parseNumber(full.value, local.defaultFullDaySeconds));
  const half = remoteNewer(CONFIG_KEYS.defaultHalfDaySeconds);
  if (half) next.defaultHalfDaySeconds = Math.round(parseNumber(half.value, local.defaultHalfDaySeconds));
  const created = remoteNewer(CONFIG_KEYS.createdAt);
  if (created) next.createdAt = parseSheetInstant(created.value) ?? local.createdAt;
  const maxRemote = remoteRows.reduce((max, row) => Math.max(max, row.updatedAt), 0);
  next.updatedAt = Math.max(local.updatedAt, maxRemote);
  return next;
}

/* ------------------------------------------------------------------ */
/* Fusion                                                              */
/* ------------------------------------------------------------------ */

export interface Mergeable {
  id: string;
  updatedAt: Instant;
  deletedAt: Instant | null;
}

export interface MergeResult<T> {
  merged: T[];
  changed: boolean;
}

/**
 * Fusion par identifiant : la version la plus récemment modifiée gagne.
 * En cas d'égalité, la version locale est conservée (les opérations locales
 * en attente ne sont jamais écrasées par une lecture distante).
 */
export function mergeEntities<T extends Mergeable>(local: readonly T[], remote: readonly T[]): MergeResult<T> {
  const merged = new Map<string, T>();
  local.forEach((item) => merged.set(item.id, item));
  let changed = false;
  for (const item of remote) {
    const current = merged.get(item.id);
    if (!current) {
      merged.set(item.id, item);
      changed = true;
      continue;
    }
    if (item.updatedAt > current.updatedAt) {
      merged.set(item.id, item);
      changed = true;
    }
  }
  return { merged: [...merged.values()], changed };
}

export function createSettingsFromConfigRows(rows: readonly ConfigRow[], now: Instant): Settings {
  const base = { ...createSettings(now), updatedAt: 0 };
  const merged = mergeSettings(base, rows);
  return merged.updatedAt === 0 ? { ...merged, updatedAt: now } : merged;
}
