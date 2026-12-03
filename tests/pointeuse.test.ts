import { describe, expect, it } from 'vitest';
import { buildPeriods, computeMonthView, computeWeekSummary } from '../src/core/engine';
import { civilDateOfInstant, monthOf, offsetMinutesAt, type Instant, type MonthKey } from '../src/core/time';
import type { Absence, Category, Pointage, Settings } from '../src/core/types';
import type { Repository } from '../src/store/repository';
import type { UiContext } from '../src/ui/context';
import { renderPointeuse } from '../src/ui/screens/pointeuse';
import { absence, category, pointage } from './helpers';

const settings: Settings = {
  schemaVersion: 1,
  weeklyTargetSeconds: 35 * 3600,
  defaultFullDaySeconds: 7 * 3600,
  defaultHalfDaySeconds: 3.5 * 3600,
  spreadsheetId: null,
  createdAt: 0,
  updatedAt: 0,
};

function context(
  pointages: Pointage[],
  now: Instant,
  month: MonthKey,
  options: { absences?: Absence[]; categories?: Category[] } = {},
): UiContext {
  const absences = options.absences ?? [];
  const categories = options.categories ?? [];
  const today = civilDateOfInstant(now, offsetMinutesAt(now));
  const monthView = computeMonthView({
    month,
    pointages,
    absences,
    categories,
    weeklyTargetSeconds: settings.weeklyTargetSeconds,
    now,
  });
  const referenceDate = month === monthOf(today) ? today : monthView.first;
  const week = computeWeekSummary({
    date: referenceDate,
    periods: buildPeriods(pointages, now),
    absences,
    categories,
    weeklyTargetSeconds: settings.weeklyTargetSeconds,
  });
  return {
    repo: null as unknown as Repository,
    data: { pointages, absences, categories, entitlements: [], settings },
    sync: { status: 'local', pending: 0, lastSyncAt: null, message: null },
    auth: null,
    config: { googleClientId: '', appName: 'Pointeuse', version: 'test' },
    tab: 'pointeuse',
    month,
    monthView,
    week,
    counters: [],
    now,
    today,
    connected: false,
  };
}

describe('affichage des périodes', () => {
  it('ajoute la date à l’heure de fin d’une période à cheval sur deux jours', () => {
    const pointages = [pointage('2026-11-30', 22, 0, { id: 'a' }), pointage('2026-12-01', 2, 0, { id: 'b' })];
    const now = pointage('2026-12-01', 3, 0).at;
    const output = renderPointeuse(context(pointages, now, '2026-11')).toString();

    expect(output).toContain('22:00');
    expect(output).toContain('01/12 02:00');
  });

  it('affiche seulement l’heure pour une période sur une même journée', () => {
    const pointages = [pointage('2026-11-30', 8, 0, { id: 'a' }), pointage('2026-11-30', 12, 0, { id: 'b' })];
    const now = pointage('2026-11-30', 13, 0).at;
    const output = renderPointeuse(context(pointages, now, '2026-11')).toString();

    expect(output).toContain('08:00');
    expect(output).toContain('12:00');
    expect(output).not.toContain('30/11 12:00');
  });

  it('adapte le bouton de pointage rapide à une période en cours', () => {
    const finished = [pointage('2026-11-30', 8, 0, { id: 'a' }), pointage('2026-11-30', 12, 0, { id: 'b' })];
    const idle = renderPointeuse(context(finished, pointage('2026-11-30', 13, 0).at, '2026-11')).toString();

    expect(idle).toContain('>Démarrer</span>');
    expect(idle).not.toContain('ongoing');

    const running = [pointage('2026-11-30', 22, 0, { id: 'a' })];
    const ongoing = renderPointeuse(context(running, pointage('2026-12-01', 3, 0).at, '2026-11')).toString();

    expect(ongoing).toContain('class="btn btn-primary ongoing"');
    expect(ongoing).toContain('>Terminer</span>');
    expect(ongoing).not.toContain('btn-sub');
  });
});

describe('récapitulatif du mois', () => {
  it('affiche les absences en jours, à la demi-journée', () => {
    const rtt = category({ id: 'rtt', name: 'RTT' });
    const sick = category({ id: 'maladie', name: 'Maladie' });
    const absences = [
      absence('a1', 'maladie', '2026-11-02', 'full'),
      absence('a2', 'rtt', '2026-11-03', 'half'),
    ];
    const output = renderPointeuse(
      context([], pointage('2026-11-30', 10, 0).at, '2026-11', {
        absences,
        categories: [rtt, sick],
      }),
    ).toString();

    expect(output).toContain('<dd data-live="month-absence">1,5 jours</dd>');
    expect(output).toContain('Total avec absences');
  });

  it('met les jours d’absence au singulier jusqu’à une journée', () => {
    const rtt = category({ id: 'rtt', name: 'RTT' });
    const output = renderPointeuse(
      context([], pointage('2026-11-30', 10, 0).at, '2026-11', {
        absences: [absence('a1', 'rtt', '2026-11-02', 'full')],
        categories: [rtt],
      }),
    ).toString();

    expect(output).toContain('<dd data-live="month-absence">1 jour</dd>');
  });

  it('propose l’export du rapport mensuel', () => {
    const output = renderPointeuse(context([], pointage('2026-11-30', 10, 0).at, '2026-11')).toString();

    expect(output).toContain('data-action="export-report"');
    expect(output).toContain('Exporter le rapport PDF');
  });
});

describe('notes hebdomadaires dans les journées', () => {
  it('ajoute une note par semaine pointée', () => {
    const pointages = [
      ...['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'].flatMap((date, index) => [
        pointage(date, 8, 0, { id: `s${index}` }),
        pointage(date, 15, 0, { id: `e${index}` }),
      ]),
      pointage('2026-11-18', 8, 0, { id: 'a' }),
      pointage('2026-11-18', 12, 0, { id: 'b' }),
    ];
    const now = pointage('2026-11-30', 10, 0).at;
    const output = renderPointeuse(context(pointages, now, '2026-11')).toString();

    expect(output.match(/class="week-note /g)).toHaveLength(2);
    expect(output).toContain('Semaine du 23/11 au 29/11');
    expect(output).toContain('Complète · 35 h / 35 h · Travail');
    expect(output).toContain('Semaine du 16/11 au 22/11');
    expect(output).toContain('Incomplète · reste 31 h');
  });

  it('indique la catégorie qui remplit une semaine', () => {
    const rtt = category({ id: 'rtt', name: 'RTT' });
    const absences = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'].map((date, index) =>
      absence(`a${index}`, 'rtt', date, 'full'),
    );
    const now = pointage('2026-12-01', 10, 0).at;
    const output = renderPointeuse(
      context([], now, '2026-12', { absences, categories: [rtt] }),
    ).toString();

    expect(output).toContain('Semaine du 21/12 au 27/12');
    expect(output).toContain('Complète · 36 h 30 / 35 h · RTT');
  });

  it('situe la semaine en cours dans le temps', () => {
    const pointages = [pointage('2026-11-30', 8, 0, { id: 'a' }), pointage('2026-11-30', 12, 0, { id: 'b' })];
    const now = pointage('2026-11-30', 13, 0).at;
    const output = renderPointeuse(context(pointages, now, '2026-11')).toString();

    expect(output).toContain('En cours · jour 1 sur 7 · reste 31 h');
  });
});
