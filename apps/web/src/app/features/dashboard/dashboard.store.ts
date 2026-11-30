import { inject, Injectable, signal } from '@angular/core';

import { ApiClient } from '../../core/api/api-client.service';
import type { Activity, Dashboard, Deal, PeriodReport } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { WorkspaceStore } from '../../core/workspace/workspace.store';

/** Won value of one calendar month of the current year. */
export interface MonthResult {
  readonly start: Date;
  readonly wonValueMinor: number;
  readonly wonCount: number;
  readonly current: boolean;
}

/** Open deals are paged by the API; the overview reads at most this many pages. */
const OPEN_DEAL_PAGES = 5;
const OPEN_DEAL_PAGE_SIZE = 100;

@Injectable()
export class DashboardStore {
  private readonly api = inject(ApiClient);
  private readonly workspace = inject(WorkspaceStore);
  private readonly permissions = inject(Permissions);

  readonly dashboard = signal<Dashboard | null>(null);
  readonly activities = signal<readonly Activity[]>([]);
  readonly openDeals = signal<readonly Deal[]>([]);
  /** True when more open deals exist than the overview reads. */
  readonly openDealsPartial = signal(false);
  readonly months = signal<readonly MonthResult[] | null>(null);
  readonly monthsError = signal<unknown>(null);
  readonly loadedAt = signal<Date | null>(null);
  readonly loading = signal(false);
  readonly error = signal<unknown>(null);
  readonly completing = signal<ReadonlySet<string>>(new Set());

  async load(): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [dashboard, activities, deals] = await Promise.all([
        this.api.dashboard(workspaceId),
        this.api.listActivities(workspaceId),
        this.loadOpenDeals(workspaceId),
        this.loadMonths(workspaceId),
      ]);
      this.dashboard.set(dashboard);
      this.activities.set(activities);
      this.openDeals.set(deals);
      this.loadedAt.set(new Date());
    } catch (error) {
      this.error.set(error);
    } finally {
      this.loading.set(false);
    }
  }

  async complete(activity: Activity): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId || this.completing().has(activity.id)) return;
    this.completing.update((ids) => new Set([...ids, activity.id]));
    try {
      const updated = await this.api.completeActivity(workspaceId, activity);
      this.activities.update((items) =>
        items.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (error) {
      this.error.set(error);
    } finally {
      this.completing.update((ids) => new Set([...ids].filter((id) => id !== activity.id)));
    }
  }

  private async loadOpenDeals(workspaceId: string): Promise<readonly Deal[]> {
    const deals: Deal[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < OPEN_DEAL_PAGES; page += 1) {
      const result = await this.api.listDeals(
        workspaceId,
        undefined,
        undefined,
        cursor,
        OPEN_DEAL_PAGE_SIZE,
        undefined,
        'open',
      );
      deals.push(...result.items);
      cursor = result.nextCursor ?? undefined;
      if (!cursor) break;
    }
    this.openDealsPartial.set(Boolean(cursor));
    return deals;
  }

  /** One period report per month from January to the current month. */
  private async loadMonths(workspaceId: string): Promise<void> {
    this.monthsError.set(null);
    const timezone = this.workspace.active()?.timezone;
    if (!this.permissions.allows('reports.read') || !timezone) {
      this.months.set(null);
      return;
    }
    const now = new Date();
    const starts = Array.from(
      { length: now.getMonth() + 1 },
      (_, month) => new Date(now.getFullYear(), month, 1),
    );
    try {
      const reports: PeriodReport[] = await Promise.all(
        starts.map((start) =>
          this.api.periodReport(
            workspaceId,
            start,
            new Date(start.getFullYear(), start.getMonth() + 1, 1),
            timezone,
          ),
        ),
      );
      this.months.set(
        reports.map((report, index) => ({
          start: starts[index],
          wonValueMinor: report.overview.wonValueMinor,
          wonCount: report.overview.wonCount,
          current: index === starts.length - 1,
        })),
      );
    } catch (error) {
      this.months.set(null);
      this.monthsError.set(error);
    }
  }
}
