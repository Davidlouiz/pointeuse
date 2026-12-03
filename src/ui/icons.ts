import { raw, type RawHtml } from './dom';

const PATHS: Record<string, string> = {
  clock:
    '<circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />',
  absences:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M8 3v4M16 3v4M3.5 10h17" /><path d="M9.5 14.5l5 4M14.5 14.5l-5 4" />',
  counters:
    '<path d="M4 19a9 9 0 1 1 16 0" /><path d="M12 12l4-3" /><circle cx="12" cy="12" r="1.4" />',
  settings:
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" />',
  'chevron-down': '<path d="M6 9l6 6 6-6" />',
  close: '<path d="M6 6l12 12M18 6L6 18" />',
  cloud: '<path d="M7 18h9a4 4 0 0 0 .6-8A5.5 5.5 0 0 0 6.2 11 3.5 3.5 0 0 0 7 18Z" />',
  download: '<path d="M12 4v10" /><path d="M8 10l4 4 4-4" /><path d="M5 19h14" />',
};

export function icon(name: keyof typeof PATHS): RawHtml {
  return raw(
    `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[name] ?? ''}</svg>`,
  );
}
