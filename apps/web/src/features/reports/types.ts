/**
 * Response / request shapes for the analytics, custom-report and scheduled-report endpoints.
 * Mirrors apps/api/src/modules/reports/dto/{reports,custom-report,scheduled-report}.dto.ts exactly.
 * Money fields are INR decimal strings.
 */

export interface ReportRange {
  from: string;
  to: string;
}

/** Backend UserRef (has `name` in addition to first/last name). */
export interface ReportUserRef {
  id: string;
  name?: string;
  firstName: string;
  lastName: string;
  email?: string;
  avatarUrl?: string | null;
}

/** Query for the date-ranged analytics endpoints (ISO date-time strings). */
export interface ReportRangeParams {
  from?: string;
  to?: string;
}

// ----- Sales funnel ---------------------------------------------------------

export interface DealFunnelStage {
  stageId: string;
  name: string;
  position: number;
  isWon: boolean;
  current: number;
  currentValueInr: string;
  reached: number;
  conversionFromPreviousPercent: number;
}

export interface DealFunnel {
  totals: { created: number; open: number; won: number; lost: number; winRatePercent: number; createdValueInr: string; wonValueInr: string };
  pipelines: { id: string; name: string; isDefault: boolean; deals: number; stages: DealFunnelStage[] }[];
}

export interface SalesFunnelReport {
  range: ReportRange;
  totals: { created: number; won: number; lost: number; open: number; overallConversionPercent: number };
  stages: {
    stage: string;
    reached: number;
    current: number;
    lostAtStage: number;
    conversionFromPreviousPercent: number;
    conversionFromStartPercent: number;
    dropOff: number;
  }[];
  deals: DealFunnel;
}

export interface SalesFunnelParams extends ReportRangeParams {
  source?: string;
  ownerId?: string;
}

// ----- Lead source ROI ------------------------------------------------------

export interface LeadSourceRoiReport {
  range: ReportRange;
  totals: { leads: number; convertedToClient: number; conversionRatePercent: number; wonDealValueInr: string; invoicedRevenueInr: string; collectedRevenueInr: string };
  sources: {
    source: string;
    leads: number;
    convertedToClient: number;
    won: number;
    lost: number;
    conversionRatePercent: number;
    winRatePercent: number;
    wonDealValueInr: string;
    invoicedRevenueInr: string;
    collectedRevenueInr: string;
    revenuePerLeadInr: string;
  }[];
}

// ----- Revenue by service ---------------------------------------------------

export interface RevenueByServiceReport {
  range: ReportRange;
  totals: { revenueInr: string; grossInr: string; lineItems: number };
  byService: { serviceId: string | null; name: string; type: string | null; revenueInr: string; grossInr: string; lineItems: number; sharePercent: number }[];
  byType: { type: string; revenueInr: string; sharePercent: number }[];
  wonDealsByServiceType: { type: string; deals: number; valueInr: string; sharePercent: number }[];
}

// ----- Utilization ----------------------------------------------------------

export interface UtilizationReport {
  range: ReportRange;
  totals: {
    members: number;
    completed: number;
    inProgress: number;
    todo: number;
    blocked: number;
    open: number;
    overdue: number;
    loggedMinutes: number;
    billableMinutes: number;
    billablePercent: number;
    capacityMinutes: number;
    utilizationPercent: number;
    onTimePercent: number;
  };
  capacity: { hoursPerWeek: number; workingDays: number; minutesPerMember: number };
  members: {
    user: ReportUserRef;
    completed: number;
    inProgress: number;
    todo: number;
    blocked: number;
    open: number;
    overdue: number;
    completionRatePercent: number;
    completedOnTime: number;
    completedLate: number;
    onTimePercent: number;
    activeProjects: number;
    openEstimateHours: number;
    loggedMinutes: number;
    billableMinutes: number;
    billablePercent: number;
    capacityMinutes: number;
    utilizationPercent: number;
  }[];
}

export interface UtilizationParams extends ReportRangeParams {
  hoursPerWeek?: number;
}

// ----- Project profitability ------------------------------------------------

export interface ProjectProfitabilityReport {
  range: ReportRange | null;
  assumptions: { hourlyCostInr: string; costBasis: 'logged_hours_x_hourly_cost' };
  totals: {
    projects: number;
    invoicedInr: string;
    collectedInr: string;
    loggedMinutes: number;
    billableValueInr: string;
    revenuePerLoggedHourInr: string | null;
    estimatedCostInr: string;
    marginInr: string;
    marginPercent: number | null;
  };
  projects: {
    id: string;
    name: string;
    code: string | null;
    status: string;
    client: { id: string; name: string } | null;
    budgetInr: string | null;
    invoicedInr: string;
    collectedInr: string;
    invoiceCount: number;
    loggedMinutes: number;
    billableMinutes: number;
    billableValueInr: string;
    revenuePerLoggedHourInr: string | null;
    budgetInvoicedPercent: number | null;
    estimatedCostInr: string;
    marginInr: string;
    marginPercent: number | null;
    tasks: { total: number; done: number };
  }[];
}

export interface ProjectProfitabilityParams extends ReportRangeParams {
  hourlyCostInr?: number;
}

// ----- Client LTV -----------------------------------------------------------

