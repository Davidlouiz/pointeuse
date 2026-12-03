import type { AppData, Repository } from '../store/repository';
import { GoogleApi, GoogleApiError } from './api';
import { dedupeCategories, seedCategories } from '../core/categories';
import {
  HEADERS,
  LEGACY_HEADER_ALIASES,
  SHEET_ORDER,
  SHEETS,
  absenceFromRecord,
  absenceToRow,
  categoryFromRecord,
  categoryToRow,
  configRowFromRecord,
  configRowToRow,
  entitlementFromRecord,
  entitlementToRow,
  historyToRow,
  mergeEntities,
  mergeSettings,
  pointageFromRecord,
  pointageToRow,
  settingsToConfigRows,
  toRecord,
  type CellValue,
  type ConfigRow,
  type SheetKey,
} from './schema';

interface RemoteSnapshot {
  configuration: ConfigRow[];
  pointages: AppData['pointages'];
  absences: AppData['absences'];
  categories: AppData['categories'];
  entitlements: AppData['entitlements'];
  historyRows: CellValue[][];
}

function sanitize(rows: CellValue[][]): CellValue[][] {
  return rows.map((row) => row.map((cell) => (cell === null || cell === undefined ? '' : cell)));
}

const cellText = (cell: CellValue | undefined): string =>
  cell === null || cell === undefined ? '' : String(cell).trim();

/**
 * Réordonne les lignes d'un onglet sur `HEADERS`. Un classeur créé avant la
 * simplification des périodes porte d'autres en-têtes : la lecture se fait
 * alors par nom, avec les anciennes colonnes en secours.
 */
function alignRows(key: SheetKey, rows: CellValue[][]): CellValue[][] {
  const expected = HEADERS[key] as CellValue[];
  const actual = (rows[0] ?? []).map(cellText);
  if (expected.every((name, index) => cellText(name) === (actual[index] ?? ''))) return rows;

  const positions = new Map<string, number>();
  actual.forEach((name, index) => {
    if (name) positions.set(name, index);
  });
  const aliases = LEGACY_HEADER_ALIASES[key] ?? {};
  const remap = (row: CellValue[]): CellValue[] =>
    expected.map((name) => {
      const direct = positions.get(cellText(name));
      if (direct !== undefined) return row[direct] ?? '';
      for (const alias of aliases[cellText(name)] ?? []) {
        const legacy = positions.get(alias);
        if (legacy !== undefined && cellText(row[legacy]) !== '') return row[legacy] ?? '';
      }
      return '';
    });
  return [expected, ...rows.slice(1).map(remap)];
}

function rowsFromRecords(key: SheetKey, rawRows: CellValue[][]): Array<Record<string, string>> {
  const headers = HEADERS[key];
  const rows = alignRows(key, rawRows);
  return rows
    .slice(1)
    .filter((row) => row.some((cell) => cell !== '' && cell !== null && cell !== undefined))
    .map((row) => toRecord(headers, row));
}

export class SyncEngine {
  private running: Promise<void> | null = null;

  constructor(
    private readonly repo: Repository,
    private readonly api: GoogleApi,
    private readonly isOnline: () => boolean = () =>
      typeof navigator === 'undefined' ? true : navigator.onLine,
  ) {}

