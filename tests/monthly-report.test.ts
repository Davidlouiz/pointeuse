import { describe, expect, it } from 'vitest';
import { buildMonthlyReport, renderMonthlyReport } from '../src/report/monthly';
import type { Settings } from '../src/core/types';
import { absence, category, pointage } from './helpers';

const settings: Settings = {
  schemaVersion: 2,
  weeklyTargetSeconds: 36.5 * 3600,
  defaultFullDaySeconds: 7 * 3600 + 18 * 60,
  defaultHalfDaySeconds: 3 * 3600 + 39 * 60,
  spreadsheetId: null,
  createdAt: 0,
  updatedAt: 0,
};

const generatedAt = Date.UTC(2026, 10, 3, 9, 30);

const baseOptions = {
  month: '2026-10',
  pointages: [],
  absences: [],
  categories: [],
  settings,
  now: Date.UTC(2026, 10, 3),
  generatedAt,
};

function build(overrides: Partial<Parameters<typeof buildMonthlyReport>[0]> = {}) {
  return buildMonthlyReport({ ...baseOptions, ...overrides });
}

/** Mois de 31 jours avec 4 pointages (2 périodes) chaque jour. */
function fullMonthPointages() {
  const pointages = [];
  for (let day = 1; day <= 31; day += 1) {
    const date = `2026-10-${String(day).padStart(2, '0')}`;
    pointages.push(
      pointage(date, 8, 0, { id: `${date}-a` }),
      pointage(date, 12, 0, { id: `${date}-b` }),
      pointage(date, 13, 0, { id: `${date}-c` }),
      pointage(date, 17, 0, { id: `${date}-d` }),
    );
  }
  return pointages;
}

