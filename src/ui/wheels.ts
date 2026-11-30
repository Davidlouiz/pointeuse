import { daysInMonth, pad2, type CivilDate } from '../core/time';
import { html, parseTimeValue, qs, qsa, type RawHtml } from './dom';

const VISIBLE_ITEMS = 5;
const FALLBACK_ITEM_HEIGHT = 34;
const SETTLE_DELAY_MS = 90;

export const MONTH_NAMES_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;

export type WheelValues = Record<string, number>;

export interface WheelOption {
  value: number;
  label: string;
}

export interface WheelColumn {
  id: string;
  caption: string;
  options: readonly WheelOption[];
  /** Largeur relative de la colonne (1 par défaut). */
  weight?: number;
}

export interface WheelPickerConfig {
  /** Type de roulette : détermine la mise en forme de la valeur (voir `defineWheelKind`). */
  kind: string;
  /** Nom du champ caché contenant la valeur sérialisée. */
  name: string;
  columns: readonly WheelColumn[];
  /** Valeurs initiales par colonne. */
  initial: WheelValues;
  idPrefix?: string | undefined;
}

export interface WheelKindSpec {
  /** Ajuste les valeurs après un changement (ex. jour ramené à la fin du mois). */
  normalize?(values: WheelValues): WheelValues;
  /** Valeur écrite dans le champ caché. */
  serialize(values: WheelValues): string;
  /** Marque une option comme non pertinente pour les valeurs courantes. */
  isUnavailable?(values: WheelValues, columnId: string, value: number): boolean;
}

const KINDS = new Map<string, WheelKindSpec>();

/** Enregistre un type de roulette (sérialisation, normalisation, options grisées). */
export function defineWheelKind(kind: string, spec: WheelKindSpec): void {
  KINDS.set(kind, spec);
}

/** Ramène une date au dernier jour valide du mois (ex. 31 février → 28/29 février). */
export function clampCivilDate(year: number, month: number, day: number): CivilDate {
  const lastDay = daysInMonth(`${year}-${pad2(month)}`);
  return `${year}-${pad2(month)}-${pad2(Math.min(Math.max(day, 1), lastDay))}`;
}

function rangeOptions(from: number, to: number, format: (value: number) => string = String): WheelOption[] {
  const options: WheelOption[] = [];
  for (let value = from; value <= to; value += 1) options.push({ value, label: format(value) });
  return options;
}

function selectedIndex(column: WheelColumn, initial: WheelValues): number {
  const index = column.options.findIndex((option) => option.value === initial[column.id]);
  return index >= 0 ? index : 0;
}

/**
 * Roulettes génériques : une colonne défilante par champ, une valeur sérialisée
 * dans un champ caché pour rester compatible avec `FormData`.
 */
export function wheelPicker(config: WheelPickerConfig): RawHtml {
  const idPrefix = config.idPrefix ?? `wheel-${config.name}`;
  const spec = KINDS.get(config.kind);
  const initial = spec?.normalize ? spec.normalize({ ...config.initial }) : config.initial;
  const value = spec ? spec.serialize(initial) : '';
  return html`<div class="wheel-group" data-wheel-group data-wheel-kind="${config.kind}">
    ${config.columns.map((column) => {
      const selected = selectedIndex(column, initial);
      return html`<div class="wheel" data-wheel="${column.id}" style="--wheel-weight: ${column.weight ?? 1}">
        <span class="wheel-caption" id="${idPrefix}-${column.id}-caption">${column.caption}</span>
        <div class="wheel-window">
          <div
            class="wheel-view"
            role="listbox"
            aria-labelledby="${idPrefix}-${column.id}-caption"
            tabindex="0"
            data-wheel-view
          >
            <div class="wheel-track">
              ${column.options.map(
                (option, index) => html`<button
                  type="button"
                  class="wheel-item"
                  role="option"
                  data-value="${option.value}"
                  aria-selected="${index === selected ? 'true' : 'false'}"
                  tabindex="-1"
                >${option.label}</button>`,
              )}
            </div>
          </div>
          <span class="wheel-band" aria-hidden="true"></span>
        </div>
      </div>`;
    })}
    <input type="hidden" name="${config.name}" value="${value}" />
  </div>`;
}

