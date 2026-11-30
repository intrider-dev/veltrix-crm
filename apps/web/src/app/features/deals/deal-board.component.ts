import { CdkDrag, CdkDropList, CdkDropListGroup, type CdkDragDrop } from '@angular/cdk/drag-drop';
import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import type { Deal, PipelineStageRecord } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender } from '../../shared/a11y/focus-after-render';
import { IconComponent } from '../../shared/icon/icon.component';
import {
  compactMoney,
  daysBetween,
  initials,
  isOverdue,
  pluralText,
  shortDate,
  sortedStages,
  sumAmounts,
  todayIso,
} from './deal-format';
import { DealLookupService } from './deal-lookup.service';
import { DealsStore } from './deals.store';

export interface DealOpenEvent {
  readonly dealId: string;
  readonly trigger: HTMLElement | null;
}

interface StageSummary {
  readonly stage: PipelineStageRecord;
  readonly deals: readonly Deal[];
  readonly amount: string;
  readonly valueShare: number;
  readonly weightedShare: number;
  readonly more: boolean;
}

@Component({
  selector: 'app-deal-board',
  imports: [CdkDrag, CdkDropList, CdkDropListGroup, IconComponent, RouterLink],
  template: `
    <nav class="stage-switch" [attr.aria-label]="i18n.t('sales.deal.stages')">
      @for (lane of lanes(); track lane.stage.id; let index = $index) {
        <button
          type="button"
          [class.selected]="index === mobileStage()"
          [attr.aria-pressed]="index === mobileStage()"
          (click)="mobileStage.set(index)"
        >
          {{ lane.stage.displayName }}
          <span class="count">{{ lane.deals.length }}{{ lane.more ? '+' : '' }}</span>
        </button>
      }
    </nav>
    <div #viewport class="board-viewport">
      <section
        class="kanban"
        cdkDropListGroup
        [attr.aria-label]="i18n.t('sales.pipeline.title')"
        [attr.aria-busy]="store.saving()"
      >
        @for (lane of lanes(); track lane.stage.id; let stageIndex = $index) {
          <article
            class="stage"
            [class.mobile-active]="stageIndex === mobileStage()"
            [attr.aria-labelledby]="'stage-' + lane.stage.id"
          >
            <header class="stage-header">
              <div class="title-row">
                <h2 class="t-heading-sm" [id]="'stage-' + lane.stage.id">
                  {{ lane.stage.displayName }}
                </h2>
                <span class="t-caption-md count">
                  {{ lane.deals.length }}{{ lane.more ? '+' : '' }}
                </span>
                @if (permissions.allows('deals.create')) {
                  <button
                    type="button"
                    class="icon-button"
                    [attr.aria-label]="
                      i18n.t('sales.deal.addToStage', { stage: lane.stage.displayName })
                    "
                    (click)="add.emit(lane.stage.id)"
                  >
                    <app-icon name="add" />
                  </button>
                }
              </div>
              <p class="value-row">
                <span class="t-numeric-md">{{ lane.amount }}</span>
                <span class="t-caption-md text-secondary">{{ lane.stage.probability }} %</span>
              </p>
              <div class="value-bar" aria-hidden="true">
                <span class="value" [style.width.%]="lane.valueShare"></span>
                <span class="weighted" [style.width.%]="lane.weightedShare"></span>
              </div>
            </header>
            <div
              class="drop-zone"
              cdkDropList
              [id]="lane.stage.id"
              [cdkDropListData]="lane.deals"
              (cdkDropListDropped)="drop($event, lane.stage.id)"
            >
              @for (deal of lane.deals; track deal.id) {
                <article
                  class="deal-card"
                  tabindex="-1"
                  cdkDrag
                  [cdkDragData]="deal"
                  cdkDragPreviewClass="crm-kanban-drag-preview"
                  [cdkDragDisabled]="!permissions.allows('deals.update')"
                  [class.selected]="deal.id === store.selectedId()"
                  [class.grabbed]="deal.id === grabbedId()"
                  [attr.data-deal-id]="deal.id"
                  (cdkDragEnded)="dragEnded()"
                  (click)="openCard($event, deal)"
                >
                  <div class="company-row">
                    <span class="t-caption-md company">{{
                      lookup.companyName(deal.companyId)
                    }}</span>
                    @if (lookup.userName(deal.ownerId); as owner) {
                      <span class="c-avatar" role="img" [attr.aria-label]="owner">{{
                        initialsOf(owner)
                      }}</span>
                    }
                  </div>
                  <h3 class="t-body-md-strong">
                    <a
                      class="deal-link"
                      [routerLink]="['/deals', deal.id]"
                      [attr.aria-describedby]="'deal-move-hint'"
                      (keydown)="onCardKey($event, deal, stageIndex)"
                      >{{ deal.name }}</a
                    >
                  </h3>
                  <div class="meta-row">
                    <span class="t-numeric-md amount">{{
                      i18n.money(deal.amountMinor, deal.currency)
                    }}</span>
                    @if (overdueDays(deal); as days) {
                      <span class="c-badge c-badge-critical">
                        <app-icon name="alert" />{{ overdueLabel(days) }}
                      </span>
                    } @else if (deal.expectedCloseDate) {
                      <time
                        class="t-caption-md text-secondary"
                        [attr.datetime]="deal.expectedCloseDate"
                        >{{ closeLabel(deal.expectedCloseDate) }}</time
                      >
                    }
                  </div>
                </article>
              } @empty {
                <p class="stage-empty t-caption-md">{{ i18n.t('sales.pipeline.empty') }}</p>
              }
              @if (lane.more) {
                <button
                  type="button"
                  class="c-button c-button-ghost c-button-sm load-more"
                  (click)="store.loadMore(lane.stage.id)"
                >
                  {{ i18n.t('sales.deal.loadMore') }}
                </button>
              }
            </div>
          </article>
        }
      </section>
    </div>
    <p id="deal-move-hint" class="visually-hidden">{{ i18n.t('sales.deal.keyboardHint') }}</p>
    <p class="visually-hidden" aria-live="polite">{{ announcement() }}</p>
  `,
  styleUrl: './deal-board.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DealBoardComponent {
  readonly store = inject(DealsStore);
  readonly lookup = inject(DealLookupService);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  private readonly injector = inject(Injector);
  readonly open = output<DealOpenEvent>();
  readonly add = output<string>();
  readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');

  readonly mobileStage = signal(0);
  readonly grabbedId = signal<string | null>(null);
  readonly announcement = signal('');
  private suppressClick = false;

  readonly today = computed(() => todayIso(this.i18n.currentTimeZone()));
  readonly lanes = computed<StageSummary[]>(() => {
    const stages = sortedStages(this.store.activePipeline());
    const deals = this.store.deals();
    const cursors = this.store.nextCursorByStage();
    const grouped = stages.map((stage) => {
      const items = deals
        .filter((deal) => deal.stageId === stage.id)
        .sort((left, right) => left.position - right.position);
      const total = sumAmounts(items);
      const weighted = sumAmounts(items, () => stage.probability / 100);
      return { stage, items, total, weighted, more: !!cursors[stage.id] };
    });
    const max = Math.max(1, ...grouped.map((lane) => lane.total?.minor ?? 0));
    return grouped.map((lane) => ({
      stage: lane.stage,
      deals: lane.items,
      more: lane.more,
      amount: lane.total ? compactMoney(this.i18n, lane.total.minor, lane.total.currency) : '—',
      valueShare: lane.total ? (lane.total.minor / max) * 100 : 0,
      weightedShare: lane.weighted ? (lane.weighted.minor / max) * 100 : 0,
    }));
  });

  initialsOf(name: string): string {
    return initials(name);
  }

  overdueDays(deal: Deal): number {
    return isOverdue(deal, this.today()) ? daysBetween(deal.expectedCloseDate!, this.today()) : 0;
  }

  overdueLabel(days: number): string {
    return pluralText(this.i18n, 'sales.deal.overdueShort', days);
  }

  closeLabel(date: string): string {
    return this.i18n.t('sales.deal.closeBy', { date: shortDate(this.i18n, date) });
  }

  openCard(event: MouseEvent, deal: Deal): void {
    if (this.suppressClick) return;
    const link = (event.target as HTMLElement).closest('a');
    // Modified clicks on the title keep their browser meaning (new tab, new window).
    if (link && (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)) return;
    if (link && !link.classList.contains('deal-link')) return;
    event.preventDefault();
    const card = event.currentTarget as HTMLElement;
    this.open.emit({ dealId: deal.id, trigger: card.querySelector<HTMLElement>('.deal-link') });
  }

  dragEnded(): void {
    this.suppressClick = true;
    setTimeout(() => (this.suppressClick = false));
  }

  drop(event: CdkDragDrop<readonly Deal[]>, stageId: string): void {
    if (!this.permissions.allows('deals.update')) return;
    if (event.previousContainer === event.container && event.previousIndex === event.currentIndex) {
      return;
    }
    const deal = event.item.data as Deal;
    void this.store.moveWithUndo(deal.id, stageId, event.currentIndex);
  }

  /** Space picks a card up, arrows carry it between stages, Space, Enter or Esc put it down. */
  onCardKey(event: KeyboardEvent, deal: Deal, stageIndex: number): void {
    const grabbed = this.grabbedId() === deal.id;
    if (event.key === ' ') {
      event.preventDefault();
      this.grabbedId.set(grabbed ? null : deal.id);
      this.announcement.set(
        this.i18n.t(grabbed ? 'sales.deal.dropped' : 'sales.deal.grabbed', { deal: deal.name }),
      );
      return;
    }
    if (!grabbed) return;
    if (event.key === 'Escape' || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.grabbedId.set(null);
      this.announcement.set(this.i18n.t('sales.deal.dropped', { deal: deal.name }));
      return;
    }
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const target = this.lanes()[stageIndex + step]?.stage;
    if (!target || !this.permissions.allows('deals.update')) return;
    this.announcement.set(this.i18n.t('sales.deal.moved', { stage: target.displayName }));
    void this.store.moveWithUndo(deal.id, target.id, 0).then(() => {
      this.mobileStage.set(this.lanes().findIndex((lane) => lane.stage.id === target.id));
      this.focusCard(deal.id);
    });
  }

  focusCard(dealId: string): void {
    focusAfterNextRender(this.injector, () =>
      this.viewport()?.nativeElement.querySelector<HTMLElement>(
        `[data-deal-id="${dealId}"] .deal-link`,
      ),
    );
  }

  /** Scrolls the board so a card is not hidden under the sheet. */
  reveal(dealId: string, sheetWidth: number): void {
    const viewport = this.viewport()?.nativeElement;
    const card = viewport?.querySelector<HTMLElement>(`[data-deal-id="${dealId}"]`);
    if (!viewport || !card) return;
    const limit = window.innerWidth - sheetWidth - 16;
    const rect = card.getBoundingClientRect();
    if (rect.right > limit) viewport.scrollBy({ left: rect.right - limit, behavior: 'smooth' });
  }

  showStage(stageId: string): void {
    const index = this.lanes().findIndex((lane) => lane.stage.id === stageId);
    if (index >= 0) this.mobileStage.set(index);
  }
}
