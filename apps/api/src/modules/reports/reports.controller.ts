import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import type { RequestUser } from '../../common/types/request-user';
import {
  AgeingReportResponseDto,
  ClientLtvReportResponseDto,
  DashboardResponseDto,
  LeadSourceRoiReportResponseDto,
  ProjectProfitabilityQueryDto,
  ProjectProfitabilityReportResponseDto,
  ProjectsReportDto,
  ProjectsReportResponseDto,
  ReportRangeQueryDto,
  RetentionReportResponseDto,
  RevenueByServiceReportResponseDto,
  SalesFunnelQueryDto,
  SalesFunnelReportResponseDto,
  SalesReportDto,
  SalesReportResponseDto,
  SlaReportResponseDto,
  UtilizationQueryDto,
  UtilizationReportResponseDto,
} from './dto/reports.dto';
import type {
  ClientLtvReportDto,
  LeadSourceRoiReportDto,
  ProjectProfitabilityReportDto,
  RetentionReportDto,
  RevenueByServiceReportDto,
  SalesFunnelReportDto,
  SlaReportDto,
  UtilizationReportDto,
} from './dto/reports.dto';
import type { AgeingReport } from './ageing';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('dashboard')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Dashboard KPIs, leads by source, pipeline by stage, 6-month revenue and the caller\'s tasks' })
  @ApiOkResponse({ type: DashboardResponseDto })
  dashboard(@CurrentUser() user: RequestUser): Promise<DashboardResponseDto> {
    return this.reports.dashboard(user);
  }

  @Get('sales')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Lead funnel, source conversion, deal outcomes and top owners for a date range' })
  @ApiOkResponse({ type: SalesReportResponseDto })
  sales(@CurrentUser() user: RequestUser, @Query() query: ReportRangeQueryDto): Promise<SalesReportDto> {
    return this.reports.sales(user, query);
  }

  @Get('projects')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Project / task health, time logged and at-risk projects' })
  @ApiOkResponse({ type: ProjectsReportResponseDto })
  projects(@CurrentUser() user: RequestUser, @Query() query: ReportRangeQueryDto): Promise<ProjectsReportDto> {
    return this.reports.projects(user, query);
  }

  @Get('invoices/ageing')
  @RequirePermissions('invoices:read')
  @ApiOperation({ summary: 'Outstanding invoice balances bucketed by days overdue (current, 1-30, 31-60, 61-90, 90+), by client' })
  @ApiOkResponse({ type: AgeingReportResponseDto })
  invoiceAgeing(@CurrentUser() user: RequestUser): Promise<AgeingReport> {
    return this.reports.invoiceAgeing(user);
  }

  // ----- Analytics ---------------------------------------------------------

  @Get('sales-funnel')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Lead funnel by status and deal funnel by pipeline stage for leads / deals created in a date range (default 90 days), with stage-to-stage conversion' })
  @ApiOkResponse({ type: SalesFunnelReportResponseDto })
  salesFunnel(@CurrentUser() user: RequestUser, @Query() query: SalesFunnelQueryDto): Promise<SalesFunnelReportDto> {
    return this.reports.salesFunnel(user, query);
  }

  @Get('lead-source-roi')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Per lead source: leads, conversion to client, won deal value, invoiced and collected revenue (no cost data; default 90 days)' })
  @ApiOkResponse({ type: LeadSourceRoiReportResponseDto })
  leadSourceRoi(@CurrentUser() user: RequestUser, @Query() query: ReportRangeQueryDto): Promise<LeadSourceRoiReportDto> {
    return this.reports.leadSourceRoi(user, query);
  }

  @Get('revenue-by-service')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Issued invoice line-item revenue (ex-GST) by service and service type, plus won deal value by service type, for a date range (default 90 days)' })
  @ApiOkResponse({ type: RevenueByServiceReportResponseDto })
  revenueByService(@CurrentUser() user: RequestUser, @Query() query: ReportRangeQueryDto): Promise<RevenueByServiceReportDto> {
    return this.reports.revenueByService(user, query);
  }

  @Get('utilization')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Per team member: tasks completed (on time) / open / overdue, active projects, and time logged vs capacity in a date range (default 30 days)' })
  @ApiOkResponse({ type: UtilizationReportResponseDto })
  utilization(@CurrentUser() user: RequestUser, @Query() query: UtilizationQueryDto): Promise<UtilizationReportDto> {
    return this.reports.utilization(user, query);
  }

  @Get('project-profitability')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Per project: invoiced revenue vs logged hours, estimated cost (hours x hourlyCostInr) and margin (lifetime unless from/to given)' })
  @ApiOkResponse({ type: ProjectProfitabilityReportResponseDto })
  projectProfitability(@CurrentUser() user: RequestUser, @Query() query: ProjectProfitabilityQueryDto): Promise<ProjectProfitabilityReportDto> {
    return this.reports.projectProfitability(user, query);
  }

  @Get('client-ltv')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Per client: invoiced revenue, collected amount, won deals / average deal size and tenure (lifetime unless from/to given)' })
  @ApiOkResponse({ type: ClientLtvReportResponseDto })
  clientLtv(@CurrentUser() user: RequestUser, @Query() query: ReportRangeQueryDto): Promise<ClientLtvReportDto> {
    return this.reports.clientLtv(user, query);
  }

  @Get('retention')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Month-over-month active, new and churned clients with churn rate (default last 12 months, max 36)' })
  @ApiOkResponse({ type: RetentionReportResponseDto })
  retention(@CurrentUser() user: RequestUser, @Query() query: ReportRangeQueryDto): Promise<RetentionReportDto> {
    return this.reports.retention(user, query);
  }

  @Get('sla')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Average / median first-response, reply and resolution times for email & WhatsApp conversations (default 30 days)' })
  @ApiOkResponse({ type: SlaReportResponseDto })
  sla(@CurrentUser() user: RequestUser, @Query() query: ReportRangeQueryDto): Promise<SlaReportDto> {
    return this.reports.sla(user, query);
  }
}
