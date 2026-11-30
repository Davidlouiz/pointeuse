import type { AppConfig } from '../config';
import type { GoogleAuth } from '../auth/google';
import type { CounterSection, MonthView, WeekSummary } from '../core/engine';
import type { CivilDate, Instant, MonthKey } from '../core/time';
import type { AppData, Repository, SyncInfo } from '../store/repository';

export type Tab = 'pointeuse' | 'absences' | 'compteurs' | 'reglages';

export interface UiContext {
  repo: Repository;
  data: AppData;
  sync: SyncInfo;
  auth: GoogleAuth | null;
  config: AppConfig;
  tab: Tab;
  month: MonthKey;
  monthView: MonthView;
  week: WeekSummary;
  counters: CounterSection[];
  now: Instant;
  today: CivilDate;
  connected: boolean;
  allowedEmails: string[] | null;
}
