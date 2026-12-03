import type {
  Absence,
  Category,
  EntityName,
  Entitlement,
  HistoryEntry,
  OutboxEntry,
  Pointage,
  Settings,
} from '../core/types';
import { createSettings } from '../core/types';
import {
  absencePeriodError,
  createCategory,
  newId,
  seedCategories,
  type CategoryDraft,
} from '../core/categories';
import { assertCivilDate, floorToMinute, offsetMinutesAt } from '../core/time';
import type { CivilDate } from '../core/time';
import { mergeEntities } from '../core/merge';
import type { Fraction } from '../core/types';
import type { LocalStore } from './db';
import { migrateCategory, migrateEntitlement } from './migrations';

export interface AppData {
  pointages: Pointage[];
  absences: Absence[];
  categories: Category[];
  entitlements: Entitlement[];
  settings: Settings;
}

export type SyncStatus =
  | 'local' // pas de compte Google relié
  | 'offline'
  | 'syncing'
  | 'synced'
  | 'error'
  | 'auth-required';

export interface SyncInfo {
  status: SyncStatus;
  pending: number;
  lastSyncAt: number | null;
  message: string | null;
}

export type Unsubscribe = () => void;

export interface AbsenceInput {
  categoryId: string;
  date: CivilDate;
  fraction: Fraction;
}

export interface EntitlementInput {
  categoryId: string;
  allocatedHalves: number;
  periodStart: CivilDate;
  periodEnd: CivilDate;
}

/**
 * Point d'entrée unique pour toutes les écritures locales.
 * Toute mutation est persistée puis tracée dans la file de synchronisation
 * et dans l'historique, avant d'être notifiée à l'interface.
 */
export class Repository {
  private data: AppData;
  private accountId = 'local';
  private syncInfo: SyncInfo = { status: 'local', pending: 0, lastSyncAt: null, message: null };
  private dataListeners = new Set<(data: AppData) => void>();
  private syncListeners = new Set<(info: SyncInfo) => void>();

  constructor(private readonly store: LocalStore) {
    this.data = {
      pointages: [],
      absences: [],
      categories: [],
      entitlements: [],
      settings: createSettings(Date.now()),
    };
  }

  get account(): string {
    return this.accountId;
  }

  snapshot(): AppData {
    return this.data;
  }

  sync(): SyncInfo {
    return this.syncInfo;
  }

  onData(listener: (data: AppData) => void): Unsubscribe {
    this.dataListeners.add(listener);
    return () => this.dataListeners.delete(listener);
  }

  onSync(listener: (info: SyncInfo) => void): Unsubscribe {
    this.syncListeners.add(listener);
    return () => this.syncListeners.delete(listener);
  }

  private emitData(): void {
    this.dataListeners.forEach((listener) => listener(this.data));
  }

  private emitSync(): void {
    this.syncListeners.forEach((listener) => listener(this.syncInfo));
  }

  setSyncInfo(partial: Partial<SyncInfo>): void {
    this.syncInfo = { ...this.syncInfo, ...partial };
    this.emitSync();
  }

  setAccount(accountId: string): void {
    this.accountId = accountId;
  }

  async load(accountId: string): Promise<void> {
    await this.store.open();
    this.accountId = accountId;
    const now = Date.now();
    const [pointages, absences, categories, entitlements, settings, outbox] = await Promise.all([
      this.store.listPointages(accountId),
      this.store.listAbsences(accountId),
      this.store.listCategories(accountId),
      this.store.listEntitlements(accountId),
      this.store.getSettings(accountId, now),
      this.store.listOutbox(accountId),
    ]);

    const effectiveCategories = categories.map((category) =>
      migrateCategory(category as unknown as Record<string, unknown>),
    );
    const effectiveEntitlements = entitlements.map((entitlement) =>
      migrateEntitlement(entitlement as unknown as Record<string, unknown>),
    );

    // Premier lancement hors connexion : les catégories initiales sont créées localement.
    // Un compte Google les reçoit du classeur (ou de la première synchronisation) :
    // les semer ici créerait un jeu supplémentaire à chaque appareil, donc des doublons.
    if (accountId === 'local' && categories.length === 0 && entitlements.length === 0) {
      const seeded = seedCategories(now);
      effectiveCategories.push(...seeded);
      for (const category of seeded) {
        await this.store.putCategory(accountId, category);
      }
    }

    this.data = {
      pointages,
      absences,
      categories: effectiveCategories,
      entitlements: effectiveEntitlements,
      settings,
    };
    this.setSyncInfo({ pending: outbox.length, status: this.syncInfo.status });
    this.emitData();
  }

