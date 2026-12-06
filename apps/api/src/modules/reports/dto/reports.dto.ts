import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LEAD_SOURCES } from '@logisaar/shared-types';
import type { DashboardDto, LeadSource, UserRef } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { IsDate, IsIn, IsInt, IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { EmptyToUndefined } from '../../../common/pagination/list-query.dto';
import { TaskResponseDto } from '../../tasks/dto/task.dto';

export class ReportRangeQueryDto {
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'Default: 90 days before `to` (30 for the projects report)' }) @IsOptional() @Type(() => Date) @IsDate() from?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'Default: now' }) @IsOptional() @Type(() => Date) @IsDate() to?: Date;
}

export class DashboardKpisDto {
  @ApiProperty() openLeads: number;
  @ApiProperty({ description: 'INR decimal string' }) wonThisMonthInr: string;
  @ApiProperty() activeProjects: number;
  @ApiProperty() overdueTasks: number;
  @ApiProperty({ description: 'INR decimal string' }) outstandingInvoicesInr: string;
}

export class DashboardResponseDto implements DashboardDto {
  @ApiProperty({ type: DashboardKpisDto }) kpis: DashboardKpisDto;
  @ApiProperty({ type: [Object], example: [{ source: 'website', count: 5 }] }) leadsBySource: { source: string; count: number }[];
  @ApiProperty({ type: [Object], example: [{ stage: 'Qualified', valueInr: '250000.00', count: 2 }] }) pipelineByStage: { stage: string; valueInr: string; count: number }[];
  @ApiProperty({ type: [Object], example: [{ month: 'Nov 2026', amountInr: '120000.00' }] }) revenueLast6Months: { month: string; amountInr: string }[];
  @ApiProperty({ type: [TaskResponseDto], description: 'The caller\'s open tasks, soonest due first (max 10)' }) myTasks: TaskResponseDto[];
}

export interface SalesReportDto {
  range: { from: string; to: string };
  leads: { created: number; won: number; lost: number; open: number; conversionRatePercent: number };
  leadsByStatus: { status: string; count: number }[];
  leadsBySource: { source: string; count: number; won: number; conversionRatePercent: number }[];
  deals: {
    wonCount: number;
    wonValueInr: string;
    lostCount: number;
    lostValueInr: string;
    avgWonValueInr: string;
    winRatePercent: number;
    openCount: number;
    openValueInr: string;
    weightedOpenValueInr: string;
  };
  topOwners: { owner: UserRef | null; wonCount: number; wonValueInr: string }[];
}

export interface ProjectsReportDto {
  range: { from: string; to: string };
  projects: { total: number; active: number; completed: number; overdue: number; avgProgressPercent: number };
  projectsByStatus: { status: string; count: number }[];
  tasks: { total: number; done: number; open: number; overdue: number; completionRatePercent: number };
  tasksByStatus: { status: string; count: number }[];
  time: { totalMinutes: number; billableMinutes: number };
  atRisk: {
    id: string;
    name: string;
    client: { id: string; name: string } | null;
    status: string;
    progressPercent: number;
    dueDate: string | null;
    openTasks: number;
    overdueTasks: number;
    reasons: string[];
  }[];
}

export class SalesReportResponseDto implements SalesReportDto {
  @ApiProperty({ type: Object }) range: SalesReportDto['range'];
  @ApiProperty({ type: Object }) leads: SalesReportDto['leads'];
  @ApiProperty({ type: [Object] }) leadsByStatus: SalesReportDto['leadsByStatus'];
  @ApiProperty({ type: [Object] }) leadsBySource: SalesReportDto['leadsBySource'];
  @ApiProperty({ type: Object }) deals: SalesReportDto['deals'];
  @ApiProperty({ type: [Object] }) topOwners: SalesReportDto['topOwners'];
}

export class AgeingReportResponseDto {
  @ApiProperty() asOf: string;
  @ApiProperty({ type: Object }) bucketTotals: Record<string, number>;
  @ApiProperty() grandTotal: number;
  @ApiProperty({ type: [Object] }) byClient: {
    clientId: string;
    clientName: string;
    totals: Record<string, number>;
    total: number;
    invoices: { id: string; invoiceNumber: string; dueDate: Date; balanceDue: number; bucket: string; daysOverdue: number }[];
  }[];
}

