import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';

import type { Deal } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import type { DealOpenEvent } from './deal-board.component';
import {
  initials,
  isOverdue,
  longDate,
  pluralText,
  sortedStages,
  sumAmounts,
  todayIso,
} from './deal-format';
import { DealLookupService } from './deal-lookup.service';
import { DealsStore } from './deals.store';

type SortKey = 'amount' | 'close';

@Component({
  selector: 'app-deal-list',
  imports: [IconComponent, MatMenuModule, RouterLink],
  template: `
    <section class="deal-list" [attr.aria-busy]="store.loading()">
      <table>
        <caption class="visually-hidden">
          {{
            i18n.t('sales.deal.view.list')
          }}
        </caption>
        <colgroup>
          <col class="col-check" />
          <col />
          <col class="col-stage" />
          <col class="col-amount" />
          <col class="col-owner" />
          <col class="col-close" />
          <col class="col-more" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              <input
                type="checkbox"
                [checked]="allChecked()"
                [indeterminate]="someChecked()"
                [disabled]="!rows().length"
                [attr.aria-label]="i18n.t('sales.deal.selectAll')"
                (change)="toggleAll($any($event.target).checked)"
              />
            </th>
            <th scope="col">{{ i18n.t('sales.deal.column.deal') }}</th>
            <th scope="col">{{ i18n.t('sales.deal.stage') }}</th>
            <th scope="col" class="end" [attr.aria-sort]="ariaSort('amount')">
              <button type="button" class="sort" (click)="sortBy('amount')">
                {{ i18n.t('sales.deal.amount') }}<app-icon name="arrowDownUp" />
              </button>
            </th>
            <th scope="col">{{ i18n.t('common.field.owner') }}</th>
            <th scope="col" [attr.aria-sort]="ariaSort('close')">
              <button type="button" class="sort" (click)="sortBy('close')">
                {{ i18n.t('sales.deal.close') }}<app-icon name="arrowDownUp" />
              </button>
            </th>
            <th scope="col">
              <span class="visually-hidden">{{ i18n.t('sales.deal.moreActions') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          @for (deal of rows(); track deal.id) {
            <tr
              [class.selected]="deal.id === store.selectedId() || isChecked(deal.id)"
              [class.overdue]="overdue(deal)"
              [attr.data-deal-id]="deal.id"
              (click)="openRow($event, deal)"
            >
              <td>
                <input
                  type="checkbox"
                  [checked]="isChecked(deal.id)"
                  [attr.aria-label]="i18n.t('sales.deal.selectDeal', { deal: deal.name })"
                  (click)="$event.stopPropagation()"
                  (change)="store.toggleChecked(deal.id, $any($event.target).checked)"
                />
              </td>
              <td>
                <div class="stack">
                  <a class="deal-link" [routerLink]="['/deals', deal.id]">{{ deal.name }}</a>
                  <span class="t-caption-md sub">{{ lookup.companyName(deal.companyId) }}</span>
                </div>
              </td>
              <td>
                <div class="stage-cell">
                  <span>{{ stageName(deal.stageId) }}</span>
                  <span class="steps" aria-hidden="true">
                    @for (stage of stages(); track stage.id; let index = $index) {
                      <span
                        [class.done]="index < stageIndex(deal.stageId)"
                        [class.current]="index === stageIndex(deal.stageId)"
                      ></span>
                    }
                  </span>
                </div>
              </td>
              <td class="end t-numeric-md">{{ i18n.money(deal.amountMinor, deal.currency) }}</td>
              <td>
                @if (lookup.userName(deal.ownerId); as owner) {
                  <span class="owner">
                    <span class="c-avatar" aria-hidden="true">{{ initialsOf(owner) }}</span>
                    <span class="name">{{ owner }}</span>
                  </span>
                }
              </td>
              <td class="close">
                @if (deal.expectedCloseDate) {
                  <time [attr.datetime]="deal.expectedCloseDate">
                    @if (overdue(deal)) {
                      <app-icon name="alert" />
                    }
                    {{ longDateOf(deal.expectedCloseDate) }}
                  </time>
                }
              </td>
              <td>
                <button
                  type="button"
                  class="icon-button"
                  [matMenuTriggerFor]="rowMenu"
                  [matMenuTriggerData]="{ deal: deal }"
                  [attr.aria-label]="i18n.t('sales.deal.moreActionsFor', { deal: deal.name })"
                  (click)="$event.stopPropagation()"
                >
                  <app-icon name="ellipsis" />
                </button>
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="7" class="table-empty">{{ i18n.t('sales.deal.list.empty') }}</td>
            </tr>
          }
        </tbody>
      </table>
      @if (store.listNextCursor()) {
        <button
          type="button"
          class="c-button c-button-ghost load-more"
          (click)="store.loadMoreList()"
        >
          {{ i18n.t('sales.deal.loadMore') }}
        </button>
      }
    </section>

    <mat-menu #rowMenu="matMenu" xPosition="before">
      <ng-template matMenuContent let-deal="deal">
        <button mat-menu-item type="button" (click)="open.emit({ dealId: deal.id, trigger: null })">
          {{ i18n.t('sales.deal.preview.open') }}
        </button>
        <a mat-menu-item [routerLink]="['/deals', deal.id]">{{
          i18n.t('sales.deal.preview.details')
        }}</a>
        @if (permissions.allows('deals.update')) {
          <hr />
          <span class="menu-label">{{ i18n.t('sales.deal.move') }}</span>
          @for (stage of stages(); track stage.id) {
            <button
              mat-menu-item
              type="button"
              [disabled]="stage.id === deal.stageId"
              (click)="store.moveWithUndo(deal.id, stage.id, 0)"
            >
              {{ stage.displayName }}
            </button>
          }
        }
      </ng-template>
    </mat-menu>

    @if (checked().length) {
      <div class="bulk-bar" role="toolbar" [attr.aria-label]="i18n.t('sales.deal.bulk.label')">
        @if (confirmDelete()) {
          <span class="count">{{ deleteQuestion() }}</span>
          <span class="divider" aria-hidden="true"></span>
          <button type="button" class="action danger" (click)="deleteChecked()">
            <app-icon name="trash" />{{ i18n.t('common.action.delete') }}
          </button>
          <button type="button" class="action" (click)="confirmDelete.set(false)">
            {{ i18n.t('common.action.cancel') }}
          </button>
        } @else if (dateOpen()) {
          <label class="count" for="bulk-close-date">{{
            i18n.t('sales.deal.bulk.closeDate')
          }}</label>
          <input
            id="bulk-close-date"
            type="date"
            class="date-input"
            [value]="bulkDate()"
            (input)="bulkDate.set($any($event.target).value)"
          />
          <button type="button" class="action" [disabled]="!bulkDate()" (click)="applyDate()">
            {{ i18n.t('sales.deal.bulk.apply') }}
          </button>
          <button type="button" class="action" (click)="dateOpen.set(false)">
            {{ i18n.t('common.action.cancel') }}
          </button>
        } @else {
          <span class="count" aria-live="polite">{{ selectionLabel() }}</span>
          <span class="divider" aria-hidden="true"></span>
          @if (permissions.allows('deals.update')) {
            <button type="button" class="action" [matMenuTriggerFor]="stageMenu">
              {{ i18n.t('sales.deal.bulk.stage') }}
            </button>
            <button type="button" class="action" [matMenuTriggerFor]="ownerMenu">
              {{ i18n.t('common.field.owner') }}
            </button>
            <button type="button" class="action" (click)="dateOpen.set(true)">
              {{ i18n.t('sales.deal.bulk.closeDate') }}
            </button>
          }
          @if (permissions.allows('deals.delete')) {
            <button type="button" class="action danger" (click)="confirmDelete.set(true)">
              <app-icon name="trash" />{{ i18n.t('common.action.delete') }}
            </button>
          }
        }
        <button
          type="button"
          class="clear"
          [attr.aria-label]="i18n.t('sales.deal.bulk.clear')"
          (click)="clear()"
        >
          <app-icon name="close" />
        </button>
      </div>
    }

    <mat-menu #stageMenu="matMenu" yPosition="above">
      @for (stage of stages(); track stage.id) {
        <button mat-menu-item type="button" (click)="moveChecked(stage.id)">
          {{ stage.displayName }}
        </button>
      }
    </mat-menu>
    <mat-menu #ownerMenu="matMenu" yPosition="above">
      @for (user of lookup.users(); track user.userId) {
        <button mat-menu-item type="button" (click)="assignChecked(user.userId)">
          {{ user.displayName }}
        </button>
      }
    </mat-menu>
  `,
  styleUrl: './deal-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DealListComponent {
  readonly store = inject(DealsStore);
  readonly lookup = inject(DealLookupService);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly open = output<DealOpenEvent>();

  readonly sort = signal<{ key: SortKey; direction: 1 | -1 } | null>(null);
  readonly confirmDelete = signal(false);
  readonly dateOpen = signal(false);
  readonly bulkDate = signal('');
  readonly today = computed(() => todayIso(this.i18n.currentTimeZone()));
  readonly stages = computed(() => sortedStages(this.store.activePipeline()));
  readonly rows = computed(() => {
    const deals = [...this.store.listDeals()];
    const sort = this.sort();
    if (!sort) return deals;
    return deals.sort((left, right) => {
      const value =
        sort.key === 'amount'
          ? left.amountMinor - right.amountMinor
          : (left.expectedCloseDate ?? '9999').localeCompare(right.expectedCloseDate ?? '9999');
      return value * sort.direction;
    });
  });
  readonly checked = computed(() =>
    this.rows().filter((deal) => this.store.checkedIds().has(deal.id)),
  );
  readonly allChecked = computed(
    () => this.rows().length > 0 && this.checked().length === this.rows().length,
  );
  readonly someChecked = computed(() => this.checked().length > 0 && !this.allChecked());
  readonly selectionLabel = computed(() => {
    const deals = this.checked();
    const total = sumAmounts(deals);
    const count = pluralText(this.i18n, 'sales.deal.bulk.selected', deals.length);
    return total
      ? this.i18n.t('sales.deal.bulk.selectedWorth', {
          count,
          amount: this.i18n.money(total.minor, total.currency),
        })
      : count;
  });
  readonly deleteQuestion = computed(() =>
    pluralText(this.i18n, 'sales.deal.bulk.deleteQuestion', this.checked().length),
  );

  isChecked(dealId: string): boolean {
    return this.store.checkedIds().has(dealId);
  }

  overdue(deal: Deal): boolean {
    return isOverdue(deal, this.today());
  }

  initialsOf(name: string): string {
    return initials(name);
  }

  longDateOf(date: string): string {
    return longDate(this.i18n, date);
  }

  stageIndex(stageId: string): number {
    return this.stages().findIndex((stage) => stage.id === stageId);
  }

  stageName(stageId: string): string {
    return this.stages().find((stage) => stage.id === stageId)?.displayName ?? '—';
  }

  sortBy(key: SortKey): void {
    const current = this.sort();
    this.sort.set({ key, direction: current?.key === key && current.direction === -1 ? 1 : -1 });
  }

  ariaSort(key: SortKey): 'ascending' | 'descending' | 'none' {
    const current = this.sort();
    if (current?.key !== key) return 'none';
    return current.direction === 1 ? 'ascending' : 'descending';
  }

  toggleAll(checked: boolean): void {
    this.store.setChecked(checked ? this.rows().map((deal) => deal.id) : []);
  }

  openRow(event: MouseEvent, deal: Deal): void {
    const link = (event.target as HTMLElement).closest('a');
    if (link && (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)) return;
    event.preventDefault();
    const row = event.currentTarget as HTMLElement;
    this.open.emit({ dealId: deal.id, trigger: row.querySelector<HTMLElement>('.deal-link') });
  }

  clear(): void {
    this.store.setChecked([]);
    this.confirmDelete.set(false);
    this.dateOpen.set(false);
  }

  async moveChecked(stageId: string): Promise<void> {
    await this.store.bulkMove(this.ids(), stageId);
  }

  async assignChecked(userId: string): Promise<void> {
    await this.store.bulkUpdate(this.ids(), { ownerId: userId });
  }

  async applyDate(): Promise<void> {
    const date = this.bulkDate();
    if (!date) return;
    await this.store.bulkUpdate(this.ids(), { expectedCloseDate: date });
    this.dateOpen.set(false);
  }

  async deleteChecked(): Promise<void> {
    const ids = this.ids();
    await this.store.bulkDelete(ids);
    this.confirmDelete.set(false);
    this.store.setChecked(ids.filter((id) => this.store.findDeal(id)));
  }

  private ids(): string[] {
    return this.checked().map((deal) => deal.id);
  }
}