  reloadFromStore(): Promise<void> {
    return this.load(this.accountId);
  }

  /**
   * Bascule sur le compte Google connecté.
   * Les données saisies avant la première connexion (compte « local ») sont
   * adoptées si le compte cible est encore vierge ; sinon l'isolation prime.
   */
  async switchAccount(accountId: string): Promise<void> {
    const current = this.accountId;
    if (current !== accountId && current === 'local') {
      const targetHasData = await this.store.hasData(accountId);
      const sourceHasData = await this.store.hasData('local');
      if (!targetHasData && sourceHasData) {
        await this.store.adoptAccount('local', accountId);
      }
    }
    await this.load(accountId);
  }

  private makeOp(entity: EntityName, entityId: string, op: 'upsert' | 'delete'): { outbox: OutboxEntry; history: HistoryEntry } {
    const opId = newId();
    const at = Date.now();
    return {
      outbox: {
        id: opId,
        accountId: this.accountId,
        entity,
        entityId,
        op,
        createdAt: at,
        status: 'pending',
        error: null,
        attempts: 0,
      },
      history: {
        id: opId,
        accountId: this.accountId,
        opId,
        type: op,
        entity,
        entityId,
        at,
        result: null,
      },
    };
  }

  private async record(entity: EntityName, entityId: string, op: 'upsert' | 'delete'): Promise<void> {
    const { outbox, history } = this.makeOp(entity, entityId, op);
    await this.store.addOutbox(outbox);
    await this.store.addHistory(history);
    this.setSyncInfo({ pending: this.syncInfo.pending + 1 });
  }

  /* ------------------------- Pointages ------------------------- */

