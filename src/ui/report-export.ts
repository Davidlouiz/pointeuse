import { escapeHtml } from './dom';
import { buildReportPages } from './report-pages';

const MM_TO_PX = 96 / 25.4;
const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 296.5;
const MIN_SCALE = 0.2;

export interface ReportPreviewOptions {
  /** Feuille A4 complète produite par `renderMonthlyReport`. */
  sheetHtml: string;
  title: string;
  subtitle?: string;
}

let closeActive: (() => void) | null = null;

/**
 * Affiche le rapport en aperçu et propose son impression.
 * Le document imprimé ne contient que la feuille A4 (cf. `monthly.css`).
 */
export function openReportPreview(options: ReportPreviewOptions): void {
  closeActive?.();

  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const previousOverflow = document.body.style.overflow;

  const overlay = document.createElement('div');
  overlay.className = 'report-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Aperçu du rapport mensuel');
  overlay.innerHTML = `<div class="report-toolbar">
      <div class="report-toolbar-title">
        <strong>${escapeHtml(options.title)}</strong>
        <span>${escapeHtml(
          options.subtitle ?? 'Format A4 · une page · choisissez « Enregistrer au format PDF »',
        )}</span>
      </div>
      <div class="report-toolbar-actions">
        <button type="button" class="btn btn-secondary btn-small" data-report-action="close">Fermer</button>
        <button type="button" class="btn btn-primary btn-small" data-report-action="print">Enregistrer en PDF</button>
      </div>
    </div>
    <div class="report-viewport"><div class="report-stage"><div class="report-pages"></div></div></div>`;

  const viewport = overlay.querySelector<HTMLElement>('.report-viewport');
  const stage = overlay.querySelector<HTMLElement>('.report-stage');
  const pagesRoot = overlay.querySelector<HTMLElement>('.report-pages');
  const subtitle = overlay.querySelector<HTMLElement>('.report-toolbar-title span');

  const { pages, pageCount } = buildReportPages(options.sheetHtml);
  pagesRoot?.append(...pages);

  if (subtitle) {
    const label = `${pageCount} page${pageCount > 1 ? 's' : ''} A4`;
    subtitle.textContent = `${label} · choisissez « Enregistrer au format PDF »`;
  }

  const fitScale = (): void => {
    if (!viewport || !stage || !pagesRoot) return;
    const style = window.getComputedStyle(viewport);
    const horizontalPadding =
      Number.parseFloat(style.paddingLeft || '0') + Number.parseFloat(style.paddingRight || '0');
    const verticalPadding =
      Number.parseFloat(style.paddingTop || '0') + Number.parseFloat(style.paddingBottom || '0');
    const availableWidth = Math.max(1, viewport.clientWidth - horizontalPadding);
    const availableHeight = Math.max(1, viewport.clientHeight - verticalPadding);
    const gap = Number.parseFloat(getComputedStyle(pagesRoot).rowGap || '0') || 0;
    const totalHeight =
      pageCount * PAGE_HEIGHT_MM * MM_TO_PX + Math.max(0, pageCount - 1) * gap;
    const widthScale = availableWidth / (PAGE_WIDTH_MM * MM_TO_PX);
    // Sur téléphone, et dès qu'il y a plusieurs pages, l'aperçu est ajusté en
    // largeur et se parcourt verticalement afin de rester lisible.
    const targetScale =
      availableWidth < 560 || pageCount > 1
        ? widthScale
        : Math.min(widthScale, availableHeight / totalHeight);
    const scale = Math.max(MIN_SCALE, Math.min(1, targetScale));
    stage.style.width = `${PAGE_WIDTH_MM * MM_TO_PX * scale}px`;
    stage.style.height = `${totalHeight * scale}px`;
    pagesRoot.style.transform = `scale(${scale})`;
  };

  let resizeObserver: ResizeObserver | null = null;

  const close = (): void => {
    document.removeEventListener('keydown', onKeyDown);
    resizeObserver?.disconnect();
    window.removeEventListener('resize', fitScale);
    overlay.remove();
    document.body.style.overflow = previousOverflow;
    if (closeActive === close) closeActive = null;
    previousFocus?.focus();
  };

  const print = (): void => {
    const previousTitle = document.title;
    document.title = options.title;
    const restoreTitle = (): void => {
      if (document.title === options.title) document.title = previousTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };
    window.addEventListener('afterprint', restoreTitle);
    window.setTimeout(restoreTitle, 60_000);
    window.print();
  };

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }

  overlay.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    const action = target?.closest<HTMLElement>('[data-report-action]')?.dataset.reportAction;
    if (action === 'close') {
      close();
      return;
    }
    if (action === 'print') {
      print();
      return;
    }
    if (event.target === overlay || event.target === viewport) close();
  });

  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';
  document.addEventListener('keydown', onKeyDown);
  closeActive = close;

  fitScale();

  if (typeof ResizeObserver !== 'undefined' && viewport) {
    resizeObserver = new ResizeObserver(() => fitScale());
    resizeObserver.observe(viewport);
  } else {
    window.addEventListener('resize', fitScale);
  }

  overlay.querySelector<HTMLButtonElement>('[data-report-action="print"]')?.focus();
}
