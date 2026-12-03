import type { GoogleAuth, GoogleProfile } from '../auth/google';
import type { AppConfig } from '../config';
import { createCategoryDraftFromForm, parseQuantityDays } from './forms';
import { buildPeriods, computeCounters, computeMonthView, computeWeekSummary } from '../core/engine';
import {
  addMonths,
  civilDateOfInstant,
  formatDuration,
  formatHoursMinutes,
  halvesFromDays,
  monthLabel,
  monthOf,
  offsetMinutesAt,
  parseLocalDateTime,
  type CivilDate,
} from '../core/time';
import type { Fraction } from '../core/types';
import type { Repository } from '../store/repository';
import type { SyncEngine } from '../sync/sync';
import { buildMonthlyReport, renderMonthlyReport } from '../report/monthly';
import { html, parseHoursMinutesInput, qs, raw, toast, type RawHtml } from './dom';
import { icon } from './icons';
import { openReportPreview } from './report-export';
import { absenceDaysLabel, renderPointeuse, statusPill, weekNoteView } from './screens/pointeuse';
import { renderAbsences } from './screens/absences';
import { renderCounters } from './screens/counters';
import { renderSettings } from './screens/settings';
import { renderDialog, type DialogState } from './dialogs';
import { attachWheels } from './wheels';
import type { Tab, UiContext } from './context';

const TABS: Array<{ id: Tab; label: string; icon: 'clock' | 'absences' | 'counters' | 'settings' }> = [
  { id: 'pointeuse', label: 'Pointeuse', icon: 'clock' },
  { id: 'absences', label: 'Absences', icon: 'absences' },
  { id: 'compteurs', label: 'Compteurs', icon: 'counters' },
  { id: 'reglages', label: 'Réglages', icon: 'settings' },
];

const SYNC_DEBOUNCE_MS = 1200;
/** Intervalles de tentative de reconnexion silencieuse (puis une tentative toutes les 15 min). */
const AUTH_RETRY_DELAYS_MS = [5_000, 15_000, 60_000, 5 * 60_000, 15 * 60_000];

export type UpdateCheckResult = 'available' | 'up-to-date';

export class App {
  private state = {
    tab: 'pointeuse' as Tab,
    month: monthOf(civilDateOfInstant(Date.now(), offsetMinutesAt(Date.now()))),
    dialog: null as DialogState | null,
    now: Date.now(),
  };
  private tickTimer: number | null = null;
  private renderedToday: string | null = null;
  private syncTimer: number | null = null;
  private syncFollowUps = 0;
  private authRetryTimer: number | null = null;
  private authRetryAttempt = 0;
  private authRetrying = false;
  private authBlocked = false;
  private dialogKey = '';
  private unsubscribe: Array<() => void> = [];

  constructor(
    private readonly root: HTMLElement,
    private readonly repo: Repository,
    private readonly config: AppConfig,
    private readonly auth: GoogleAuth | null,
    private readonly syncEngine: SyncEngine | null,
    private storedProfile: GoogleProfile | null,
    private readonly checkUpdates?: () => Promise<UpdateCheckResult>,
  ) {}

  /* ----------------------------- Cycle de vie ---------------------------- */