  /** Lance une synchronisation complète ; les appels concurrents partagent la même exécution. */
  sync(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async ensureSpreadsheet(): Promise<string> {
    const settings = this.repo.snapshot().settings;
    if (settings.spreadsheetId) {
      try {
        await this.api.getSpreadsheet(settings.spreadsheetId);
        return settings.spreadsheetId;
      } catch (error) {
        if (!(error instanceof GoogleApiError) || ![403, 404].includes(error.status)) throw error;
        // Fichier supprimé ou inaccessible : on repart d'une recherche.
        await this.repo.updateSettings({ spreadsheetId: null });
      }
    }
    const found = await this.api.findSpreadsheet();
    if (found) {
      await this.repo.updateSettings({ spreadsheetId: found });
      return found;
    }
    const created = await this.api.createSpreadsheet();
    await this.repo.updateSettings({ spreadsheetId: created });
    return created;
  }

  private async readRemote(spreadsheetId: string): Promise<RemoteSnapshot> {
    const read = (key: SheetKey) => this.api.getValues(spreadsheetId, SHEETS[key]);
    const [configuration, pointages, absences, categories, droits, historique] = await Promise.all([
      read('configuration'),
      read('pointages'),
      read('absences'),
      read('categories'),
      read('droits'),
      read('historique'),
    ]);

    return {
      configuration: rowsFromRecords('configuration', configuration)
        .map(configRowFromRecord)
        .filter((row): row is ConfigRow => row !== null),
      pointages: rowsFromRecords('pointages', pointages)
        .map(pointageFromRecord)
        .filter((row): row is AppData['pointages'][number] => row !== null),
      absences: rowsFromRecords('absences', absences)
        .map(absenceFromRecord)
        .filter((row): row is AppData['absences'][number] => row !== null),
      categories: rowsFromRecords('categories', categories)
        .map(categoryFromRecord)
        .filter((row): row is AppData['categories'][number] => row !== null),
      entitlements: rowsFromRecords('droits', droits)
        .map(entitlementFromRecord)
        .filter((row): row is AppData['entitlements'][number] => row !== null),
      historyRows: historique,
    };
  }

  private async writeTable(spreadsheetId: string, key: SheetKey, rows: CellValue[][]): Promise<void> {
    const name = SHEETS[key];
    await this.api.clearValues(spreadsheetId, name);
    await this.api.updateValues(spreadsheetId, `${name}!A1`, sanitize([HEADERS[key], ...rows]));
  }

  private async writeRemote(spreadsheetId: string, data: AppData): Promise<void> {
    await this.writeTable(
      spreadsheetId,
      'configuration',
      settingsToConfigRows(data.settings).map(configRowToRow),
    );
    await this.writeTable(spreadsheetId, 'pointages', data.pointages.map(pointageToRow));
    await this.writeTable(spreadsheetId, 'absences', data.absences.map(absenceToRow));
    await this.writeTable(spreadsheetId, 'categories', data.categories.map(categoryToRow));
    await this.writeTable(spreadsheetId, 'droits', data.entitlements.map(entitlementToRow));
  }

  /**
   * L'onglet Historique n'est jamais réécrit (les lignes s'ajoutent au fil de
   * l'eau) : son en-tête doit donc être posé explicitement, sinon la première
   * ligne de données est lue comme un en-tête et l'entrée est réinsérée à chaque
   * synchronisation. Répare aussi les classeurs dont l'en-tête a été oublié.
   */
  private async ensureHistoryHeader(
    spreadsheetId: string,
    rows: CellValue[][],
  ): Promise<CellValue[][]> {
    const header = HEADERS.historique;
    const first = rows[0] ?? [];
    const hasHeader = header.every((name, index) => String(first[index] ?? '').trim() === name);
    if (hasHeader) return rows;
    const data = rows.filter((row) =>
      row.some((cell) => cell !== '' && cell !== null && cell !== undefined),
    );
    await this.writeTable(spreadsheetId, 'historique', data);
    return [header, ...data];
  }

  private async pushHistory(spreadsheetId: string, knownIds: Set<string>): Promise<void> {
    const entries = await this.repo.history(1000);
    const missing = entries.filter((entry) => !knownIds.has(entry.opId));
    if (missing.length === 0) return;
    missing.sort((a, b) => a.at - b.at);
    await this.api.appendValues(spreadsheetId, SHEETS.historique, missing.map(historyToRow));
  }

  private async run(): Promise<void> {
    if (!this.isOnline()) {
      this.repo.setSyncInfo({
        status: 'offline',
        message: 'Hors connexion : les données restent locales.',
      });
      return;
    }

    this.repo.setSyncInfo({ status: 'syncing', message: null });
    try {
      const spreadsheetId = await this.ensureSpreadsheet();
      await this.api.ensureSheets(
        spreadsheetId,
        SHEET_ORDER.map((key) => SHEETS[key]),
      );
      const remote = await this.readRemote(spreadsheetId);
      const historyRows = await this.ensureHistoryHeader(spreadsheetId, remote.historyRows);
      const knownHistoryOpIds = new Set(
        rowsFromRecords('historique', historyRows)
          .map((record) => record['op_id'])
          .filter((value): value is string => Boolean(value)),
      );

      // Les lectures distantes peuvent être longues : on reprend l'état local à
      // cet instant pour ne pas écraser les saisies faites entre-temps. Les
      // opérations créées après cette capture restent en attente et seront
      // envoyées lors de la prochaine synchronisation.
      const pendingBeforeWrite = await this.repo.pendingOps();
      const local = this.repo.snapshot();

      const pointages = mergeEntities(local.pointages, remote.pointages);
      const absences = mergeEntities(local.absences, remote.absences);
      const categories = mergeEntities(local.categories, remote.categories);
      const entitlements = mergeEntities(local.entitlements, remote.entitlements);
      // Les paramètres sont relus après la création du classeur : `spreadsheetId`
      // vient d'être enregistré et ne doit pas être écrasé par la fusion.
      const settings = mergeSettings(local.settings, remote.configuration);

      // Un classeur neuf (nouveau compte Google) reçoit les catégories initiales ;
      // les doublons créés par plusieurs appareils sont ensuite éliminés.
      const repaired =
        categories.merged.length === 0
          ? {
              categories: seedCategories(Date.now()),
              absences: absences.merged,
              entitlements: entitlements.merged,
            }
          : dedupeCategories(categories.merged, absences.merged, entitlements.merged);

      const merged: AppData = {
        pointages: pointages.merged,
        absences: repaired.absences,
        categories: repaired.categories,
        entitlements: repaired.entitlements,
        settings,
      };

      await this.writeRemote(spreadsheetId, merged);
      await this.pushHistory(spreadsheetId, knownHistoryOpIds);
      await this.repo.applyMergedData(merged);
      await this.repo.markOpsSynced(pendingBeforeWrite.map((op) => op.id));

      const remaining = await this.repo.pendingOps();
      this.repo.setSyncInfo({
        status: 'synced',
        pending: remaining.length,
        lastSyncAt: Date.now(),
        message: null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erreur inconnue';
      const authRequired =
        error instanceof GoogleApiError && (error.status === 401 || error.status === 403);
      this.repo.setSyncInfo({
        status: authRequired ? 'auth-required' : 'error',
        message: authRequired
          ? 'Reconnexion Google nécessaire pour synchroniser.'
          : `Synchronisation impossible : ${message}`,
      });
    }
  }
}
