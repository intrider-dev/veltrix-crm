import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  effect,
  inject,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import type { Deal } from '../../core/api/api.types';
import { I18nService } from '../../core/i18n/i18n.service';
import { runAfterNextRender } from '../../shared/a11y/focus-after-render';
import type { DealOpenEvent } from './deal-board.component';
import {
  dateValue,
  dayMilliseconds,
  isOverdue,
  longDate,
  sortedStages,
  todayIso,
} from './deal-format';
import { DealLookupService } from './deal-lookup.service';
import { DealsStore } from './deals.store';

/** One day on the scale, in rem (16 px). */
const dayRem = 1;

interface GanttRow {
  readonly deal: Deal;
  readonly meta: string;
  readonly offset: number;
  readonly span: number;
  readonly point: boolean;
  readonly overdue: boolean;
  readonly label: string;
}

@Component({
  selector: 'app-deal-gantt',
  imports: [RouterLink],
  template: `
    <section class="gantt" [attr.aria-busy]="store.loading()">
      <div #scroller class="gantt-scroll">
        <div class="gantt-canvas" [style.--days]="range().days">
          <div class="scale">
            <div class="name-cell t-caption-strong">{{ i18n.t('sales.deal.column.deal') }}</div>
            <div class="weeks" aria-hidden="true">
              @for (month of months(); track month.offset) {
                <span
                  class="month t-caption-strong"
                  [style.inset-inline-start.rem]="month.offset"
                  >{{ month.label }}</span
                >
              }
              @for (week of weeks(); track week.offset) {
                <span class="tick" [style.inset-inline-start.rem]="week.offset"></span>
                <span class="week t-numeric-xs" [style.inset-inline-start.rem]="week.offset">{{
                  week.label
                }}</span>
              }
              <span
                class="today-label t-caption-strong"
                [style.inset-inline-start.rem]="todayOffset()"
                >{{ i18n.t('sales.deal.today') }}</span
              >
            </div>
          </div>
          <div class="rows">
            <div class="grid-lines" aria-hidden="true">
              @for (week of weeks(); track week.offset) {
                <span [style.inset-inline-start.rem]="week.offset"></span>
              }
              <span class="today-line" [style.inset-inline-start.rem]="todayOffset()"></span>
            </div>
            @for (row of rows(); track row.deal.id) {
              <div class="row" [attr.data-deal-id]="row.deal.id">
                <div class="name-cell">
                  <a
                    class="deal-link t-body-md-strong"
                    [routerLink]="['/deals', row.deal.id]"
                    (click)="openFrom($event, row.deal)"
                    >{{ row.deal.name }}</a
                  >
                  <span class="t-caption-md meta">{{ row.meta }}</span>
                </div>
                <div class="track">
                  <button
                    type="button"
                    class="bar"
                    [class.overdue]="row.overdue"
                    [class.point]="row.point"
                    [class.selected]="row.deal.id === store.selectedId()"
                    [style.inset-inline-start.rem]="row.offset"
                    [style.width.rem]="row.span"
                    [attr.aria-label]="row.label"
                    (click)="
                      open.emit({ dealId: row.deal.id, trigger: $any($event.currentTarget) })
                    "
                  >
                    <span class="t-numeric-xs">{{
                      i18n.money(row.deal.amountMinor, row.deal.currency)
                    }}</span>
                  </button>
                </div>
              </div>
            } @empty {
              <p class="gantt-empty">{{ i18n.t('sales.deal.list.empty') }}</p>
            }
          </div>
        </div>
      </div>
      <div class="legend t-caption-md">
        <span class="item"><span class="swatch"></span>{{ i18n.t('sales.deal.gantt.span') }}</span>
        <span class="item"
          ><span class="swatch overdue"></span>{{ i18n.t('sales.deal.gantt.overdue') }}</span
        >
        <span class="hint">{{ i18n.t('sales.deal.gantt.hint') }}</span>
      </div>
      @if (unscheduled().length) {
        <details class="unscheduled">
          <summary>{{ i18n.t('sales.deal.unscheduled') }} · {{ unscheduled().length }}</summary>
          <ul>
            @for (deal of unscheduled(); track deal.id) {
              <li>
                <a [routerLink]="['/deals', deal.id]" (click)="openFrom($event, deal)">{{
                  deal.name
                }}</a>
              </li>
            }
          </ul>
        </details>
      }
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
  `,
  styleUrl: './deal-gantt.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DealGanttComponent {
  readonly store = inject(DealsStore);
  readonly lookup = inject(DealLookupService);
  readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  readonly open = output<DealOpenEvent>();
  readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  readonly today = computed(() => todayIso(this.i18n.currentTimeZone()));
  readonly scheduled = computed(() =>
    this.store.listDeals().filter((deal) => !!deal.expectedCloseDate),
  );
  readonly unscheduled = computed(() =>
    this.store.listDeals().filter((deal) => !deal.expectedCloseDate),
  );
  /** Monday before the earliest date (or a week before today) to the Sunday after the latest. */
  readonly range = computed(() => {
    const today = dateValue(this.today());
    const starts = this.scheduled().map((deal) =>
      dateValue(deal.plannedStartDate ?? deal.expectedCloseDate!),
    );
    const ends = this.scheduled().map((deal) => dateValue(deal.expectedCloseDate!));
    const first = Math.min(today - 7 * dayMilliseconds, ...starts);
    const last = Math.max(today + 8 * 7 * dayMilliseconds, ...ends);
    const start = first - ((new Date(first).getUTCDay() + 6) % 7) * dayMilliseconds;
    const end = last + ((7 - new Date(last).getUTCDay()) % 7) * dayMilliseconds;
    return { start, days: Math.round((end - start) / dayMilliseconds) + 1 };
  });
  readonly todayOffset = computed(() => this.offsetOf(this.today()) + dayRem / 2);
  readonly weeks = computed(() => {
    const { start, days } = this.range();
    const weeks = [];
    for (let day = 0; day < days; day += 7) {
      weeks.push({
        offset: day * dayRem,
        label: new Date(start + day * dayMilliseconds).getUTCDate(),
      });
    }
    return weeks;
  });
  readonly months = computed(() => {
    const { start, days } = this.range();
    const format = new Intl.DateTimeFormat(this.i18n.locale(), { month: 'long', timeZone: 'UTC' });
    const months = [];
    for (let day = 0; day < days; day += 1) {
      const date = new Date(start + day * dayMilliseconds);
      if (day === 0 || date.getUTCDate() === 1) {
        const label = format.format(date);
        months.push({
          offset: day * dayRem,
          label: label.charAt(0).toLocaleUpperCase(this.i18n.locale()) + label.slice(1),
        });
      }
    }
    return months;
  });
  readonly rows = computed<GanttRow[]>(() => {
    const stages = sortedStages(this.store.activePipeline());
    const today = this.today();
    return [...this.scheduled()]
      .sort((left, right) =>
        (left.plannedStartDate ?? left.expectedCloseDate!).localeCompare(
          right.plannedStartDate ?? right.expectedCloseDate!,
        ),
      )
      .map((deal) => {
        const close = deal.expectedCloseDate!;
        const start =
          deal.plannedStartDate && deal.plannedStartDate <= close ? deal.plannedStartDate : close;
        const days = Math.round((dateValue(close) - dateValue(start)) / dayMilliseconds) + 1;
        const stage = stages.find((item) => item.id === deal.stageId)?.displayName ?? '';
        const company = this.lookup.companyName(deal.companyId);
        return {
          deal,
          meta: [company, stage].filter(Boolean).join(', '),
          offset: this.offsetOf(start),
          span: days * dayRem,
          point: !deal.plannedStartDate,
          overdue: isOverdue(deal, today),
          label: this.i18n.t('sales.deal.gantt.barLabel', {
            deal: deal.name,
            start: longDate(this.i18n, start),
            end: longDate(this.i18n, close),
          }),
        };
      });
  });

  private lastScrolledStart: number | null = null;
  private readonly scrollToToday = effect(() => {
    const start = this.range().start;
    if (this.lastScrolledStart === start) return;
    untracked(() =>
      runAfterNextRender(this.injector, () => {
        const scroller = this.scroller()?.nativeElement;
        if (!scroller) return;
        this.lastScrolledStart = start;
        const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        // Today sits a week from the left edge, unless every bar ended long before it.
        const ends = this.scheduled().map((deal) => this.offsetOf(deal.expectedCloseDate!));
        const today = this.offsetOf(this.today()) - 7 * dayRem;
        const latest = ends.length ? Math.max(...ends) - 28 * dayRem : today;
        const target = Math.min(today, latest) * remPx;
        scroller.scrollLeft = Math.max(target, 0);
      }),
    );
  });

  openFrom(event: MouseEvent, deal: Deal): void {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    this.open.emit({ dealId: deal.id, trigger: event.currentTarget as HTMLElement });
  }

  private offsetOf(date: string): number {
    return ((dateValue(date) - this.range().start) / dayMilliseconds) * dayRem;
  }
}
