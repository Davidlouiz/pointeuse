/**
 * Découpe le rapport en pages A4 complètes.
 *
 * La mise en page est mesurée dans une page hors écran : chaque page reçoit
 * un nombre entier de journées, l'en-tête de tableau est répété et le total
 * avec les signatures reste sur la dernière page. Aucune ligne n'est coupée.
 */

const MM_TO_PX = 96 / 25.4;
/** Marge de sécurité pour éviter qu'une ligne ne déborde sur la page suivante. */
const SAFETY_PX = 1.5 * MM_TO_PX;
const DENSE_CLASS = 'rp-sheet--tight';

export interface ReportPagesResult {
  pages: HTMLElement[];
  /** Nombre de pages produites (≥ 1). */
  pageCount: number;
}

function fitsInPage(sheet: HTMLElement): boolean {
  return sheet.scrollHeight <= sheet.clientHeight + 1;
}

function pageElement(): HTMLElement {
  const page = document.createElement('div');
  page.className = 'rp-page';
  return page;
}

function heightOf(element: Element): number {
  return Math.ceil(element.getBoundingClientRect().height);
}

function continuationElement(monthTitle: string): HTMLElement {
  const header = document.createElement('div');
  header.className = 'rp-continuation';
  header.innerHTML = `<span class="rp-continuation-title">Relevé mensuel d’heures</span>
    <span class="rp-continuation-month"></span>
    <span class="rp-continuation-suite">Suite</span>`;
  const month = header.querySelector<HTMLElement>('.rp-continuation-month');
  if (month) month.textContent = monthTitle;
  return header;
}

/**
 * Construit une ou plusieurs pages A4. Le rapport tient sur une page dès que
 * possible ; au-delà, les journées sont réparties sans jamais être tronquées.
 */
export function buildReportPages(sheetHtml: string): ReportPagesResult {
  const measure = pageElement();
  measure.style.position = 'fixed';
  measure.style.top = '0';
  measure.style.left = '-10000px';
  measure.style.visibility = 'hidden';
  measure.style.pointerEvents = 'none';
  measure.innerHTML = sheetHtml;
  document.body.appendChild(measure);

  const sheet = measure.querySelector<HTMLElement>('.rp-sheet');
  const table = measure.querySelector<HTMLTableElement>('.rp-table');
  const header = measure.querySelector<HTMLElement>('.rp-header');
  const kpis = measure.querySelector<HTMLElement>('.rp-kpis');
  const footer = measure.querySelector<HTMLElement>('.rp-footer');

  if (!sheet || !table || !header || !kpis || !footer) {
    const page = pageElement();
    if (sheet) page.appendChild(sheet);
    else page.innerHTML = sheetHtml;
    measure.remove();
    return { pages: [page], pageCount: 1 };
  }

  sheet.style.position = 'relative';

  // Une page suffit avec la typographie normale, sinon une seule variante
  // compacte est essayée : au-delà, mieux vaut deux pages lisibles qu'une
  // page écrasée.
  if (!fitsInPage(sheet)) {
    sheet.classList.add(DENSE_CLASS);
    if (!fitsInPage(sheet)) sheet.classList.remove(DENSE_CLASS);
  }

  if (fitsInPage(sheet)) {
    const page = pageElement();
    page.appendChild(sheet);
    measure.remove();
    return { pages: [page], pageCount: 1 };
  }

  const thead = table.tHead;
  const tfoot = table.tFoot;
  const rows = table.tBodies[0] ? [...table.tBodies[0].rows] : [];
  const sheetHeight = sheet.clientHeight;
  const tableTop = table.offsetTop;
  const theadHeight = thead ? heightOf(thead) : 0;
  const tfootHeight = tfoot ? heightOf(tfoot) : 0;
  const footerHeight = heightOf(footer);
  const firstCapacity = sheetHeight - tableTop - theadHeight - SAFETY_PX;

  const monthTitle = measure.querySelector<HTMLElement>('.rp-title')?.textContent?.trim() ?? '';
  const continuation = continuationElement(monthTitle);
  sheet.insertBefore(continuation, table);
  const continuationHeight =
    heightOf(continuation) + Number.parseFloat(getComputedStyle(continuation).marginBottom || '0');
  sheet.removeChild(continuation);
  const nextCapacity = sheetHeight - continuationHeight - theadHeight - SAFETY_PX;

  const lastPageReserve = tfootHeight + footerHeight + SAFETY_PX;
  const plans: HTMLTableRowElement[][] = [];
  let index = 0;
  let firstPage = true;

  while (index < rows.length) {
    const capacity = firstPage ? firstCapacity : nextCapacity;
    const rowsForPage: HTMLTableRowElement[] = [];
    let used = 0;
    while (index < rows.length) {
      const row = rows[index]!;
      const rowHeight = heightOf(row);
      const isLastRow = index === rows.length - 1;
      const limit = isLastRow ? capacity - lastPageReserve : capacity;
      if (rowsForPage.length > 0 && used + rowHeight > limit) break;
      rowsForPage.push(row);
      used += rowHeight;
      index += 1;
    }
    plans.push(rowsForPage);
    firstPage = false;
  }

  if (plans.length === 0) plans.push([]);
  const lastRows = plans[plans.length - 1]!;
  const lastCapacity = plans.length === 1 ? firstCapacity : nextCapacity;
  const lastUsed = lastRows.reduce((sum, row) => sum + heightOf(row), 0);
  if (lastUsed + lastPageReserve > lastCapacity) plans.push([]);

  const pages = plans.map((pageRows, pageIndex) => {
    const isFirst = pageIndex === 0;
    const isLast = pageIndex === plans.length - 1;
    const article = document.createElement('article');
    article.className = 'rp-sheet';
    article.setAttribute('aria-label', 'Relevé mensuel d’heures');
    if (isFirst) {
      article.append(header.cloneNode(true), kpis.cloneNode(true));
    } else {
      article.appendChild(continuationElement(monthTitle));
    }

    const pageTable = document.createElement('table');
    pageTable.className = table.className;
    if (thead) pageTable.appendChild(thead.cloneNode(true));
    const tbody = document.createElement('tbody');
    pageRows.forEach((row) => tbody.appendChild(row.cloneNode(true)));
    pageTable.appendChild(tbody);
    if (isLast && tfoot) pageTable.appendChild(tfoot.cloneNode(true));
    article.appendChild(pageTable);
    if (isLast) article.appendChild(footer.cloneNode(true));

    const page = pageElement();
    page.appendChild(article);
    return page;
  });

  measure.remove();
  return { pages, pageCount: pages.length };
}