export interface ClientLtvReport {
  range: ReportRange | null;
  asOf: string;
  summary: {
    clients: number;
    totalInvoicedInr: string;
    totalCollectedInr: string;
    avgLtvInr: string;
    medianLtvInr: string;
    avgTenureDays: number;
    wonDeals: number;
    avgDealSizeInr: string;
  };
  clients: {
    id: string;
    name: string;
    status: string;
    createdAt: string;
    tenureDays: number;
    invoicedInr: string;
    grossInvoicedInr: string;
    collectedInr: string;
    invoiceCount: number;
    avgMonthlyRevenueInr: string;
    wonDeals: number;
    wonDealValueInr: string;
    avgDealSizeInr: string;
  }[];
}

// ----- Retention ------------------------------------------------------------

export interface RetentionReport {
  range: ReportRange;
  summary: { startActive: number; endActive: number; totalNew: number; totalChurned: number; avgMonthlyChurnPercent: number; currentlyPaused: number };
  months: { month: string; key: string; startActive: number; new: number; churned: number; endActive: number; churnRatePercent: number; retentionRatePercent: number }[];
}

// ----- SLA ------------------------------------------------------------------

export interface SlaSummary {
  conversations: number;
  responded: number;
  awaitingFirstResponse: number;
  resolved: number;
  avgFirstResponseMinutes: number | null;
  medianFirstResponseMinutes: number | null;
  avgReplyMinutes: number | null;
  avgResolutionMinutes: number | null;
  medianResolutionMinutes: number | null;
}

export interface SlaReport {
  range: ReportRange;
  overall: SlaSummary;
  byChannel: (SlaSummary & { channel: string })[];
  byAssignee: (SlaSummary & { assignee: ReportUserRef | null })[];
}

// ----- Custom report builder ------------------------------------------------

export const CUSTOM_REPORT_ENTITY_NAMES = ['leads', 'clients', 'projects', 'invoices', 'tasks'] as const;
export type CustomReportEntityName = (typeof CUSTOM_REPORT_ENTITY_NAMES)[number];

export type CustomFieldKind = 'string' | 'uuid' | 'number' | 'decimal' | 'date' | 'boolean' | 'enum';

export interface CustomReportEntityField {
  name: string;
  kind: CustomFieldKind;
  values?: string[];
  groupable: boolean;
}

export interface CustomReportEntity {
  entity: CustomReportEntityName;
  permission: string;
  fields: CustomReportEntityField[];
}

export type CustomReportFilterOp = 'eq' | 'in' | 'gte' | 'lte' | 'contains';

/** Body of POST /reports/custom/run and /reports/custom/export. */
export interface RunCustomReportInput {
  entity: CustomReportEntityName;
  fields: string[];
  filters?: Record<string, unknown>;
  groupBy?: string;
  /** When given the definition is also saved (needs reports:write). */
  name?: string;
}

export interface SaveCustomReportInput {
  name: string;
  entity: CustomReportEntityName;
  fields: string[];
  filters?: Record<string, unknown>;
  groupBy?: string;
}

export interface CustomReport {
  id: string;
  name: string;
  entity: CustomReportEntityName;
  fields: string[];
  filters: Record<string, unknown> | null;
  groupBy: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomReportResult {
  entity: CustomReportEntityName;
  fields: string[];
  groupBy: string | null;
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  truncated: boolean;
  saved?: CustomReport;
}

export const REPORT_FORMATS = ['csv', 'pdf'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

// ----- Scheduled reports ----------------------------------------------------

export const REPORT_FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;
export type ReportFrequency = (typeof REPORT_FREQUENCIES)[number];

export const SCHEDULABLE_REPORT_TYPES = [
  'dashboard',
  'sales',
  'projects',
  'invoices_ageing',
  'sales_funnel',
  'lead_source_roi',
  'revenue_by_service',
  'utilization',
  'project_profitability',
  'client_ltv',
  'retention',
  'sla',
  'custom',
] as const;
export type SchedulableReportType = (typeof SCHEDULABLE_REPORT_TYPES)[number];

/** Built-in types that accept `filters.rangeDays` (mirrors SCHEDULABLE_REPORTS[*].ranged). */
export const RANGED_REPORT_TYPES: readonly SchedulableReportType[] = [
  'sales',
  'projects',
  'sales_funnel',
  'lead_source_roi',
  'revenue_by_service',
  'utilization',
  'project_profitability',
  'client_ltv',
  'retention',
  'sla',
];

export const SCHEDULABLE_REPORT_LABELS: Record<SchedulableReportType, string> = {
  dashboard: 'Dashboard',
  sales: 'Sales report',
  projects: 'Projects report',
  invoices_ageing: 'Invoice ageing',
  sales_funnel: 'Sales funnel',
  lead_source_roi: 'Lead source ROI',
  revenue_by_service: 'Revenue by service',
  utilization: 'Team utilization',
  project_profitability: 'Project profitability',
  client_ltv: 'Client lifetime value',
  retention: 'Client retention',
  sla: 'Response-time SLA',
  custom: 'Saved custom report',
};

export const MAX_RECIPIENTS = 20;
export const MAX_RANGE_DAYS = 1095;

export interface ScheduledReport {
  id: string;
  name: string;
  reportType: SchedulableReportType;
  filters: Record<string, unknown> | null;
  recipients: string[];
  frequency: ReportFrequency;
  format: ReportFormat;
  lastRunAt: string | null;
  nextRunAt: string;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledReportInput {
  name: string;
  reportType: SchedulableReportType;
  filters?: Record<string, unknown>;
  recipients: string[];
  frequency: ReportFrequency;
  format?: ReportFormat;
  /** ISO date-time of the first run (default: one period from now). */
  nextRunAt?: string;
}

export interface ScheduledReportRunResult {
  id: string;
  fileName: string;
  bytes: number;
  emailsQueued: number;
  lastRunAt: string;
  nextRunAt: string;
}
