import { describe, expect, it } from 'vitest';
import type { Settings } from '../src/core/types';
import type { Repository } from '../src/store/repository';
import type { UiContext } from '../src/ui/context';
import { renderSettings } from '../src/ui/screens/settings';

const settings: Settings = {
  schemaVersion: 2,
  weeklyTargetSeconds: 36.5 * 3600,
  defaultFullDaySeconds: 7 * 3600 + 18 * 60,
  defaultHalfDaySeconds: 3 * 3600 + 39 * 60,
  spreadsheetId: null,
  createdAt: 0,
  updatedAt: 0,
};

function context(): UiContext {
  return {
    repo: null as unknown as Repository,
    data: { pointages: [], absences: [], categories: [], entitlements: [], settings },
    sync: { status: 'local', pending: 0, lastSyncAt: null, message: null },
    auth: null,
    config: { googleClientId: '', appName: 'Pointeuse', version: 'test' },
    tab: 'reglages',
    month: '2026-11',
    monthView: {} as UiContext['monthView'],
    week: {} as UiContext['week'],
    counters: [],
    now: 0,
    today: '2026-11-30',
    connected: false,
  };
}

describe('écran de réglages', () => {
  it('propose de vérifier les mises à jour depuis la carte À propos', () => {
    const output = renderSettings(context()).toString();

    expect(output).toContain('data-action="check-updates"');
    expect(output).toContain('Vérifier les mises à jour');
  });
});