  start(): void {
    this.mount();
    this.unsubscribe.push(
      this.repo.onData(() => this.renderAll()),
      this.repo.onSync(() => {
        this.renderHeader();
        if (this.repo.sync().status === 'auth-required') this.scheduleAuthRetry();
      }),
    );
    this.scheduleTick();
    window.addEventListener('online', () => {
      this.authRetryAttempt = 0;
      this.clearAuthRetry();
      this.scheduleAuthRetry();
      this.scheduleSync(0);
    });
    window.addEventListener('offline', () => {
      this.clearAuthRetry();
      this.repo.setSyncInfo({ status: 'offline', message: 'Hors connexion : les données restent locales.' });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (this.state.tab === 'pointeuse') this.tick();
        this.scheduleTick();
        this.clearAuthRetry();
        this.scheduleAuthRetry();
        this.scheduleSync(0);
      } else {
        this.clearAuthRetry();
      }
    });
    void this.restoreSession();
  }

  stop(): void {
    if (this.tickTimer !== null) window.clearTimeout(this.tickTimer);
    this.clearAuthRetry();
    this.unsubscribe.forEach((fn) => fn());
  }

  /** Programme la prochaine actualisation au début de la minute suivante. */
  private scheduleTick(): void {
    if (this.tickTimer !== null) window.clearTimeout(this.tickTimer);
    const delay = 60_000 - (Date.now() % 60_000) + 100;
    this.tickTimer = window.setTimeout(() => {
      this.tick();
      this.scheduleTick();
    }, delay);
  }

  private async restoreSession(): Promise<void> {
    if (!this.auth || !this.storedProfile) {
      this.repo.setSyncInfo({ status: 'local', message: null });
      return;
    }
    // Jeton encore valable pour cet onglet : inutile de solliciter Google.
    if (this.auth.restore(this.storedProfile)) {
      this.repo.setSyncInfo({ status: 'synced', message: 'Connexion Google restaurée.' });
      this.renderHeader();
      await this.syncEngine?.sync();
      return;
    }
    try {
      await this.auth.refreshSilently();
      this.repo.setSyncInfo({ status: 'synced', message: 'Connexion Google restaurée.' });
      this.renderHeader();
      await this.syncEngine?.sync();
    } catch {
      this.repo.setSyncInfo({
        status: 'auth-required',
        message: 'Session Google expirée : reconnectez-vous pour synchroniser.',
      });
    }
  }

  /* ------------------------------- Rendu -------------------------------- */

  private mount(): void {
    this.root.innerHTML = html`<header class="appbar" id="appbar"></header>
      <main class="main" id="main"></main>
      <nav class="tabbar" id="tabbar" aria-label="Navigation principale"></nav>
      <div id="dialog-root"></div>`.value;

    this.root.addEventListener('click', (event) => void this.onClick(event));
    this.root.addEventListener('submit', (event) => void this.onSubmit(event));
    this.root.addEventListener('change', (event) => this.onChange(event));
    this.root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.closeSplitMenus();
    });

    this.renderAll();
  }

  private buildContext(): UiContext {
    const data = this.repo.snapshot();
    const now = this.state.now;
    const today = civilDateOfInstant(now, offsetMinutesAt(now));
    const currentMonth = monthOf(today);
    const monthView = computeMonthView({
      month: this.state.month,
      pointages: data.pointages,
      absences: data.absences,
      categories: data.categories,
      weeklyTargetSeconds: data.settings.weeklyTargetSeconds,
      now,
    });
    const referenceDate = this.state.month === currentMonth ? today : monthView.first;
    const week = computeWeekSummary({
      date: referenceDate,
      periods: buildPeriods(data.pointages, now),
      absences: data.absences,
      categories: data.categories,
      weeklyTargetSeconds: data.settings.weeklyTargetSeconds,
    });
    const counters = computeCounters({
      categories: data.categories,
      entitlements: data.entitlements,
      absences: data.absences,
      asOf: today,
    });
    return {
      repo: this.repo,
      data,
      sync: this.repo.sync(),
      auth: this.auth,
      config: this.config,
      tab: this.state.tab,
      month: this.state.month,
      monthView,
      week,
      counters,
      now,
      today,
      connected: Boolean(this.auth?.profile),
    };
  }

  private renderAll(): void {
    this.renderHeader();
    this.renderMain();
    this.renderTabs();
    this.renderDialog();
  }

  private renderHeader(): void {
    const bar = qs<HTMLElement>(this.root, '#appbar');
    if (!bar) return;
    const sync = this.repo.sync();
    const profile = this.auth?.profile ?? null;
    bar.innerHTML = html`<h1>${this.config.appName}</h1>
      <button
        class="sync-pill-button"
        data-action="go-settings"
        style="appearance: none; border: none; background: none; padding: 0; cursor: pointer"
        aria-label="Voir l’état de synchronisation"
      >
        ${statusPill(sync)}
      </button>
      ${profile
        ? html`<span class="avatar" style="width: 32px; height: 32px; font-size: 0.8rem"
            >${profile.picture
              ? raw(`<img src="${profile.picture}" alt="" referrerpolicy="no-referrer" />`)
              : profile.email.slice(0, 1).toUpperCase()}</span
          >`
        : ''}`.value;
  }

  private renderMain(): void {
    const main = qs<HTMLElement>(this.root, '#main');
    if (!main) return;
    const ctx = this.buildContext();
    const screen: Record<Tab, () => RawHtml> = {
      pointeuse: () => renderPointeuse(ctx),
      absences: () => renderAbsences(ctx),
      compteurs: () => renderCounters(ctx),
      reglages: () => renderSettings(ctx),
    };
    main.innerHTML = screen[this.state.tab]().value;
    this.renderedToday = ctx.today;
  }

  /** Bascule sur le mois d'une date saisie pour que l'entrée ajoutée soit visible. */
  private showMonthOf(date: CivilDate): void {
    const month = monthOf(date);
    if (month === this.state.month) return;
    this.state.month = month;
    this.renderMain();
  }

  private renderTabs(): void {
    const nav = qs<HTMLElement>(this.root, '#tabbar');
    if (!nav) return;
    nav.innerHTML = TABS.map(
      (tab) => html`<button
        data-action="tab"
        data-tab="${tab.id}"
        ${this.state.tab === tab.id ? raw('aria-current="page"') : raw('')}
      >
        ${icon(tab.icon)}
        <span>${tab.label}</span>
      </button>`,
    ).join('');
  }

  private renderDialog(): void {
    const container = qs<HTMLElement>(this.root, '#dialog-root');
    if (!container) return;
    const key = JSON.stringify(this.state.dialog);
    if (key === this.dialogKey) return;
    this.dialogKey = key;
    const ctx = this.buildContext();
    container.innerHTML = renderDialog(this.state.dialog, ctx).value;
    const dialog = qs<HTMLDialogElement>(container, 'dialog');
    if (dialog && !dialog.open) {
      dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        this.closeDialog();
      });
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) this.closeDialog();
      });
      dialog.showModal();
      attachWheels(dialog);
      const categorySelect = qs<HTMLSelectElement>(dialog, 'select[name="categoryId"]');
      if (categorySelect) this.applyFractionAvailability(categorySelect);
      const firstInput = qs<HTMLInputElement>(dialog, 'input, select');
      firstInput?.focus();
    }
  }

  private closeDialog(): void {
    this.state.dialog = null;
    this.renderDialog();
  }

  /* ------------------------------- Tick --------------------------------- */

  private tick(): void {
    this.state.now = Date.now();
    const ctx = this.buildContext();
    if (ctx.today !== this.renderedToday) {
      this.renderMain();
      return;
    }
    const setText = (selector: string, value: string): void => {
      this.root.querySelectorAll<HTMLElement>(selector).forEach((element) => {
        if (element.textContent !== value) element.textContent = value;
      });
    };
    const view = ctx.monthView;
    setText('[data-live="month-total"]', formatHoursMinutes(view.workedSeconds));
    setText('[data-live="month-absence"]', absenceDaysLabel(view.absenceHalves));
    setText('[data-live="month-holiday"]', absenceDaysLabel(view.holidayHalves));
    setText('[data-live="month-counted"]', formatHoursMinutes(view.workedSeconds + view.absenceSeconds));
    view.weeks.forEach((week) => {
      const note = weekNoteView(week, ctx.today, ctx.data.categories);
      setText(`[data-live-week-note="${week.start}"]`, note.label);
      this.root
        .querySelectorAll<HTMLElement>(`[data-live-week-note-block="${week.start}"]`)
        .forEach((element) => {
          const className = `week-note ${note.tone}`;
          if (element.className !== className) element.className = className;
        });
    });
    this.root.querySelectorAll<HTMLElement>('[data-live-day]').forEach((element) => {
      const date = element.dataset.liveDay;
      const day = view.days.find((item) => item.date === date);
      if (day) {
        const text = formatDuration(day.workedSeconds);
        if (element.textContent !== text) element.textContent = text;
      }
    });
    // Les durées des périodes en cours évoluent chaque minute.
    this.root.querySelectorAll<HTMLElement>('[data-live-period]').forEach((element) => {
      const key = element.dataset.livePeriod;
      const period = buildPeriods(ctx.data.pointages, ctx.now).find((item) => item.key === key);
      if (period) {
        const text = formatDuration(period.seconds);
        if (element.textContent !== text) element.textContent = text;
      }
    });
  }

  /* ------------------------------ Actions -------------------------------- */

  /** Referme les menus déroulants attachés à un bouton (menu scindé). */
  private closeSplitMenus(): void {
    this.root.querySelectorAll<HTMLElement>('[data-split-menu]').forEach((menu) => {
      if (menu.hidden) return;
      menu.hidden = true;
      menu.parentElement
        ?.querySelector<HTMLElement>('[data-split-menu-toggle]')
        ?.setAttribute('aria-expanded', 'false');
    });
  }

  private async onClick(event: Event): Promise<void> {
    const element = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
    const action = element?.dataset.action ?? '';
    if (action !== 'toggle-punch-menu') this.closeSplitMenus();
    if (!element) return;
    const id = element.dataset.id ?? '';

    switch (action) {
      case 'tab':
        this.state.tab = (element.dataset.tab as Tab) ?? 'pointeuse';
        this.renderAll();
        return;
      case 'go-settings':
        this.state.tab = 'reglages';
        this.renderAll();
        return;
      case 'month-prev':
        this.state.month = addMonths(this.state.month, -1);
        this.renderMain();
        return;
      case 'month-next':
        this.state.month = addMonths(this.state.month, 1);
        this.renderMain();
        return;
      case 'month-today':
        this.state.month = monthOf(civilDateOfInstant(Date.now(), offsetMinutesAt(Date.now())));
        this.renderMain();
        return;
      case 'export-report': {
        const ctx = this.buildContext();
        const report = buildMonthlyReport({
          month: ctx.month,
          pointages: ctx.data.pointages,
          absences: ctx.data.absences,
          categories: ctx.data.categories,
          settings: ctx.data.settings,
          now: ctx.now,
          generatedAt: Date.now(),
          owner: ctx.auth?.profile
            ? { name: ctx.auth.profile.name, email: ctx.auth.profile.email }
            : null,
        });
        openReportPreview({
          sheetHtml: renderMonthlyReport(report),
          title: `Relevé d’heures - ${monthLabel(ctx.month)}`,
        });
        return;
      }
      case 'quick-punch':
        await this.guard(async () => {
          await this.repo.addPointage(Date.now());
          toast('Pointage enregistré');
          this.scheduleSync();
        });
        return;
      case 'toggle-punch-menu': {
        const menu = element.parentElement?.querySelector<HTMLElement>('[data-split-menu]');
        if (!menu) return;
        const willOpen = menu.hidden;
        menu.hidden = !willOpen;
        element.setAttribute('aria-expanded', String(willOpen));
        if (willOpen) menu.querySelector<HTMLElement>('button')?.focus();
        return;
      }
      case 'open-pointage-form':
        this.state.dialog = { kind: 'pointage-new' };
        this.renderDialog();
        return;
      case 'edit-pointage':
        this.state.dialog = { kind: 'pointage-edit', id };
        this.renderDialog();
        return;
      case 'delete-pointage':
        if (element.dataset.confirmed !== '1') {
          this.state.dialog = {
            kind: 'confirm',
            title: 'Supprimer le pointage',
            message:
              'Ce pointage sera supprimé et les périodes recalculées. La suppression sera synchronisée.',
            action: 'delete-pointage',
            id,
          };
          this.renderDialog();
          return;
        }
        await this.guard(async () => {
          await this.repo.deletePointage(id);
          this.closeDialog();
          toast('Pointage supprimé');
          this.scheduleSync();
        });
        return;
      case 'open-absence-form':
        this.state.dialog = { kind: 'absence-new' };
        this.renderDialog();
        return;
      case 'edit-absence':
        this.state.dialog = { kind: 'absence-edit', id };
        this.renderDialog();
        return;
      case 'delete-absence':
        if (element.dataset.confirmed !== '1') {
          this.state.dialog = {
            kind: 'confirm',
            title: 'Supprimer l’absence',
            message: 'Cette absence sera supprimée et les compteurs recalculés.',
            action: 'delete-absence',
            id,
          };
          this.renderDialog();
          return;
        }
        await this.guard(async () => {
          await this.repo.deleteAbsence(id);
          this.closeDialog();
          toast('Absence supprimée');
          this.scheduleSync();
        });
        return;
      case 'pick-category-color': {
        const color = element.dataset.color;
        if (!color) return;
        const input = this.root.querySelector<HTMLInputElement>('input[name="color"]');
        if (input) input.value = color;
        this.root.querySelectorAll<HTMLElement>('[data-action="pick-category-color"]').forEach((chip) => {
          chip.setAttribute('aria-pressed', String(chip.dataset.color === color));
        });
        return;
      }
      case 'open-category-form':
        this.state.dialog = { kind: 'category-new' };
        this.renderDialog();
        return;
      case 'edit-category':
        this.state.dialog = { kind: 'category-edit', id };
        this.renderDialog();
        return;
      case 'toggle-category-archive': {
        const archived = element.dataset.archived === '1';
        await this.guard(async () => {
          await this.repo.setCategoryArchived(id, !archived);
          toast(archived ? 'Catégorie réactivée' : 'Catégorie archivée');
          this.scheduleSync();
        });
        return;
      }
      case 'open-entitlement-form':
        this.state.dialog = { kind: 'entitlement-new', categoryId: element.dataset.category ?? '' };
        this.renderDialog();
        return;
      case 'edit-entitlement':
        this.state.dialog = { kind: 'entitlement-edit', id };
        this.renderDialog();
        return;
      case 'delete-entitlement':
        if (element.dataset.confirmed !== '1') {
          this.state.dialog = {
            kind: 'confirm',
            title: 'Supprimer ce droit',
            message: 'La période de droits sera supprimée. Les absences déjà saisies sont conservées.',
            action: 'delete-entitlement',
            id,
          };
          this.renderDialog();
          return;
        }
        await this.guard(async () => {
          await this.repo.deleteEntitlement(id);
          this.closeDialog();
          toast('Droit supprimé');
          this.scheduleSync();
        });
        return;
      case 'close-dialog':
        this.closeDialog();
        return;
      case 'google-signin':
        await this.signIn();
        return;
      case 'google-signout':
        this.signOut();
        return;
      case 'sync-now':
        await this.syncEngine?.sync();
        return;
      case 'check-updates':
        await this.checkUpdatesFromUi(element as HTMLButtonElement);
        return;
      default:
        return;
    }
  }

  private async checkUpdatesFromUi(button: HTMLButtonElement): Promise<void> {
    if (!this.checkUpdates) {
      toast('La vérification des mises à jour n’est pas disponible.', 'error');
      return;
    }
    const label = button.textContent ?? '';
    button.disabled = true;
    button.textContent = 'Vérification…';
    try {
      const result = await this.checkUpdates();
      toast(
        result === 'available'
          ? 'Une nouvelle version est disponible.'
          : 'Vous utilisez la dernière version.',
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Impossible de vérifier les mises à jour.', 'error');
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  private async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    const form = (event.target as HTMLElement).closest('form');
    if (!form) return;
    const kind = form.dataset.form ?? '';
    const data = new FormData(form);

    try {
      if (kind === 'pointage') {
        const date = String(data.get('date') ?? '');
        const time = String(data.get('time') ?? '');
        const parsed = parseLocalDateTime(date, time);
        if (!parsed) throw new Error('Date ou heure invalide');
        const id = form.dataset.id ?? '';
        if (id) await this.repo.updatePointage(id, parsed.at, parsed.offsetMinutes);
        else await this.repo.addPointage(parsed.at, parsed.offsetMinutes);
        this.showMonthOf(civilDateOfInstant(parsed.at, parsed.offsetMinutes));
        this.closeDialog();
        toast(id ? 'Pointage modifié' : 'Pointage inséré');
        this.scheduleSync();
        return;
      }

      if (kind === 'absence') {
        const categoryId = String(data.get('categoryId') ?? '');
        const date = String(data.get('date') ?? '');
        const fraction = (String(data.get('fraction') ?? 'full') === 'half' ? 'half' : 'full') as Fraction;
        if (!categoryId) throw new Error('Choisissez une catégorie');
        const id = form.dataset.id ?? '';
        const input = { categoryId, date, fraction };
        const absence = id ? await this.repo.updateAbsence(id, input) : await this.repo.addAbsence(input);
        this.showMonthOf(absence.date);
        this.closeDialog();
        toast(id ? 'Absence modifiée' : 'Absence ajoutée');
        this.scheduleSync();
        return;
      }

      if (kind === 'category') {
        const draft = createCategoryDraftFromForm(data);
        const id = form.dataset.id ?? '';
        if (id) await this.repo.updateCategory(id, draft);
        else await this.repo.createCategory(draft);
        this.closeDialog();
        toast(id ? 'Catégorie modifiée' : 'Catégorie créée');
        this.scheduleSync();
        return;
      }

      if (kind === 'entitlement') {
        const categoryId = form.dataset.category ?? '';
        const id = form.dataset.id ?? '';
        const quantity = parseQuantityDays(String(data.get('quantity') ?? ''), 'Quantité attribuée');
        const periodStart = String(data.get('periodStart') ?? '');
        const periodEnd = String(data.get('periodEnd') ?? '');
        if (!categoryId) throw new Error('Catégorie inconnue');
        if (!periodStart || !periodEnd) throw new Error('Période de pose incomplète');
        if (periodStart > periodEnd) throw new Error('La fin de la période de pose doit suivre son début');
        const input = {
          categoryId,
          allocatedHalves: halvesFromDays(quantity),
          periodStart,
          periodEnd,
        };
        if (id) await this.repo.updateEntitlement(id, input);
        else await this.repo.addEntitlement(input);
        this.closeDialog();
        toast(id ? 'Droits modifiés' : 'Droits attribués');
        this.scheduleSync();
        return;
      }

      if (kind === 'settings-target') {
        const weeklyHours = Number(String(data.get('weekly') ?? '').replace(',', '.'));
        const fullDay = parseHoursMinutesInput(String(data.get('fullDay') ?? ''));
        const halfDay = parseHoursMinutesInput(String(data.get('halfDay') ?? ''));
        if (!Number.isFinite(weeklyHours) || weeklyHours < 0) throw new Error('Objectif invalide');
        if (fullDay === null || halfDay === null) throw new Error('Valeurs horaires invalides (format H:MM)');
        await this.repo.updateSettings({
          weeklyTargetSeconds: Math.round(weeklyHours * 3600),
          defaultFullDaySeconds: fullDay,
          defaultHalfDaySeconds: halfDay,
        });
        toast('Paramètres enregistrés');
        this.scheduleSync();
        return;
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Action impossible', 'error');
    }
  }

  private onChange(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    if (!target) return;
    if (target.name === 'categoryId' && target instanceof HTMLSelectElement) {
      this.applyFractionAvailability(target);
    }
    if (target.name === 'color') {
      const value = target.value.toLowerCase();
      target
        .closest('form')
        ?.querySelectorAll<HTMLElement>('[data-action="pick-category-color"]')
        .forEach((chip) => {
          chip.setAttribute('aria-pressed', String((chip.dataset.color ?? '').toLowerCase() === value));
        });
    }
  }

  /** Active uniquement les fractions autorisées par la catégorie sélectionnée. */
  private applyFractionAvailability(select: HTMLSelectElement): void {
    const option = select.selectedOptions[0];
    const form = select.closest('form');
    if (!option || !form) return;
    const full = option.dataset.full !== '0';
    const half = option.dataset.half !== '0';
    const fullRadio = qs<HTMLInputElement>(form, 'input[name="fraction"][value="full"]');
    const halfRadio = qs<HTMLInputElement>(form, 'input[name="fraction"][value="half"]');
    if (fullRadio) fullRadio.disabled = !full;
    if (halfRadio) halfRadio.disabled = !half;
    if (!full && halfRadio) halfRadio.checked = true;
    if (!half && fullRadio) fullRadio.checked = true;
  }

  /* ----------------------------- Authentification ------------------------ */

  private async signIn(): Promise<void> {
    if (!this.auth) {
      toast('Client OAuth non configuré', 'error');
      return;
    }
    this.clearAuthRetry();
    try {
      const session = await this.auth.signIn();
      this.authBlocked = false;
      this.authRetryAttempt = 0;
      this.storedProfile = session.profile;
      saveStoredProfile(session.profile);
      await this.repo.switchAccount(`g:${session.profile.sub}`);
      toast(`Connecté : ${session.profile.email}`);
      this.renderAll();
      this.scheduleSync(0);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Connexion Google impossible', 'error');
    }
  }

  private signOut(): void {
    this.auth?.signOut();
    this.storedProfile = null;
    this.authBlocked = false;
    this.authRetryAttempt = 0;
    this.clearAuthRetry();
    clearStoredProfile();
    this.repo.setSyncInfo({ status: 'local', message: 'Déconnecté — les données locales sont conservées.' });
    toast('Déconnecté');
    this.renderAll();
  }

  /* ------------------------------ Sync ---------------------------------- */

  private scheduleSync(delay = SYNC_DEBOUNCE_MS): void {
    if (!this.syncEngine || !this.auth?.profile) return;
    if (this.syncTimer !== null) window.clearTimeout(this.syncTimer);
    this.syncTimer = window.setTimeout(() => {
      this.syncTimer = null;
      void this.runScheduledSync();
    }, delay);
  }

  /**
   * Une saisie effectuée pendant une synchronisation reste en attente : on
   * relance un passage pour l'envoyer sans attendre la prochaine action.
   */
  private async runScheduledSync(): Promise<void> {
    await this.syncEngine?.sync();
    const info = this.repo.sync();
    if (info.status !== 'synced') return;
    if (info.pending === 0) {
      this.syncFollowUps = 0;
      return;
    }
    if (this.syncFollowUps >= 3) return;
    this.syncFollowUps += 1;
    this.scheduleSync(0);
  }

  /* ----------------------- Reconnexion silencieuse ---------------------- */

  /**
   * Après une longue période hors ligne, le jeton Google peut avoir expiré.
   * On retente silencieusement (sans popup ni rechargement) dès que l'appareil
   * est en ligne et que l'application est visible.
   */
  private scheduleAuthRetry(): void {
    if (this.authRetryTimer !== null || this.authRetrying || !this.canRetryAuth()) return;
    const delay =
      AUTH_RETRY_DELAYS_MS[Math.min(this.authRetryAttempt, AUTH_RETRY_DELAYS_MS.length - 1)];
    this.authRetryTimer = window.setTimeout(() => {
      this.authRetryTimer = null;
      void this.retryAuthSilently();
    }, delay);
  }

  private clearAuthRetry(): void {
    if (this.authRetryTimer === null) return;
    window.clearTimeout(this.authRetryTimer);
    this.authRetryTimer = null;
  }

  private canRetryAuth(): boolean {
    if (!this.auth || !this.storedProfile || this.auth.profile || this.authBlocked) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    return typeof document === 'undefined' || document.visibilityState !== 'hidden';
  }

  private async retryAuthSilently(): Promise<void> {
    const auth = this.auth;
    const storedProfile = this.storedProfile;
    if (!auth || !storedProfile || !this.canRetryAuth()) return;
    this.authRetrying = true;
    try {
      const session = await auth.refreshSilently();
      if (session.profile.sub !== storedProfile.sub) {
        // Ne jamais synchroniser les données d'un autre compte dans ce profil.
        this.authBlocked = true;
        auth.signOut();
        this.repo.setSyncInfo({
          status: 'auth-required',
          message: 'Un autre compte Google est actif : reconnectez-vous manuellement.',
        });
        return;
      }
      this.authRetryAttempt = 0;
      this.repo.setSyncInfo({ status: 'synced', message: 'Connexion Google restaurée.' });
      this.renderHeader();
      this.scheduleSync(0);
    } catch {
      if (this.auth?.profile) return;
      this.authRetryAttempt += 1;
      this.scheduleAuthRetry();
    } finally {
      this.authRetrying = false;
    }
  }

  private async guard(action: () => Promise<void>): Promise<void> {
    try {
      await action();
      this.renderAll();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Action impossible', 'error');
    }
  }
}

/* ---------------------------------------------------------------------- */
/* Profil Google mémorisé localement (aucune donnée sensible)              */
/* ---------------------------------------------------------------------- */

const PROFILE_KEY = 'pointeuse.profile';

export function loadStoredProfile(): GoogleProfile | null {
  try {
    const value = localStorage.getItem(PROFILE_KEY);
    if (!value) return null;
    const parsed = JSON.parse(value) as GoogleProfile;
    return parsed.sub && parsed.email ? parsed : null;
  } catch {
    return null;
  }
}

export function saveStoredProfile(profile: GoogleProfile): void {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function clearStoredProfile(): void {
  localStorage.removeItem(PROFILE_KEY);
}
