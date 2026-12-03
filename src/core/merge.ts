import type { Instant } from './time';

export interface Mergeable {
  id: string;
  updatedAt: Instant;
  deletedAt: Instant | null;
}

export interface MergeResult<T> {
  merged: T[];
  changed: boolean;
}

/**
 * Fusion par identifiant : la version la plus récemment modifiée gagne.
 * En cas d'égalité, la version locale est conservée (les opérations locales
 * en attente ne sont jamais écrasées par une lecture distante).
 */
export function mergeEntities<T extends Mergeable>(local: readonly T[], remote: readonly T[]): MergeResult<T> {
  const merged = new Map<string, T>();
  local.forEach((item) => merged.set(item.id, item));
  let changed = false;
  for (const item of remote) {
    const current = merged.get(item.id);
    if (!current) {
      merged.set(item.id, item);
      changed = true;
      continue;
    }
    if (item.updatedAt > current.updatedAt) {
      merged.set(item.id, item);
      changed = true;
    }
  }
  return { merged: [...merged.values()], changed };
}
