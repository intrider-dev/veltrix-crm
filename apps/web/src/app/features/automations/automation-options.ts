import type {
  AutomationActionType,
  AutomationComparator,
  AutomationEntity,
  AutomationTrigger,
} from '../../core/api/api.types';

export const AUTOMATION_TRIGGERS: readonly AutomationTrigger[] = [
  'record_created',
  'record_updated',
  'deal_stage_changed',
  'deal_won',
  'deal_lost',
  'task_overdue',
  'scheduled',
];

export const AUTOMATION_ENTITIES: readonly AutomationEntity[] = [
  'contact',
  'company',
  'lead',
  'deal',
  'activity',
  'workspace',
];

export const AUTOMATION_COMPARATORS: readonly AutomationComparator[] = [
  'equals',
  'not_equals',
  'contains',
  'greater_than',
  'greater_or_equal',
  'less_than',
  'less_or_equal',
  'date_before',
  'date_after',
  'tag_present',
  'owner_equals',
  'team_equals',
];

export const AUTOMATION_ACTIONS: readonly AutomationActionType[] = [
  'create_task',
  'assign_owner',
  'add_tag',
  'remove_tag',
  'create_notification',
  'send_email',
  'invoke_webhook',
  'update_field',
];
