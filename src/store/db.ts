import type {
  Absence,
  Category,
  Entitlement,
  HistoryEntry,
  OutboxEntry,
  Pointage,
  Settings,
} from '../core/types';
import { createSettings } from '../core/types';

const DB_NAME = 'pointeuse';
const DB_VERSION = 1;

export const ENTITY_STORES = ['pointages', 'absences', 'categories', 'entitlements'] as const;
export type EntityStoreName = (typeof ENTITY_STORES)[number];

type Stored<T> = T & { accountId: string };

export interface StoredSettings extends Settings {
  accountId: string;
  key: string;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erreur IndexedDB'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Transaction IndexedDB échouée'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaction IndexedDB annulée'));
  });
}

function promisifyRequest<T>(req: IDBRequest<T>): Promise<T> {
  return request(req);
}

export class LocalStore {
  private db: IDBDatabase | null = null;

  constructor(private readonly factory: IDBFactory = indexedDB) {}

  async open(): Promise<void> {
    if (this.db) return;
    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = this.factory.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const store of ENTITY_STORES) {
          if (!db.objectStoreNames.contains(store)) {
            const created = db.createObjectStore(store, { keyPath: 'id' });
            created.createIndex('byAccount', 'accountId', { unique: false });
          }
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('outbox')) {
          const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
          outbox.createIndex('byAccount', 'accountId', { unique: false });
        }
        if (!db.objectStoreNames.contains('history')) {
          const history = db.createObjectStore('history', { keyPath: 'id' });
          history.createIndex('byAccount', 'accountId', { unique: false });
          history.createIndex('byOpId', 'opId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Ouverture IndexedDB impossible'));
    });
  }

  close(): void {
    this.db?.close();
    this.db = null;
  }

  private get database(): IDBDatabase {
    if (!this.db) throw new Error('Base locale non ouverte');
    return this.db;
  }

  private async listByAccount<T>(store: EntityStoreName, accountId: string): Promise<T[]> {
    const tx = this.database.transaction(store, 'readonly');
    const index = tx.objectStore(store).index('byAccount');
    const rows = await promisifyRequest(index.getAll(IDBKeyRange.only(accountId)) as IDBRequest<T[]>);
    return rows;
  }

  private async put<T extends { id: string }>(store: EntityStoreName, accountId: string, value: T): Promise<void> {
    const tx = this.database.transaction(store, 'readwrite');
    tx.objectStore(store).put({ ...value, accountId } as Stored<T>);
    await txDone(tx);
  }

  listPointages(accountId: string): Promise<Pointage[]> {
    return this.listByAccount<Pointage>('pointages', accountId);
  }

  listAbsences(accountId: string): Promise<Absence[]> {
    return this.listByAccount<Absence>('absences', accountId);
  }

  listCategories(accountId: string): Promise<Category[]> {
    return this.listByAccount<Category>('categories', accountId);
  }

  listEntitlements(accountId: string): Promise<Entitlement[]> {
    return this.listByAccount<Entitlement>('entitlements', accountId);
  }

  putPointage(accountId: string, value: Pointage): Promise<void> {
    return this.put('pointages', accountId, value);
  }

  putAbsence(accountId: string, value: Absence): Promise<void> {
    return this.put('absences', accountId, value);
  }

  putCategory(accountId: string, value: Category): Promise<void> {
    return this.put('categories', accountId, value);
  }

  putEntitlement(accountId: string, value: Entitlement): Promise<void> {
    return this.put('entitlements', accountId, value);
  }

  async getSettings(accountId: string, now: number): Promise<Settings> {
    const tx = this.database.transaction('meta', 'readonly');
    const row = await promisifyRequest(
      tx.objectStore('meta').get(`settings:${accountId}`) as IDBRequest<StoredSettings | undefined>,
    );
    if (!row) return createSettings(now);
    const { accountId: _ignored, key: _key, ...settings } = row;
    void _ignored;
    void _key;
    return settings;
  }

  async saveSettings(accountId: string, settings: Settings): Promise<void> {
    const tx = this.database.transaction('meta', 'readwrite');
    tx.objectStore('meta').put({ ...settings, accountId, key: `settings:${accountId}` });
    await txDone(tx);
  }

  async addOutbox(entry: OutboxEntry): Promise<void> {
    const tx = this.database.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').put(entry);
    await txDone(tx);
  }

  async listOutbox(accountId: string): Promise<OutboxEntry[]> {
    const tx = this.database.transaction('outbox', 'readonly');
    const rows = await promisifyRequest(
      tx.objectStore('outbox').index('byAccount').getAll(IDBKeyRange.only(accountId)) as IDBRequest<OutboxEntry[]>,
    );
    return rows.sort((a, b) => a.createdAt - b.createdAt);
  }

  async updateOutbox(entry: OutboxEntry): Promise<void> {
    const tx = this.database.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').put(entry);
    await txDone(tx);
  }

  async removeOutbox(ids: readonly string[]): Promise<void> {
    const tx = this.database.transaction('outbox', 'readwrite');
    const store = tx.objectStore('outbox');
    ids.forEach((id) => store.delete(id));
    await txDone(tx);
  }

  async addHistory(entry: HistoryEntry): Promise<void> {
    const tx = this.database.transaction('history', 'readwrite');
    tx.objectStore('history').put(entry);
    await txDone(tx);
  }

  async listHistory(accountId: string, limit = 500): Promise<HistoryEntry[]> {
    const tx = this.database.transaction('history', 'readonly');
    const rows = await promisifyRequest(
      tx.objectStore('history').index('byAccount').getAll(IDBKeyRange.only(accountId)) as IDBRequest<
        HistoryEntry[]
      >,
    );
    return rows.sort((a, b) => b.at - a.at).slice(0, limit);
  }

  /** Remplace l'ensemble des données d'un compte (utilisé après réconciliation). */
  async replaceAll(
    accountId: string,
    data: {
      pointages: Pointage[];
      absences: Absence[];
      categories: Category[];
      entitlements: Entitlement[];
    },
  ): Promise<void> {
    const stores: Array<[EntityStoreName, Array<{ id: string }>]> = [
      ['pointages', data.pointages],
      ['absences', data.absences],
      ['categories', data.categories],
      ['entitlements', data.entitlements],
    ];
    for (const [storeName, rows] of stores) {
      const tx = this.database.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.clear();
      rows.forEach((row) => store.put({ ...row, accountId }));
      await txDone(tx);
    }
  }

  /** Transfère les données d'un compte local vierge vers un compte Google. */
  async adoptAccount(fromAccountId: string, toAccountId: string): Promise<void> {
    for (const storeName of ENTITY_STORES) {
      const tx = this.database.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const rows = await promisifyRequest(
        store.index('byAccount').getAll(IDBKeyRange.only(fromAccountId)) as IDBRequest<Array<{ id: string }>>,
      );
      rows.forEach((row) => {
        store.delete(row.id);
        store.put({ ...row, accountId: toAccountId });
      });
      await txDone(tx);
    }
    const txOutbox = this.database.transaction('outbox', 'readwrite');
    const outbox = txOutbox.objectStore('outbox');
    const outboxRows = await promisifyRequest(
      outbox.index('byAccount').getAll(IDBKeyRange.only(fromAccountId)) as IDBRequest<OutboxEntry[]>,
    );
    outboxRows.forEach((row) => outbox.put({ ...row, accountId: toAccountId }));
    await txDone(txOutbox);

    const txHistory = this.database.transaction('history', 'readwrite');
    const history = txHistory.objectStore('history');
    const historyRows = await promisifyRequest(
      history.index('byAccount').getAll(IDBKeyRange.only(fromAccountId)) as IDBRequest<HistoryEntry[]>,
    );
    historyRows.forEach((row) => history.put({ ...row, accountId: toAccountId }));
    await txDone(txHistory);

    const settings = await this.getSettings(fromAccountId, Date.now());
    await this.saveSettings(toAccountId, settings);
  }

  /** Le compte contient-il des données métier (hors catégories initiales) ? */
  async hasData(accountId: string): Promise<boolean> {
    for (const storeName of ['pointages', 'absences', 'entitlements'] as const) {
      const count = await this.countByAccount(storeName, accountId);
      if (count > 0) return true;
    }
    return false;
  }

  async countByAccount(store: EntityStoreName, accountId: string): Promise<number> {
    const tx = this.database.transaction(store, 'readonly');
    const rows = await promisifyRequest(
      tx.objectStore(store).index('byAccount').count(IDBKeyRange.only(accountId)),
    );
    return rows;
  }

  async clearAccount(accountId: string): Promise<void> {
    for (const storeName of ENTITY_STORES) {
      const tx = this.database.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const rows = await promisifyRequest(
        store.index('byAccount').getAll(IDBKeyRange.only(accountId)) as IDBRequest<Array<{ id: string }>>,
      );
      rows.forEach((row) => store.delete(row.id));
      await txDone(tx);
    }
  }
}
