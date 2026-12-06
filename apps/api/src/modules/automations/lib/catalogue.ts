import { AutomationTrigger } from '@prisma/client';
import { ACTION_TYPES } from './actions';
import type { ActionType } from './actions';
import { CONDITION_OPS } from './conditions';
import type { ConditionOp } from './conditions';

/** One field the condition builder can offer for a trigger, with the ops that make sense on it. */
export interface TriggerFieldSchema {
  field: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'array';
  ops: ConditionOp[];
  /** Fixed choices for a `select`-style field in the builder, when the value is an enum. */
  options?: string[];
}

const TEXT_OPS: ConditionOp[] = ['eq', 'neq', 'contains', 'is_null', 'is_not_null'];
const NUM_OPS: ConditionOp[] = ['eq', 'neq', 'gt', 'lt', 'is_null', 'is_not_null'];
const ARRAY_OPS: ConditionOp[] = ['in', 'contains', 'is_null', 'is_not_null'];

const f = (field: string, label: string, type: TriggerFieldSchema['type'], ops: ConditionOp[], options?: string[]): TriggerFieldSchema => ({
  field,
  label,
  type,
  ops,
  ...(options ? { options } : {}),
});

const COMMON_ACTOR_FIELDS: TriggerFieldSchema[] = [f('previous.status', 'Previous status', 'string', TEXT_OPS)];

/**
 * Condition-field schema per trigger, for the automation builder UI. Mirrors the fields the
 * engine's event payload actually carries (see `AutomationsService.dispatch` / `AutomationEventPayload`)
 * so a condition built in the UI is guaranteed to evaluate against real data. Triggers not yet wired to
 * a domain event (see `EVENT_TRIGGERS`) still list their natural fields; the builder may offer them, but
 * they will not fire until the corresponding module emits the event.
 */
export const TRIGGER_FIELD_SCHEMAS: Record<AutomationTrigger, TriggerFieldSchema[]> = {
  lead_created: [
    f('source', 'Source', 'string', TEXT_OPS, ['website', 'referral', 'manual', 'csv_import', 'meta_ads', 'google_ads', 'whatsapp']),
    f('serviceInterest', 'Service interest', 'array', ARRAY_OPS, ['ai_agent', 'website', 'app', 'custom_software', 'seo', 'digital_marketing']),
    f('budgetInr', 'Budget (INR)', 'number', NUM_OPS),
    f('score', 'Lead score', 'number', NUM_OPS),
    f('status', 'Status', 'string', TEXT_OPS),
  ],
  lead_status_changed: [f('status', 'New status', 'string', TEXT_OPS), ...COMMON_ACTOR_FIELDS, f('score', 'Lead score', 'number', NUM_OPS)],
  lead_assigned: [f('ownerId', 'Assigned to (user id)', 'string', TEXT_OPS), f('source', 'Source', 'string', TEXT_OPS)],
  lead_overdue: [f('nextFollowUpAt', 'Next follow-up due', 'date', NUM_OPS), f('ownerId', 'Owner (user id)', 'string', TEXT_OPS)],
  deal_stage_changed: [f('stageId', 'Stage', 'string', TEXT_OPS), ...COMMON_ACTOR_FIELDS, f('valueInr', 'Deal value (INR)', 'number', NUM_OPS)],
  deal_won: [f('valueInr', 'Deal value (INR)', 'number', NUM_OPS), f('clientId', 'Client id', 'string', TEXT_OPS)],
  deal_lost: [f('lostReason', 'Lost reason', 'string', TEXT_OPS), f('valueInr', 'Deal value (INR)', 'number', NUM_OPS)],
  client_created: [f('industry', 'Industry', 'string', TEXT_OPS), f('accountManagerId', 'Account manager (user id)', 'string', TEXT_OPS)],
  client_status_changed: [f('status', 'New status', 'string', TEXT_OPS, ['onboarding', 'active', 'paused', 'churned']), ...COMMON_ACTOR_FIELDS],
  onboarding_item_completed: [f('label', 'Checklist item', 'string', TEXT_OPS), f('clientId', 'Client id', 'string', TEXT_OPS)],
  project_status_changed: [f('status', 'New status', 'string', TEXT_OPS), ...COMMON_ACTOR_FIELDS, f('progressPercent', 'Progress %', 'number', NUM_OPS)],
  task_created: [f('priority', 'Priority', 'string', TEXT_OPS, ['low', 'medium', 'high', 'urgent']), f('assigneeId', 'Assignee (user id)', 'string', TEXT_OPS)],
  task_status_changed: [f('status', 'New status', 'string', TEXT_OPS, ['todo', 'in_progress', 'in_review', 'done', 'blocked']), ...COMMON_ACTOR_FIELDS],
  task_overdue: [f('dueDate', 'Due date', 'date', NUM_OPS), f('assigneeId', 'Assignee (user id)', 'string', TEXT_OPS)],
  message_received: [f('channel', 'Channel', 'string', TEXT_OPS, ['email', 'whatsapp', 'call', 'note']), f('clientId', 'Client id', 'string', TEXT_OPS)],
  invoice_created: [f('status', 'Status', 'string', TEXT_OPS), f('totalInr', 'Total (INR)', 'number', NUM_OPS)],
  invoice_overdue: [f('balanceDue', 'Balance due (INR)', 'number', NUM_OPS), f('invoiceNumber', 'Invoice number', 'string', TEXT_OPS)],
  invoice_paid: [f('amountPaid', 'Amount paid (INR)', 'number', NUM_OPS), f('method', 'Payment method', 'string', TEXT_OPS)],
  scheduled: [f('cron', 'Schedule', 'string', TEXT_OPS)],
};

