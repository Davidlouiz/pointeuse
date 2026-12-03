import { describe, expect, it } from 'vitest';
import type { Settings } from '../src/core/types';
import type { Repository } from '../src/store/repository';
import type { UiContext } from '../src/ui/context';
import { renderDialog } from '../src/ui/dialogs';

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

describe('formulaire de catégorie', () => {
  it('propose les couleurs par défaut, dont le fuchsia CP et le jaune RTT', () => {
    const output = renderDialog({ kind: 'category-new' }, context()).toString();

    expect(output).toContain('data-action="pick-category-color"');
    expect(output).toContain('data-color="#d946ef"');
    expect(output).toContain('data-color="#eab308"');
    expect(output).toContain('aria-label="Fuchsia"');
    expect(output).toContain('aria-label="Jaune"');
    expect(output).toContain('aria-label="Noir"');
  });

  it('propose le réglage « Jour férié »', () => {
    const output = renderDialog({ kind: 'category-new' }, context()).toString();

    expect(output).toContain('name="isHoliday"');
    expect(output).toContain('Jour férié');
  });
});