export class ProjectsReportResponseDto implements ProjectsReportDto {
  @ApiProperty({ type: Object }) range: ProjectsReportDto['range'];
  @ApiProperty({ type: Object }) projects: ProjectsReportDto['projects'];
  @ApiProperty({ type: [Object] }) projectsByStatus: ProjectsReportDto['projectsByStatus'];
  @ApiProperty({ type: Object }) tasks: ProjectsReportDto['tasks'];
  @ApiProperty({ type: [Object] }) tasksByStatus: ProjectsReportDto['tasksByStatus'];
  @ApiProperty({ type: Object }) time: ProjectsReportDto['time'];
  @ApiProperty({ type: [Object] }) atRisk: ProjectsReportDto['atRisk'];
}

// =============================================================================
// Analytics reports (funnel, ROI, revenue, utilization, profitability, LTV, retention, SLA)
// =============================================================================

export class SalesFunnelQueryDto extends ReportRangeQueryDto {
  @ApiPropertyOptional({ enum: LEAD_SOURCES, description: 'Only leads from this source' })
  @IsOptional()
  @EmptyToUndefined()
  @IsIn(LEAD_SOURCES)
  source?: LeadSource;

  @ApiPropertyOptional({ description: 'Only leads owned by this user' })
  @IsOptional()
  @EmptyToUndefined()
  @IsUUID()
  ownerId?: string;
}

export class UtilizationQueryDto extends ReportRangeQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 80, default: 40, description: 'Working hours per person per week used as capacity (no capacity field exists on users). Spread over Mon-Fri.' })
  @IsOptional()
  @EmptyToUndefined()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(80)
  hoursPerWeek?: number;
}

export class ProjectProfitabilityQueryDto extends ReportRangeQueryDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 100000, default: 500, description: 'Blended internal cost per logged hour in INR (the schema has no cost rate), used to estimate project cost and margin' })
  @IsOptional()
  @EmptyToUndefined()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000)
  hourlyCostInr?: number;
}

type Range = { from: string; to: string };

export interface DealFunnelStageDto {
  stageId: string;
  name: string;
  position: number;
  isWon: boolean;
  /** Deals currently in this stage. */
  current: number;
  currentValueInr: string;
  /** Deals that reached this stage or beyond (won deals reach every open stage). */
  reached: number;
  conversionFromPreviousPercent: number;
}

export interface DealFunnelDto {
  totals: { created: number; open: number; won: number; lost: number; winRatePercent: number; createdValueInr: string; wonValueInr: string };
  pipelines: { id: string; name: string; isDefault: boolean; deals: number; stages: DealFunnelStageDto[] }[];
}

export interface SalesFunnelReportDto {
  range: Range;
  totals: { created: number; won: number; lost: number; open: number; overallConversionPercent: number };
  stages: {
    stage: string;
    /** Leads that reached this stage or beyond (cumulative). */
    reached: number;
    /** Leads currently sitting in this stage. */
    current: number;
    lostAtStage: number;
    conversionFromPreviousPercent: number;
    conversionFromStartPercent: number;
    dropOff: number;
  }[];
  /** Deals created in the range, by pipeline stage. */
  deals: DealFunnelDto;
}

export interface LeadSourceRoiReportDto {
  range: Range;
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
    /** Payments received against the converted clients' issued invoices. */
    collectedRevenueInr: string;
    revenuePerLeadInr: string;
  }[];
}

export interface RevenueByServiceReportDto {
  range: Range;
  totals: { revenueInr: string; grossInr: string; lineItems: number };
  byService: { serviceId: string | null; name: string; type: string | null; revenueInr: string; grossInr: string; lineItems: number; sharePercent: number }[];
  byType: { type: string; revenueInr: string; sharePercent: number }[];
  /** Deals won in the range, by the deal's service type (pipeline view of revenue). */
  wonDealsByServiceType: { type: string; deals: number; valueInr: string; sharePercent: number }[];
}

export interface UtilizationReportDto {
  range: Range;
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
  /** Capacity basis: `hoursPerWeek` spread over the Mon-Fri days in the range. */
  capacity: { hoursPerWeek: number; workingDays: number; minutesPerMember: number };
  members: {
    user: UserRef;
    completed: number;
    inProgress: number;
    todo: number;
    blocked: number;
    open: number;
    overdue: number;
    completionRatePercent: number;
    /** Completed-in-range tasks that had a due date and were finished by it. */
    completedOnTime: number;
    completedLate: number;
    onTimePercent: number;
    activeProjects: number;
    openEstimateHours: number;
    loggedMinutes: number;
    billableMinutes: number;
    billablePercent: number;
    capacityMinutes: number;
    /** loggedMinutes / capacityMinutes. */
    utilizationPercent: number;
  }[];
}

