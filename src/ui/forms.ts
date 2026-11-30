import type { CategoryDraft } from '../core/categories';
import { parseHoursMinutesInput } from './dom';

function parseMonthDay(value: string, label: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = /^(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (!match) throw new Error(`${label} : format attendu MM-JJ`);
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) throw new Error(`${label} : date invalide`);
  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function createCategoryDraftFromForm(data: FormData): CategoryDraft {
  const name = String(data.get('name') ?? '').trim();
  if (!name) throw new Error('Le nom de la catégorie est obligatoire');

  const fullDay = parseHoursMinutesInput(String(data.get('fullDay') ?? ''));
  const halfDay = parseHoursMinutesInput(String(data.get('halfDay') ?? ''));
  if (fullDay === null || halfDay === null) throw new Error('Valeurs horaires invalides (format H:MM)');
  if (fullDay <= 0) throw new Error('La journée complète doit être supérieure à zéro');
  if (halfDay > fullDay) throw new Error('La demi-journée ne peut pas dépasser la journée complète');

  const allowsFullDay = data.get('allowsFullDay') === 'on';
  const allowsHalfDay = data.get('allowsHalfDay') === 'on';
  if (!allowsFullDay && !allowsHalfDay) throw new Error('Au moins une fraction doit être autorisée');

  const hasCounter = data.get('hasCounter') === 'on';
  const quantityValue = String(data.get('quantity') ?? '0').replace(',', '.');
  const quantity = Number(quantityValue);
  if (hasCounter && (!Number.isFinite(quantity) || quantity < 0)) throw new Error('Quantité invalide');

  return {
    name,
    color: String(data.get('color') ?? '#6366f1'),
    hasCounter,
    reducesWeeklyTarget: data.get('reducesWeeklyTarget') === 'on',
    fullDaySeconds: fullDay,
    halfDaySeconds: halfDay,
    allowsFullDay,
    allowsHalfDay,
    defaultQuantityDays: hasCounter && Number.isFinite(quantity) ? quantity : null,
    referenceStartMd: parseMonthDay(String(data.get('referenceStartMd') ?? ''), 'Référence — début'),
    referenceEndMd: parseMonthDay(String(data.get('referenceEndMd') ?? ''), 'Référence — fin'),
    bookingStartMd: parseMonthDay(String(data.get('bookingStartMd') ?? ''), 'Pose — début'),
    bookingEndMd: parseMonthDay(String(data.get('bookingEndMd') ?? ''), 'Pose — fin'),
  };
}
