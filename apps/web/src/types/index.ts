import type {
  Channel,
  ClientStatus,
  InvoiceStatus,
  LeadSource,
  LeadStatus,
  MessageDirection,
  MessageStatus,
  OnboardingStage,
  Permission,
  ProjectStatus,
  ServiceType,
  SystemRole,
  TaskPriority,
  TaskStatus,
} from '@logisaar/shared-types';

/** Money values arrive from the API as decimal strings. */
export type Money = string | number;

export type RiskLevel = 'none' | 'low' | 'medium' | 'high';

export interface UserRef {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
}

export interface User extends UserRef {
  email: string;
  role: SystemRole;
  isActive?: boolean;
  lastLoginAt?: string | null;
  permissions?: Permission[];
  createdAt?: string;
}

export interface Lead {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  companyName?: string | null;
  source: LeadSource;
  serviceInterest: ServiceType[];
  status: LeadStatus;
  score: number;
  ownerId?: string | null;
  owner?: UserRef | null;
  notes?: string | null;
  nextFollowUpAt?: string | null;
  /** Open lead whose next follow-up is in the past. */
  isOverdue?: boolean;
  estimatedValue?: string | null;
  convertedClientId?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface LeadActivity {
  id: string;
  leadId: string;
  type: string;
  title?: string | null;
  description?: string | null;
  user?: UserRef | null;
  occurredAt: string;
}

export interface Client {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  industry?: string | null;
  status: ClientStatus;
  onboardingStage: OnboardingStage;
  healthScore: number;
  accountManagerId?: string | null;
  accountManager?: UserRef | null;
  company?: { id: string; name: string } | null;
  contractStart?: string | null;
  contractEnd?: string | null;
  gstin?: string | null;
  stateCode?: string | null;
  portalEnabled?: boolean;
  createdAt: string;
}

export interface ProjectProgress {
  id: string;
  name: string;
  code?: string | null;
  status: ProjectStatus;
  progressPercent: number;
  startDate?: string | null;
  dueDate?: string | null;
  completedAt?: string | null;
  budget?: Money | null;
  daysRemaining?: number | null;
  daysTotal?: number | null;
  daysTaken?: number | null;
  isOverdue?: boolean;
}

export interface ClientOverview {
  client: Client;
  healthScore: number;
  onboarding: { stage: OnboardingStage; progressPercent: number };
  projects: ProjectProgress[];
  outstandingBalance: Money;
  totalInvoiced?: Money;
  totalPaid?: Money;
  openTasks?: number;
  lastContactAt?: string | null;
}

export interface Contact {
  id: string;
  firstName: string;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  whatsappNumber?: string | null;
  isPrimary?: boolean;
  clientId?: string | null;
}

export interface OnboardingItem {
  id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped';
  dueDate?: string | null;
  completedAt?: string | null;
}

export interface OnboardingChecklist {
  id: string;
  clientId: string;
  stage: OnboardingStage;
  progressPercent: number;
  items: OnboardingItem[];
}

export interface Project {
  id: string;
  name: string;
  code?: string | null;
  clientId: string;
  client?: { id: string; name: string } | null;
  serviceId?: string | null;
  service?: { id: string; name: string; type?: ServiceType } | null;
  manager?: UserRef | null;
  status: ProjectStatus;
  priority?: TaskPriority;
  startDate?: string | null;
  dueDate?: string | null;
  completedAt?: string | null;
  budget?: Money | null;
  progressPercent: number;
  riskLevel?: RiskLevel;
  riskComputedAt?: string | null;
  description?: string | null;
  createdAt: string;
}

export interface Milestone {
  id: string;
  projectId: string;
  name: string;
  status: string;
  approvalStatus?: string | null;
  dueDate?: string | null;
}

export interface GanttTask {
  id: string;
  title: string;
  status: TaskStatus;
  startDate?: string | null;
  dueDate?: string | null;
  dependsOn: string[];
}
export interface GanttMilestone {
  id: string;
  name: string;
  status: string;
  dueDate?: string | null;
}
export interface GanttData {
  tasks: GanttTask[];
  milestones: GanttMilestone[];
}

export interface CalendarItem {
  id: string;
  type: 'task' | 'milestone';
  title: string;
  dueDate: string;
  status: string;
}
export interface CalendarData {
  month: string;
  items: CalendarItem[];
}

export interface WeeklyUpdateDraft {
  id: string;
  projectId: string;
  content: string;
  generatedAt: string;
  approvedAt?: string | null;
  approvedById?: string | null;
  sentAt?: string | null;
  channel?: 'email' | 'whatsapp' | 'both' | null;
}

export interface ClientService {
  id: string;
  clientId: string;
  serviceId: string;
  service?: { id: string; name: string } | null;
  billingType: 'retainer' | 'one_time';
  frequency?: string | null;
  amount: Money;
  startDate: string;
  endDate?: string | null;
  status?: string;
}

export interface RetainerPeriod {
  id: string;
  clientServiceId: string;
  periodStart: string;
  periodEnd: string;
  hoursIncluded: number;
}

export interface RetainerUsage {
  clientServiceId: string;
  period: RetainerPeriod | null;
  hoursIncluded: number;
  hoursUsed: number;
  hoursRemaining: number;
  percentUsed: number;
}

export interface Task {
  id: string;
  title: string;
  description?: string | null;
  projectId: string;
  project?: { id: string; name: string } | null;
  milestoneId?: string | null;
  assigneeId?: string | null;
  assignee?: UserRef | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate?: string | null;
  estimateHours?: Money | null;
  labels?: string[];
  position: number;
  createdAt: string;
  incompleteDependencies?: string[];
}

export interface TaskDependency {
  id: string;
  taskId: string;
  dependsOnId: string;
  dependsOn: { id: string; title: string; status: TaskStatus };
  createdAt: string;
}

export interface TaskComment {
  id: string;
  body: string;
  author?: UserRef | null;
  createdAt: string;
}

export interface Message {
  id: string;
  conversationId?: string;
  channel: Channel;
  direction: MessageDirection;
  status: MessageStatus;
  subject?: string | null;
  body?: string | null;
  bodyHtml?: string | null;
  attachments?: { name: string; url?: string }[] | null;
  author?: UserRef | null;
  sentAt?: string | null;
  createdAt: string;
}

export interface Conversation {
  id: string;
  clientId?: string | null;
  client?: { id: string; name: string } | null;
  leadId?: string | null;
  lead?: { id: string; name: string } | null;
  contactId?: string | null;
  contact?: { id: string; name: string } | null;
  assigneeId?: string | null;
  assignee?: UserRef | null;
  status?: 'open' | 'pending' | 'closed';
  channel: Channel;
  participantAddress?: string | null;
  subject?: string | null;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  unreadCount?: number;
  messages?: Message[];
}

export interface Template {
  id: string;
  name: string;
  subject?: string | null;
  bodyHtml?: string | null;
  language?: string;
  approvalStatus?: string;
}

export interface FileRecord {
  id: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
  url?: string | null;
  uploadedBy?: UserRef | null;
  createdAt: string;
}

export interface InvoiceItem {
  id: string;
  description: string;
  hsnSac?: string | null;
  quantity: Money;
  unitPrice: Money;
  taxableAmount: Money;
  taxRate: Money;
  cgstAmount: Money;
  sgstAmount: Money;
  igstAmount: Money;
  total: Money;
}

export interface Payment {
  id: string;
  amount: Money;
  tdsAmount?: Money | null;
  method: string;
  status?: string;
  reference?: string | null;
  paidAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  clientId: string;
  client?: { id: string; name: string; gstin?: string | null } | null;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  subtotal: Money;
  cgstTotal: Money;
  sgstTotal: Money;
  igstTotal: Money;
  taxTotal: Money;
  total: Money;
  amountPaid: Money;
  balanceDue: Money;
  placeOfSupply?: string | null;
  isInterState?: boolean;
  billingGstin?: string | null;
  items?: InvoiceItem[];
  payments?: Payment[];
  razorpayPaymentLinkId?: string | null;
  razorpayShortUrl?: string | null;
}

export interface CreditNote {
  id: string;
  invoiceId: string;
  invoice: { id: string; invoiceNumber: string; clientId: string };
  number: string;
  amount: Money;
  reason: string;
  createdAt: string;
}

export interface PaymentLinkResult {
  id: string;
  shortUrl: string;
}

export type AgeingBucket = 'current' | '1-30' | '31-60' | '61-90' | '90+';
export interface AgeingClientRow {
  clientId: string;
  clientName: string;
  totals: Record<AgeingBucket, number>;
  total: number;
}
export interface AgeingReport {
  asOf: string;
  bucketTotals: Record<AgeingBucket, number>;
  grandTotal: number;
  byClient: AgeingClientRow[];
}

export interface Pipeline {
  id: string;
  name: string;
  isDefault?: boolean;
  stages: { id: string; name: string; position: number; probability?: number; isWon?: boolean; isLost?: boolean }[];
}

export interface Deal {
  id: string;
  title: string;
  pipelineId: string;
  stageId: string;
  valueInr: Money;
  probability?: number;
  expectedClose?: string | null;
  status?: string;
  owner?: UserRef | null;
  client?: { id: string; name: string } | null;
  lead?: { id: string; name: string } | null;
}

export interface Service {
  id: string;
  name: string;
  type: ServiceType;
}

export interface DashboardData {
  kpis: {
    openLeads: number;
    wonThisMonthInr: Money;
    activeProjects: number;
    overdueTasks: number;
    outstandingInvoicesInr: Money;
  };
  leadsBySource: { source: string; count: number }[];
  pipelineByStage: { stage: string; valueInr: Money; count?: number }[];
  revenueLast6Months: { month: string; amountInr: Money }[];
  myTasks: Task[];
}

export interface AppNotification {
  id: string;
  title: string;
  body?: string | null;
  type?: string;
  link?: string | null;
  readAt?: string | null;
  /** Set once the notification went out in an email digest. */
  digestedAt?: string | null;
  createdAt: string;
}

export interface PortalApproval {
  id: string;
  title: string;
  description?: string | null;
  projectName?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  dueDate?: string | null;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  legalName: string | null;
  gstin: string | null;
  website: string | null;
  logoUrl: string | null;
  primaryColor: string;
  invoiceFooterText: string | null;
  portalWelcomeMessage: string | null;
  currency: string;
  timezone: string;
  invoicePrefix: string;
}

export interface PortalBranding {
  organizationName: string;
  logoUrl: string | null;
  primaryColor: string;
  portalWelcomeMessage: string | null;
}

export interface SeoReportMetrics {
  rankings?: { keyword: string; position: number; change?: number }[];
  traffic?: { sessions?: number; users?: number; change?: number };
  leadsGenerated?: number;
  workSummary?: string;
  [key: string]: unknown;
}

export interface SeoReport {
  id: string;
  clientId?: string;
  client?: { id: string; name: string } | null;
  period: string;
  metrics: SeoReportMetrics;
  reportUrl: string | null;
  fileId?: string | null;
  publishedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

// ----- Automations -----------------------------------------------------------

export type ConditionOp = 'eq' | 'neq' | 'in' | 'gt' | 'lt' | 'contains' | 'is_null' | 'is_not_null';

export interface SimpleCondition {
  field: string;
  op: ConditionOp;
  value?: unknown;
}

export interface TriggerFieldSchema {
  field: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'array';
  ops: ConditionOp[];
  options?: string[];
}

export interface TriggerCatalogueEntry {
  trigger: string;
  label: string;
  fields: TriggerFieldSchema[];
}

export interface ActionParamSchema {
  name: string;
  label: string;
  type: 'string' | 'text' | 'object' | 'user_picker' | 'team_picker' | 'template_picker';
  required: boolean;
  description?: string;
}

export interface ActionTypeCatalogueEntry {
  type: string;
  label: string;
  description: string;
  params: ActionParamSchema[];
}

export interface AutomationAction {
  type: string;
  params: Record<string, unknown>;
}

export interface Automation {
  id: string;
  name: string;
  description: string | null;
  trigger: string;
  conditions: { all?: SimpleCondition[]; any?: SimpleCondition[] } & Record<string, unknown>;
  actions: AutomationAction[];
  isActive: boolean;
  runCount: number;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationRun {
  id: string;
  automationId: string;
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';
  entityType: string | null;
  entityId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  result: Record<string, unknown> | null;
  error: string | null;
  createdAt: string;
}
