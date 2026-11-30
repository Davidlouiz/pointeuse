import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  civilDateOfInstant,
  eachDay,
  endOfMonth,
  endOfWeek,
  formatDecimalHours,
  formatDuration,
  formatHalves,
  formatHoursMinutes,
  formatIsoWithOffset,
  halvesFromDays,
  daysFromHalves,
  monthOf,
  offsetMinutesAt,
  parseIsoTimestamp,
  parseLocalDateTime,
  startOfMonth,
  startOfWeek,
  timeOfInstant,
} from '../src/core/time';

describe('formatage des durées', () => {
  it('affiche HH:MM à la minute inférieure sans borner les heures', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(7 * 3600 + 18 * 60)).toBe('07:18');
    expect(formatDuration(4 * 3600)).toBe('04:00');
    expect(formatDuration(123 * 3600 + 45 * 60 + 7)).toBe('123:45');
    expect(formatDuration(7 * 3600 + 18 * 60 + 59)).toBe('07:18');
  });

  it('affiche les heures décimales à la française', () => {
    expect(formatDecimalHours(131_400)).toBe('36,5');
    expect(formatDecimalHours(105_120)).toBe('29,2');
    expect(formatDecimalHours(78_840)).toBe('21,9');
    expect(formatDecimalHours(0)).toBe('0,0');
  });

  it('affiche une durée lisible', () => {
    expect(formatHoursMinutes(26_280)).toBe('7 h 18');
    expect(formatHoursMinutes(13_140)).toBe('3 h 39');
    expect(formatHoursMinutes(3600)).toBe('1 h');
  });

  it('affiche les demi-journées', () => {
    expect(formatHalves(24)).toBe('12');
    expect(formatHalves(9)).toBe('4,5');
    expect(formatHalves(0)).toBe('0');
  });

  it('affiche et convertit les quantités au centième de jour', () => {
    expect(formatHalves(4.16)).toBe('2,08');
    expect(daysFromHalves(4.16)).toBe(2.08);
    expect(halvesFromDays(2.08)).toBe(4.16);
  });
});

describe('dates civiles', () => {
  it('démarre la semaine le lundi', () => {
    expect(startOfWeek('2026-11-30')).toBe('2026-11-30'); // lundi
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30'); // dimanche
    expect(endOfWeek('2026-11-30')).toBe('2026-12-06');
    expect(startOfWeek('2026-11-25')).toBe('2026-11-23');
  });

  it('manipule les mois', () => {
    expect(monthOf('2026-11-30')).toBe('2026-11');
    expect(startOfMonth('2026-02')).toBe('2026-02-01');
    expect(endOfMonth('2028-02')).toBe('2028-02-29');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
  });

  it('énumère les jours', () => {
    expect(eachDay('2026-11-30', '2026-12-02')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('attribue la bonne date civile selon le fuseau', () => {
    // 30/11/2026 00:30 UTC+1 = 29/11 23:30 UTC
    const at = Date.UTC(2026, 10, 29, 23, 30);
    expect(civilDateOfInstant(at, 60)).toBe('2026-11-30');
    expect(civilDateOfInstant(at, 0)).toBe('2026-11-29');
    expect(timeOfInstant(at, 60)).toBe('00:30');
  });

  it('gère le changement d’heure sans décaler la date civile', () => {
    // Passage à l'heure d'hiver en Europe : 25/10/2026 à 03:00 -> 02:00.
    const summer = Date.UTC(2026, 9, 24, 10, 0); // 12:00 UTC+2
    const winter = Date.UTC(2026, 9, 25, 12, 0); // 13:00 UTC+1 le lendemain
    expect(civilDateOfInstant(summer, 120)).toBe('2026-10-24');
    expect(civilDateOfInstant(winter, 60)).toBe('2026-10-25');
  });
});

describe('horodatages', () => {
  it('fait un aller-retour ISO 8601 avec décalage', () => {
    const at = Date.UTC(2026, 10, 30, 7, 0, 0);
    const iso = formatIsoWithOffset(at, 60);
    expect(iso).toBe('2026-11-30T08:00:00+01:00');
    const parsed = parseIsoTimestamp(iso);
    expect(parsed.at).toBe(at);
    expect(parsed.offsetMinutes).toBe(60);
  });

  it('lit un horodatage UTC', () => {
    const parsed = parseIsoTimestamp('2026-11-30T08:00:00Z');
    expect(parsed.at).toBe(Date.UTC(2026, 10, 30, 8, 0, 0));
    expect(parsed.offsetMinutes).toBe(0);
  });

  it('interprète une date locale sans décalage', () => {
    const instant = new Date('2026-11-30T08:00:00').getTime();
    const parsed = parseIsoTimestamp('2026-11-30T08:00:00');
    expect(parsed.at).toBe(instant);
    expect(parsed.offsetMinutes).toBe(offsetMinutesAt(instant));
  });

  it('reconstruit un instant local depuis un formulaire', () => {
    const parsed = parseLocalDateTime('2026-11-30', '08:00');
    expect(parsed).not.toBeNull();
    expect(civilDateOfInstant(parsed!.at, parsed!.offsetMinutes)).toBe('2026-11-30');
    expect(timeOfInstant(parsed!.at, parsed!.offsetMinutes)).toBe('08:00');
  });

  it('refuse une saisie invalide', () => {
    expect(parseLocalDateTime('2026-13-40', '08:00')).toBeNull();
    expect(parseLocalDateTime('2026-11-30', '25:00')).toBeNull();
    expect(parseLocalDateTime('2026-11-30', '08:75')).toBeNull();
  });
});