export interface TriggerCatalogueEntry {
  trigger: AutomationTrigger;
  label: string;
  fields: TriggerFieldSchema[];
}

function humanize(value: string): string {
  return value.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

export function listTriggerCatalogue(): TriggerCatalogueEntry[] {
  return Object.values(AutomationTrigger).map((trigger) => ({ trigger, label: humanize(trigger), fields: TRIGGER_FIELD_SCHEMAS[trigger] }));
}

export const CONDITION_OP_CATALOGUE = CONDITION_OPS;

export interface ActionParamSchema {
  name: string;
  label: string;
  type: 'string' | 'text' | 'object' | 'user_picker' | 'team_picker' | 'template_picker';
  required: boolean;
  description?: string;
}

/** Mirrors the per-type requirements `validateActions` in lib/actions.ts actually enforces. */
export const ACTION_TYPE_CATALOGUE: Record<ActionType, { label: string; description: string; params: ActionParamSchema[] }> = {
  assign_owner: {
    label: 'Assign owner',
    description: 'Assigns the record to a user, a round-robin team, or a fixed role.',
    params: [
      { name: 'userIds', label: 'Specific user(s)', type: 'user_picker', required: false },
      { name: 'teamId', label: 'Round-robin team', type: 'team_picker', required: false },
      { name: 'role', label: 'Role', type: 'string', required: false, description: 'Assign to any user holding this role' },
    ],
  },
  create_task: {
    label: 'Create task',
    description: 'Creates a follow-up task linked to the triggering record.',
    params: [
      { name: 'title', label: 'Title', type: 'string', required: true },
      { name: 'assigneeId', label: 'Assignee', type: 'user_picker', required: false },
      { name: 'dueInDays', label: 'Due in (days)', type: 'string', required: false },
    ],
  },
  send_email: {
    label: 'Send email',
    description: 'Sends an email from a template, or an ad-hoc subject + HTML body.',
    params: [
      { name: 'templateId', label: 'Email template', type: 'template_picker', required: false },
      { name: 'subject', label: 'Subject (if no template)', type: 'string', required: false },
      { name: 'html', label: 'Body (if no template)', type: 'text', required: false, description: 'Supports {{entity.field}} placeholders' },
    ],
  },
  send_whatsapp: {
    label: 'Send WhatsApp',
    description: 'Sends an approved WhatsApp template, or free text inside an open 24h window.',
    params: [
      { name: 'templateName', label: 'WhatsApp template name', type: 'string', required: false },
      { name: 'templateId', label: 'WhatsApp template', type: 'template_picker', required: false },
      { name: 'text', label: 'Free text (24h window only)', type: 'text', required: false },
    ],
  },
  notify: {
    label: 'Notify a user',
    description: 'Creates an in-app notification.',
    params: [
      { name: 'title', label: 'Title', type: 'string', required: true },
      { name: 'userId', label: 'Recipient', type: 'user_picker', required: false, description: 'Defaults to the record owner' },
    ],
  },
};

export function listActionTypeCatalogue() {
  return ACTION_TYPES.map((type) => ({ type, ...ACTION_TYPE_CATALOGUE[type] }));
}