  async addPointage(at: number, offsetMinutes?: number): Promise<Pointage> {
    const minuteAt = floorToMinute(at);
    const now = Date.now();
    const pointage: Pointage = {
      id: newId(),
      at: minuteAt,
      tzOffsetMinutes: offsetMinutes ?? offsetMinutesAt(minuteAt),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.store.putPointage(this.accountId, pointage);
    await this.record('pointage', pointage.id, 'upsert');
    this.data = { ...this.data, pointages: [...this.data.pointages, pointage] };
    this.emitData();
    return pointage;
  }

  async updatePointage(id: string, at: number, offsetMinutes?: number): Promise<void> {
    const existing = this.data.pointages.find((item) => item.id === id);
    if (!existing) throw new Error('Pointage introuvable');
    const minuteAt = floorToMinute(at);
    const updated: Pointage = {
      ...existing,
      at: minuteAt,
      tzOffsetMinutes: offsetMinutes ?? offsetMinutesAt(minuteAt),
      updatedAt: Date.now(),
    };
    await this.store.putPointage(this.accountId, updated);
    await this.record('pointage', id, 'upsert');
    this.data = {
      ...this.data,
      pointages: this.data.pointages.map((item) => (item.id === id ? updated : item)),
    };
    this.emitData();
  }

  async deletePointage(id: string): Promise<void> {
    const existing = this.data.pointages.find((item) => item.id === id);
    if (!existing) return;
    const now = Date.now();
    const updated: Pointage = { ...existing, deletedAt: now, updatedAt: now };
    await this.store.putPointage(this.accountId, updated);
    await this.record('pointage', id, 'delete');
    this.data = {
      ...this.data,
      pointages: this.data.pointages.map((item) => (item.id === id ? updated : item)),
    };
    this.emitData();
  }

  /* -------------------------- Absences ------------------------- */

  private absenceCategory(categoryId: string, fraction: Fraction): Category {
    const category = this.data.categories.find((item) => item.id === categoryId);
    if (!category) throw new Error('Catégorie introuvable');
    if (fraction === 'full' && !category.allowsFullDay) {
      throw new Error('Cette catégorie n’autorise pas la journée complète');
    }
    if (fraction === 'half' && !category.allowsHalfDay) {
      throw new Error('Cette catégorie n’autorise pas la demi-journée');
    }
    return category;
  }

  /** Une absence doit tomber dans la période de pose du droit de sa catégorie. */
  private assertAbsenceDate(category: Category, date: CivilDate): void {
    assertCivilDate(date);
    const error = absencePeriodError(category, this.data.entitlements, date);
    if (error) throw new Error(error);
  }

  async addAbsence(input: AbsenceInput): Promise<Absence> {
    const category = this.absenceCategory(input.categoryId, input.fraction);
    this.assertAbsenceDate(category, input.date);
    const now = Date.now();
    const absence: Absence = {
      id: newId(),
      categoryId: input.categoryId,
      date: input.date,
      fraction: input.fraction,
      durationSeconds: input.fraction === 'full' ? category.fullDaySeconds : category.halfDaySeconds,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.store.putAbsence(this.accountId, absence);
    await this.record('absence', absence.id, 'upsert');
    this.data = { ...this.data, absences: [...this.data.absences, absence] };
    this.emitData();
    return absence;
  }

  async updateAbsence(id: string, input: AbsenceInput): Promise<Absence> {
    const existing = this.data.absences.find((item) => item.id === id);
    if (!existing) throw new Error('Absence introuvable');
    const category = this.absenceCategory(input.categoryId, input.fraction);
    this.assertAbsenceDate(category, input.date);
    const updated: Absence = {
      ...existing,
      categoryId: input.categoryId,
      date: input.date,
      fraction: input.fraction,
      durationSeconds: input.fraction === 'full' ? category.fullDaySeconds : category.halfDaySeconds,
      updatedAt: Date.now(),
    };
    await this.store.putAbsence(this.accountId, updated);
    await this.record('absence', id, 'upsert');
    this.data = {
      ...this.data,
      absences: this.data.absences.map((item) => (item.id === id ? updated : item)),
    };
    this.emitData();
    return updated;
  }

  async deleteAbsence(id: string): Promise<void> {
    const existing = this.data.absences.find((item) => item.id === id);
    if (!existing) return;
    const now = Date.now();
    const updated: Absence = { ...existing, deletedAt: now, updatedAt: now };
    await this.store.putAbsence(this.accountId, updated);
    await this.record('absence', id, 'delete');
    this.data = {
      ...this.data,
      absences: this.data.absences.map((item) => (item.id === id ? updated : item)),
    };
    this.emitData();
  }

  /* ------------------------- Catégories ------------------------ */

  async createCategory(draft: CategoryDraft): Promise<Category> {
    const category = createCategory(draft, Date.now());
    await this.store.putCategory(this.accountId, category);
    await this.record('category', category.id, 'upsert');
    this.data = { ...this.data, categories: [...this.data.categories, category] };
    this.emitData();
    return category;
  }

  async updateCategory(id: string, patch: Partial<CategoryDraft>): Promise<void> {
    const existing = this.data.categories.find((item) => item.id === id);
    if (!existing) throw new Error('Catégorie introuvable');
    const updated: Category = { ...existing, ...patch, updatedAt: Date.now() };
    await this.store.putCategory(this.accountId, updated);
    await this.record('category', id, 'upsert');
    this.data = {
      ...this.data,
      categories: this.data.categories.map((item) => (item.id === id ? updated : item)),
    };
    this.emitData();
  }

  /** Désactive une catégorie sans perdre son historique. */
  async setCategoryArchived(id: string, archived: boolean): Promise<void> {
    const existing = this.data.categories.find((item) => item.id === id);
    if (!existing) throw new Error('Catégorie introuvable');
    const updated: Category = { ...existing, archivedAt: archived ? Date.now() : null, updatedAt: Date.now() };
    await this.store.putCategory(this.accountId, updated);
    await this.record('category', id, 'upsert');
    this.data = {
      ...this.data,
      categories: this.data.categories.map((item) => (item.id === id ? updated : item)),
    };
    this.emitData();
  }

  /* --------------------------- Droits -------------------------- */

  private assertPeriod(start: CivilDate, end: CivilDate): void {
    assertCivilDate(start);
    assertCivilDate(end);
    if (start > end) throw new Error('La fin de la période de pose doit suivre son début');
  }

  async addEntitlement(input: EntitlementInput): Promise<Entitlement> {
    this.assertPeriod(input.periodStart, input.periodEnd);
    const now = Date.now();
    const entitlement: Entitlement = {
      id: newId(),
      categoryId: input.categoryId,
      allocatedHalves: input.allocatedHalves,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.store.putEntitlement(this.accountId, entitlement);
    await this.record('entitlement', entitlement.id, 'upsert');
    this.data = { ...this.data, entitlements: [...this.data.entitlements, entitlement] };
    this.emitData();
    return entitlement;
  }

  async updateEntitlement(id: string, patch: Partial<EntitlementInput>): Promise<void> {
    const existing = this.data.entitlements.find((item) => item.id === id);
    if (!existing) throw new Error('Droit introuvable');
    this.assertPeriod(patch.periodStart ?? existing.periodStart, patch.periodEnd ?? existing.periodEnd);
    const updated: Entitlement = { ...existing, ...patch, updatedAt: Date.now() };
    await this.store.putEntitlement(this.accountId, updated);
    await this.record('entitlement', id, 'upsert');
    this.data = {
      ...this.data,
      entitlements: this.data.entitlements.map((item) => (item.id === id ? updated : item)),
    };
    this.emitData();
  }

  async deleteEntitlement(id: string): Promise<void> {
    const existing = this.data.entitlements.find((item) => item.id === id);
    if (!existing) return;
    const now = Date.now();
    const updated: Entitlement = { ...existing, deletedAt: now, updatedAt: now };
    await this.store.putEntitlement(this.accountId, updated);
    await this.record('entitlement', id, 'delete');
    this.data = {
      ...this.data,
      entitlements: this.data.entitlements.map((item) => (item.id === id ? updated : item)),
    };
    this.emitData();
  }

  /* ------------------------- Paramètres ------------------------ */

  async updateSettings(patch: Partial<Settings>): Promise<void> {
    const updated: Settings = { ...this.data.settings, ...patch, updatedAt: Date.now() };
    await this.store.saveSettings(this.accountId, updated);
    this.data = { ...this.data, settings: updated };
    this.emitData();
  }

  /* ------------------------ Réconciliation --------------------- */

  /**
   * Applique un jeu de données fusionné (local + distant) sans créer
   * d'opération. Les saisies effectuées pendant que la synchronisation était
   * en cours sont conservées : elles sont refusionnées ici et gagnent grâce à
   * leur `updatedAt` plus récent.
   */
  async applyMergedData(data: AppData): Promise<void> {
    let merged = this.mergeData(this.data, data);
    // Rien de nouveau : inutile de réécrire la base et de re-rendre l'écran.
    if (this.sameData(this.data, merged)) return;
    // Une mutation peut survenir pendant l'écriture en base : tant que l'état
    // courant a changé, on refusionne avant de remplacer les données en mémoire.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = this.data;
      await this.persistData(merged);
      if (this.data === current) break;
      merged = this.mergeData(this.data, merged);
    }
    this.data = merged;
    this.emitData();
  }

  private sameItems<T>(left: readonly T[], right: readonly T[]): boolean {
    return left.length === right.length && left.every((item, index) => item === right[index]);
  }

  private sameData(left: AppData, right: AppData): boolean {
    return (
      left.settings === right.settings &&
      this.sameItems(left.pointages, right.pointages) &&
      this.sameItems(left.absences, right.absences) &&
      this.sameItems(left.categories, right.categories) &&
      this.sameItems(left.entitlements, right.entitlements)
    );
  }

  private mergeData(local: AppData, incoming: AppData): AppData {
    return {
      pointages: mergeEntities(local.pointages, incoming.pointages).merged,
      absences: mergeEntities(local.absences, incoming.absences).merged,
      categories: mergeEntities(local.categories, incoming.categories).merged,
      entitlements: mergeEntities(local.entitlements, incoming.entitlements).merged,
      settings:
        incoming.settings.updatedAt > local.settings.updatedAt ? incoming.settings : local.settings,
    };
  }

  private async persistData(data: AppData): Promise<void> {
    await this.store.replaceAll(this.accountId, {
      pointages: data.pointages,
      absences: data.absences,
      categories: data.categories,
      entitlements: data.entitlements,
    });
    await this.store.saveSettings(this.accountId, data.settings);
  }

  pendingOps(): Promise<OutboxEntry[]> {
    return this.store.listOutbox(this.accountId);
  }

  async markOpsSynced(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.store.removeOutbox(ids);
    this.setSyncInfo({ pending: Math.max(0, this.syncInfo.pending - ids.length) });
  }

  async markOpError(id: string, message: string): Promise<void> {
    const ops = await this.store.listOutbox(this.accountId);
    const op = ops.find((item) => item.id === id);
    if (!op) return;
    await this.store.updateOutbox({
      ...op,
      status: 'error',
      error: message,
      attempts: op.attempts + 1,
    });
  }

  history(limit?: number): Promise<HistoryEntry[]> {
    return this.store.listHistory(this.accountId, limit);
  }

  async hasLocalData(): Promise<boolean> {
    const count = await this.store.countByAccount('pointages', this.accountId);
    return count > 0;
  }
}
