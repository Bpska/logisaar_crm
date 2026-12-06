import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { InvoiceResponseDto } from '../invoices/dto/invoice-response.dto';
import {
  DecideApprovalDto,
  ListPortalApprovalsQueryDto,
  ListPortalFilesQueryDto,
  ListPortalInvoicesQueryDto,
  ListPortalProjectsQueryDto,
  ListPortalSeoReportsQueryDto,
  PortalApprovalDto,
  PortalBrandingDto,
  PortalBrandingQueryDto,
  PortalFileDto,
  PortalMeDto,
  PortalProjectDto,
  PortalSeoReportDto,
} from './dto/portal.dto';
import { PortalService } from './portal.service';

/**
 * Client-portal API. Staff tokens get 403 from the service; portal users only ever see rows of their own
 * clientId (the scope comes from the JWT user, never from request parameters).
 */
@ApiTags('portal')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'Not a portal user, or portal access disabled for the client' })
@Controller('portal')
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Get('me')
  @ApiOkResponse({ type: PortalMeDto })
  me(@CurrentUser() user: RequestUser): Promise<PortalMeDto> {
    return this.portal.me(user);
  }

  @Get('branding')
  @Public()
  @ApiOperation({ summary: 'Public, pre-auth branding (name/logo/color/welcome message) so the portal login page can theme itself' })
  @ApiOkResponse({ type: PortalBrandingDto })
  @ApiNotFoundResponse({ description: 'Unknown organizationSlug' })
  branding(@Query() query: PortalBrandingQueryDto): Promise<PortalBrandingDto> {
    return this.portal.branding(query.organizationSlug);
  }

  @Get('projects')
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'Client-visible projects with progress and milestones' })
  @ApiPaginatedResponse(PortalProjectDto)
  projects(@CurrentUser() user: RequestUser, @Query() query: ListPortalProjectsQueryDto): Promise<PaginatedResponse<PortalProjectDto>> {
    return this.portal.projects(user, query);
  }

  @Get('invoices')
  @RequirePermissions('invoices:read')
  @ApiPaginatedResponse(InvoiceResponseDto)
  invoices(@CurrentUser() user: RequestUser, @Query() query: ListPortalInvoicesQueryDto): Promise<PaginatedResponse<InvoiceResponseDto>> {
    return this.portal.invoiceList(user, query);
  }

  @Get('invoices/:id')
  @RequirePermissions('invoices:read')
  @ApiOkResponse({ type: InvoiceResponseDto })
  @ApiNotFoundResponse({ description: 'Not found (or not this client\'s invoice)' })
  invoice(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<InvoiceResponseDto> {
    return this.portal.invoice(user, id);
  }

  @Get('files')
  @RequirePermissions('files:read')
  @ApiPaginatedResponse(PortalFileDto)
  files(@CurrentUser() user: RequestUser, @Query() query: ListPortalFilesQueryDto): Promise<PaginatedResponse<PortalFileDto>> {
    return this.portal.files(user, query);
  }

  @Get('seo-reports')
  @RequirePermissions('seo_reports:read')
  @ApiOperation({ summary: 'Published SEO/marketing reports for this client (drafts stay staff-only)' })
  @ApiPaginatedResponse(PortalSeoReportDto)
  seoReports(@CurrentUser() user: RequestUser, @Query() query: ListPortalSeoReportsQueryDto): Promise<PaginatedResponse<PortalSeoReportDto>> {
    return this.portal.seoReports(user, query);
  }

  @Get('approvals')
  @RequirePermissions('projects:read')
  @ApiPaginatedResponse(PortalApprovalDto)
  approvals(@CurrentUser() user: RequestUser, @Query() query: ListPortalApprovalsQueryDto): Promise<PaginatedResponse<PortalApprovalDto>> {
    return this.portal.approvals(user, query);
  }

  @Post('approvals/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'Approve or reject (request changes on) a milestone awaiting client approval' })
  @ApiOkResponse({ type: PortalApprovalDto })
  @ApiConflictResponse({ description: 'Already decided' })
  decide(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideApprovalDto): Promise<PortalApprovalDto> {
    return this.portal.decideApproval(user, id, dto);
  }
}
