import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalStore } from '../src/store/db';
import { Repository } from '../src/store/repository';
import { SyncEngine } from '../src/sync/sync';
import type { GoogleApi } from '../src/sync/api';
import { HEADERS, SHEETS, absenceToRow, categoryToRow, pointageToRow, toRecord, type CellValue, type SheetKey } from '../src/sync/schema';
import { absence, pointage } from './helpers';

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function waitUntil(check: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('Condition jamais atteinte');
}

class FakeGoogleApi {
  readonly sheets = new Map<string, CellValue[][]>();
  readonly spreadsheetId = 'spreadsheet-1';
  created = 0;
  ensureCalls = 0;
  writeCalls = 0;

  constructor() {
    this.sheets.set('Sheet1', []);
  }

  async getSpreadsheet() {
    return {
      sheets: [...this.sheets.keys()].map((title, index) => ({ title, sheetId: index })),
    };
  }

  async findSpreadsheet() {
    return this.created > 0 ? this.spreadsheetId : null;
  }

  async createSpreadsheet() {
    this.created += 1;
    this.sheets.delete('Sheet1');
    this.sheets.set('Configuration', []);
    return this.spreadsheetId;
  }

  async ensureSheets(_id: string, titles: readonly string[]) {
    this.ensureCalls += 1;
    for (const title of titles) {
      if (!this.sheets.has(title)) this.sheets.set(title, []);
    }
  }

  async getValues(_id: string, range: string) {
    return structuredClone(this.sheets.get(range) ?? []);
  }

  async updateValues(_id: string, range: string, values: CellValue[][]) {
    this.writeCalls += 1;
    const name = range.split('!')[0] ?? range;
    this.sheets.set(name, structuredClone(values));
  }

  async clearValues(_id: string, name: string) {
    this.sheets.set(name, []);
  }

  async appendValues(_id: string, name: string, values: CellValue[][]) {
    const current = this.sheets.get(name) ?? [];
    this.sheets.set(name, [...current, ...structuredClone(values)]);
  }

  rows(key: SheetKey): CellValue[][] {
    return this.sheets.get(SHEETS[key]) ?? [];
  }
}

let store: LocalStore;
let repo: Repository;
let fake: FakeGoogleApi;
let engine: SyncEngine;

beforeEach(async () => {
  store?.close();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('pointeuse');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
  store = new LocalStore();
  repo = new Repository(store);
  await repo.load('local');
  fake = new FakeGoogleApi();
  engine = new SyncEngine(repo, fake as unknown as GoogleApi, () => true);
});

afterEach(() => {
  store?.close();
});

