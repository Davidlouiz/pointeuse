import { describe, expect, it } from 'vitest';
import {
  HEADERS,
  absenceFromRecord,
  absenceToRow,
  categoryFromRecord,
  categoryToRow,
  configRowToRow,
  createSettingsFromConfigRows,
  entitlementFromRecord,
  entitlementToRow,
  mergeEntities,
  mergeSettings,
  parseSheetInstant,
  pointageFromRecord,
  pointageToRow,
  settingsToConfigRows,
  toRecord,
} from '../src/sync/schema';
import { DEFAULT_WEEKLY_TARGET_SECONDS } from '../src/core/types';
import { dedupeCategories } from '../src/core/categories';
import { absence, category, entitlement, pointage } from './helpers';

function roundTrip<T>(row: unknown[], headers: string[], parse: (record: Record<string, string>) => T): T {
  return parse(toRecord(headers, row as never[]));
}

describe('sérialisation Google Sheets', () => {
  it('fait un aller-retour pour un pointage', () => {
    const original = pointage('2026-11-30', 8, 12);
    const parsed = roundTrip(pointageToRow(original), HEADERS.pointages, pointageFromRecord);
    expect(parsed).toEqual(original);
  });

  it('écrit un horodatage lisible avec décalage', () => {
    const row = pointageToRow(pointage('2026-11-30', 8, 12));
    expect(row[1]).toBe('2026-11-30T08:12:00+01:00');
    expect(row[2]).toBe(60);
  });

  it('fait un aller-retour pour une absence', () => {
    const original = absence('a1', 'cat', '2026-11-30', 'half');
    const parsed = roundTrip(absenceToRow(original), HEADERS.absences, absenceFromRecord);
    expect(parsed).toEqual(original);
  });

  it('fait un aller-retour pour une catégorie', () => {
    const original = category({
      id: 'c1',
      name: 'RTT',
      hasCounter: true,
      reducesWeeklyTarget: true,
      isHoliday: true,
      defaultQuantityDays: 12,
      periodStartMd: '01-01',
      periodEndMd: '12-31',
    });
    const parsed = roundTrip(categoryToRow(original), HEADERS.categories, categoryFromRecord);
    expect(parsed).toEqual(original);
  });

  it('reconnaît un jour férié dans un classeur sans la colonne dédiée', () => {
    const original = category({ id: 'c1', name: 'Férié', isHoliday: true });
    const record = toRecord(HEADERS.categories, categoryToRow(original));
    const legacyHeaders = HEADERS.categories.filter((header) => header !== 'is_holiday');
    const legacyRow = legacyHeaders.map((header) => record[header] ?? '');
    const parsed = roundTrip(legacyRow, legacyHeaders, categoryFromRecord);

    expect(parsed?.isHoliday).toBe(true);
  });

  it('fait un aller-retour pour un droit (quantité en jours)', () => {
    const original = entitlement('d1', 'c1', 9, '2026-02-01', '2026-11-30');
    const row = entitlementToRow(original);
    expect(row[2]).toBe(4.5);
    const parsed = roundTrip(row, HEADERS.droits, entitlementFromRecord);
    expect(parsed).toEqual(original);
  });

  it('conserve une quantité au centième de jour', () => {
    const original = entitlement('d2', 'c1', 4.16, '2026-12-01', '2026-12-31');
    const row = entitlementToRow(original);
    expect(row[2]).toBe(2.08);
    const parsed = roundTrip(row, HEADERS.droits, entitlementFromRecord);
    expect(parsed).toEqual(original);
  });

  it('tolère un horodatage modifié à la main', () => {
    expect(parseSheetInstant('2026-11-30T08:12:00Z')).toBe(Date.UTC(2026, 10, 30, 8, 12));
    expect(parseSheetInstant('1796026320000')).toBe(1796026320000);
    // Numéro de série Google Sheets (jours depuis le 30/12/1899).
    expect(parseSheetInstant('46356')).toBe(Date.UTC(2026, 10, 30));
    expect(parseSheetInstant('')).toBeNull();
  });
});

