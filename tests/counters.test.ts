import { describe, expect, it } from 'vitest';
import { computeCounters } from '../src/core/engine';
import type { Absence, Category, Entitlement, Settings } from '../src/core/types';
import type { Repository } from '../src/store/repository';
import type { UiContext } from '../src/ui/context';
import { renderCounters } from '../src/ui/screens/counters';
import { category, entitlement } from './helpers';

const settings: Settings = {
  schemaVersion: 1,
  weeklyTargetSeconds: 36.5 * 3600,
  defaultFullDaySeconds: 7 * 3600 + 18 * 60,
  defaultHalfDaySeconds: 3 * 3600 + 39 * 60,
  spreadsheetId: null,
  createdAt: 0,
  updatedAt: 0,
};

function context(categories: Category[], entitlements: Entitlement[], today: string): UiContext {
  const absences: Absence[] = [];
  return {
    repo: null as unknown as Repository,
    data: { pointages: [], absences, categories, entitlements, settings },
    sync: { status: 'local', pending: 0, lastSyncAt: null, message: null },
    auth: null,
    config: { googleClientId: '', appName: 'Pointeuse', version: 'test' },
    tab: 'compteurs',
    month: today.slice(0, 7),
    monthView: {} as UiContext['monthView'],
    week: {} as UiContext['week'],
    counters: computeCounters({ categories, entitlements, absences, asOf: today }),
    now: 0,
    today: today as UiContext['today'],
    connected: false,
  };
}

const cp = category({ id: 'cp', name: 'Congés payés', hasCounter: true });

describe('compteurs de droits', () => {
  it('affiche une quantité au centième de jour et permet de la corriger', () => {
    const output = renderCounters(
      context([cp], [entitlement('d1', 'cp', 4.16, '2026-01-01', '2026-12-31')], '2026-06-01'),
    ).toString();

    expect(output).toContain('2,08');
    expect(output).toContain('counter-title');
    expect(output).toContain('data-action="open-entitlement-form"');
    expect(output).toContain('data-action="edit-entitlement"');
    expect(output).toContain('data-id="d1"');
  });

  it('présente une période future dans les autres périodes', () => {
    const output = renderCounters(
      context([cp], [entitlement('d1', 'cp', 4.16, '2026-12-01', '2026-12-31')], '2026-11-30'),
    ).toString();

    expect(output).toContain('Autres périodes (1)');
    expect(output).toContain('à venir');
    expect(output).toContain('data-action="edit-entitlement"');
  });
});
