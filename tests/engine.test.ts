import { describe, expect, it } from 'vitest';
import {
  buildPeriods,
  computeCounters,
  computeDayView,
  computeMonthView,
  computeWeekSummary,
  currentPeriod,
  sortPointages,
  totalSeconds,
} from '../src/core/engine';
import { absence, category, entitlement, pointage, TZ_PARIS } from './helpers';

const CAT_RTT = category({ id: 'rtt', name: 'RTT', hasCounter: true, reducesWeeklyTarget: true });
const CAT_HOLIDAY = category({ id: 'ferie', name: 'Férié', reducesWeeklyTarget: true, allowsHalfDay: false });
const CAT_TRAINING = category({ id: 'formation', name: 'Formation', reducesWeeklyTarget: false });

describe('construction des périodes', () => {
  it('apparie les pointages par ordre chronologique', () => {
    const points = [
      pointage('2026-11-30', 8, 0),
      pointage('2026-11-30', 12, 0),
      pointage('2026-11-30', 13, 0),
      pointage('2026-11-30', 17, 0),
    ];
    const periods = buildPeriods(points, points[3]!.at);
    expect(periods).toHaveLength(2);
    expect(periods[0]!.seconds).toBe(4 * 3600);
    expect(periods[1]!.seconds).toBe(4 * 3600);
    expect(totalSeconds(periods)).toBe(8 * 3600);
  });

  it('laisse la dernière période en cours si le nombre est impair', () => {
    const points = [pointage('2026-11-30', 8, 0)];
    const now = pointage('2026-11-30', 9, 30).at;
    const periods = buildPeriods(points, now);
    expect(periods).toHaveLength(1);
    expect(periods[0]!.ongoing).toBe(true);
    expect(periods[0]!.seconds).toBe(90 * 60);
    expect(currentPeriod(periods)?.startId).toBe(points[0]!.id);
  });

  it('comptabilise les durées à la minute inférieure', () => {
    const start = pointage('2026-11-30', 8, 0);
    const now = pointage('2026-11-30', 9, 30).at + 59_000;
    expect(buildPeriods([start], now)[0]!.seconds).toBe(90 * 60);

    const end = pointage('2026-11-30', 12, 0);
    const closed = buildPeriods([start, { ...end, at: end.at + 59_000 }], end.at);
    expect(closed[0]!.seconds).toBe(4 * 3600);
  });

  it('ne produit pas de durée négative si l’horloge recule', () => {
    const start = pointage('2026-11-30', 8, 0);
    const periods = buildPeriods([start], start.at - 60_000);
    expect(periods[0]!.seconds).toBe(0);
  });

  it('trie les pointages identiques par date de création puis identifiant', () => {
    const at = pointage('2026-11-30', 8, 0).at;
    const a = { ...pointage('2026-11-30', 8, 0, { id: 'b' }), at, createdAt: 2 };
    const b = { ...pointage('2026-11-30', 8, 0, { id: 'a' }), at, createdAt: 1 };
    const sorted = sortPointages([a, b]);
    expect(sorted.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('ignore les pointages supprimés', () => {
    const points = [
      pointage('2026-11-30', 8, 0),
      pointage('2026-11-30', 12, 0, { deletedAt: 1 }),
      pointage('2026-11-30', 13, 0),
    ];
    const periods = buildPeriods(points, points[2]!.at);
    expect(periods).toHaveLength(1);
    expect(periods[0]!.ongoing).toBe(false);
    expect(periods[0]!.seconds).toBe(5 * 3600);
  });

  it('rattache une période de nuit à la journée de son début', () => {
    const points = [pointage('2026-11-30', 22, 0), pointage('2026-12-01', 6, 0)];
    const periods = buildPeriods(points, points[1]!.at);
    expect(periods[0]!.startDate).toBe('2026-11-30');
    expect(periods[0]!.endDate).toBe('2026-12-01');
    expect(periods[0]!.seconds).toBe(8 * 3600);
  });

  it('recalcule tout après modification d’un pointage', () => {
    const points = [pointage('2026-11-30', 8, 0), pointage('2026-11-30', 12, 0)];
    expect(totalSeconds(buildPeriods(points, points[1]!.at))).toBe(4 * 3600);
    const modified = [{ ...points[0]!, at: points[0]!.at - 3600_000 }, points[1]!];
    expect(totalSeconds(buildPeriods(modified, points[1]!.at))).toBe(5 * 3600);
  });
});

describe('totaux journaliers', () => {
  it('additionne les périodes et les absences du jour', () => {
    const points = [
      pointage('2026-11-30', 8, 0),
      pointage('2026-11-30', 12, 0),
      pointage('2026-11-30', 13, 0),
      pointage('2026-11-30', 17, 30),
    ];
    const periods = buildPeriods(points, points[3]!.at);
    const day = computeDayView(
      '2026-11-30',
      periods,
      [absence('a1', 'rtt', '2026-11-30', 'half')],
      [CAT_RTT],
    );
    expect(day.workedSeconds).toBe(8 * 3600 + 30 * 60);
    expect(day.absenceSeconds).toBe(3 * 3600 + 39 * 60);
    expect(day.periods).toHaveLength(2);
  });

  it('exclut du total les absences sans impact sur l’objectif', () => {
    const day = computeDayView(
      '2026-11-30',
      [],
      [absence('a1', 'formation', '2026-11-30', 'full')],
      [CAT_TRAINING],
    );
    expect(day.absenceSeconds).toBe(0);
  });
});

describe('objectif hebdomadaire', () => {
  const weeklyTargetSeconds = 36.5 * 3600;

  it('affiche 36,5 / 36,5 pour une semaine complète', () => {
    const points = [
      pointage('2026-11-30', 8, 0),
      pointage('2026-11-30', 15, 18),
      pointage('2026-12-01', 8, 0),
      pointage('2026-12-01', 15, 18),
      pointage('2026-12-02', 8, 0),
      pointage('2026-12-02', 15, 18),
      pointage('2026-12-03', 8, 0),
      pointage('2026-12-03', 15, 18),
      pointage('2026-12-04', 8, 0),
      pointage('2026-12-04', 15, 18),
    ];
    const periods = buildPeriods(points, points[9]!.at);
    const week = computeWeekSummary({
      date: '2026-12-02',
      periods,
      absences: [],
      categories: [CAT_RTT],
      weeklyTargetSeconds,
    });
    expect(week.workedSeconds).toBe(weeklyTargetSeconds);
    expect(week.adjustedTargetSeconds).toBe(weeklyTargetSeconds);
    expect(week.remainingSeconds).toBe(0);
    expect(week.done).toBe(true);
  });

  it('ajuste l’objectif avec un RTT : 29,2 / 29,2', () => {
    const points = [
      pointage('2026-11-30', 8, 0),
      pointage('2026-11-30', 15, 18),
      pointage('2026-12-01', 8, 0),
      pointage('2026-12-01', 15, 18),
      pointage('2026-12-02', 8, 0),
      pointage('2026-12-02', 15, 18),
      pointage('2026-12-03', 8, 0),
      pointage('2026-12-03', 15, 18),
    ];
    const periods = buildPeriods(points, points[7]!.at);
    const week = computeWeekSummary({
      date: '2026-12-02',
      periods,
      absences: [absence('a1', 'rtt', '2026-12-04', 'full')],
      categories: [CAT_RTT],
      weeklyTargetSeconds,
    });
    expect(week.workedSeconds).toBe(29 * 3600 + 12 * 60);
    expect(week.adjustedTargetSeconds).toBe(29 * 3600 + 12 * 60);
    expect(week.absenceSeconds).toBe(26_280);
    expect(week.countedSeconds).toBe(weeklyTargetSeconds);
    expect(week.done).toBe(true);
  });

  it('ajuste l’objectif avec un RTT et un jour férié : 21,9 / 21,9', () => {
    const points = [
      pointage('2026-11-30', 8, 0),
      pointage('2026-11-30', 15, 18),
      pointage('2026-12-01', 8, 0),
      pointage('2026-12-01', 15, 18),
      pointage('2026-12-02', 8, 0),
      pointage('2026-12-02', 15, 18),
    ];
    const periods = buildPeriods(points, points[5]!.at);
    const week = computeWeekSummary({
      date: '2026-12-02',
      periods,
      absences: [
        absence('a1', 'rtt', '2026-12-03', 'full'),
        absence('a2', 'ferie', '2026-12-04', 'full'),
      ],
      categories: [CAT_RTT, CAT_HOLIDAY],
      weeklyTargetSeconds,
    });
    expect(week.adjustedTargetSeconds).toBe(21 * 3600 + 54 * 60);
    expect(week.done).toBe(true);
  });

  it('gère une demi-journée d’absence et une demi-journée travaillée', () => {
    const points = [pointage('2026-11-30', 13, 0), pointage('2026-11-30', 16, 39)];
    const periods = buildPeriods(points, points[1]!.at);
    const week = computeWeekSummary({
      date: '2026-11-30',
      periods,
      absences: [absence('a1', 'rtt', '2026-11-30', 'half')],
      categories: [CAT_RTT],
      weeklyTargetSeconds,
    });
    expect(week.workedSeconds).toBe(3 * 3600 + 39 * 60);
    expect(week.absenceSeconds).toBe(3 * 3600 + 39 * 60);
    expect(week.adjustedTargetSeconds).toBe(weeklyTargetSeconds - (3 * 3600 + 39 * 60));
    expect(week.done).toBe(false);
    expect(week.remainingSeconds).toBe(weeklyTargetSeconds - 2 * (3 * 3600 + 39 * 60));
  });

  it('détaille les absences déductibles par catégorie', () => {
    const week = computeWeekSummary({
      date: '2026-11-30',
      periods: [],
      absences: [
        absence('a1', 'rtt', '2026-12-04', 'full'),
        absence('a2', 'ferie', '2026-12-03', 'full'),
        absence('a3', 'formation', '2026-12-02', 'full'),
      ],
      categories: [CAT_RTT, CAT_HOLIDAY, CAT_TRAINING],
      weeklyTargetSeconds,
    });
    expect(week.absenceByCategory).toEqual([
      { categoryId: 'rtt', seconds: 26_280 },
      { categoryId: 'ferie', seconds: 26_280 },
    ]);
    expect(week.absenceSeconds).toBe(52_560);
  });

  it('signale le temps restant quand l’objectif n’est pas atteint', () => {    const points = [pointage('2026-11-30', 8, 0), pointage('2026-11-30', 12, 0)];
    const week = computeWeekSummary({
      date: '2026-11-30',
      periods: buildPeriods(points, points[1]!.at),
      absences: [],
      categories: [CAT_RTT],
      weeklyTargetSeconds,
    });
    expect(week.done).toBe(false);
    expect(week.remainingSeconds).toBe(weeklyTargetSeconds - 4 * 3600);
    expect(week.balanceSeconds).toBe(-(weeklyTargetSeconds - 4 * 3600));
  });

  it('ne descend jamais sous un objectif nul', () => {
    const week = computeWeekSummary({
      date: '2026-11-30',
      periods: [],
      absences: Array.from({ length: 10 }, (_, index) =>
        absence(`a${index}`, 'rtt', '2026-11-30', 'full'),
      ),
      categories: [CAT_RTT],
      weeklyTargetSeconds,
    });
    expect(week.adjustedTargetSeconds).toBe(0);
    expect(week.done).toBe(true);
  });
});

describe('vue mensuelle', () => {
  it('cumule les périodes terminées et la période en cours', () => {
    const points = [
      pointage('2026-11-27', 8, 0),
      pointage('2026-11-27', 12, 0),
      pointage('2026-11-30', 8, 0),
    ];
    const now = pointage('2026-11-30', 9, 0).at;
    const view = computeMonthView({
      month: '2026-11',
      pointages: points,
      absences: [],
      categories: [CAT_RTT],
      weeklyTargetSeconds: 131_400,
      now,
    });
    expect(view.workedSeconds).toBe(4 * 3600 + 3600);
    expect(view.ongoingSeconds).toBe(3600);
    expect(view.days.map((day) => day.date)).toEqual(['2026-11-30', '2026-11-27']);
  });

  it('compte les absences déductibles en demi-journées', () => {
    const view = computeMonthView({
      month: '2026-11',
      pointages: [],
      absences: [
        absence('a1', 'rtt', '2026-11-30', 'full'),
        absence('a2', 'rtt', '2026-11-23', 'half'),
        absence('a3', 'formation', '2026-11-24', 'full'),
      ],
      categories: [CAT_RTT, CAT_TRAINING],
      weeklyTargetSeconds: 131_400,
      now: 0,
    });
    expect(view.absenceHalves).toBe(3);
  });

  it('ignore les mois voisins', () => {
    const points = [pointage('2026-10-31', 8, 0), pointage('2026-10-31', 12, 0)];
    const view = computeMonthView({
      month: '2026-11',
      pointages: points,
      absences: [],
      categories: [],
      weeklyTargetSeconds: 131_400,
      now: points[1]!.at,
    });
    expect(view.workedSeconds).toBe(0);
    expect(view.days).toHaveLength(0);
  });

  it('expose les semaines du mois avec leurs objectifs ajustés', () => {
    const view = computeMonthView({
      month: '2026-12',
      pointages: [],
      absences: [absence('a1', 'rtt', '2026-12-24', 'full')],
      categories: [CAT_RTT],
      weeklyTargetSeconds: 131_400,
      now: 0,
    });
    const week = view.weeks.find((item) => item.start === '2026-12-21');
    expect(week?.absenceSeconds).toBe(26_280);
    expect(week?.adjustedTargetSeconds).toBe(131_400 - 26_280);
  });
});

describe('compteurs de droits', () => {
  const rtt = category({ id: 'rtt', name: 'RTT', hasCounter: true });
  const cp = category({ id: 'cp', name: 'Congés payés', hasCounter: true });
  const holiday = category({ id: 'ferie', name: 'Férié', hasCounter: false });

  it('décompte les journées et demi-journées', () => {
    const entitlement = {
      id: 'd1',
      categoryId: 'rtt',
      allocatedHalves: 24,
      referenceStart: '2026-01-01',
      referenceEnd: '2026-12-31',
      bookingStart: null,
      bookingEnd: null,
      createdAt: 0,
      updatedAt: 0,
      deletedAt: null,
    };
    const sections = computeCounters({
      categories: [rtt, holiday],
      entitlements: [entitlement],
      absences: [
        absence('a1', 'rtt', '2026-03-10', 'full'),
        absence('a2', 'rtt', '2026-04-02', 'half'),
      ],
      asOf: '2026-06-01',
    });
    expect(sections).toHaveLength(1);
    const line = sections[0]!.current!;
    expect(line.allocatedHalves).toBe(24);
    expect(line.consumedHalves).toBe(3);
    expect(line.remainingHalves).toBe(21);
    expect(line.availableHalves).toBe(21);
    expect(line.isCurrent).toBe(true);
    expect(line.expired).toBe(false);
  });

  it('gère une quantité attribuée au centième de jour', () => {
    const line = computeCounters({
      categories: [cp],
      entitlements: [entitlement('d1', 'cp', 4.16, '2026-12-01', '2026-12-31')],
      absences: [absence('a1', 'cp', '2026-12-15', 'full')],
      asOf: '2026-12-10',
    })[0]!.current!;
    expect(line.allocatedHalves).toBe(4.16);
    expect(line.consumedHalves).toBe(2);
    expect(line.remainingHalves).toBeCloseTo(2.16);
  });

  it('ne mélange pas les catégories', () => {
    const sections = computeCounters({
      categories: [rtt, cp],
      entitlements: [
        {
          id: 'd1',
          categoryId: 'rtt',
          allocatedHalves: 24,
          referenceStart: '2026-01-01',
          referenceEnd: '2026-12-31',
          bookingStart: null,
          bookingEnd: null,
          createdAt: 0,
          updatedAt: 0,
          deletedAt: null,
        },
        {
          id: 'd2',
          categoryId: 'cp',
          allocatedHalves: 50,
          referenceStart: '2026-01-01',
          referenceEnd: '2026-12-31',
          bookingStart: null,
          bookingEnd: null,
          createdAt: 0,
          updatedAt: 0,
          deletedAt: null,
        },
      ],
      absences: [absence('a1', 'rtt', '2026-03-10', 'full')],
      asOf: '2026-06-01',
    });
    const byCategory = new Map(sections.map((section) => [section.categoryId, section.current]));
    expect(byCategory.get('rtt')?.consumedHalves).toBe(2);
    expect(byCategory.get('cp')?.consumedHalves).toBe(0);
  });

  it('perd les droits non utilisés à la fin de la période', () => {
    const sections = computeCounters({
      categories: [rtt],
      entitlements: [
        {
          id: 'd1',
          categoryId: 'rtt',
          allocatedHalves: 24,
          referenceStart: '2025-01-01',
          referenceEnd: '2025-12-31',
          bookingStart: null,
          bookingEnd: null,
          createdAt: 0,
          updatedAt: 0,
          deletedAt: null,
        },
      ],
      absences: [],
      asOf: '2026-06-01',
    });
    const line = sections[0]!.lines[0]!;
    expect(line.remainingHalves).toBe(24);
    expect(line.availableHalves).toBe(0);
    expect(line.expired).toBe(true);
    expect(sections[0]!.current).toBeNull();
  });

  it('utilise la période de pose quand elle est définie', () => {
    const line = computeCounters({
      categories: [cp],
      entitlements: [
        {
          id: 'd1',
          categoryId: 'cp',
          allocatedHalves: 50,
          referenceStart: '2025-06-01',
          referenceEnd: '2026-05-31',
          bookingStart: '2025-05-01',
          bookingEnd: '2026-04-30',
          createdAt: 0,
          updatedAt: 0,
          deletedAt: null,
        },
      ],
      absences: [
        absence('a1', 'cp', '2026-04-20', 'full'), // dans la période de pose
        absence('a2', 'cp', '2026-05-10', 'full'), // hors période de pose
      ],
      asOf: '2026-03-01',
    })[0]!.current!;
    expect(line.countingStart).toBe('2025-05-01');
    expect(line.countingEnd).toBe('2026-04-30');
    expect(line.consumedHalves).toBe(2);
  });

  it('ignore les droits et absences supprimés', () => {
    const line = computeCounters({
      categories: [rtt],
      entitlements: [
        {
          id: 'd1',
          categoryId: 'rtt',
          allocatedHalves: 24,
          referenceStart: '2026-01-01',
          referenceEnd: '2026-12-31',
          bookingStart: null,
          bookingEnd: null,
          createdAt: 0,
          updatedAt: 0,
          deletedAt: 123,
        },
      ],
      absences: [{ ...absence('a1', 'rtt', '2026-03-10', 'full'), deletedAt: 5 }],
      asOf: '2026-06-01',
    });
    expect(line).toHaveLength(1);
    expect(line[0]!.lines).toHaveLength(0);
  });
});

describe('fuseau horaire des pointages', () => {
  it('conserve l’heure locale du lieu de saisie', () => {
    const p = pointage('2026-11-30', 8, 12, { offset: TZ_PARIS });
    expect(p.tzOffsetMinutes).toBe(TZ_PARIS);
    const periods = buildPeriods([p], p.at + 3600_000);
    expect(periods[0]!.startDate).toBe('2026-11-30');
  });
});
