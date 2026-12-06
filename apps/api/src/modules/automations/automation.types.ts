import type { AutomationTrigger, EntityType } from '@prisma/client';

/** Payload shape of the domain events the engine listens to (`lead.created`, `task.completed`, ...). */
export interface AutomationEventPayload {
  organizationId: string;
  entityType?: string;
  entityId?: string;
  actorId?: string | null;
  /** Snapshot of the record (DTO or row). Loaded from the database when absent. */
  entity?: Record<string, unknown>;
  /** Previous values of changed fields (status changes, reassignments). */
  previous?: Record<string, unknown>;
  /** `invoice.overdue` identifies its record by `invoiceId` instead of entityId. */
  invoiceId?: string;
  /** Any other event-specific fields (invoiceNumber, balanceDue, checklistId, ...) are merged into the entity. */
  [extra: string]: unknown;
}

/** Everything a run needs; serializable so it can travel through the `automations` queue. */
export interface AutomationJobData {
  organizationId: string;
  runId: string;
  automationId: string;
  trigger: AutomationTrigger;
  entityType: EntityType | null;
  entityId: string | null;
  actorId: string | null;
  entity: Record<string, unknown>;
  previous: Record<string, unknown>;
}

/** Domain event name -> automation trigger. */
export const EVENT_TRIGGERS = {
  'lead.created': 'lead_created',
  'lead.status_changed': 'lead_status_changed',
  'lead.assigned': 'lead_assigned',
  'lead.overdue': 'lead_overdue',
  'task.completed': 'task_status_changed',
  'invoice.overdue': 'invoice_overdue',
  // The closest trigger in the AutomationTrigger enum for "onboarding finished".
  'client.onboarding.completed': 'onboarding_item_completed',
  'message.received': 'message_received',
} as const satisfies Record<string, AutomationTrigger>;
