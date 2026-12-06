// ---------------------------------------------------------------------------
// AI assistant (module 13), global search and notification preferences (module 14)
// ---------------------------------------------------------------------------

/** Every AI endpoint returns a draft/suggestion; nothing is sent or saved until a human applies it. */
export interface AiDraftResponse {
  /** ai_call_logs.id of the call that produced this draft. */
  callLogId: string;
  provider: string;
  model: string | null;
  draft: string;
}

export const AI_REPLY_TONES = ['friendly', 'formal', 'concise'] as const;
export type AiReplyTone = (typeof AI_REPLY_TONES)[number];

export interface AiDraftReplyResponse extends AiDraftResponse {
  conversationId: string;
  channel: string;
  tone: AiReplyTone;
}

export interface AiLeadScoreSuggestion {
  callLogId: string;
  provider: string;
  model: string | null;
  leadId: string;
  currentScore: number;
  suggestedScore: number;
  rationale: string[];
  /** How a human applies it: `PATCH /leads/:id` with `{ score }`. */
  apply: { method: 'PATCH'; path: string; body: { score: number } };
}

export const AI_NEXT_ACTION_ENTITIES = ['lead', 'client', 'deal'] as const;
export type AiNextActionEntity = (typeof AI_NEXT_ACTION_ENTITIES)[number];

export interface AiNextActionHint {
  kind: 'call' | 'email' | 'whatsapp' | 'meeting' | 'proposal' | 'invoice_followup' | 'task';
  dueInDays: number;
}

export interface AiNextActionResponse {
  callLogId: string;
  provider: string;
  model: string | null;
  entityType: AiNextActionEntity;
  entityId: string;
  action: string;
  hint: AiNextActionHint | null;
}

export interface AiExtractedTaskSuggestion {
  title: string;
  assigneeHint?: string;
  dueHint?: string;
}

export interface AiExtractTasksResponse {
  callLogId: string;
  provider: string;
  model: string | null;
  projectId: string | null;
  tasks: AiExtractedTaskSuggestion[];
}

// ----- Global search -------------------------------------------------------

export const SEARCH_ENTITY_TYPES = ['lead', 'client', 'contact', 'project', 'task', 'invoice', 'message'] as const;
export type SearchEntityType = (typeof SEARCH_ENTITY_TYPES)[number];

export interface SearchResultItem {
  id: string;
  type: SearchEntityType;
  title: string;
  subtitle: string | null;
  /** Frontend route to deep-link to. */
  url: string;
}

export interface SearchResultGroup {
  type: SearchEntityType;
  label: string;
  items: SearchResultItem[];
}

export interface SearchResponse {
  q: string;
  total: number;
  groups: SearchResultGroup[];
}

// ----- Notification preferences -------------------------------------------

export const NOTIFICATION_CHANNELS = ['in_app', 'email', 'whatsapp', 'push'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const DIGEST_FREQUENCIES = ['immediate', 'daily', 'weekly', 'off'] as const;
export type DigestFrequency = (typeof DIGEST_FREQUENCIES)[number];

export const NOTIFICATION_TYPES = [
  'task_assigned',
  'task_due',
  'task_overdue',
  'task_commented',
  'mention',
  'lead_assigned',
  'lead_status_changed',
  'deal_won',
  'deal_lost',
  'message_received',
  'proposal_viewed',
  'proposal_accepted',
  'invoice_sent',
  'invoice_paid',
  'invoice_overdue',
  'approval_requested',
  'onboarding_updated',
  'automation_failed',
  'lead_overdue',
  'system',
] as const;
export type NotificationTypeKey = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationPreferenceDto {
  channel: NotificationChannel;
  /** A notification type, or 'all' (the channel-wide default). */
  notificationType: NotificationTypeKey | 'all';
  enabled: boolean;
  digestFrequency: DigestFrequency;
}

export interface NotificationPreferencesResponse {
  /** Effective channel-wide ('all') settings, one per channel (defaults filled in). */
  channels: NotificationPreferenceDto[];
  /** Type-specific overrides the user has saved. */
  overrides: NotificationPreferenceDto[];
}
