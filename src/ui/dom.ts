export class RawHtml {
  constructor(readonly value: string) {}

  toString(): string {
    return this.value;
  }
}

export function raw(value: string): RawHtml {
  return new RawHtml(value);
}

export function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Balise de template qui échappe par défaut toute interpolation. */
export function html(strings: TemplateStringsArray, ...values: unknown[]): RawHtml {
  let out = '';
  strings.forEach((chunk, index) => {
    out += chunk;
    if (index < values.length) {
      const value = values[index];
      if (value === null || value === undefined || value === false) return;
      if (value instanceof RawHtml) out += value.value;
      else if (Array.isArray(value)) out += value.map((item) => (item instanceof RawHtml ? item.value : escapeHtml(item))).join('');
      else out += escapeHtml(value);
    }
  });
  return new RawHtml(out);
}

export function qs<T extends Element>(root: ParentNode, selector: string): T | null {
  return root.querySelector<T>(selector);
}

export function qsa<T extends Element>(root: ParentNode, selector: string): T[] {
  return [...root.querySelectorAll<T>(selector)];
}

let toastContainer: HTMLElement | null = null;

export function toast(message: string, kind: 'info' | 'error' = 'info'): void {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.className = 'toast-stack';
    document.body.appendChild(toastContainer);
  }
  const node = document.createElement('div');
  node.className = `toast${kind === 'error' ? ' error' : ''}`;
  node.textContent = message;
  toastContainer.appendChild(node);
  setTimeout(() => node.remove(), 3200);
}

/** Convertit une saisie « 7:18 », « 7h18 » ou « 7 » en secondes. */
export function parseHoursMinutesInput(value: string): number | null {
  const cleaned = value.trim().toLowerCase().replace(/\s+/g, '');
  if (cleaned === '') return null;
  if (/^\d+([.,]\d+)?$/.test(cleaned)) {
    const hours = Number(cleaned.replace(',', '.'));
    if (!Number.isFinite(hours) || hours < 0) return null;
    return Math.round(hours * 3600);
  }
  const match = /^(\d{1,3})[h:.](\d{1,2})$/.exec(cleaned);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (minutes > 59) return null;
  return hours * 3600 + minutes * 60;
}

export function secondsToHmValue(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours}:${String(minutes).padStart(2, '0')}`;
}

/** Valeur `HH:MM:SS` pour un `<input type="time" step="1">`. */
export function secondsToTimeValue(secondsSinceMidnight: number): string {
  const total = Math.max(0, Math.round(secondsSinceMidnight));
  const hours = Math.floor(total / 3600) % 24;
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseTimeValue(value: string): { hours: number; minutes: number; seconds: number } | null {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  return {
    hours: Number(match[1]),
    minutes: Number(match[2]),
    seconds: Number(match[3] ?? 0),
  };
}
