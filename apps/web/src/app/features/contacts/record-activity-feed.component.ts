import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import type { Activity } from '../../core/api/api.types';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent, type IconName } from '../../shared/icon/icon.component';
import { relativeDay } from './client-format';
import { MemberDirectory } from './member-directory';

export type ActivityDraft = {
  readonly type: Activity['type'];
  readonly title: string;
  readonly body: string | null;
};

type ComposerType = Exclude<Activity['type'], 'note'>;

const TYPE_ICONS: Record<Activity['type'], IconName> = {
  call: 'phone',
  meeting: 'users',
  task: 'activity',
  note: 'chat',
};

/** Quick note composer and the activity feed of a client record. */
@Component({
  selector: 'app-record-activity-feed',
  imports: [IconComponent],
  template: `
    @if (canCreate()) {
      <form class="composer" (submit)="submit($event)">
        <label class="visually-hidden" [for]="inputId()">{{
          i18n.t('contacts.feed.placeholder')
        }}</label>
        <textarea
          [id]="inputId()"
          rows="1"
          maxlength="4000"
          [placeholder]="i18n.t('contacts.feed.placeholder')"
          [value]="text()"
          (input)="setText($event)"
        ></textarea>
        <div class="composer-tools">
          <div role="group" [attr.aria-label]="i18n.t('contacts.feed.typeLabel')">
            @for (option of types; track option) {
              <button
                type="button"
                class="c-button c-button-ghost c-button-sm"
                [class.selected]="type() === option"
                [attr.aria-pressed]="type() === option"
                (click)="toggleType(option)"
              >
                <app-icon [name]="icon(option)" />{{ i18n.t(typeKey(option)) }}
              </button>
            }
          </div>
          <button
            type="submit"
            class="c-button"
            [disabled]="!text().trim() || saving()"
            [attr.aria-busy]="saving()"
          >
            {{ i18n.t(saving() ? 'web.form.saving' : 'common.action.save') }}
          </button>
        </div>
        @if (failed()) {
          <p class="composer-error" role="alert">{{ i18n.t('contacts.feed.saveFailed') }}</p>
        }
      </form>
    }
    @if (groups().length === 0) {
      <p class="feed-empty">{{ i18n.t('contacts.feed.empty') }}</p>
    }
    @for (group of groups(); track group.key) {
      <section class="feed-group" [attr.aria-label]="i18n.t(group.key)">
        <h3>{{ i18n.t(group.key) }}</h3>
        <ol>
          @for (activity of group.items; track activity.id) {
            <li class="activity-item">
              <span class="activity-icon">
                <app-icon [name]="icon(activity.type)" />
                <span class="visually-hidden">{{ i18n.t(typeKey(activity.type)) }}</span>
              </span>
              <div class="activity-text">
                <div class="activity-title">
                  <strong>{{ activity.title }}</strong>
                  <time class="tabular" [attr.datetime]="activity.occurredAt">{{
                    when(activity.occurredAt)
                  }}</time>
                </div>
                @if (activity.body) {
                  <p>{{ activity.body }}</p>
                }
                @if (members.name(activity.createdBy); as author) {
                  <small>{{ author }}</small>
                }
              </div>
            </li>
          }
        </ol>
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-5);
    }
    .composer {
      display: grid;
      gap: var(--space-3);
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--color-border-default);
      border-radius: var(--radius-panel);
      background: var(--color-bg-surface);
    }
    .composer:focus-within {
      border-color: var(--color-border-strong);
    }
    textarea {
      min-height: 1.25rem;
      padding: 0;
      border: 0;
      outline: none;
      resize: none;
      field-sizing: content;
      color: var(--color-text-primary);
      background: transparent;
      font-size: 0.875rem;
      line-height: 1.25rem;
    }
    textarea::placeholder {
      color: var(--color-text-tertiary);
    }
    .composer-tools,
    .composer-tools > div {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1);
    }
    .composer-tools {
      justify-content: space-between;
      gap: var(--space-2);
    }
    .composer-tools .c-button-sm {
      font-size: 0.8125rem;
      line-height: 1rem;
    }
    .composer-tools .selected {
      background: var(--color-bg-pressed);
    }
    .composer-error {
      margin: 0;
      color: var(--color-text-critical);
      font-size: 0.8125rem;
    }
    .feed-empty {
      margin: 0;
      padding-block: var(--space-4);
      color: var(--color-text-secondary);
      font-size: 0.875rem;
    }
    .feed-group h3 {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      font-weight: 500;
      line-height: 1rem;
    }
    ol {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .activity-item {
      display: flex;
      gap: var(--space-3);
      padding-block: var(--space-3);
      border-block-end: 1px solid var(--color-border-subtle);
    }
    .activity-icon {
      display: grid;
      width: var(--size-avatar-md);
      height: var(--size-avatar-md);
      flex: 0 0 auto;
      place-items: center;
      border-radius: var(--radius-xs);
      background: var(--color-bg-sunken);
    }
    .activity-icon app-icon {
      width: var(--size-icon-sm);
      height: var(--size-icon-sm);
    }
    .activity-text {
      display: grid;
      min-width: 0;
      flex: 1;
      gap: var(--space-1);
    }
    .activity-title {
      display: flex;
      align-items: flex-start;
      gap: var(--space-2);
    }
    .activity-title strong {
      min-width: 0;
      flex: 1;
      font-size: 0.875rem;
      font-weight: 500;
      line-height: 1.25rem;
      overflow-wrap: anywhere;
    }
    time {
      flex: 0 0 auto;
      color: var(--color-text-tertiary);
      font-size: 0.8125rem;
      line-height: 1.25rem;
    }
    .activity-text p {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: 0.875rem;
      line-height: 1.25rem;
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    small {
      color: var(--color-text-tertiary);
      font-size: 0.75rem;
      line-height: 1rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordActivityFeedComponent {
  readonly i18n = inject(I18nService);
  readonly members = inject(MemberDirectory);
  readonly activities = input.required<readonly Activity[]>();
  readonly canCreate = input(false);
  readonly inputId = input('record-activity-input');
  /** Saves the draft; resolves to true when the composer may clear. */
  readonly save = input<(draft: ActivityDraft) => Promise<boolean>>(() => Promise.resolve(false));
  readonly types: readonly ComposerType[] = ['call', 'meeting', 'task'];
  readonly text = signal('');
  readonly type = signal<Activity['type']>('note');
  readonly saving = signal(false);
  readonly failed = signal(false);

  readonly groups = computed(() => {
    const weekStart = startOfWeek(new Date()).getTime();
    const sorted = [...this.activities()].sort(
      (left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt),
    );
    const recent = sorted.filter((item) => Date.parse(item.occurredAt) >= weekStart);
    const earlier = sorted.filter((item) => Date.parse(item.occurredAt) < weekStart);
    return [
      { key: 'contacts.feed.thisWeek' as AppMessageKey, items: recent },
      { key: 'contacts.feed.earlier' as AppMessageKey, items: earlier },
    ].filter((group) => group.items.length > 0);
  });

  setText(event: Event): void {
    this.text.set((event.target as HTMLTextAreaElement).value);
  }

  toggleType(type: ComposerType): void {
    this.type.update((current) => (current === type ? 'note' : type));
  }

  icon(type: Activity['type']): IconName {
    return TYPE_ICONS[type];
  }

  typeKey(type: Activity['type']): AppMessageKey {
    return `activities.activity.${type}` as AppMessageKey;
  }

  when(value: string): string {
    return relativeDay(this.i18n, value, true);
  }

  async submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const text = this.text().trim();
    if (!text || this.saving()) return;
    const [first = '', ...rest] = text.split('\n');
    const title = first.trim().slice(0, 200);
    const remainder = [first.trim().slice(200), ...rest].join('\n').trim();
    this.saving.set(true);
    this.failed.set(false);
    try {
      const saved = await this.save()({ type: this.type(), title, body: remainder || null });
      this.failed.set(!saved);
      if (saved) {
        this.text.set('');
        this.type.set('note');
      }
    } finally {
      this.saving.set(false);
    }
  }
}

function startOfWeek(now: Date): Date {
  const day = (now.getDay() + 6) % 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
}
