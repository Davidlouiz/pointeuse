import { raw, type RawHtml } from './dom';

const PATHS: Record<string, string> = {
  clock:
    '<circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />',
  absences:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M8 3v4M16 3v4M3.5 10h17" /><path d="M9.5 14.5l5 4M14.5 14.5l-5 4" />',
  counters:
    '<path d="M4 19a9 9 0 1 1 16 0" /><path d="M12 12l4-3" /><circle cx="12" cy="12" r="1.4" />',
  settings:
    '<circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v2.4M12 18.8v2.4M4.6 4.6l1.7 1.7M17.5 17.5l1.9 1.7M2.8 12h2.4M18.8 12h2.4M4.6 19.4l1.7-1.7M17.5 6.5l1.9-1.7" />',
  'chevron-down': '<path d="M6 9l6 6 6-6" />',
  close: '<path d="M6 6l12 12M18 6L6 18" />',
  cloud: '<path d="M7 18h9a4 4 0 0 0 .6-8A5.5 5.5 0 0 0 6.2 11 3.5 3.5 0 0 0 7 18Z" />',
};

export function icon(name: keyof typeof PATHS): RawHtml {
  return raw(
    `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[name] ?? ''}</svg>`,
  );
}