describe('fusion local / distant', () => {
  const base = pointage('2026-11-30', 8, 0, { id: 'p1', createdAt: 1000 });

  it('ajoute les éléments distants absents localement', () => {
    const result = mergeEntities([base], [{ ...base, id: 'p2' }]);
    expect(result.changed).toBe(true);
    expect(result.merged).toHaveLength(2);
  });

  it('conserve la version la plus récemment modifiée', () => {
    const remote = { ...base, at: base.at + 3600_000, updatedAt: base.updatedAt + 10 };
    const result = mergeEntities([base], [remote]);
    expect(result.merged[0]!.at).toBe(remote.at);
    expect(result.changed).toBe(true);
  });

  it('conserve la version locale si elle est plus récente', () => {
    const local = { ...base, updatedAt: base.updatedAt + 50 };
    const remote = { ...base, at: base.at + 3600_000, updatedAt: base.updatedAt + 10 };
    const result = mergeEntities([local], [remote]);
    expect(result.merged[0]!.at).toBe(local.at);
    expect(result.changed).toBe(false);
  });

  it('transmet les suppressions (tombstones)', () => {
    const deleted = { ...base, deletedAt: 5000, updatedAt: 5000 };
    const result = mergeEntities([base], [deleted]);
    expect(result.merged[0]!.deletedAt).toBe(5000);
  });

  it('ne réssuscite pas un élément supprimé par une version plus ancienne', () => {
    const deleted = { ...base, deletedAt: 5000, updatedAt: 5000 };
    const result = mergeEntities([deleted], [base]);
    expect(result.merged[0]!.deletedAt).toBe(5000);
  });

  it('fusionne la configuration clé par clé', () => {
    const local = {
      ...createSettingsFromConfigRows([], 1000),
      weeklyTargetSeconds: DEFAULT_WEEKLY_TARGET_SECONDS,
      updatedAt: 2000,
    };
    const remoteRows = [
      {
        key: 'weekly_target_seconds',
        value: String(39 * 3600),
        updatedAt: 3000,
      },
      { key: 'default_full_day_seconds', value: String(8 * 3600), updatedAt: 500 },
    ];
    const merged = mergeSettings(local, remoteRows);
    expect(merged.weeklyTargetSeconds).toBe(39 * 3600);
    expect(merged.defaultFullDaySeconds).toBe(local.defaultFullDaySeconds);
  });

  it('relit la configuration distante', () => {
    const rows = settingsToConfigRows({
      ...createSettingsFromConfigRows([], 0),
      weeklyTargetSeconds: 39 * 3600,
      createdAt: 1234,
      updatedAt: 1_800_000_000_000,
    }).map(configRowToRow);
    const records = rows.map((row) => toRecord(HEADERS.configuration, row));
    const parsed = createSettingsFromConfigRows(
      records.map((record) => ({
        key: record['key'] ?? '',
        value: record['value'] ?? '',
        updatedAt: parseSheetInstant(record['updated_at']) ?? 0,
      })),
      0,
    );
    expect(parsed.weeklyTargetSeconds).toBe(39 * 3600);
    expect(parsed.createdAt).toBe(1234);
  });
});

describe('déduplication des catégories', () => {
  it('conserve la plus ancienne et réaffecte les références', () => {
    const categories = [
      category({ id: 'recent', name: 'RTT', createdAt: 3 }),
      category({ id: 'ancien', name: 'RTT', createdAt: 1 }),
    ];
    const used = absence('abs-1', 'recent', '2026-12-04', 'full');
    const repaired = dedupeCategories(categories, [used], [], 1000);
    expect(repaired.categories.map((item) => [item.id, item.deletedAt])).toEqual([
      ['recent', 1000],
      ['ancien', null],
    ]);
    expect(repaired.absences[0]?.categoryId).toBe('ancien');
  });

  it('laisse intactes des catégories réellement différentes', () => {
    const categories = [
      category({ id: 'a', name: 'RTT', createdAt: 1 }),
      category({ id: 'b', name: 'RTT', color: '#ff0000', createdAt: 2 }),
    ];
    const repaired = dedupeCategories(categories, [], [], 1000);
    expect(repaired.categories).toEqual(categories);
  });
});
