import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

import type { PeriodReport } from '../../core/api/api.types';
import { Permissions } from '../../core/auth/permissions';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { ReportsStore } from './reports.store';

type Period = 7 | 30 | 90 | 365;

interface BarRow {
  readonly key: string;
  readonly name: string;
  readonly count: number;
  readonly width: number;
  readonly end: string;
}

@Component({
  selector: 'app-reports-page',
  imports: [ErrorPanelComponent, IconComponent, MatButtonModule],
  providers: [ReportsStore],
  templateUrl: './reports.page.html',
  styleUrl: './reports.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportsPage implements OnInit {
  readonly store = inject(ReportsStore);
  readonly i18n = inject(I18nService);
  readonly permissions = inject(Permissions);
  readonly periods: readonly Period[] = [7, 30, 90, 365];

  readonly summary = computed(() => {
    const report = this.store.report();
    if (!report) return '';
    return this.i18n.t('reports.summary', {
      period: this.i18n.t(this.summaryKey(this.store.periodDays())),
      leads: report.overview.leadCount,
      won: report.overview.wonCount,
      value: this.money(report.overview.wonValueMinor),
    });
  });

  readonly funnel = computed<readonly BarRow[]>(() => {
    const overview = this.store.report()?.overview;
    if (!overview || overview.leadCount === 0) return [];
    const maximum = Math.max(overview.leadCount, 1);
    return [
      {
        key: 'leads',
        name: this.i18n.t('reports.funnel.leads'),
        count: overview.leadCount,
        width: 100,
        end: '-',
      },
      {
        key: 'converted',
        name: this.i18n.t('reports.funnel.converted'),
        count: overview.convertedLeadCount,
        width: (overview.convertedLeadCount / maximum) * 100,
        end: this.percent(overview.conversionRate),
      },
    ];
  });

  readonly funnelInsight = computed(() => {
    const overview = this.store.report()?.overview;
    if (!overview || overview.leadCount === 0) return '';
    return this.i18n.t('reports.funnelInsight', {
      rate: this.percent(1 - overview.conversionRate),
    });
  });

  readonly stages = computed<readonly BarRow[]>(() => {
    const report = this.store.report();
    if (!report) return [];
    const maximum = this.store.maxStageValue();
    return report.dealsByStage.map((stage) => ({
      key: stage.stageId,
      name: stage.stageName,
      count: stage.dealCount,
      width: (stage.amountMinor / maximum) * 100,
      end: this.compactMoney(stage.amountMinor),
    }));
  });

  readonly owners = computed(() => {
    const report = this.store.report();
    if (!report) return [];
    const total = report.dealsByOwner.reduce((sum, owner) => sum + owner.amountMinor, 0);
    return report.dealsByOwner.map((owner) => {
      const name = owner.ownerName || this.i18n.t('reports.ownerUnassigned');
      return {
        key: owner.ownerId ?? name,
        name,
        initials: initials(name),
        amount: this.compactMoney(owner.amountMinor),
        share: total > 0 ? this.percent(owner.amountMinor / total, 0) : '-',
        deals: owner.dealCount,
        won: owner.wonCount,
      };
    });
  });

  readonly figures = computed(() => {
    const overview = this.store.report()?.overview;
    if (!overview) return [];
    const closed = overview.wonCount + overview.lostCount;
    return [
      {
        key: 'average',
        label: this.i18n.t('reports.averageDeal'),
        value:
          overview.wonCount > 0
            ? this.money(Math.round(overview.wonValueMinor / overview.wonCount))
            : '-',
      },
      {
        key: 'conversion',
        label: this.i18n.t('reports.conversion'),
        value: overview.leadCount > 0 ? this.percent(overview.conversionRate) : '-',
      },
      {
        key: 'winRate',
        label: this.i18n.t('reports.winRate'),
        value: closed > 0 ? this.percent(overview.wonCount / closed) : '-',
      },
      {
        key: 'wonLost',
        label: this.i18n.t('reports.wonLost'),
        value: `${overview.wonCount} / ${overview.lostCount}`,
      },
      {
        key: 'activities',
        label: this.i18n.t('reports.activities'),
        value: String(overview.activityCount),
      },
    ];
  });

  readonly activityMax = computed(() =>
    Math.max(1, ...(this.store.report()?.activities.map((day) => day.count) ?? [1])),
  );

  ngOnInit(): void {
    if (this.permissions.allows('reports.read')) void this.store.load(true);
  }

  periodKey(days: Period): `reports.period.${Period}` {
    return `reports.period.${days}`;
  }

  summaryKey(days: number): `reports.summaryPeriod.${Period}` {
    const period = (this.periods as readonly number[]).includes(days) ? (days as Period) : 30;
    return `reports.summaryPeriod.${period}`;
  }

  money(minor: number): string {
    const digits = minor % 100 === 0 ? 0 : 2;
    return new Intl.NumberFormat(this.i18n.locale(), {
      style: 'currency',
      currency: this.store.currency(),
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(minor / 100);
  }

  compactMoney(minor: number): string {
    return new Intl.NumberFormat(this.i18n.locale(), {
      style: 'currency',
      currency: this.store.currency(),
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(minor / 100);
  }

  percent(value: number, digits = 1): string {
    return new Intl.NumberFormat(this.i18n.locale(), {
      style: 'percent',
      maximumFractionDigits: digits,
    }).format(value);
  }

  activityHeight(count: number): number {
    return Math.max(2, (count / this.activityMax()) * 100);
  }

  exportCsv(report: PeriodReport): void {
    const currency = this.store.currency();
    const rows: (string | number)[][] = [
      [
        this.i18n.t('reports.csv.section'),
        this.i18n.t('reports.csv.name'),
        this.i18n.t('reports.csv.count'),
        this.i18n.t('reports.csv.amount'),
        this.i18n.t('reports.csv.currency'),
      ],
      [
        this.i18n.t('reports.funnel'),
        this.i18n.t('reports.funnel.leads'),
        report.overview.leadCount,
        '',
        '',
      ],
      [
        this.i18n.t('reports.funnel'),
        this.i18n.t('reports.funnel.converted'),
        report.overview.convertedLeadCount,
        '',
        '',
      ],
      [
        this.i18n.t('reports.figures'),
        this.i18n.t('reports.won'),
        report.overview.wonCount,
        report.overview.wonValueMinor / 100,
        currency,
      ],
      ...report.dealsByStage.map((stage) => [
        this.i18n.t('reports.dealsByStage'),
        stage.stageName,
        stage.dealCount,
        stage.amountMinor / 100,
        currency,
      ]),
      ...report.dealsByOwner.map((owner) => [
        this.i18n.t('reports.dealsByOwner'),
        owner.ownerName || this.i18n.t('reports.ownerUnassigned'),
        owner.dealCount,
        owner.amountMinor / 100,
        currency,
      ]),
      ...report.activities.map((day) => [
        this.i18n.t('reports.activityTrend'),
        day.date,
        day.count,
        '',
        '',
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `report-${report.period.start.slice(0, 10)}-${report.period.end.slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase())
    .join('');
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
