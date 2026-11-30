import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';

import { ApiClient } from '../../core/api/api-client.service';
import type { Activity, DealRecord, StageHistoryPage } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { WorkspaceStore } from '../../core/workspace/workspace.store';
import { IconComponent } from '../../shared/icon/icon.component';
import { ToastService } from '../../shared/feedback/toast.service';
import {
  daysBetween,
  initials,
  isOverdue,
  localDay,
  longDate,
  pluralText,
  relativeDay,
  shortDate,
  sortedStages,
  todayIso,
} from './deal-format';
import { DealLookupService } from './deal-lookup.service';
import { DealsStore } from './deals.store';

interface HistoryRow {
  readonly id: string;
  readonly date: string;
  readonly label: string;
  readonly current: boolean;
}

/** Quick view of a deal docked on the right, over the board. No scrim: the board stays usable. */
@Component({
  selector: 'app-deal-sheet',
  imports: [IconComponent, MatMenuModule, RouterLink],
  template: `
    @if (deal(); as deal) {
      <div class="mobile-scrim" aria-hidden="true" (click)="closed.emit()"></div>
      <aside
        #sheet
        class="c-deal-sheet"
        tabindex="-1"
        [attr.aria-labelledby]="'deal-sheet-title'"
        [attr.aria-busy]="loading()"
      >
        <header class="sheet-header">
          @if (companyName(); as company) {
            <app-icon name="building" />
            <a class="company" [routerLink]="['/companies', deal.companyId]">{{ company }}</a>
          } @else {
            <span class="company text-secondary">{{ i18n.t('sales.deal.sheet.title') }}</span>
          }
          <button
            type="button"
            class="icon-button"
            [matMenuTriggerFor]="moreMenu"
            [attr.aria-label]="i18n.t('sales.deal.moreActions')"
          >
            <app-icon name="ellipsis" />
          </button>
          <button
            #closeButton
            type="button"
            class="icon-button"
            [attr.aria-label]="i18n.t('common.action.close')"
            (click)="closed.emit()"
          >
            <app-icon name="close" />
          </button>
        </header>
        <mat-menu #moreMenu="matMenu" xPosition="before">
          @if (permissions.allows('deals.update')) {
            <span class="menu-label">{{ i18n.t('sales.deal.move') }}</span>
            @for (stage of stages(); track stage.id) {
              <button
                mat-menu-item
                type="button"
                [disabled]="stage.id === deal.stageId"
                (click)="moveTo(stage.id)"
              >
                {{ stage.displayName }}
              </button>
            }
            <hr />
          }
          <a mat-menu-item [routerLink]="['/deals', deal.id]">{{
            i18n.t('sales.deal.preview.details')
          }}</a>
        </mat-menu>

        <div class="sheet-body">
          <div class="identity">
            <h2 id="deal-sheet-title" class="t-heading-lg">{{ deal.name }}</h2>
            <p class="t-numeric-display amount">
              {{ i18n.money(deal.amountMinor, deal.currency) }}
            </p>
          </div>

          <div class="stage-progress">
            <div class="steps" aria-hidden="true">
              @for (stage of stages(); track stage.id; let index = $index) {
                <span
                  class="step"
                  [class.done]="index < stageIndex()"
                  [class.current]="index === stageIndex()"
                ></span>
              }
            </div>
            <p class="t-label-md stage-line">
              <span>{{ stageLine() }}</span>
              <span class="text-secondary">{{ probability() }} %</span>
            </p>
          </div>

          <dl class="fields">
            <div>
              <dt class="t-caption-md">{{ i18n.t('common.field.owner') }}</dt>
              <dd class="t-body-md-strong">
                @if (ownerName(); as owner) {
                  <span class="c-avatar" aria-hidden="true">{{ initialsOf(owner) }}</span>
                  <span>{{ owner }}</span>
                } @else {
                  <span class="text-tertiary">{{ i18n.t('sales.deal.noOwner') }}</span>
                }
              </dd>
            </div>
            <div>
              <dt class="t-caption-md">{{ i18n.t('sales.deal.contact') }}</dt>
              <dd class="t-body-md-strong">
                @if (contactName(); as contact) {
                  <a [routerLink]="['/contacts', deal.contactId]">{{ contact }}</a>
                } @else {
                  <span class="text-tertiary">—</span>
                }
              </dd>
            </div>
            <div>
              <dt class="t-caption-md">{{ i18n.t('sales.deal.close') }}</dt>
              <dd class="t-body-md-strong" [class.text-critical]="overdue()">
                @if (deal.expectedCloseDate) {
                  <time [attr.datetime]="deal.expectedCloseDate">{{ closeLabel() }}</time>
                } @else {
                  <span class="text-tertiary">—</span>
                }
              </dd>
            </div>
            <div>
              <dt class="t-caption-md">{{ i18n.t('sales.deal.forecast') }}</dt>
              <dd class="t-body-md-strong">{{ forecastLabel() }}</dd>
            </div>
          </dl>

          <section class="sheet-section history" aria-labelledby="deal-sheet-history">
            <h3 id="deal-sheet-history" class="t-heading-sm">
              {{ i18n.t('sales.deal.stageHistory') }}
            </h3>
            @if (loading() && !historyRows().length) {
              <div class="skeleton line"></div>
              <div class="skeleton line"></div>
            }
            <ol>
              @for (row of historyRows(); track row.id) {
                <li [class.current]="row.current">
                  <time class="t-body-sm">{{ row.date }}</time>
                  <span>{{ row.label }}</span>
                </li>
              } @empty {
                @if (!loading()) {
                  <li class="text-tertiary">{{ i18n.t('sales.deal.noHistory') }}</li>
                }
              }
            </ol>
          </section>

          <section class="sheet-section next-task" aria-labelledby="deal-sheet-task">
            <h3 id="deal-sheet-task" class="t-heading-sm">{{ i18n.t('sales.deal.nextTask') }}</h3>
            @if (nextTask(); as task) {
              <label class="task">
                <input
                  type="checkbox"
                  [disabled]="!permissions.allows('records.update') || completing()"
                  (change)="complete(task)"
                />
                <span>{{ taskLabel(task) }}</span>
              </label>
            } @else if (!loading()) {
              <p class="text-tertiary">{{ i18n.t('sales.deal.noTask') }}</p>
            }
          </section>

          <section class="sheet-section" aria-labelledby="deal-sheet-activity">
            <h3 id="deal-sheet-activity" class="t-heading-sm">
              {{ i18n.t('sales.deal.activity') }}
            </h3>
            <ol>
              @for (activity of recentActivities(); track activity.id) {
                <li>
                  <time class="t-body-sm text-secondary" [attr.datetime]="activity.occurredAt">{{
                    dayLabel(activity.occurredAt)
                  }}</time>
                  <span>{{ activity.title }}</span>
                </li>
              } @empty {
                @if (!loading()) {
                  <li class="text-tertiary">{{ i18n.t('sales.deal.noActivity') }}</li>
                }
              }
            </ol>
          </section>
        </div>

        <footer class="sheet-actions">
          @if (nextStage(); as next) {
            @if (permissions.allows('deals.update') && deal.status === 'open') {
              <button
                type="button"
                class="c-button c-button-primary next-stage"
                (click)="moveTo(next.id)"
              >
                {{ i18n.t('sales.deal.moveToShort', { stage: next.displayName }) }}
              </button>
            }
          }
          <a class="c-button open-record" [routerLink]="['/deals', deal.id]">
            <app-icon name="externalLink" />{{ i18n.t('sales.deal.openRecord') }}
          </a>
        </footer>
      </aside>
    }
  `,
  styleUrl: './deal-sheet.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DealSheetComponent {
  readonly store = inject(DealsStore);
  readonly lookup = inject(DealLookupService);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  private readonly api = inject(ApiClient);
  private readonly workspace = inject(WorkspaceStore);
  private readonly toasts = inject(ToastService);
  readonly closed = output<void>();
  readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');

  readonly record = signal<DealRecord | null>(null);
  readonly history = signal<StageHistoryPage['items']>([]);
  readonly activities = signal<readonly Activity[]>([]);
  readonly loading = signal(false);
  readonly completing = signal(false);
  private sequence = 0;

  readonly deal = computed(() => {
    const id = this.store.selectedId();
    return id ? this.store.findDeal(id) : null;
  });
  readonly today = computed(() => todayIso(this.i18n.currentTimeZone()));
  readonly stages = computed(() => sortedStages(this.store.activePipeline()));
  readonly stageIndex = computed(() =>
    this.stages().findIndex((stage) => stage.id === this.deal()?.stageId),
  );
  readonly nextStage = computed(() => this.stages()[this.stageIndex() + 1] ?? null);
  readonly probability = computed(() => this.stages()[this.stageIndex()]?.probability ?? 0);
  readonly stageLine = computed(() => {
    const stage = this.stages()[this.stageIndex()];
    if (!stage) return '—';
    return this.i18n.t('sales.deal.stageOf', {
      stage: stage.displayName,
      index: this.stageIndex() + 1,
      total: this.stages().length,
    });
  });
  readonly companyName = computed(() => this.lookup.companyName(this.deal()?.companyId));
  readonly ownerName = computed(() => this.lookup.userName(this.deal()?.ownerId));
  readonly contactName = computed(
    () => this.lookup.contact(this.deal()?.contactId)?.displayName ?? null,
  );
  readonly overdue = computed(() => {
    const deal = this.deal();
    return deal ? isOverdue(deal, this.today()) : false;
  });
  readonly closeLabel = computed(() => {
    const date = this.deal()?.expectedCloseDate;
    if (!date) return '';
    const label = longDate(this.i18n, date);
    if (!this.overdue()) return label;
    const days = daysBetween(date, this.today());
    return `${label}, ${pluralText(this.i18n, 'sales.deal.overdueDays', days)}`;
  });
  readonly forecastLabel = computed(() => {
    const category = this.record()?.forecastCategory;
    const key: Record<string, AppMessageKey> = {
      pipeline: 'sales.forecast.pipeline',
      best_case: 'sales.forecast.bestCase',
      commit: 'sales.forecast.commit',
      omitted: 'sales.forecast.omitted',
    };
    return category && key[category] ? this.i18n.t(key[category]) : '—';
  });
  readonly historyRows = computed<HistoryRow[]>(() => {
    const items = [...this.history()].sort((a, b) => b.changedAt.localeCompare(a.changedAt));
    const today = this.today();
    return items.map((entry, index) => {
      const start = localDay(this.i18n, entry.changedAt);
      const end =
        index === 0 ? today : localDay(this.i18n, items[index - 1]?.changedAt ?? entry.changedAt);
      const days = Math.max(daysBetween(start, end), 0);
      const name = this.stages().find((stage) => stage.id === entry.toStageId)?.displayName;
      return {
        id: entry.id,
        date: shortDate(this.i18n, start),
        label: `${name ?? '—'}, ${pluralText(this.i18n, 'sales.deal.days', days)}`,
        current: index === 0,
      };
    });
  });
  readonly nextTask = computed(
    () =>
      this.activities()
        .filter((activity) => activity.type === 'task' && activity.status === 'open')
        .sort((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'))[0] ?? null,
  );
  readonly recentActivities = computed(() =>
    [...this.activities()]
      .filter((activity) => activity.status !== 'open' || activity.type !== 'task')
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 3),
  );

  private readonly loadDetails = effect(() => {
    const id = this.store.selectedId();
    if (!id) return;
    untracked(() => {
      void this.load(id);
      void this.lookup.ensureContact(this.deal()?.contactId);
    });
  });

  @HostListener('document:keydown.escape', ['$event'])
  closeOnEscape(event: Event): void {
    if (!this.deal() || event.defaultPrevented) return;
    if (document.querySelector('.cdk-overlay-container .cdk-overlay-pane:not(:empty)')) return;
    if (document.querySelector('app-deal-create-dialog [role="dialog"]')) return;
    this.closed.emit();
  }

  focus(): void {
    this.closeButton()?.nativeElement.focus();
  }

  initialsOf(name: string): string {
    return initials(name);
  }

  dayLabel(value: string): string {
    return relativeDay(this.i18n, value, this.today());
  }

  taskLabel(task: Activity): string {
    if (!task.dueAt) return task.title;
    const due = this.i18n.date(task.dueAt, { dateStyle: 'medium', timeStyle: 'short' });
    return `${task.title}, ${due}`;
  }

  moveTo(stageId: string): void {
    const deal = this.deal();
    if (!deal || !this.permissions.allows('deals.update')) return;
    void this.store.moveWithUndo(deal.id, stageId, 0).then((moved) => {
      if (moved) void this.load(deal.id);
    });
  }

  async complete(task: Activity): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return;
    this.completing.set(true);
    try {
      const done = await this.api.completeActivity(workspaceId, task);
      this.activities.update((items) => items.map((item) => (item.id === done.id ? done : item)));
    } catch (error) {
      this.toasts.showError(error);
    } finally {
      this.completing.set(false);
    }
  }

  private async load(dealId: string): Promise<void> {
    const workspaceId = this.workspace.id();
    if (!workspaceId) return;
    const sequence = ++this.sequence;
    this.loading.set(true);
    if (this.record()?.id !== dealId) {
      this.record.set(null);
      this.history.set([]);
      this.activities.set([]);
    }
    try {
      const [record, history, activities] = await Promise.all([
        this.api.getDeal(workspaceId, dealId),
        this.api.listDealHistory(workspaceId, dealId),
        this.api.listActivities(workspaceId, 'deal', dealId),
      ]);
      if (sequence !== this.sequence) return;
      this.record.set(record.body);
      this.history.set(history.items);
      this.activities.set(activities);
    } catch (error) {
      if (sequence === this.sequence) this.toasts.showError(error);
    } finally {
      if (sequence === this.sequence) this.loading.set(false);
    }
  }
}
