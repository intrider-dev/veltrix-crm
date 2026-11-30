import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { Activity, Deal } from '../../core/api/api.types';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { DashboardStore, type MonthResult } from './dashboard.store';

interface TodayItem {
  readonly activity: Activity;
  readonly when: Date;
  readonly overdue: boolean;
}

interface ChartBar {
  readonly key: string;
  readonly label: string;
  readonly height: number;
  readonly value: string;
  readonly current: boolean;
  readonly future: boolean;
}

interface ChartScale {
  readonly unit: string;
  readonly ticks: readonly { readonly label: string; readonly offset: number }[];
  readonly bars: readonly ChartBar[];
  readonly empty: boolean;
}

const DAY_MS = 86_400_000;
const TODAY_LIMIT = 6;
const NEXT_STEP_LIMIT = 5;

@Component({
  selector: 'app-dashboard-page',
  imports: [ErrorPanelComponent, RouterLink],
  providers: [DashboardStore],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardPage implements OnInit {
  readonly store = inject(DashboardStore);
  readonly i18n = inject(I18nService);

  private readonly now = computed(() => this.store.loadedAt() ?? new Date());

  readonly monthName = computed(() => {
    const name = new Intl.DateTimeFormat(this.i18n.locale(), { month: 'long' }).format(this.now());
    return name.charAt(0).toLocaleUpperCase(this.i18n.locale()) + name.slice(1);
  });

  readonly currentMonth = computed<MonthResult | null>(() => this.store.months()?.at(-1) ?? null);

  readonly summary = computed(() => {
    const dashboard = this.store.dashboard();
    if (!dashboard) return '';
    const month = this.currentMonth();
    if (!month) {
      return this.i18n.t('dashboard.overview.summaryPipeline', {
        pipeline: this.money(dashboard.openPipelineMinor),
        weighted: this.money(dashboard.weightedForecastMinor),
      });
    }
    const now = this.now();
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = lastDay - now.getDate();
    const won = this.money(month.wonValueMinor);
    if (daysLeft === 0) {
      return this.i18n.t('dashboard.overview.summaryLastDay', { month: this.monthName(), won });
    }
    return this.i18n.t('dashboard.overview.summary', {
      month: this.monthName(),
      won,
      days: this.plural('dashboard.overview.days', daysLeft),
    });
  });

  readonly overdueDeals = computed<readonly Deal[]>(() => {
    const today = this.isoDate(this.now());
    return this.store
      .openDeals()
      .filter((deal) => deal.expectedCloseDate && deal.expectedCloseDate < today)
      .sort((left, right) =>
        (left.expectedCloseDate ?? '').localeCompare(right.expectedCloseDate ?? ''),
      );
  });

  readonly alert = computed(() => {
    const deals = this.overdueDeals();
    if (deals.length > 0) {
      const currency = this.currency();
      const amount = deals
        .filter((deal) => deal.currency === currency)
        .reduce((total, deal) => total + deal.amountMinor, 0);
      const line = this.plural('dashboard.overview.overdueDeals', deals.length, {
        amount: this.money(amount),
      });
      return this.store.openDealsPartial()
        ? `${line} ${this.i18n.t('dashboard.overview.overdueDealsPartial', {
            count: this.store.openDeals().length,
          })}`
        : line;
    }
    const overdueTasks = this.store.dashboard()?.overdueTasks ?? 0;
    return overdueTasks > 0 ? this.plural('dashboard.overview.overdueTasks', overdueTasks) : '';
  });

  readonly meter = computed(() => {
    const dashboard = this.store.dashboard();
    const month = this.currentMonth();
    if (!dashboard || !month) return null;
    const won = month.wonValueMinor;
    const forecast = dashboard.weightedForecastMinor;
    const total = won + forecast;
    return {
      won,
      forecast,
      total,
      wonWidth: total > 0 ? (won / total) * 100 : 0,
      forecastWidth: total > 0 ? (forecast / total) * 100 : 0,
    };
  });

  readonly chart = computed<ChartScale | null>(() => {
    const months = this.store.months();
    if (!months) return null;
    const year = this.now().getFullYear();
    const maximum = Math.max(...months.map((month) => month.wonValueMinor), 0);
    const step = niceStep(maximum / 4);
    const top = step * 4;
    const monthFormat = new Intl.DateTimeFormat(this.i18n.locale(), { month: 'short' });
    const majorTop = top / 100;
    const divisor = majorTop >= 1_000_000 ? 1_000_000 : majorTop >= 10_000 ? 1_000 : 1;
    const numberFormat = new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 1 });
    const axisValue = (minor: number) => numberFormat.format(minor / 100 / divisor);
    const bars: ChartBar[] = Array.from({ length: 12 }, (_, index) => {
      const month = months[index];
      const label = monthFormat
        .format(new Date(year, index, 1))
        .replace('.', '')
        .slice(0, 3);
      if (!month) {
        return { key: `m${index}`, label, height: 0, value: '', current: false, future: true };
      }
      return {
        key: `m${index}`,
        label,
        height: top > 0 ? (month.wonValueMinor / top) * 100 : 0,
        value: axisValue(month.wonValueMinor),
        current: month.current,
        future: false,
      };
    });
    const ticks = top > 0 ? [1, 2, 3, 4].map((tick) => tick * step) : [];
    const unit =
      divisor === 1_000_000
        ? this.i18n.t('dashboard.overview.unitMillion')
        : divisor === 1_000
          ? this.i18n.t('dashboard.overview.unitThousand')
          : '';
    return {
      bars,
      empty: maximum === 0,
      unit: [unit, this.currencySymbol()].filter(Boolean).join(' '),
      ticks: ticks.map((value) => ({
        label: axisValue(value),
        offset: (value / top) * 100,
      })),
    };
  });

  readonly todayItems = computed<readonly TodayItem[]>(() => {
    const now = this.now();
    const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    return this.store
      .activities()
      .filter((activity) => activity.status === 'open' && activity.type !== 'note')
      .map((activity) => {
        const value = activity.dueAt ?? (activity.type === 'task' ? null : activity.occurredAt);
        return value ? { activity, when: new Date(value) } : null;
      })
      .filter((item): item is { activity: Activity; when: Date } => {
        return item !== null && item.when.getTime() < endOfDay;
      })
      .map((item) => ({ ...item, overdue: item.when.getTime() < now.getTime() }))
      .sort((left, right) => left.when.getTime() - right.when.getTime());
  });

  readonly visibleToday = computed(() => this.todayItems().slice(0, TODAY_LIMIT));
  readonly visibleDeals = computed(() => this.overdueDeals().slice(0, NEXT_STEP_LIMIT));

  ngOnInit(): void {
    void this.store.load();
  }

  currency(): string {
    return this.store.dashboard()?.currency ?? 'USD';
  }

  /** Large sums read as "2.9M"; smaller ones keep cents only when they have them. */
  money(minor: number): string {
    if (Math.abs(minor) >= 1_000_000) return this.compactMoney(minor);
    return wholeMoney(this.i18n.locale(), minor, this.currency());
  }

  currencySymbol(): string {
    return (
      new Intl.NumberFormat(this.i18n.locale(), {
        style: 'currency',
        currency: this.currency(),
        currencyDisplay: 'narrowSymbol',
      })
        .formatToParts(0)
        .find((part) => part.type === 'currency')?.value ?? this.currency()
    );
  }

  compactMoney(minor: number): string {
    return new Intl.NumberFormat(this.i18n.locale(), {
      style: 'currency',
      currency: this.currency(),
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(minor / 100);
  }

  taskCount(count: number): string {
    return this.plural('dashboard.overview.taskCount', count);
  }

  dealCount(count: number): string {
    return this.plural('dashboard.overview.dealCount', count);
  }

  wonDeals(count: number): string {
    if (count === 0) return this.i18n.t('dashboard.overview.wonNone');
    return this.plural('dashboard.overview.wonDeals', count);
  }

  updatedAt(): string {
    const loadedAt = this.store.loadedAt();
    return loadedAt
      ? this.i18n.t('dashboard.overview.updatedAt', {
          time: this.i18n.date(loadedAt, { timeStyle: 'short' }),
        })
      : '';
  }

  todayMeta(item: TodayItem): string {
    if (item.overdue) return this.overdueLabel(item.when);
    const time = this.i18n.date(item.when, { timeStyle: 'short' });
    return item.activity.location ? `${time}, ${item.activity.location}` : time;
  }

  closeDate(deal: Deal): string {
    const date = new Date(`${deal.expectedCloseDate}T12:00:00`);
    const sameYear = date.getFullYear() === this.now().getFullYear();
    return this.i18n.t('dashboard.overview.closeWas', {
      date: this.i18n.date(date, {
        day: 'numeric',
        month: 'long',
        ...(sameYear ? {} : { year: 'numeric' }),
      }),
    });
  }

  dealMoney(deal: Deal): string {
    return wholeMoney(this.i18n.locale(), deal.amountMinor, deal.currency);
  }

  private overdueLabel(when: Date): string {
    const now = this.now();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const day = new Date(when.getFullYear(), when.getMonth(), when.getDate()).getTime();
    const days = Math.round((today - day) / DAY_MS);
    if (days <= 0) {
      return this.i18n.t('dashboard.overview.overdueSince', {
        time: this.i18n.date(when, { timeStyle: 'short' }),
      });
    }
    if (days === 1) return this.i18n.t('dashboard.overview.overdueYesterday');
    return this.plural('dashboard.overview.overdueDays', days);
  }

  private plural(
    base: string,
    count: number,
    params: Readonly<Record<string, string | number>> = {},
  ): string {
    const category = new Intl.PluralRules(this.i18n.locale()).select(count);
    const supported = category === 'zero' || category === 'two' ? 'other' : category;
    return this.i18n.t(`${base}.${supported}` as AppMessageKey, { count, ...params });
  }

  private isoDate(value: Date): string {
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${month}-${day}`;
  }
}

function wholeMoney(locale: string, minor: number, currency: string): string {
  const digits = minor % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 100);
}

/** Rounds a raw axis step up to 1, 2 or 5 times a power of ten. */
function niceStep(raw: number): number {
  if (raw <= 0) return 0;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * power;
}
