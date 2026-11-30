import { describe, expect, it } from 'vitest';
import { clampCivilDate, dateWheels, timeWheels } from '../src/ui/wheels';

describe('roulettes de date', () => {
  it('ramène le jour à la fin du mois', () => {
    expect(clampCivilDate(2026, 2, 31)).toBe('2026-02-28');
    expect(clampCivilDate(2024, 2, 31)).toBe('2024-02-29');
    expect(clampCivilDate(2026, 4, 31)).toBe('2026-04-30');
    expect(clampCivilDate(2026, 11, 30)).toBe('2026-11-30');
  });

  it('affiche jour, mois puis année avec les mois en français', () => {
    const markup = dateWheels('2026-11-30').value;
    expect(markup.indexOf('>Jour<')).toBeLessThan(markup.indexOf('>Mois<'));
    expect(markup.indexOf('>Mois<')).toBeLessThan(markup.indexOf('>Année<'));
    expect(markup).toContain('>janvier<');
    expect(markup).toContain('>novembre<');
    expect(markup).toContain('name="date" value="2026-11-30"');
    expect(markup.match(/aria-selected="true"/g)).toHaveLength(3);
  });

  it('garde une année hors de la plage courante', () => {
    const markup = dateWheels('1999-01-02').value;
    expect(markup).toContain('value="1999-01-02"');
    expect(markup).toContain('>1999<');
  });
});

describe('roulettes d’heure', () => {
  it('expose heures, minutes et secondes', () => {
    const markup = timeWheels('07:18:05').value;
    expect(markup.indexOf('>Heures<')).toBeLessThan(markup.indexOf('>Minutes<'));
    expect(markup.indexOf('>Minutes<')).toBeLessThan(markup.indexOf('>Secondes<'));
    expect(markup).toContain('name="time" value="07:18:05"');
    expect(markup).toContain('>23<');
    expect(markup).toContain('>59<');
  });

  it('borne les valeurs hors plage', () => {
    expect(timeWheels('25:61:61').value).toContain('name="time" value="23:59:59"');
  });
});