/** Roulettes jour / mois / année, dans l'ordre français. */
export function dateWheels(value: CivilDate, options: { name?: string; idPrefix?: string } = {}): RawHtml {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const currentYear = new Date().getFullYear();
  const minYear = Math.min(currentYear - 10, year);
  const maxYear = Math.max(currentYear + 1, year);

  return wheelPicker({
    kind: 'date',
    name: options.name ?? 'date',
    idPrefix: options.idPrefix,
    initial: { day, month, year },
    columns: [
      { id: 'day', caption: 'Jour', options: rangeOptions(1, 31), weight: 0.85 },
      {
        id: 'month',
        caption: 'Mois',
        options: MONTH_NAMES_FR.map((name, index) => ({ value: index + 1, label: name })),
        weight: 1.4,
      },
      { id: 'year', caption: 'Année', options: rangeOptions(minYear, maxYear) },
    ],
  });
}

/** Roulettes heures / minutes / secondes. */
export function timeWheels(value: string, options: { name?: string; idPrefix?: string } = {}): RawHtml {
  const parsed = parseTimeValue(value);
  const clamp = (part: number | undefined, max: number): number => Math.min(Math.max(part ?? 0, 0), max);
  return wheelPicker({
    kind: 'time',
    name: options.name ?? 'time',
    idPrefix: options.idPrefix,
    initial: {
      hours: clamp(parsed?.hours, 23),
      minutes: clamp(parsed?.minutes, 59),
      seconds: clamp(parsed?.seconds, 59),
    },
    columns: [
      { id: 'hours', caption: 'Heures', options: rangeOptions(0, 23, pad2) },
      { id: 'minutes', caption: 'Minutes', options: rangeOptions(0, 59, pad2) },
      { id: 'seconds', caption: 'Secondes', options: rangeOptions(0, 59, pad2) },
    ],
  });
}

defineWheelKind('date', {
  normalize(values) {
    const clamped = clampCivilDate(values.year, values.month, values.day);
    return { ...values, day: Number(clamped.slice(8, 10)) };
  },
  isUnavailable(values, columnId, value) {
    return columnId === 'day' && value > daysInMonth(`${values.year}-${pad2(values.month)}`);
  },
  serialize(values) {
    return `${values.year}-${pad2(values.month)}-${pad2(values.day)}`;
  },
});

defineWheelKind('time', {
  serialize(values) {
    return `${pad2(values.hours)}:${pad2(values.minutes)}:${pad2(values.seconds)}`;
  },
});

interface WheelState {
  id: string;
  scroller: HTMLElement;
  items: HTMLButtonElement[];
  index: number;
  itemHeight: number;
  settleTimer: number | undefined;
}

function itemHeightOf(items: HTMLButtonElement[]): number {
  const measured = items[0]?.getBoundingClientRect().height ?? 0;
  return measured > 1 ? measured : FALLBACK_ITEM_HEIGHT;
}

function paint(state: WheelState): void {
  state.items.forEach((item, index) => {
    item.setAttribute('aria-selected', index === state.index ? 'true' : 'false');
  });
}

function scrollWheelTo(state: WheelState, index: number, behavior: ScrollBehavior): void {
  const top = index * state.itemHeight;
  if (typeof state.scroller.scrollTo === 'function') {
    state.scroller.scrollTo({ top, behavior });
  } else {
    state.scroller.scrollTop = top;
  }
}

function selectWheel(state: WheelState, index: number, behavior: ScrollBehavior): void {
  const clamped = Math.min(Math.max(index, 0), state.items.length - 1);
  state.index = clamped;
  scrollWheelTo(state, clamped, behavior);
  paint(state);
}

