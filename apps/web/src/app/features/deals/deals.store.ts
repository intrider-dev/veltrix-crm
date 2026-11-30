import { computed, inject, Injectable, signal } from '@angular/core';

import { ApiClient } from '../../core/api/api-client.service';
import { ApiError } from '../../core/api/api-error';
import type { CreateDeal, Deal, DealUpdateInput, PipelineRecord } from '../../core/api/api.types';
import { WorkspaceStore } from '../../core/workspace/workspace.store';
import { ToastService } from '../../shared/feedback/toast.service';

export type DealViewMode = 'list' | 'kanban' | 'gantt';

const viewPreferenceKey = 'veltrix.deals.view';

@Injectable()
export class DealsStore {
  private readonly api = inject(ApiClient);
  private readonly workspace = inject(WorkspaceStore);
  private readonly toasts = inject(ToastService);
  readonly pipelines = signal<readonly PipelineRecord[]>([]);
  readonly activePipelineId = signal<string | null>(null);
  readonly deals = signal<readonly Deal[]>([]);
  readonly listDeals = signal<readonly Deal[]>([]);
  readonly listNextCursor = signal<string | null>(null);
  readonly nextCursorByStage = signal<Readonly<Record<string, string | null>>>({});
  readonly viewMode = signal<DealViewMode>(readInitialViewMode());
  readonly query = signal('');
  readonly status = signal<Deal['status'] | ''>('');
  readonly ownerId = signal<string | null>(null);
  readonly loadedAt = signal<Date | null>(null);
  /** Deal shown in the side sheet; mirrored to `?deal=` by the page. */
  readonly selectedId = signal<string | null>(null);
  /** Deals ticked in the list view for bulk actions. */
  readonly checkedIds = signal<ReadonlySet<string>>(new Set());
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<unknown>(null);
  readonly conflict = signal(false);
  readonly activePipeline = computed(
    () =>
      this.pipelines().find((pipeline) => pipeline.id === this.activePipelineId()) ??
      this.pipelines()[0] ??
      null,
  );