describe('synchronisation Google Sheets', () => {
  it('crée le classeur, les onglets et envoie les données', async () => {
    await repo.addPointage(Date.now());
    await engine.sync();

    expect(repo.sync().status).toBe('synced');
    expect(fake.created).toBe(1);
    for (const title of Object.values(SHEETS)) {
      expect(fake.sheets.has(title)).toBe(true);
    }
    const rows = fake.rows('pointages');
    expect(rows).toHaveLength(2); // en-tête + 1 pointage
    expect(rows[0]).toEqual(HEADERS.pointages);
    expect(rows[1]?.[0]).toBe(repo.snapshot().pointages[0]!.id);
    expect(await repo.pendingOps()).toHaveLength(0);
    expect(repo.snapshot().settings.spreadsheetId).toBe('spreadsheet-1');
  });

  it('n’envoie jamais deux fois les mêmes lignes', async () => {
    await repo.addPointage(Date.now());
    await engine.sync();
    const first = fake.rows('pointages').length;
    await engine.sync();
    await engine.sync();
    expect(fake.rows('pointages').length).toBe(first);
    expect(fake.created).toBe(1);
    const history = fake.rows('historique');
    expect(history[0]).toEqual(HEADERS.historique);
    expect(history).toHaveLength(2); // en-tête + 1 opération
  });

  it('répare un onglet Historique privé de son en-tête', async () => {
    await repo.addPointage(Date.now());
    await engine.sync();
    const entry = fake.rows('historique')[1]!;
    fake.sheets.set(SHEETS.historique, [entry]);

    await engine.sync();
    await engine.sync();

    const history = fake.rows('historique');
    expect(history[0]).toEqual(HEADERS.historique);
    expect(history).toHaveLength(2);
  });

  it('récupère les modifications distantes', async () => {
    await engine.sync();
    const remote = pointage('2026-11-30', 8, 0, { id: 'remote-1' });
    fake.sheets.set(SHEETS.pointages, [HEADERS.pointages, pointageToRow(remote)]);

    await engine.sync();
    const ids = repo.snapshot().pointages.map((item) => item.id);
    expect(ids).toContain('remote-1');
    expect(fake.rows('pointages').length).toBe(2);
  });

  it('propage une suppression locale au classeur', async () => {
    const created = await repo.addPointage(Date.now());
    await engine.sync();
    await repo.deletePointage(created.id);
    await engine.sync();
    const rows = fake.rows('pointages');
    expect(rows).toHaveLength(2);
    expect(String(rows[1]?.[5] ?? '')).not.toBe('');
  });

  it('attend le retour du réseau sans perdre les opérations', async () => {
    await repo.addPointage(Date.now());
    const offline = new SyncEngine(repo, fake as unknown as GoogleApi, () => false);
    await offline.sync();
    expect(repo.sync().status).toBe('offline');
    expect(await repo.pendingOps()).toHaveLength(1);
    expect(fake.created).toBe(0);

    await engine.sync();
    expect(repo.sync().status).toBe('synced');
    expect(await repo.pendingOps()).toHaveLength(0);
  });

  it('conserve un pointage ajouté pendant la lecture distante', async () => {
    await engine.sync();
    const gate = deferred();
    let reading = false;
    const getValues = fake.getValues.bind(fake);
    fake.getValues = async (id: string, range: string) => {
      reading = true;
      await gate.promise;
      return getValues(id, range);
    };

    const syncing = engine.sync();
    await waitUntil(() => reading);
    const created = await repo.addPointage(Date.now());
    gate.resolve();
    await syncing;

    expect(repo.snapshot().pointages.map((item) => item.id)).toContain(created.id);
    expect(fake.rows('pointages').some((row) => row[0] === created.id)).toBe(true);
    expect(await repo.pendingOps()).toHaveLength(0);
    expect(repo.sync().pending).toBe(0);
  });

  it('conserve une saisie faite pendant l’écriture distante', async () => {
    await engine.sync();
    const gate = deferred();
    let writing = false;
    const updateValues = fake.updateValues.bind(fake);
    fake.updateValues = async (id: string, range: string, values: CellValue[][]) => {
      if (!writing) {
        writing = true;
        await gate.promise;
      }
      return updateValues(id, range, values);
    };

    const syncing = engine.sync();
    await waitUntil(() => writing);
    const created = await repo.addPointage(Date.now());
    gate.resolve();
    await syncing;

    expect(repo.snapshot().pointages.map((item) => item.id)).toContain(created.id);
    expect(await repo.pendingOps()).toHaveLength(1);
    expect(repo.sync().pending).toBe(1);

    await engine.sync();
    expect(await repo.pendingOps()).toHaveLength(0);
    expect(fake.rows('pointages').some((row) => row[0] === created.id)).toBe(true);
  });

  it('réutilise le classeur existant après rechargement', async () => {
    await repo.addPointage(Date.now());
    await engine.sync();
    await repo.reloadFromStore();
    await engine.sync();
    expect(fake.created).toBe(1);
    expect(fake.spreadsheetId).toBe(repo.snapshot().settings.spreadsheetId);
  });

  it('signale une reconnexion Google nécessaire en cas de 401', async () => {
    const { GoogleApiError } = await import('../src/sync/api');
    const failing = {
      async getSpreadsheet() {
        throw new GoogleApiError('Unauthorized', 401);
      },
      async findSpreadsheet() {
        throw new GoogleApiError('Unauthorized', 401);
      },
      async createSpreadsheet() {
        return 'x';
      },
      async ensureSheets() {},
      async getValues() {
        return [];
      },
      async updateValues() {},
      async clearValues() {},
      async appendValues() {},
    };
    const broken = new SyncEngine(repo, failing as unknown as GoogleApi, () => true);
    await repo.addPointage(Date.now());
    await broken.sync();
    expect(repo.sync().status).toBe('auth-required');
    expect(await repo.pendingOps()).toHaveLength(1);
  });

  it('sème les catégories initiales d’un classeur neuf', async () => {
    await repo.switchAccount('g:compte-1');
    expect(repo.snapshot().categories).toHaveLength(0);

    await engine.sync();

    expect(repo.sync().status).toBe('synced');
    expect(repo.snapshot().categories.map((item) => item.name).sort()).toEqual([
      'Arrêt maladie',
      'Congés payés',
      'Férié',
      'RTT',
    ]);
    expect(fake.rows('categories')).toHaveLength(5); // en-tête + 4 catégories
  });

  it('relit un classeur qui portait deux périodes (référence et pose)', async () => {
    await engine.sync();
    const categories = repo.snapshot().categories;
    const rtt = categories.find((item) => item.name === 'RTT')!;
    const later = '2099-01-01T00:00:00+01:00';
    const legacyCategories = categories.map((category) => {
      const record = toRecord(HEADERS.categories, categoryToRow(category));
      return [
        record['id'],
        record['name'],
        record['color'],
        record['has_counter'],
        record['reduces_weekly_target'],
        record['full_day_seconds'],
        record['half_day_seconds'],
        record['allows_full_day'],
        record['allows_half_day'],
        record['carryover_policy'],
        record['default_quantity_days'],
        '06-01', // ancienne période de référence
        '05-31',
        '01-01', // ancienne période de pose
        '12-31',
        record['archived_at'],
        later,
        record['updated_at'],
        record['deleted_at'],
      ];
    });
    fake.sheets.set(SHEETS.categories, [
      [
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
      ...legacyCategories,
    ]);
    fake.sheets.set(SHEETS.droits, [
      [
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
      [
        'd-legacy',
        rtt.id,
        12,
        '2026-01-01',
        '2026-12-31',
        '2026-02-01',
        '2026-11-30',
        '2026-01-01T00:00:00+01:00',
        '2026-01-01T00:00:00+01:00',
        '',
      ],
    ]);

    await engine.sync();

    // La période de pose est conservée en priorité.
    const migrated = repo.snapshot().categories.find((item) => item.id === rtt.id)!;
    expect(migrated.periodStartMd).toBe('01-01');
    expect(migrated.periodEndMd).toBe('12-31');
    // Le classeur antérieur ne portait pas le drapeau : « Férié » est reconnu par son nom.
    expect(repo.snapshot().categories.find((item) => item.name === 'Férié')?.isHoliday).toBe(true);
    const [entitlement] = repo.snapshot().entitlements;
    expect(entitlement?.id).toBe('d-legacy');
    expect(entitlement?.periodStart).toBe('2026-02-01');
    expect(entitlement?.periodEnd).toBe('2026-11-30');
    // Le classeur est réécrit avec les nouvelles colonnes.
    expect(fake.rows('droits')[0]).toEqual(HEADERS.droits);
    expect(fake.rows('categories')[0]).toEqual(HEADERS.categories);
  });

  it('fusionne les catégories initiales dupliquées entre appareils', async () => {
    const localCategories = repo.snapshot().categories;
    const remoteCategories = localCategories.map((item) => ({
      ...item,
      id: `ancien-${item.id}`,
      createdAt: item.createdAt - 86_400_000,
      updatedAt: item.updatedAt - 86_400_000,
    }));
    const remoteRtt = remoteCategories.find((item) => item.name === 'RTT')!;
    fake.sheets.set(SHEETS.categories, [
      HEADERS.categories,
      ...remoteCategories.map(categoryToRow),
      ...localCategories.map(categoryToRow),
    ]);
    fake.sheets.set(SHEETS.absences, [
      HEADERS.absences,
      absenceToRow(absence('absence-1', remoteRtt.id, '2026-12-04', 'full')),
    ]);

    await engine.sync();

    // Les doublons récents deviennent des tombstones, la plus ancienne survit.
    const categories = repo.snapshot().categories;
    const active = categories.filter((item) => item.deletedAt === null);
    expect(active).toHaveLength(4);
    expect(active.every((item) => item.id.startsWith('ancien-'))).toBe(true);
    expect(categories).toHaveLength(8);
    expect(repo.snapshot().absences[0]?.categoryId).toBe(remoteRtt.id);
    expect(fake.rows('categories')).toHaveLength(9); // en-tête + 4 actives + 4 tombstones

    await engine.sync();
    expect(fake.rows('categories')).toHaveLength(9);
  });
});