export interface ProjectProfitabilityReportDto {
  /** null = lifetime (no `from`/`to` given). */
  range: Range | null;
  /** Cost basis: logged hours x `hourlyCostInr` (the schema has no internal cost rate). */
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
    /** margin / invoiced; null when nothing was invoiced. */
    marginPercent: number | null;
    tasks: { total: number; done: number };
  }[];
}

export interface ClientLtvReportDto {
  /** null = lifetime revenue; otherwise invoices issued / deals won in the range. */
  range: Range | null;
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

export interface RetentionReportDto {
  range: Range;
  summary: { startActive: number; endActive: number; totalNew: number; totalChurned: number; avgMonthlyChurnPercent: number; currentlyPaused: number };
  months: { month: string; key: string; startActive: number; new: number; churned: number; endActive: number; churnRatePercent: number; retentionRatePercent: number }[];
}

export interface SlaSummaryDto {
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

export interface SlaReportDto {
  range: Range;
  overall: SlaSummaryDto;
  byChannel: (SlaSummaryDto & { channel: string })[];
  byAssignee: (SlaSummaryDto & { assignee: UserRef | null })[];
}

export class SalesFunnelReportResponseDto implements SalesFunnelReportDto {
  @ApiProperty({ type: Object }) range: Range;
  @ApiProperty({ type: Object }) totals: SalesFunnelReportDto['totals'];
  @ApiProperty({ type: [Object], example: [{ stage: 'qualified', reached: 12, current: 4, lostAtStage: 2, conversionFromPreviousPercent: 60, conversionFromStartPercent: 40, dropOff: 8 }] })
  stages: SalesFunnelReportDto['stages'];
  @ApiProperty({ type: Object, description: 'Deals created in the range, by pipeline stage' }) deals: DealFunnelDto;
}

export class LeadSourceRoiReportResponseDto implements LeadSourceRoiReportDto {
  @ApiProperty({ type: Object }) range: Range;
  @ApiProperty({ type: Object }) totals: LeadSourceRoiReportDto['totals'];
  @ApiProperty({ type: [Object] }) sources: LeadSourceRoiReportDto['sources'];
}

export class RevenueByServiceReportResponseDto implements RevenueByServiceReportDto {
  @ApiProperty({ type: Object }) range: Range;
  @ApiProperty({ type: Object }) totals: RevenueByServiceReportDto['totals'];
  @ApiProperty({ type: [Object] }) byService: RevenueByServiceReportDto['byService'];
  @ApiProperty({ type: [Object] }) byType: RevenueByServiceReportDto['byType'];
  @ApiProperty({ type: [Object] }) wonDealsByServiceType: RevenueByServiceReportDto['wonDealsByServiceType'];
}

export class UtilizationReportResponseDto implements UtilizationReportDto {
  @ApiProperty({ type: Object }) range: Range;
  @ApiProperty({ type: Object }) totals: UtilizationReportDto['totals'];
  @ApiProperty({ type: Object }) capacity: UtilizationReportDto['capacity'];
  @ApiProperty({ type: [Object] }) members: UtilizationReportDto['members'];
}

export class ProjectProfitabilityReportResponseDto implements ProjectProfitabilityReportDto {
  @ApiProperty({ type: Object, nullable: true, description: 'null = lifetime' }) range: Range | null;
  @ApiProperty({ type: Object }) assumptions: ProjectProfitabilityReportDto['assumptions'];
  @ApiProperty({ type: Object }) totals: ProjectProfitabilityReportDto['totals'];
  @ApiProperty({ type: [Object] }) projects: ProjectProfitabilityReportDto['projects'];
}

export class ClientLtvReportResponseDto implements ClientLtvReportDto {
  @ApiProperty({ type: Object, nullable: true, description: 'null = lifetime' }) range: Range | null;
  @ApiProperty() asOf: string;
  @ApiProperty({ type: Object }) summary: ClientLtvReportDto['summary'];
  @ApiProperty({ type: [Object] }) clients: ClientLtvReportDto['clients'];
}

export class RetentionReportResponseDto implements RetentionReportDto {
  @ApiProperty({ type: Object }) range: Range;
  @ApiProperty({ type: Object }) summary: RetentionReportDto['summary'];
  @ApiProperty({ type: [Object] }) months: RetentionReportDto['months'];
}

export class SlaReportResponseDto implements SlaReportDto {
  @ApiProperty({ type: Object }) range: Range;
  @ApiProperty({ type: Object }) overall: SlaSummaryDto;
  @ApiProperty({ type: [Object] }) byChannel: SlaReportDto['byChannel'];
  @ApiProperty({ type: [Object] }) byAssignee: SlaReportDto['byAssignee'];
}
