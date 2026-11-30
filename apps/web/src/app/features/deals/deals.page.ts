import type { ElementRef, OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import type { Deal } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { focusAfterNextRender, runAfterNextRender } from '../../shared/a11y/focus-after-render';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { DealBoardComponent, type DealOpenEvent } from './deal-board.component';
import { DealCreateDialogComponent } from './deal-create-dialog.component';
import {
  compactMoney,
  isOverdue,
  pluralText,
  sortedStages,
  sumAmounts,
  todayIso,
} from './deal-format';
import { DealGanttComponent } from './deal-gantt.component';
import { DealListComponent } from './deal-list.component';
import { DealLookupService } from './deal-lookup.service';
import { DealSheetComponent } from './deal-sheet.component';
import { DealsStore, readInitialViewMode, type DealViewMode } from './deals.store';

const viewModes: readonly DealViewMode[] = ['kanban', 'list', 'gantt'];

@Component({
  selector: 'app-deals-screen',
  imports: [
    DealBoardComponent,
    DealCreateDialogComponent,
    DealGanttComponent,
    DealListComponent,
    DealSheetComponent,
    ErrorPanelComponent,
    IconComponent,
    MatMenuModule,
    RouterLink,
  ],
  providers: [DealsStore, DealLookupService],
  template: `
    <div class="l-page deals-screen" [class.sheet-open]="!!store.selectedId()">
      <header class="l-page-header">
        <div class="l-page-text">
          <h1>{{ i18n.t('sales.deal.title') }}</h1>
          @if (showSummary()) {
            <p class="summary">
              <strong>{{ summary().count }}</strong>
              @if (summary().amount; as amount) {
                {{ i18n.t('sales.deal.summary.worth') }} <strong>{{ amount }}</strong
                >,
                {{ i18n.t('sales.deal.summary.forecast') }}
                <strong>{{ summary().weighted }}</strong
                >.
              } @else {
                · {{ i18n.t('sales.deal.summary.mixedCurrencies') }}
              }
              @if (summary().partial) {
                <span class="partial">{{ i18n.t('sales.deal.summary.partial') }}</span>
              }
            </p>
            @if (overdueCount()) {
              <p class="alert">{{ overdueLine() }}</p>
            }
          } @else if (store.loading() && !store.loadedAt()) {
            <span class="skeleton summary-skeleton" aria-hidden="true"></span>
          }
        </div>
        @if (permissions.allows('deals.create')) {
          <div class="l-page-actions">
            <button
              #createTrigger
              type="button"
              class="c-button c-button-primary"
              [disabled]="store.loading() && !store.pipelines().length"
              (click)="openCreate(null)"
            >
              <app-icon name="add" />{{ i18n.t('sales.deal.add') }}
            </button>
          </div>
        }
      </header>

      @if (emptyWorkspace()) {
        <section class="empty" aria-labelledby="deals-empty-title">
          <h2 id="deals-empty-title" class="t-heading-xl">
            {{ i18n.t('sales.deal.empty.title') }}
          </h2>
          <p class="t-body-lg">{{ i18n.t('sales.deal.empty.body') }}</p>
          @if (!store.pipelines().length && permissions.allows('deal_stages.manage')) {
            <a class="c-button" routerLink="/settings/pipelines">
              <app-icon name="settings" />{{ i18n.t('settings.settings.pipelines') }}
            </a>
          }
        </section>
      } @else {
        <div class="l-toolbar deals-toolbar">
          <button
            type="button"
            class="c-button"
            [matMenuTriggerFor]="pipelineMenu"
            [attr.aria-label]="
              i18n.t('sales.deal.pipeline') + ': ' + (store.activePipeline()?.displayName ?? '')
            "
          >
            <app-icon name="kanban" />{{
              store.activePipeline()?.displayName ?? i18n.t('sales.deal.pipeline')
            }}
          </button>
          <mat-menu #pipelineMenu="matMenu">
            @for (pipeline of store.pipelines(); track pipeline.id) {
              <button mat-menu-item type="button" (click)="selectPipeline(pipeline.id)">
                {{ pipeline.displayName }}
                @if (pipeline.id === store.activePipeline()?.id) {
                  <app-icon name="check" class="menu-check" />
                }
              </button>
            }
          </mat-menu>
          <button type="button" class="c-button" [matMenuTriggerFor]="ownerMenu">
            <app-icon name="user" />{{ ownerLabel() }}
          </button>
          <mat-menu #ownerMenu="matMenu">
            <button mat-menu-item type="button" (click)="setOwner(null)">
              {{ i18n.t('sales.deal.owner.all') }}
            </button>
            @for (user of lookup.users(); track user.userId) {
              <button mat-menu-item type="button" (click)="setOwner(user.userId)">
                {{ user.displayName }}
                @if (user.userId === store.ownerId()) {
                  <app-icon name="check" class="menu-check" />
                }
              </button>
            }
          </mat-menu>
          <button
            type="button"
            class="c-button c-button-ghost"
            aria-controls="deal-filters"
            [attr.aria-expanded]="filtersOpen()"
            (click)="filtersOpen.set(!filtersOpen())"
          >
            <app-icon name="filter" />{{ i18n.t('sales.deal.filters') }}
            @if (activeFilters()) {
              <span class="filter-count">{{ activeFilters() }}</span>
            }
          </button>
          <span class="l-toolbar-spacer"></span>
          <div
            class="c-segment view-switch"
            role="group"
            [attr.aria-label]="i18n.t('sales.deal.view.switcher')"
          >
            @for (mode of viewModes; track mode) {
              <button
                type="button"
                [class.selected]="store.viewMode() === mode"
                [attr.aria-pressed]="store.viewMode() === mode"
                (click)="setView(mode)"
              >
                {{ viewLabel(mode) }}
              </button>
            }
          </div>
        </div>

        @if (filtersOpen()) {
          <form id="deal-filters" class="filter-row" role="search" (submit)="applySearch($event)">
            <label class="c-search-field">
              <app-icon name="search" />
              <span class="visually-hidden">{{ i18n.t('sales.deal.search') }}</span>
              <input
                id="deal-search"
                type="search"
                [placeholder]="i18n.t('sales.deal.search')"
                [value]="store.query()"
                (input)="store.query.set($any($event.target).value)"
              />
            </label>
            <div class="c-segment" role="group" [attr.aria-label]="i18n.t('common.field.status')">
              @for (status of statuses; track status) {
                <button
                  type="button"
                  [class.selected]="store.status() === status"
                  [attr.aria-pressed]="store.status() === status"
                  (click)="setStatus(status)"
                >
                  {{ statusLabel(status) }}
                </button>
              }
            </div>
            @if (activeFilters()) {
              <button
                type="button"
                class="c-button c-button-ghost c-button-sm"
                (click)="resetFilters()"
              >
                {{ i18n.t('sales.deal.resetFilters') }}
              </button>
            }
          </form>
        }

        <div class="workspace">
          @if (store.conflict()) {
            <section class="banner" role="alert">
              <app-icon name="alert" /><span>{{ i18n.t('web.deal.conflict') }}</span>
            </section>
          } @else if (store.error() && store.loadedAt()) {
            <section class="banner" role="alert">
              <app-icon name="alert" />
              <span>{{ staleLine() }}</span>
              <button type="button" class="retry" (click)="store.load()">
                {{ i18n.t('common.action.retry') }}
              </button>
            </section>
          } @else if (store.error()) {
            <app-error-panel [error]="store.error()" (retry)="store.load()" />
          }

          @if (store.loading() && !store.loadedAt()) {
            <div
              class="board-skeleton"
              [attr.aria-label]="i18n.t('common.app.loading')"
              aria-busy="true"
            >
              @for (lane of skeletonLanes; track $index) {
                <div class="lane">
                  <span class="skeleton title"></span>
                  <span class="skeleton caption"></span>
                  @for (card of lane; track $index) {
                    <span class="skeleton card"></span>
                  }
                </div>
              }
            </div>
          } @else if (store.activePipeline()) {
            @switch (store.viewMode()) {
              @case ('kanban') {
                <app-deal-board #board (open)="openDeal($event)" (add)="openCreate($event)" />
              }
              @case ('list') {
                <app-deal-list (open)="openDeal($event)" />
              }
              @case ('gantt') {
                <app-deal-gantt (open)="openDeal($event)" />
              }
            }
          }
        </div>
      }
    </div>

    <app-deal-sheet #sheet (closed)="closeDeal()" />

    @if (createOpen()) {
      <app-deal-create-dialog [stageId]="createStageId()" (closed)="closeCreate($event)" />
    }
  `,
  styleUrl: './deals.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DealsPage implements OnInit {
  readonly store = inject(DealsStore);
  readonly lookup = inject(DealLookupService);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  readonly viewModes = viewModes;
  readonly statuses = ['', 'open', 'won', 'lost'] as const;
  readonly skeletonLanes = [[1, 2, 3], [1, 2], [1, 2, 3, 4], [1]];
  readonly createOpen = signal(false);
  readonly createStageId = signal<string | null>(null);
  readonly filtersOpen = signal(false);
  readonly createTrigger = viewChild<ElementRef<HTMLButtonElement>>('createTrigger');
  readonly board = viewChild<DealBoardComponent>('board');
  readonly sheet = viewChild<DealSheetComponent>('sheet');
  private sheetTrigger: HTMLElement | null = null;

  readonly today = computed(() => todayIso(this.i18n.currentTimeZone()));
  readonly visibleDeals = computed(() =>
    this.store.viewMode() === 'kanban' ? this.store.deals() : this.store.listDeals(),
  );
  readonly openDeals = computed(() => this.visibleDeals().filter((deal) => deal.status === 'open'));
  readonly partial = computed(() =>
    this.store.viewMode() === 'kanban'
      ? Object.values(this.store.nextCursorByStage()).some(Boolean)
      : !!this.store.listNextCursor(),
  );
  readonly summary = computed(() => {
    const deals = this.openDeals();
    const stages = sortedStages(this.store.activePipeline());
    const probability = (deal: Deal) =>
      (stages.find((stage) => stage.id === deal.stageId)?.probability ?? 0) / 100;
    const total = sumAmounts(deals);
    const weighted = sumAmounts(deals, probability);
    return {
      count: pluralText(this.i18n, 'sales.deal.summary.open', deals.length),
      amount: total ? compactMoney(this.i18n, total.minor, total.currency) : null,
      weighted: weighted ? compactMoney(this.i18n, weighted.minor, weighted.currency) : null,
      partial: this.partial(),
    };
  });
  readonly showSummary = computed(() => !!this.store.loadedAt() && this.visibleDeals().length > 0);
  readonly overdueCount = computed(
    () => this.visibleDeals().filter((deal) => isOverdue(deal, this.today())).length,
  );
  readonly overdueLine = computed(() =>
    pluralText(this.i18n, 'sales.deal.summary.overdue', this.overdueCount()),
  );
  readonly activeFilters = computed(
    () => Number(!!this.store.query().trim()) + Number(!!this.store.status()),
  );
  readonly ready = signal(false);
  readonly emptyWorkspace = computed(
    () =>
      this.ready() &&
      !this.store.loading() &&
      !this.store.error() &&
      (!this.store.pipelines().length ||
        (!this.visibleDeals().length &&
          !this.activeFilters() &&
          !this.store.ownerId() &&
          !this.partial())),
  );
  readonly ownerLabel = computed(() => {
    const name = this.lookup.userName(this.store.ownerId());
    return this.i18n.t('sales.deal.owner.label', {
      owner: name ?? this.i18n.t('sales.deal.owner.everyone'),
    });
  });
  readonly staleLine = computed(() => {
    const at = this.store.loadedAt();
    return this.i18n.t('sales.deal.staleBoard', {
      time: at ? this.i18n.date(at.toISOString(), { timeStyle: 'short' }) : '',
    });
  });

  /**
   * Keeps `?view=` and `?deal=` in step with the screen. The URL is replaced without a router
   * navigation so the shell does not move focus to the main region on every selection.
   */
  private readonly syncUrl = effect(() => {
    const view = this.store.viewMode();
    const deal = this.store.selectedId();
    untracked(() => {
      if (this.ready()) this.writeUrl(view, deal);
    });
  });

  private readonly loadNames = effect(() => {
    const deals = this.visibleDeals();
    untracked(() => void this.lookup.ensureCompanies(deals.map((deal) => deal.companyId)));
  });

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const view = params.get('view');
    const mode = viewModes.includes(view as DealViewMode)
      ? (view as DealViewMode)
      : readInitialViewMode();
    this.store.viewMode.set(mode);
    this.store.selectedId.set(params.get('deal'));
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((next) => {
      if (!this.ready()) return;
      const nextView = next.get('view');
      if (viewModes.includes(nextView as DealViewMode) && nextView !== this.store.viewMode()) {
        void this.store.setViewMode(nextView as DealViewMode);
      }
      if (next.get('deal') !== this.store.selectedId()) this.store.selectedId.set(next.get('deal'));
    });
    void this.initialize();
  }

  async initialize(): Promise<void> {
    void this.lookup.loadUsers();
    await this.store.load();
    this.ready.set(true);
    const selected = this.store.selectedId();
    if (selected && !this.store.findDeal(selected)) this.store.selectedId.set(null);
    this.writeUrl(this.store.viewMode(), this.store.selectedId());
  }

  viewLabel(mode: DealViewMode): string {
    return this.i18n.t(
      mode === 'list'
        ? 'sales.deal.view.list'
        : mode === 'gantt'
          ? 'sales.deal.view.gantt'
          : 'sales.deal.view.kanban',
    );
  }

  statusLabel(status: (typeof this.statuses)[number]): string {
    return this.i18n.t(status ? `sales.status.${status}` : 'sales.deal.status.all');
  }

  setView(mode: DealViewMode): void {
    void this.store.setViewMode(mode);
  }

  selectPipeline(pipelineId: string): void {
    this.store.selectedId.set(null);
    this.store.setChecked([]);
    void this.store.selectPipeline(pipelineId);
  }

  setOwner(ownerId: string | null): void {
    this.store.ownerId.set(ownerId);
    void this.store.load();
  }

  setStatus(status: Deal['status'] | ''): void {
    this.store.status.set(status);
    void this.store.load();
  }

  applySearch(event: Event): void {
    event.preventDefault();
    void this.store.load();
  }

  resetFilters(): void {
    this.store.query.set('');
    this.store.status.set('');
    void this.store.load();
  }

  openDeal(event: DealOpenEvent): void {
    this.sheetTrigger = event.trigger;
    this.store.selectedId.set(event.dealId);
    runAfterNextRender(this.injector, () => {
      this.board()?.reveal(event.dealId, this.sheetWidth());
      this.sheet()?.focus();
    });
  }

  closeDeal(): void {
    const id = this.store.selectedId();
    this.store.selectedId.set(null);
    const trigger = this.sheetTrigger;
    this.sheetTrigger = null;
    focusAfterNextRender(this.injector, () => {
      if (trigger?.isConnected) return trigger;
      return id ? document.querySelector<HTMLElement>(`[data-deal-id="${id}"] .deal-link`) : null;
    });
  }

  openCreate(stageId: string | null): void {
    this.createStageId.set(stageId);
    this.createOpen.set(true);
  }

  closeCreate(created: Deal | null): void {
    this.createOpen.set(false);
    if (created && this.store.viewMode() === 'kanban') this.board()?.showStage(created.stageId);
    focusAfterNextRender(this.injector, () => this.createTrigger()?.nativeElement);
  }

  private sheetWidth(): number {
    const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return 25 * remPx;
  }

  private writeUrl(view: DealViewMode, deal: string | null): void {
    const tree = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: { view, deal },
      queryParamsHandling: 'merge',
    });
    const url = this.router.serializeUrl(tree);
    if (url !== this.location.path()) this.location.replaceState(url);
  }
}