  async load(): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const pipelines = await this.api.listPipelines(workspaceId);
      this.pipelines.set(pipelines);
      const selected =
        pipelines.find((item) => item.id === this.activePipelineId()) ?? pipelines[0];
      this.activePipelineId.set(selected?.id ?? null);
      if (!selected) {
        this.deals.set([]);
        return;
      }
      await this.loadActiveView(workspaceId, selected);
      this.conflict.set(false);
    } catch (error) {
      this.error.set(error);
    } finally {
      this.loading.set(false);
    }
  }

  async setViewMode(mode: DealViewMode): Promise<void> {
    if (this.viewMode() === mode) return;
    this.viewMode.set(mode);
    try {
      localStorage.setItem(viewPreferenceKey, mode);
    } catch {
      // A blocked preference store must not make the CRM unusable.
    }
    const workspaceId = this.workspace.id();
    const pipeline = this.activePipeline();
    if (!workspaceId || !pipeline) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.loadActiveView(workspaceId, pipeline);
    } catch (error) {
      this.error.set(error);
    } finally {
      this.loading.set(false);
    }
  }

  async loadMoreList(): Promise<void> {
    const workspaceId = this.workspace.id();
    const pipelineId = this.activePipelineId();
    const cursor = this.listNextCursor();
    if (!workspaceId || !pipelineId || !cursor || this.loading()) return;
    this.loading.set(true);
    try {
      const page = await this.api.listDeals(
        workspaceId,
        pipelineId,
        undefined,
        cursor,
        50,
        this.query() || undefined,
        this.status() || undefined,
        this.ownerId() ?? undefined,
      );
      const existing = new Set(this.listDeals().map((deal) => deal.id));
      this.listDeals.update((deals) => [
        ...deals,
        ...page.items.filter((deal) => !existing.has(deal.id)),
      ]);
      this.listNextCursor.set(page.nextCursor ?? null);
    } catch (error) {
      this.error.set(error);
    } finally {
      this.loading.set(false);
    }
  }

  async loadMore(stageId: string): Promise<void> {
    const workspaceId = this.workspace.id();
    const pipelineId = this.activePipelineId();
    const cursor = this.nextCursorByStage()[stageId];
    if (!workspaceId || !pipelineId || !cursor || this.loading()) return;
    this.loading.set(true);
    try {
      const page = await this.api.listDeals(
        workspaceId,
        pipelineId,
        stageId,
        cursor,
        25,
        this.query() || undefined,
        this.status() || undefined,
        this.ownerId() ?? undefined,
      );
      const existing = new Set(this.deals().map((deal) => deal.id));
      this.deals.update((deals) => [
        ...deals,
        ...page.items.filter((deal) => !existing.has(deal.id)),
      ]);
      this.nextCursorByStage.update((cursors) => ({
        ...cursors,
        [stageId]: page.nextCursor ?? null,
      }));
    } catch (error) {
      this.error.set(error);
    } finally {
      this.loading.set(false);
    }
  }

  async selectPipeline(pipelineId: string): Promise<void> {
    this.activePipelineId.set(pipelineId);
    const workspaceId = this.workspace.id();
    const pipeline = this.activePipeline();
    if (!workspaceId || !pipeline) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.loadActiveView(workspaceId, pipeline);
    } catch (error) {
      this.error.set(error);
    } finally {
      this.loading.set(false);
    }
  }

  dealsFor(stageId: string): readonly Deal[] {
    return this.deals()
      .filter((deal) => deal.stageId === stageId)
      .sort((left, right) => left.position - right.position);
  }

  findDeal(dealId: string): Deal | null {
    return (
      this.deals().find((item) => item.id === dealId) ??
      this.listDeals().find((item) => item.id === dealId) ??
      null
    );
  }

  /** Optimistic stage change. Returns false when the server refused and the move was undone. */
  async move(dealId: string, stageId: string, position: number): Promise<boolean> {
    const workspaceId = this.workspace.id();
    const before = this.deals();
    const beforeList = this.listDeals();
    const deal =
      before.find((item) => item.id === dealId) ?? beforeList.find((item) => item.id === dealId);
    if (!workspaceId || !deal || (deal.stageId === stageId && deal.position === position)) {
      return false;
    }
    this.saving.set(true);
    this.error.set(null);
    this.conflict.set(false);
    this.deals.update((deals) =>
      deals.map((item) => (item.id === dealId ? { ...item, stageId, position } : item)),
    );
    this.listDeals.update((deals) =>
      deals.map((item) => (item.id === dealId ? { ...item, stageId, position } : item)),
    );
    try {
      const updated = await this.api.moveDeal(workspaceId, dealId, deal.version, stageId, position);
      this.deals.update((deals) => deals.map((item) => (item.id === dealId ? updated : item)));
      this.listDeals.update((deals) => deals.map((item) => (item.id === dealId ? updated : item)));
      return true;
    } catch (error) {
      this.deals.set(before);
      this.listDeals.set(beforeList);
      if (!(error instanceof ApiError && error.status === 412)) this.toasts.showError(error);
      if (error instanceof ApiError && error.status === 412) {
        this.conflict.set(true);
        await this.load();
        this.conflict.set(true);
      }
      return false;
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * Moves a deal and offers to take it back. The board already shows the new place, so the
   * toast only confirms and holds the undo action.
   */
  async moveWithUndo(dealId: string, stageId: string, position: number): Promise<boolean> {
    const deal = this.findDeal(dealId);
    if (!deal) return false;
    const previous = { stageId: deal.stageId, position: deal.position };
    const moved = await this.move(dealId, stageId, position);
    if (moved && previous.stageId !== stageId) {
      const stage = this.activePipeline()?.stages.find((item) => item.id === stageId);
      this.toasts.show({
        messageKey: 'sales.deal.moved',
        messageParams: { stage: stage?.displayName ?? '' },
        tone: 'success',
        actionLabelKey: 'sales.deal.undo',
        action: () => void this.move(dealId, previous.stageId, previous.position),
      });
    }
    return moved;
  }

  toggleChecked(dealId: string, checked: boolean): void {
    this.checkedIds.update((ids) => {
      const next = new Set(ids);
      if (checked) next.add(dealId);
      else next.delete(dealId);
      return next;
    });
  }

  setChecked(dealIds: readonly string[]): void {
    this.checkedIds.set(new Set(dealIds));
  }

  /** Moves several deals to one stage, one request each, keeping going past failures. */
  async bulkMove(dealIds: readonly string[], stageId: string): Promise<number> {
    let failed = 0;
    for (const id of dealIds) {
      const deal = this.findDeal(id);
      if (!deal || deal.stageId === stageId) continue;
      if (!(await this.move(id, stageId, 0))) failed += 1;
    }
    return failed;
  }

  /** Changes the owner or close date of several deals. The full record is read first. */
  async bulkUpdate(
    dealIds: readonly string[],
    patch: { readonly ownerId?: string | null; readonly expectedCloseDate?: string | null },
  ): Promise<number> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return dealIds.length;
    return this.forEachDeal(dealIds, async (id) => {
      const current = (await this.api.getDeal(workspaceId, id)).body;
      const body: DealUpdateInput = {
        name: current.name,
        pipelineId: current.pipelineId,
        stageId: current.stageId,
        contactId: current.contactId ?? null,
        companyId: current.companyId ?? null,
        ownerId: current.ownerId ?? null,
        amountMinor: current.amountMinor,
        currency: current.currency,
        plannedStartDate: current.plannedStartDate ?? null,
        expectedCloseDate: current.expectedCloseDate ?? null,
        forecastCategory: normalizeForecast(current.forecastCategory),
        customFields: current.customFields ?? {},
        ...patch,
      };
      const updated = (await this.api.updateDeal(workspaceId, id, current.version, body)).body;
      const apply = (item: Deal): Deal =>
        item.id === id
          ? {
              ...item,
              ownerId: updated.ownerId ?? null,
              expectedCloseDate: updated.expectedCloseDate ?? null,
              version: updated.version,
            }
          : item;
      this.deals.update((deals) => deals.map(apply));
      this.listDeals.update((deals) => deals.map(apply));
    });
  }

  async bulkDelete(dealIds: readonly string[]): Promise<number> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return dealIds.length;
    return this.forEachDeal(dealIds, async (id) => {
      const deal = this.findDeal(id);
      if (!deal) return;
      await this.api.deleteDeal(workspaceId, id, deal.version);
      this.deals.update((deals) => deals.filter((item) => item.id !== id));
      this.listDeals.update((deals) => deals.filter((item) => item.id !== id));
      if (this.selectedId() === id) this.selectedId.set(null);
    });
  }

  /** Runs one request per deal, keeps going past failures and reports the last one. */
  private async forEachDeal(
    dealIds: readonly string[],
    operation: (dealId: string) => Promise<void>,
  ): Promise<number> {
    this.saving.set(true);
    let failed = 0;
    let lastError: unknown = null;
    try {
      for (const id of dealIds) {
        try {
          await operation(id);
        } catch (error) {
          failed += 1;
          lastError = error;
        }
      }
    } finally {
      this.saving.set(false);
    }
    if (lastError) this.toasts.showError(lastError);
    return failed;
  }

  async create(body: CreateDeal): Promise<Deal | null> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return null;
    this.saving.set(true);
    try {
      const deal = await this.api.createDeal(workspaceId, body);
      this.deals.update((deals) => [...deals, deal]);
      this.listDeals.update((deals) => [deal, ...deals.filter((item) => item.id !== deal.id)]);
      return deal;
    } finally {
      this.saving.set(false);
    }
  }

  private async loadActiveView(workspaceId: string, pipeline: PipelineRecord): Promise<void> {
    if (this.viewMode() === 'kanban') {
      const pages = await Promise.all(
        pipeline.stages.map((stage) =>
          this.api.listDeals(
            workspaceId,
            pipeline.id,
            stage.id,
            undefined,
            25,
            this.query() || undefined,
            this.status() || undefined,
            this.ownerId() ?? undefined,
          ),
        ),
      );
      this.deals.set(pages.flatMap((page) => page.items));
      this.nextCursorByStage.set(
        Object.fromEntries(
          pipeline.stages.map((stage, index) => [stage.id, pages[index]?.nextCursor ?? null]),
        ),
      );
      this.loadedAt.set(new Date());
      return;
    }
    const page = await this.api.listDeals(
      workspaceId,
      pipeline.id,
      undefined,
      undefined,
      50,
      this.query() || undefined,
      this.status() || undefined,
      this.ownerId() ?? undefined,
    );
    this.listDeals.set(page.items);
    this.listNextCursor.set(page.nextCursor ?? null);
    this.loadedAt.set(new Date());
  }
}

function normalizeForecast(value: string | undefined): DealUpdateInput['forecastCategory'] {
  return value === 'best_case' || value === 'commit' || value === 'omitted' ? value : 'pipeline';
}

export function readInitialViewMode(): DealViewMode {
  try {
    const value = localStorage.getItem(viewPreferenceKey);
    if (value === 'list' || value === 'kanban' || value === 'gantt') return value;
  } catch {
    // Private browsing can deny storage access; Kanban is a safe default.
  }
  return 'kanban';
}
