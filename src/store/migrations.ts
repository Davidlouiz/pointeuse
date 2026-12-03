import type { Category, Entitlement } from '../core/types';
import type { CivilDate } from '../core/time';

type Stored = Record<string, unknown>;

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/**
 * Relit une catégorie enregistrée par une version antérieure, qui distinguait
 * une période de référence et une période de pose. La période de pose est
 * conservée en priorité ; les deux champs `MM-JJ` n'en forment plus qu'un.
 */
export function migrateCategory(raw: Stored): Category {
  const category = raw as unknown as Category;
  return {
    ...category,
    periodStartMd:
      text(raw['periodStartMd']) ?? text(raw['bookingStartMd']) ?? text(raw['referenceStartMd']),
    periodEndMd: text(raw['periodEndMd']) ?? text(raw['bookingEndMd']) ?? text(raw['referenceEndMd']),
    // Catégories créées avant l'ajout du drapeau : « Férié » est reconnu par son nom.
    isHoliday:
      typeof raw['isHoliday'] === 'boolean'
        ? (raw['isHoliday'] as boolean)
        : /f[ée]ri/i.test(category.name),
  };
}

function fallbackYear(raw: Stored): number {
  const createdAt = typeof raw['createdAt'] === 'number' ? new Date(raw['createdAt']) : new Date();
  return createdAt.getFullYear();
}

/** Relit un droit enregistré par une version antérieure (une seule période désormais). */
export function migrateEntitlement(raw: Stored): Entitlement {
  const entitlement = raw as unknown as Entitlement;
  const year = fallbackYear(raw);
  const start =
    text(raw['periodStart']) ?? text(raw['bookingStart']) ?? text(raw['referenceStart']) ?? `${year}-01-01`;
  const end =
    text(raw['periodEnd']) ?? text(raw['bookingEnd']) ?? text(raw['referenceEnd']) ?? `${year}-12-31`;
  return {
    ...entitlement,
    periodStart: (start < end ? start : end) as CivilDate,
    periodEnd: (start < end ? end : start) as CivilDate,
  };
}