describe('rapport mensuel', () => {
  it('tient le mois le plus long avec deux périodes par jour', () => {
    const report = build({ pointages: fullMonthPointages() });

    expect(report.days).toHaveLength(31);
    expect(report.workedDays).toBe(31);
    expect(report.periodCount).toBe(62);
    expect(report.days.every((day) => day.periods.length === 2)).toBe(true);
    expect(report.workedSeconds).toBe(31 * 8 * 3600);

    const output = renderMonthlyReport(report);
    expect(output.match(/<tr class="rp-day/g)).toHaveLength(31);
    expect(output).toContain('248:00');
    expect(output).toContain('Horaires');
    expect(output).not.toContain('Pointages');
    expect(output).not.toContain('rp-mark');
    expect(output).not.toContain('Signature');
    expect(output).not.toContain('Visa');
    expect(output).not.toContain('Objectif');
    expect(output).not.toContain('Total justifié');
    expect(output).not.toContain('Chaque durée');
    expect(output).toContain('Base hebdomadaire');
    expect(output).not.toContain('moyenne');
    expect(output).not.toContain('périodes');
    expect(output).not.toContain('déduites');
    expect(output).toContain('31 jours travaillés');
  });

  it('aligne trois périodes par jour sur une seule ligne', () => {
    const pointages = [];
    for (let day = 1; day <= 31; day += 1) {
      const date = `2026-10-${String(day).padStart(2, '0')}`;
      pointages.push(
        pointage(date, 8, 0, { id: `${date}-a` }),
        pointage(date, 12, 0, { id: `${date}-b` }),
        pointage(date, 13, 0, { id: `${date}-c` }),
        pointage(date, 15, 0, { id: `${date}-d` }),
        pointage(date, 15, 30, { id: `${date}-e` }),
        pointage(date, 17, 0, { id: `${date}-f` }),
      );
    }
    const report = build({ pointages });
    const output = renderMonthlyReport(report);

    expect(report.maxPeriodsPerDay).toBe(3);
    expect(output).toContain('rp-periods rp-periods--three');
    expect(output.match(/<tr class="rp-day/g)).toHaveLength(31);
  });

  it('affiche et additionne chaque période au-delà de quatre', () => {
    const slots = [
      [6, 30, 8, 0],
      [8, 15, 10, 15],
      [10, 45, 12, 0],
      [13, 0, 15, 0],
      [15, 30, 17, 0],
    ];
    const pointages = slots.flatMap(([sh, sm, eh, em], index) => [
      pointage('2026-10-05', sh, sm, { id: `s${index}` }),
      pointage('2026-10-05', eh, em, { id: `e${index}` }),
    ]);
    const report = build({ pointages });
    const output = renderMonthlyReport(report);

    expect(report.maxPeriodsPerDay).toBe(5);
    expect(report.workedSeconds).toBe(8.25 * 3600);
    expect(output).toContain('rp-periods rp-periods--three');
    expect(output.match(/class="rp-period-duration"/g)).toHaveLength(5);
    expect(output).toContain('08:15');
  });

  it('liste chaque jour du mois dans l’ordre et signale les week-ends', () => {
    const report = build();

    expect(report.days[0]?.date).toBe('2026-10-01');
    expect(report.days[30]?.date).toBe('2026-10-31');
    expect(report.days.find((day) => day.date === '2026-10-03')?.weekend).toBe(true);
    expect(report.days.find((day) => day.date === '2026-10-05')?.weekend).toBe(false);
  });

  it('additionne le travail et les absences déductibles', () => {
    const rtt = category({ id: 'rtt', name: 'RTT' });
    const report = build({
      pointages: [pointage('2026-10-05', 8, 0), pointage('2026-10-05', 12, 0)],
      absences: [absence('a1', 'rtt', '2026-10-06', 'half', 123, 456)],
      categories: [rtt],
    });

    expect(report.workedSeconds).toBe(4 * 3600);
    expect(report.absenceSeconds).toBe(456);
    expect(report.absenceHalves).toBe(1);
    expect(renderMonthlyReport(report)).not.toContain('déduites');
  });

  it('compte les jours fériés à part des absences', () => {
    const ferie = category({ id: 'ferie', name: 'Férié', isHoliday: true });
    const rtt = category({ id: 'rtt', name: 'RTT' });
    const report = build({
      pointages: [pointage('2026-10-05', 8, 0), pointage('2026-10-05', 12, 0)],
      absences: [
        absence('a1', 'ferie', '2026-10-01', 'full'),
        absence('a2', 'rtt', '2026-10-02', 'full'),
      ],
      categories: [ferie, rtt],
    });
    const output = renderMonthlyReport(report);

    expect(report.absenceHalves).toBe(2);
    expect(report.holidayHalves).toBe(2);
    expect(output).not.toContain('Fériés');
    expect(output).not.toContain('Absence / férié');
    expect(output).toContain('>Férié<');
    // Seule l'absence RTT porte une quantité : le férié ne rentre pas dans la somme.
    expect(output.match(/rp-absence-quantity/g)).toHaveLength(1);
  });

  it('signale une absence qui ne réduit pas l’objectif', () => {
    const remote = category({ id: 'tele', name: 'Télétravail', reducesWeeklyTarget: false });
    const report = build({
      absences: [absence('a1', 'tele', '2026-10-06', 'full')],
      categories: [remote],
      pointages: [pointage('2026-10-05', 8, 0), pointage('2026-10-05', 12, 0)],
    });

    expect(report.absenceHalves).toBe(0);
    expect(report.uncountedAbsenceCount).toBe(1);
    expect(renderMonthlyReport(report)).toContain(
      'Les absences sans impact sur l’objectif ne sont pas déduites du total.',
    );
  });

  it('échappe les noms de catégorie', () => {
    const injected = category({ id: 'x', name: '<img src=x onerror=alert(1)>' });
    const report = build({
      absences: [absence('a1', 'x', '2026-10-06', 'full')],
      categories: [injected],
    });
    const output = renderMonthlyReport(report);

    expect(output).not.toContain('<img src=x');
    expect(output).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('marque une période qui se termine le lendemain', () => {
    const report = build({
      pointages: [pointage('2026-10-05', 22, 0), pointage('2026-10-06', 2, 0)],
    });
    const day = report.days.find((item) => item.date === '2026-10-05');

    expect(day?.periods[0]?.endsNextDay).toBe(true);
    expect(renderMonthlyReport(report)).toContain('02:00 +1');
  });

  it('ignore les pointages des autres mois', () => {
    const report = build({
      pointages: [pointage('2026-09-30', 8, 0), pointage('2026-09-30', 12, 0)],
    });

    expect(report.workedSeconds).toBe(0);
    expect(report.workedDays).toBe(0);
  });
});
