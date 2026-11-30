import type { OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';

import type {
  AutomationActionType,
  AutomationComparator,
  AutomationCondition,
  AutomationEntity,
  AutomationRule,
  AutomationRuleInput,
  AutomationTrigger,
} from '../../core/api/api.types';
import type { AppMessageKey } from '../../core/i18n/app-message-key';
import { I18nService } from '../../core/i18n/i18n.service';
import { parseJsonObject } from '../../shared/forms/feature-validation';
import { IconComponent } from '../../shared/icon/icon.component';
import { ErrorPanelComponent } from '../../shared/state/error-panel.component';
import {
  AUTOMATION_ACTIONS,
  AUTOMATION_COMPARATORS,
  AUTOMATION_ENTITIES,
  AUTOMATION_TRIGGERS,
} from './automation-options';
import { AutomationsStore } from './automations.store';

interface ConditionDraft {
  readonly id: number;
  readonly field: string;
  readonly operator: AutomationComparator;
  readonly value: string;
}

interface ActionDraft {
  readonly id: number;
  readonly type: AutomationActionType;
  readonly params: string;
}

type ConditionMode = 'all' | 'any';

/** Mirrors the server rule for condition field names. */
const FIELD_NAME = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){0,3}$/;

const NUMERIC: readonly AutomationComparator[] = [
  'greater_than',
  'greater_or_equal',
  'less_than',
  'less_or_equal',
];