function setupGroup(group: HTMLElement): void {
  const spec = KINDS.get(group.dataset.wheelKind ?? '');
  if (!spec) return;
  const hidden = qs<HTMLInputElement>(group, 'input[type="hidden"]');
  const states = qsa<HTMLElement>(group, '[data-wheel]')
    .map((element): WheelState | null => {
      const scroller = qs<HTMLElement>(element, '[data-wheel-view]');
      const items = qsa<HTMLButtonElement>(element, '.wheel-item');
      if (!scroller || items.length === 0) return null;
      const selected = items.findIndex((item) => item.getAttribute('aria-selected') === 'true');
      return {
        id: element.dataset.wheel ?? '',
        scroller,
        items,
        index: selected >= 0 ? selected : 0,
        itemHeight: itemHeightOf(items),
        settleTimer: undefined,
      };
    })
    .filter((state): state is WheelState => state !== null);
  if (states.length === 0) return;

  const readValues = (): WheelValues => {
    const values: WheelValues = {};
    for (const state of states) values[state.id] = Number(state.items[state.index]?.dataset.value ?? 0);
    return values;
  };

  const paintAvailability = (values: WheelValues): void => {
    if (!spec.isUnavailable) return;
    for (const state of states) {
      for (const item of state.items) {
        if (spec.isUnavailable(values, state.id, Number(item.dataset.value))) item.dataset.unavailable = 'true';
        else delete item.dataset.unavailable;
      }
    }
  };

  const sync = (): void => {
    const current = readValues();
    const values = spec.normalize ? spec.normalize(current) : current;
    for (const state of states) {
      const target = values[state.id];
      if (target === undefined || current[state.id] === target) continue;
      const index = state.items.findIndex((item) => Number(item.dataset.value) === target);
      if (index >= 0) selectWheel(state, index, 'smooth');
    }
    paintAvailability(values);
    if (hidden) hidden.value = spec.serialize(values);
  };

  for (const state of states) {
    state.scroller.scrollTop = state.index * state.itemHeight;
    paint(state);

    const commit = (): void => {
      const rawIndex = Math.round(state.scroller.scrollTop / state.itemHeight);
      const index = Math.min(Math.max(rawIndex, 0), state.items.length - 1);
      if (index === state.index) return;
      state.index = index;
      paint(state);
      sync();
    };

    const onScroll = (): void => {
      if (state.settleTimer !== undefined) window.clearTimeout(state.settleTimer);
      state.settleTimer = window.setTimeout(() => {
        state.settleTimer = undefined;
        commit();
      }, SETTLE_DELAY_MS);
    };

    state.scroller.addEventListener('scroll', onScroll, { passive: true });
    state.scroller.addEventListener('scrollend', () => {
      if (state.settleTimer !== undefined) window.clearTimeout(state.settleTimer);
      state.settleTimer = undefined;
      commit();
    });

    state.scroller.addEventListener('keydown', (event) => {
      let next: number | null = null;
      switch (event.key) {
        case 'ArrowUp':
          next = state.index - 1;
          break;
        case 'ArrowDown':
          next = state.index + 1;
          break;
        case 'PageUp':
          next = state.index - VISIBLE_ITEMS;
          break;
        case 'PageDown':
          next = state.index + VISIBLE_ITEMS;
          break;
        case 'Home':
          next = 0;
          break;
        case 'End':
          next = state.items.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      selectWheel(state, next, 'auto');
      sync();
    });
  }

  group.addEventListener('click', (event) => {
    const item = (event.target as HTMLElement).closest<HTMLButtonElement>('.wheel-item');
    if (!item || !group.contains(item)) return;
    event.preventDefault();
    const state = states.find((candidate) => candidate.items.includes(item));
    if (!state) return;
    selectWheel(state, state.items.indexOf(item), 'smooth');
    sync();
    state.scroller.focus({ preventScroll: true });
  });

  sync();
}

/** Active les roulettes d'un dialogue déjà inséré dans le DOM. */
export function attachWheels(root: ParentNode): void {
  qsa<HTMLElement>(root, '[data-wheel-group]').forEach(setupGroup);
}
