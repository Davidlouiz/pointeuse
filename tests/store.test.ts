import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeCounters } from '../src/core/engine';
import { civilDateOfInstant, offsetMinutesAt } from '../src/core/time';
import type { Entitlement } from '../src/core/types';
import { LocalStore } from '../src/store/db';
import { Repository } from '../src/store/repository';

let store: LocalStore;
let repo: Repository;

async function resetDatabase(): Promise<void> {
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('pointeuse');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  store?.close();
  await resetDatabase();
  store = new LocalStore();
  repo = new Repository(store);
  await repo.load('local');
});

afterEach(() => {
  store?.close();
});

describe('stockage local', () => {
  it('crée les catégories initiales au premier lancement', () => {
    const names = repo.snapshot().categories.map((category) => category.name);
    expect(names).toEqual(['RTT', 'Congés payés', 'Férié', 'Arrêt maladie']);
    const rtt = repo.snapshot().categories.find((category) => category.name === 'RTT');
    const holiday = repo.snapshot().categories.find((category) => category.name === 'Férié');
    expect(rtt?.hasCounter).toBe(true);
    expect(holiday?.hasCounter).toBe(false);
    expect(holiday?.reducesWeeklyTarget).toBe(true);
  });

  it('enregistre un pointage et le trace pour la synchronisation', async () => {
    const pointage = await repo.addPointage(Date.now());
    expect(repo.snapshot().pointages).toHaveLength(1);
    const outbox = await repo.pendingOps();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.entity).toBe('pointage');
    expect(outbox[0]!.entityId).toBe(pointage.id);
    expect(repo.sync().pending).toBe(1);
    const history = await repo.history();
    expect(history[0]?.entityId).toBe(pointage.id);
  });

  it('enregistre les pointages à la minute', async () => {
    const at = Date.UTC(2026, 10, 30, 8, 12, 45, 123);
    const pointage = await repo.addPointage(at);
    expect(pointage.at).toBe(Date.UTC(2026, 10, 30, 8, 12));
    await repo.updatePointage(pointage.id, at + 5_000);
    expect(repo.snapshot().pointages[0]!.at).toBe(Date.UTC(2026, 10, 30, 8, 12));
  });

  it('conserve les données après rechargement', async () => {
    await repo.addPointage(Date.now() - 3600_000);
    await repo.reloadFromStore();
    expect(repo.snapshot().pointages).toHaveLength(1);
    expect(repo.snapshot().categories).toHaveLength(4);
    expect(await repo.pendingOps()).toHaveLength(1);
  });

  it('ne sème pas de catégories pour un compte Google', async () => {
    await repo.load('g:123456');
    expect(repo.snapshot().categories).toHaveLength(0);
  });

  it('supprime un pointage en douceur (tombstone)', async () => {
    const pointage = await repo.addPointage(Date.now());
    await repo.deletePointage(pointage.id);
    const stored = repo.snapshot().pointages[0]!;
    expect(stored.deletedAt).not.toBeNull();
    expect(stored.updatedAt).toBeGreaterThanOrEqual(pointage.updatedAt);
    expect(await repo.pendingOps()).toHaveLength(2);
  });

  it('décompte les absences sur les droits attribués', async () => {
    const today = civilDateOfInstant(Date.now(), offsetMinutesAt(Date.now()));
    const year = today.slice(0, 4);
    const rtt = repo.snapshot().categories.find((category) => category.name === 'RTT')!;
    await repo.addEntitlement({
      categoryId: rtt.id,
      allocatedHalves: 24,
      periodStart: `${year}-01-01`,
      periodEnd: `${year}-12-31`,
    });
    await repo.addAbsence({ categoryId: rtt.id, date: today, fraction: 'half' });
    const counters = computeCounters({
      categories: repo.snapshot().categories,
      entitlements: repo.snapshot().entitlements,
      absences: repo.snapshot().absences,
      asOf: today,
    });
    const line = counters.find((section) => section.categoryId === rtt.id)?.current;
    expect(line?.allocatedHalves).toBe(24);
    expect(line?.consumedHalves).toBe(1);
    expect(line?.remainingHalves).toBe(23);
  });

  it('refuse une absence hors de la période de pose du droit', async () => {
    const rtt = repo.snapshot().categories.find((category) => category.name === 'RTT')!;
    await repo.addEntitlement({
      categoryId: rtt.id,
      allocatedHalves: 24,
      periodStart: '2026-01-01',
      periodEnd: '2026-06-30',
    });
    await expect(
      repo.addAbsence({ categoryId: rtt.id, date: '2026-07-01', fraction: 'full' }),
    ).rejects.toThrow(/Hors période de pose/);
    expect(repo.snapshot().absences).toHaveLength(0);
    await expect(
      repo.addAbsence({ categoryId: rtt.id, date: '2026-06-30', fraction: 'full' }),
    ).resolves.toBeTruthy();
  });

  it('refuse une absence sur une catégorie à compteur sans droit attribué', async () => {
    const cp = repo.snapshot().categories.find((category) => category.name === 'Congés payés')!;
    await expect(
      repo.addAbsence({ categoryId: cp.id, date: '2026-03-02', fraction: 'full' }),
    ).rejects.toThrow(/Aucune période de pose/);
  });

  it('relit les données enregistrées avec deux périodes', async () => {
    const rtt = repo.snapshot().categories.find((category) => category.name === 'RTT')!;
    const legacyCategory = { ...rtt } as unknown as Record<string, unknown>;
    delete legacyCategory['periodStartMd'];
    delete legacyCategory['periodEndMd'];
    legacyCategory['referenceStartMd'] = '06-01';
    legacyCategory['referenceEndMd'] = '05-31';
    legacyCategory['bookingStartMd'] = '01-01';
    legacyCategory['bookingEndMd'] = '12-31';
    await store.putCategory('local', legacyCategory as unknown as typeof rtt);
    const legacyEntitlement = {
      id: 'd-legacy',
      categoryId: rtt.id,
      allocatedHalves: 24,
      referenceStart: '2026-01-01',
      referenceEnd: '2026-12-31',
      bookingStart: '2026-02-01',
      bookingEnd: '2026-11-30',
      createdAt: 0,
      updatedAt: 0,
      deletedAt: null,
    };
    await store.putEntitlement('local', legacyEntitlement as unknown as Entitlement);

    await repo.reloadFromStore();

    const migratedCategory = repo.snapshot().categories.find((item) => item.id === rtt.id)!;
    expect(migratedCategory.periodStartMd).toBe('01-01');
    expect(migratedCategory.periodEndMd).toBe('12-31');
    const migratedEntitlement = repo.snapshot().entitlements.find((item) => item.id === 'd-legacy')!;
    expect(migratedEntitlement.periodStart).toBe('2026-02-01');
    expect(migratedEntitlement.periodEnd).toBe('2026-11-30');
  });

  it('refuse une fraction non autorisée par la catégorie', async () => {
    const holiday = repo.snapshot().categories.find((category) => category.name === 'Férié')!;
    const today = civilDateOfInstant(Date.now(), offsetMinutesAt(Date.now()));
    await expect(
      repo.addAbsence({ categoryId: holiday.id, date: today, fraction: 'half' }),
    ).rejects.toThrow(/demi-journée/i);
  });

  it('modifie la date et la fraction d’une absence', async () => {
    const rtt = repo.snapshot().categories.find((category) => category.name === 'RTT')!;
    await repo.addEntitlement({
      categoryId: rtt.id,
      allocatedHalves: 24,
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
    });
    const created = await repo.addAbsence({ categoryId: rtt.id, date: '2026-03-02', fraction: 'full' });
    const updated = await repo.updateAbsence(created.id, {
      categoryId: rtt.id,
      date: '2026-03-05',
      fraction: 'half',
    });
    expect(updated.id).toBe(created.id);
    expect(updated.date).toBe('2026-03-05');
    expect(updated.fraction).toBe('half');
    expect(updated.durationSeconds).toBe(rtt.halfDaySeconds);
    expect(updated.deletedAt).toBeNull();
    const [stored] = await store.listAbsences('local');
    expect(stored?.date).toBe('2026-03-05');
    expect(stored?.durationSeconds).toBe(rtt.halfDaySeconds);
  });

  it('refuse de déplacer une absence hors de la période de pose', async () => {
    const rtt = repo.snapshot().categories.find((category) => category.name === 'RTT')!;
    await repo.addEntitlement({
      categoryId: rtt.id,
      allocatedHalves: 24,
      periodStart: '2026-01-01',
      periodEnd: '2026-06-30',
    });
    const created = await repo.addAbsence({ categoryId: rtt.id, date: '2026-03-02', fraction: 'full' });
    await expect(
      repo.updateAbsence(created.id, { categoryId: rtt.id, date: '2026-07-01', fraction: 'full' }),
    ).rejects.toThrow(/Hors période de pose/);
    expect(repo.snapshot().absences.find((item) => item.id === created.id)?.date).toBe('2026-03-02');
  });

  it('refuse de modifier une absence vers une fraction non autorisée', async () => {
    const rtt = repo.snapshot().categories.find((category) => category.name === 'RTT')!;
    const holiday = repo.snapshot().categories.find((category) => category.name === 'Férié')!;
    await repo.addEntitlement({
      categoryId: rtt.id,
      allocatedHalves: 24,
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
    });
    const created = await repo.addAbsence({ categoryId: rtt.id, date: '2026-03-02', fraction: 'full' });
    await expect(
      repo.updateAbsence(created.id, { categoryId: holiday.id, date: '2026-03-02', fraction: 'half' }),
    ).rejects.toThrow(/demi-journée/i);
    expect(repo.snapshot().absences.find((item) => item.id === created.id)?.categoryId).toBe(rtt.id);
  });

  it('archive une catégorie sans perdre son historique', async () => {
    const category = repo.snapshot().categories[0]!;
    const today = civilDateOfInstant(Date.now(), offsetMinutesAt(Date.now()));
    const year = today.slice(0, 4);
    await repo.addEntitlement({
      categoryId: category.id,
      allocatedHalves: 24,
      periodStart: `${year}-01-01`,
      periodEnd: `${year}-12-31`,
    });
    await repo.addAbsence({ categoryId: category.id, date: today, fraction: 'full' });
    await repo.setCategoryArchived(category.id, true);
    expect(repo.snapshot().categories.find((item) => item.id === category.id)?.archivedAt).not.toBeNull();
    expect(repo.snapshot().absences).toHaveLength(1);
  });

  it('enregistre les paramètres', async () => {
    await repo.updateSettings({ weeklyTargetSeconds: 39 * 3600 });
    await repo.reloadFromStore();
    expect(repo.snapshot().settings.weeklyTargetSeconds).toBe(39 * 3600);
  });

  it('isole les données par compte', async () => {
    await repo.addPointage(Date.now());
    await repo.load('g:autre-compte');
    expect(repo.snapshot().pointages).toHaveLength(0);
    await repo.load('local');
    expect(repo.snapshot().pointages).toHaveLength(1);
  });

  it('adopte les données locales lors de la première connexion', async () => {
    await repo.addPointage(Date.now());
    await repo.switchAccount('g:abc');
    expect(repo.account).toBe('g:abc');
    expect(repo.snapshot().pointages).toHaveLength(1);
    await repo.load('local');
    expect(repo.snapshot().pointages).toHaveLength(0);
  });

  it('n’adopte pas les données si le compte Google possède déjà des données', async () => {
    await repo.load('g:abc');
    await repo.addPointage(Date.now() - 7200_000);
    await repo.load('local');
    await repo.addPointage(Date.now());
    await repo.switchAccount('g:abc');
    expect(repo.snapshot().pointages).toHaveLength(1);
    expect(repo.snapshot().pointages[0]!.at).toBeLessThan(Date.now() - 3600_000);
  });
});