@Component({
  selector: 'app-automation-editor',
  imports: [ErrorPanelComponent, IconComponent, MatButtonModule, MatSelectModule],
  templateUrl: './automation-editor.component.html',
  styleUrl: './automation-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationEditorComponent implements OnInit {
  readonly store = inject(AutomationsStore);
  readonly i18n = inject(I18nService);

  /** The rule being edited; null creates a new rule. */
  readonly rule = input<AutomationRule | null>(null);
  readonly closed = output<void>();

  readonly triggers = AUTOMATION_TRIGGERS;
  readonly entities = AUTOMATION_ENTITIES;
  readonly comparators = AUTOMATION_COMPARATORS;
  readonly actionTypes = AUTOMATION_ACTIONS;

  readonly name = signal('');
  readonly trigger = signal<AutomationTrigger>('record_created');
  readonly entityType = signal<AutomationEntity>('lead');
  readonly mode = signal<ConditionMode>('all');
  readonly conditions = signal<readonly ConditionDraft[]>([]);
  readonly actions = signal<readonly ActionDraft[]>([]);
  readonly rateLimit = signal(100);
  readonly submitted = signal(false);
  private nextId = 1;

  readonly nameInvalid = computed(() => this.name().trim().length === 0);
  readonly rateInvalid = computed(() => {
    const value = this.rateLimit();
    return !Number.isInteger(value) || value < 1 || value > 10_000;
  });
  readonly conditionsInvalid = computed(() =>
    this.conditions().some((item) => this.fieldInvalid(item) || !item.value.trim()),
  );
  readonly invalidActions = computed(
    () =>
      new Set(
        this.actions()
          .filter((item) => !parseJsonObject(item.params))
          .map((item) => item.id),
      ),
  );
  readonly invalid = computed(
    () =>
      this.nameInvalid() ||
      this.rateInvalid() ||
      this.conditionsInvalid() ||
      this.actions().length === 0 ||
      this.invalidActions().size > 0,
  );

  readonly title = computed(() => this.rule()?.name || this.i18n.t('automations.add'));

  readonly summary = computed(() => {
    const rule = this.rule();
    if (!rule) return this.i18n.t('automations.editor.summaryNew');
    return this.i18n.t(
      rule.enabled ? 'automations.editor.summaryOn' : 'automations.editor.summaryOff',
    );
  });

  readonly conditionTitle = computed(() => {
    if (this.conditions().length === 0) return this.i18n.t('automations.if.none');
    return this.i18n.t(this.mode() === 'any' ? 'automations.if.any' : 'automations.if.all');
  });

  readonly actionTitle = computed(() => {
    const count = this.actions().length;
    const category = new Intl.PluralRules(this.i18n.locale()).select(count);
    const supported = category === 'zero' || category === 'two' ? 'other' : category;
    return this.i18n.t(`automations.do.count.${supported}` as AppMessageKey, { count });
  });

  readonly meta = computed(() => {
    const rule = this.rule();
    if (!rule) return '';
    const format = { dateStyle: 'medium', timeStyle: 'short' } as const;
    return this.i18n.t('automations.editor.meta', {
      created: this.i18n.date(rule.createdAt, format),
      updated: this.i18n.date(rule.updatedAt, format),
    });
  });

  ngOnInit(): void {
    const rule = this.rule();
    if (!rule) {
      this.conditions.set([this.condition('status', 'equals', 'new')]);
      this.actions.set([
        this.action(
          'create_task',
          '{"titleKey":"activities.activity.task","dueInHours":24,"priority":"normal"}',
        ),
      ]);
      return;
    }
    this.name.set(rule.name);
    this.trigger.set(rule.trigger);
    this.entityType.set(rule.entityType);
    this.rateLimit.set(rule.rateLimitPerHour);
    const { mode, items } = flattenConditions(rule.conditions);
    this.mode.set(mode);
    this.conditions.set(
      items.map((item) => this.condition(item.field ?? '', item.operator ?? 'equals', item.value)),
    );
    this.actions.set(
      rule.actions.map((item) => this.action(item.type, JSON.stringify(item.params ?? {}))),
    );
  }

  fieldInvalid(item: ConditionDraft): boolean {
    return !FIELD_NAME.test(item.field.trim());
  }

  triggerKey(value: AutomationTrigger): AppMessageKey {
    return `automations.trigger.${value}`;
  }

  entityKey(value: AutomationEntity): AppMessageKey {
    return `automations.entity.${value}`;
  }

  comparatorKey(value: AutomationComparator): AppMessageKey {
    return `automations.comparator.${value}`;
  }

  actionKey(value: AutomationActionType): AppMessageKey {
    return `automations.action.${value}`;
  }

  inputValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  updateCondition(id: number, patch: Partial<Omit<ConditionDraft, 'id'>>): void {
    this.conditions.update((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  addCondition(): void {
    this.conditions.update((items) => [...items, this.condition('', 'equals', '')]);
  }

  removeCondition(id: number): void {
    this.conditions.update((items) => items.filter((item) => item.id !== id));
  }

  updateAction(id: number, patch: Partial<Omit<ActionDraft, 'id'>>): void {
    this.actions.update((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  addAction(): void {
    this.actions.update((items) => [...items, this.action('create_notification', '{}')]);
  }

  removeAction(id: number): void {
    this.actions.update((items) => items.filter((item) => item.id !== id));
  }

  toggleEnabled(): void {
    const rule = this.rule();
    if (rule) void this.store.toggle(rule);
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    this.submitted.set(true);
    if (this.invalid()) return;
    const rule = this.rule();
    const body: AutomationRuleInput = {
      name: this.name().trim(),
      trigger: this.trigger(),
      entityType: this.entityType(),
      conditions: this.buildConditions(),
      actions: this.actions().map((item) => ({
        type: item.type,
        params: parseJsonObject(item.params) ?? {},
      })),
      enabled: rule?.enabled ?? false,
      rateLimitPerHour: this.rateLimit(),
    };
    const saved = await this.store.save(body, rule ?? undefined);
    if (saved) this.closed.emit();
  }

  private buildConditions(): AutomationCondition {
    const items = this.conditions().map((item) => ({
      field: item.field.trim(),
      operator: item.operator,
      value: scalarValue(item.value.trim(), item.operator),
    }));
    if (items.length === 0) return {};
    if (items.length === 1 && this.mode() === 'all') return items[0];
    return this.mode() === 'any' ? { any: items } : { all: items };
  }

  private condition(field: string, operator: AutomationComparator, value: unknown): ConditionDraft {
    return { id: this.nextId++, field, operator, value: conditionText(value) };
  }

  private action(type: AutomationActionType, params: string): ActionDraft {
    return { id: this.nextId++, type, params };
  }
}

function flattenConditions(conditions: AutomationCondition): {
  mode: ConditionMode;
  items: AutomationCondition[];
} {
  if (conditions.field) return { mode: 'all', items: [conditions] };
  if (conditions.any?.length) {
    return { mode: 'any', items: conditions.any.filter((item) => item.field) };
  }
  return { mode: 'all', items: (conditions.all ?? []).filter((item) => item.field) };
}

function conditionText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value === undefined || value === null) return '';
  return JSON.stringify(value);
}

function scalarValue(value: string, comparator: AutomationComparator): string | number {
  if (NUMERIC.includes(comparator)) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}
