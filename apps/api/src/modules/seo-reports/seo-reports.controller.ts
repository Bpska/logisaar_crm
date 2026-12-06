import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateSeoReportDto, ListSeoReportsQueryDto, SeoReportResponseDto, UpdateSeoReportDto } from './dto/seo-report.dto';
import { SeoReportsService } from './seo-reports.service';

/** Staff-facing SEO/marketing report CRUD. The client-portal view is `GET /portal/seo-reports`. */
@ApiTags('seo-reports')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'SEO report not found' })
@Controller('seo-reports')
export class SeoReportsController {
  constructor(private readonly reports: SeoReportsService) {}

  @Get()
  @RequirePermissions('seo_reports:read')
  @ApiPaginatedResponse(SeoReportResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListSeoReportsQueryDto): Promise<PaginatedResponse<SeoReportResponseDto>> {
    return this.reports.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('seo_reports:read')
  @ApiOkResponse({ type: SeoReportResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<SeoReportResponseDto> {
    return this.reports.get(user, id);
  }

  @Post()
  @RequirePermissions('seo_reports:write')
  @ApiCreatedResponse({ type: SeoReportResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateSeoReportDto): Promise<SeoReportResponseDto> {
    return this.reports.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('seo_reports:write')
  @ApiOkResponse({ type: SeoReportResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSeoReportDto): Promise<SeoReportResponseDto> {
    return this.reports.update(user, id, dto);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('seo_reports:write')
  @ApiOkResponse({ type: SeoReportResponseDto })
  publish(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<SeoReportResponseDto> {
    return this.reports.publish(user, id);
  }

  @Delete(':id')
  @RequirePermissions('seo_reports:delete')
  @HttpCode(204)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.reports.remove(user, id);
  }
}
