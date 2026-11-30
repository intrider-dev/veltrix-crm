import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';

import type { NotificationItem } from '../../core/api/api.types';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent, type IconName } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import { NotificationsStore } from './notifications.store';

interface NotificationGroup {
  readonly key: string;
  readonly label: string;
  readonly items: readonly NotificationItem[];
}

const DAY_MS = 86_400_000;

@Component({
  selector: 'app-notifications-page',
  imports: [ErrorPanelComponent, IconComponent, MatButtonModule, RouterLink],
  providers: [NotificationsStore],
  templateUrl: './notifications.page.html',
  styleUrl: './notifications.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationsPage implements OnInit {
  readonly store = inject(NotificationsStore);
  readonly i18n = inject(I18nService);

  readonly unreadCount = computed(() => this.store.items().filter((item) => !item.readAt).length);

  readonly summary = computed(() => {
    const count = this.unreadCount();
    if (count === 0) return this.i18n.t('notifications.summaryNone');
    const category = new Intl.PluralRules(this.i18n.locale()).select(count);
    const supported = category === 'zero' || category === 'two' ? 'other' : category;
    const label = this.store.nextCursor() ? `${count}+` : count;
    return this.i18n.t(`notifications.summary.${supported}` as AppMessageKey, { count: label });
  });

  readonly groups = computed<readonly NotificationGroup[]>(() => {
    const today = startOfDay(new Date());
    const groups = new Map<string, NotificationItem[]>();
    for (const item of this.store.items()) {
      const day = startOfDay(new Date(item.createdAt));
      const key = String(day);
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()].map(([key, items]) => {
      const day = Number(key);
      const label =
        day === today
          ? this.i18n.t('notifications.today')
          : day === today - DAY_MS
            ? this.i18n.t('notifications.yesterday')
            : this.i18n.date(new Date(day), { day: 'numeric', month: 'long', year: 'numeric' });
      return { key, label, items };
    });
  });

  ngOnInit(): void {
    void this.store.load();
  }

  setUnread(value: boolean): void {
    this.store.unreadOnly.set(value);
    void this.store.load();
  }

  message(item: NotificationItem): string {
    const params: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(item.messageParams)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        params[key] = value;
      }
    }
    return this.i18n.t(item.messageKey as AppMessageKey, params);
  }

  meta(item: NotificationItem): string {
    return item.entityType ? this.i18n.t(`notifications.entity.${item.entityType}`) : '';
  }

  time(item: NotificationItem): string {
    return this.i18n.date(item.createdAt, { timeStyle: 'short' });
  }

  critical(item: NotificationItem): boolean {
    return item.messageKey.includes('overdue');
  }

  icon(item: NotificationItem): IconName {
    if (this.critical(item)) return 'alert';
    if (item.messageKey.includes('mention')) return 'users';
    switch (item.entityType) {
      case 'deal':
        return 'deal';
      case 'contact':
        return 'contact';
      case 'company':
        return 'building';
      case 'lead':
        return 'lead';
      case 'activity':
        return 'activity';
      default:
        return 'notification';
    }
  }

  entityLink(item: NotificationItem): string | null {
    if (!item.entityId) return null;
    if (item.entityType === 'contact') return `/contacts/${item.entityId}`;
    if (item.entityType === 'company') return `/companies/${item.entityId}`;
    if (item.entityType === 'deal') return `/deals/${item.entityId}`;
    return null;
  }
}

function startOfDay(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}
