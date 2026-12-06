/**
 * @logisaar/shared-types
 *
 * Shared contracts between apps/api and apps/web. Each enum is exposed twice:
 * - a const array of its values (runtime, e.g. for validation and select options)
 * - a string-literal union type (compile time)
 */

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

export const LEAD_STATUSES = [
  'new',
  'contacted',
  'qualified',
  'proposal_sent',
  'negotiation',
  'won',
  'lost',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_SOURCES = [
  'website',
  'referral',
  'google_ads',
  'meta_ads',
  'linkedin',
  'cold_outreach',
  'whatsapp',
  'event',
  'other',
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

// ---------------------------------------------------------------------------
// Services and clients
// ---------------------------------------------------------------------------

export const SERVICE_TYPES = [
  'ai_agent',
  'website',
  'app',
  'custom_software',
  'seo',
  'digital_marketing',
] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

export const CLIENT_STATUSES = ['prospect', 'onboarding', 'active', 'paused', 'churned'] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export const ONBOARDING_STAGES = [
  'not_started',
  'kickoff',
  'collecting_assets',
  'access_setup',
  'in_review',
  'completed',
] as const;
export type OnboardingStage = (typeof ONBOARDING_STAGES)[number];

// ---------------------------------------------------------------------------
// Delivery
// ---------------------------------------------------------------------------

export const PROJECT_STATUSES = [
  'planning',
  'in_progress',
  'on_hold',
  'in_review',
  'completed',
  'cancelled',
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const TASK_STATUSES = ['todo', 'in_progress', 'in_review', 'blocked', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

// ---------------------------------------------------------------------------
// Communication
// ---------------------------------------------------------------------------

export const CHANNELS = ['email', 'whatsapp', 'call', 'note'] as const;
export type Channel = (typeof CHANNELS)[number];

export const MESSAGE_DIRECTIONS = ['inbound', 'outbound'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

export const MESSAGE_STATUSES = [
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'received',
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const TEMPLATE_APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'paused'] as const;
export type TemplateApprovalStatus = (typeof TEMPLATE_APPROVAL_STATUSES)[number];

// ---------------------------------------------------------------------------
// Finance
// ---------------------------------------------------------------------------

export const INVOICE_STATUSES = [
  'draft',
  'sent',
  'partially_paid',
  'paid',
  'overdue',
  'void',
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const BILLING_TYPES = ['retainer', 'one_time'] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

// ---------------------------------------------------------------------------
// Access control
// ---------------------------------------------------------------------------

export const SYSTEM_ROLES = ['owner', 'admin', 'manager', 'member', 'client'] as const;
export type SystemRole = (typeof SYSTEM_ROLES)[number];

/**
 * Every permission string the API can check, in the form `<resource>:<action>`.
 * Standard resources support read, write and delete. Administrative resources
 * (settings, integrations, roles, users) also support manage.
 */
export const PERMISSIONS = [
  // Sales
  'leads:read',
  'leads:write',
  'leads:delete',
  /** See every lead (not only owned ones) and administer assignment rules. */
  'leads:manage',
  /** Bulk CSV/XLSX import. */
  'leads:import',
  'clients:read',
  'clients:write',
  'clients:delete',
  'clients:merge',
  /** GDPR/DPDP data-subject export and hard-delete for a client. */
  'clients:gdpr',
  'contacts:read',
  'contacts:write',
  'contacts:delete',
  'companies:read',
  'companies:write',
  'companies:delete',
  'deals:read',
  'deals:write',
  'deals:delete',
  'proposals:read',
  'proposals:write',
  'proposals:delete',
  // Delivery
  'projects:read',
  'projects:write',
  'projects:delete',
  /** See every project, not only managed/member ones (record-level override). */
  'projects:manage',
  'tasks:read',
  'tasks:write',
  'tasks:delete',
  /** See every task, not only assigned / project-member ones. */
  'tasks:manage',
  'time_entries:read',
  'time_entries:write',
  'time_entries:delete',
  'onboarding:read',
  'onboarding:write',
  'onboarding:delete',
  // Communication
  'comms:read',
  'comms:write',
  'comms:delete',
  'campaigns:read',
  'campaigns:write',
  'campaigns:delete',
  'templates:read',
  'templates:write',
  'templates:delete',
  // Files and finance
  'files:read',
  'files:write',
  'files:delete',
  'invoices:read',
  'invoices:write',
  'invoices:delete',
  'payments:read',
  'payments:write',
  'payments:delete',
  // Reporting and automation
  'reports:read',
  'reports:write',
  'reports:delete',
  'automations:read',
  'automations:write',
  'automations:delete',
  'seo_reports:read',
  'seo_reports:write',
  'seo_reports:delete',
  // Administration
  'users:read',
  'users:write',
  'users:delete',
  'users:manage',
  'roles:read',
  'roles:write',
  'roles:delete',
  'roles:manage',
  'settings:read',
  'settings:write',
  'settings:delete',
  'settings:manage',
  'integrations:read',
  'integrations:write',
  'integrations:delete',
  'integrations:manage',
  'audit:read',
  'audit:write',
  'audit:delete',
  // Notes (seeded catalogue includes them)
  'notes:read',
  'notes:write',
  'notes:delete',
  // AI assistant: read = generate drafts/suggestions, write = apply an approved suggestion
  'ai:read',
  'ai:write',
  'ai:delete',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * Upper bound of what a client-portal user (users.is_portal_user) may ever do.
 * Their effective permissions are role permissions intersected with this list,
 * and every portal query is additionally scoped to the user's clientId.
 */
export const PORTAL_PERMISSIONS = [
  'projects:read',
  'tasks:read',
  'files:read',
  'files:write',
  'invoices:read',
  'payments:read',
  'onboarding:read',
  'comms:read',
  'comms:write',
  'proposals:read',
  'seo_reports:read',
] as const satisfies readonly Permission[];
export type PortalPermission = (typeof PORTAL_PERMISSIONS)[number];

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export interface PaginationQuery {
  /** 1-based page number. */
  page?: number;
  /** Items per page. The API caps this at 100. */
  pageSize?: number;
  /** Sort expression, e.g. `-createdAt` for descending. */
  sort?: string;
  /** Full-text search term. */
  q?: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

// ---------------------------------------------------------------------------
// Errors and auth
// ---------------------------------------------------------------------------

export interface ApiError {
  statusCode: number;
  error: string;
  message: string | string[];
  details?: unknown;
  path: string;
  timestamp: string;
  requestId: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Access token lifetime in seconds. */
  expiresIn: number;
}

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  organizationId: string;
  role: SystemRole;
  permissions: Permission[];
  /** Full display name as stored (users.name). */
  name?: string;
  roleId?: string;
  isPortalUser?: boolean;
  /** Set for client-portal users: the client they belong to. */
  clientId?: string | null;
  organizationSlug?: string;
  avatarUrl?: string | null;
}

export interface LoginRequest {
  email: string;
  password: string;
  /** Needed only when the same email exists in several organizations. */
  organizationSlug?: string;
}

/** POST /auth/login response. POST /auth/refresh returns AuthTokens. */
export type LoginResponse = AuthTokens & { user: AuthUser };

/** POST /auth/login when the account has TOTP 2FA enabled: finish with POST /auth/2fa/verify. */
export interface TwoFactorChallenge {
  requires2fa: true;
  tempToken: string;
}

export type LoginResult = LoginResponse | TwoFactorChallenge;

export interface TwoFactorSetupResponse {
  secret: string;
  otpauthUrl: string;
  /** PNG data URL of the otpauth QR code. */
  qrCodeDataUrl: string;
}

export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: string | null;
  backupCodesRemaining: number;
}

export interface BackupCodesResponse {
  /** Plain codes, shown exactly once. */
  backupCodes: string[];
}

export interface SessionDto {
  id: string;
  userAgent: string | null;
  deviceLabel: string | null;
  ip: string | null;
  lastSeenAt: string;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

// ---------------------------------------------------------------------------
// API response contracts (dates are ISO strings, money is a decimal string)
// ---------------------------------------------------------------------------

/** Compact user reference embedded in other resources (owner, assignee, ...). */
export interface UserRef {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  avatarUrl?: string | null;
}

export type LeadActivityType =
  | 'call'
  | 'email'
  | 'whatsapp'
  | 'meeting'
  | 'note'
  | 'status_change'
  | 'task'
  | 'form_submission';

export const LEAD_ACTIVITY_TYPES = [
  'call',
  'email',
  'whatsapp',
  'meeting',
  'note',
  'status_change',
  'task',
  'form_submission',
] as const satisfies readonly LeadActivityType[];

export interface LeadDto {
  id: string;
  organizationId: string;
  ownerId: string | null;
  owner: UserRef | null;
  name: string;
  email: string | null;
  phone: string | null;
  whatsappNumber: string | null;
  companyName: string | null;
  designation: string | null;
  website: string | null;
  industry: string | null;
  city: string | null;
  state: string | null;
  source: LeadSource;
  serviceInterest: ServiceType[];
  status: LeadStatus;
  score: number;
  estimatedValue: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
  lostReason: string | null;
  notes?: string | null;
  nextFollowUpAt: string | null;
  /** Open lead whose next follow-up is in the past. */
  isOverdue: boolean;
  lastContactedAt: string | null;
  convertedAt: string | null;
  convertedClientId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeadActivityDto {
  id: string;
  leadId: string;
  type: LeadActivityType;
  title: string;
  description: string | null;
  metadata: Record<string, unknown>;
  user: UserRef | null;
  occurredAt: string;
  createdAt: string;
}

export interface CompanyRef {
  id: string;
  name: string;
}

export interface ClientDto {
  id: string;
  organizationId: string;
  companyId: string | null;
  company: CompanyRef | null;
  accountManagerId: string | null;
  accountManager: UserRef | null;
  name: string;
  industry: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  status: ClientStatus;
  onboardingStage: OnboardingStage;
  healthScore: number;
  contractStart: string | null;
  contractEnd: string | null;
  gstin: string | null;
  pan: string | null;
  stateCode: string | null;
  placeOfSupply: string | null;
  billingAddress: string | null;
  city: string | null;
  state: string | null;
  country: string;
  pincode: string | null;
  portalEnabled: boolean;
  churnedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientProjectProgress {
  id: string;
  name: string;
  code: string | null;
  status: ProjectStatus;
  progressPercent: number;
  startDate: string | null;
  dueDate: string | null;
  completedAt?: string | null;
  budget?: string | null;
  daysRemaining?: number | null;
  daysTotal?: number | null;
  daysTaken?: number | null;
  isOverdue?: boolean;
  openTasks: number;
}

export interface ClientMessageSummary {
  id: string;
  conversationId: string;
  channel: Channel;
  direction: MessageDirection;
  status: MessageStatus;
  subject: string | null;
  preview: string | null;
  createdAt: string;
}

export interface ClientOverviewDto {
  client: ClientDto;
  healthScore: number;
  onboarding: { stage: OnboardingStage; progressPercent: number; completedItems: number; totalItems: number };
  projects: ClientProjectProgress[];
  openTasks: number;
  outstandingBalance: string;
  totalInvoiced: string;
  totalPaid: string;
  latestMessages: ClientMessageSummary[];
  lastContactAt: string | null;
}

export interface ActivityLogEntryDto {
  id: string;
  actorId: string | null;
  actor: UserRef | null;
  entityType: string;
  entityId: string;
  action: string;
  description: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export const CLIENT_BULK_ACTIONS = ['assign', 'tag', 'archive'] as const;
export type ClientBulkAction = (typeof CLIENT_BULK_ACTIONS)[number];

export interface ClientBulkActionResultDto {
  action: ClientBulkAction;
  requested: number;
  succeeded: number;
  failed: { id: string; message: string }[];
}

export interface ClientMergeResultDto {
  targetClientId: string;
  sourceClientId: string;
  movedProjects: number;
  movedInvoices: number;
  movedContacts: number;
  movedConversations: number;
}

export interface SavedFilterDto {
  id: string;
  resource: string;
  name: string;
  query: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface OnboardingPublicLinkDto {
  id: string;
  clientId: string;
  checklistId: string;
  token: string;
  url: string;
  expiresAt: string;
  usedAt: string | null;
}

export interface LeadConversionResult {
  lead: LeadDto;
  client: ClientDto;
  company: CompanyRef;
  contactId: string;
  dealId: string | null;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  entityType: string | null;
  entityId: string | null;
  data: Record<string, unknown>;
  readAt: string | null;
  /** Set once the notification went out in an email digest (daily/weekly). */
  digestedAt: string | null;
  createdAt: string;
}

/** Socket.IO (namespace `/ws`) server -> client events. */
export const WS_EVENTS = {
  notification: 'notification',
} as const;

export * from './delivery';
export * from './sales';
export * from './assistant';

// ---------------------------------------------------------------------------
// Lead capture: import, assignment, reminders
// ---------------------------------------------------------------------------

/** Lead fields an import column can map to. */
export const LEAD_IMPORT_FIELDS = [
  'name',
  'email',
  'phone',
  'whatsappNumber',
  'companyName',
  'designation',
  'website',
  'industry',
  'city',
  'state',
  'source',
  'serviceInterest',
  'estimatedValue',
  'notes',
] as const;
export type LeadImportField = (typeof LEAD_IMPORT_FIELDS)[number];

export interface LeadImportPreview {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
  totalRows: number;
  suggestedMapping: Partial<Record<LeadImportField, string>>;
}

export const DUPLICATE_RESOLUTIONS = ['keep', 'skip', 'merge'] as const;
export type DuplicateResolutionChoice = (typeof DUPLICATE_RESOLUTIONS)[number];

export interface LeadImportDuplicateDto {
  id: string;
  row: number;
  data: Record<string, unknown>;
  matchedLeadId: string | null;
  matchedLead: { id: string; name: string; email: string | null; phone: string | null; companyName: string | null } | null;
  matchReason: string;
  similarity: number;
  resolution: 'pending' | DuplicateResolutionChoice;
}

export interface LeadImportResult {
  batchId: string;
  status: 'pending_review' | 'completed' | 'failed';
  totalRows: number;
  imported: number;
  merged: number;
  skipped: number;
  duplicates: LeadImportDuplicateDto[];
  errors: { row: number; message: string }[];
}

export const ASSIGNMENT_STRATEGIES = ['round_robin', 'rule'] as const;
export type AssignmentStrategy = (typeof ASSIGNMENT_STRATEGIES)[number];

export interface LeadAssignmentConditions {
  sources?: LeadSource[];
  services?: ServiceType[];
  minBudget?: string;
  maxBudget?: string;
}

export interface LeadAssignmentRuleDto {
  id: string;
  name: string;
  strategy: AssignmentStrategy;
  priority: number;
  isActive: boolean;
  conditions: LeadAssignmentConditions;
  targetTeamId: string | null;
  targetTeam: { id: string; name: string } | null;
  targetUserId: string | null;
  targetUser: UserRef | null;
  createdAt: string;
  updatedAt: string;
}

export const REMINDER_STATUSES = ['pending', 'done', 'cancelled'] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export interface LeadReminderDto {
  id: string;
  leadId: string;
  title: string;
  note: string | null;
  dueAt: string;
  status: ReminderStatus;
  overdue: boolean;
  completedAt: string | null;
  user: UserRef | null;
  createdAt: string;
}

export interface LeadScoreBreakdown {
  score: number;
  source: number;
  budget: number;
  engagement: number;
  profile: number;
}
