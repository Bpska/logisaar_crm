import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CustomReportsService } from './custom-reports.service';
import {
  CustomReportEntityDto,
  CustomReportResponseDto,
  CustomReportResultDto,
  ExportCustomReportDto,
  ListCustomReportsQueryDto,
  RunCustomReportDto,
  SaveCustomReportDto,
  UpdateCustomReportDto,
} from './dto/custom-report.dto';
import type { RenderedReport } from './report-export';

const download = (r: RenderedReport): StreamableFile =>
  new StreamableFile(r.content, { type: r.contentType, disposition: `attachment; filename="${r.fileName.replace(/[^\w.-]/g, '_')}"`, length: r.content.length });

/**
 * Custom report builder: pick an allow-listed entity, columns, filters and an optional group-by;
 * run it, export it as CSV / PDF, and save named definitions. Running also needs the entity's own
 * read permission (e.g. invoices:read) and applies the caller's record-level scope.
 */
@ApiTags('reports')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Custom report not found' })
@UseGuards(StaffOnlyGuard)
@Controller('reports/custom')
export class CustomReportsController {
  constructor(private readonly custom: CustomReportsService) {}

  @Get('entities')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Entities / columns the caller may query in the custom report builder' })
  @ApiOkResponse({ type: [CustomReportEntityDto] })
  entities(@CurrentUser() user: RequestUser): CustomReportEntityDto[] {
    return this.custom.entities(user);
  }

  @Post('run')
  @HttpCode(200)
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Run an ad-hoc custom report (with `name`, also save it: needs reports:write)' })
  @ApiOkResponse({ type: CustomReportResultDto })
  run(@CurrentUser() user: RequestUser, @Body() dto: RunCustomReportDto): Promise<CustomReportResultDto> {
    return this.custom.run(user, dto);
  }

  @Post('export')
  @HttpCode(200)
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Run an ad-hoc custom report and download it as CSV or PDF (`?format=csv|pdf`)' })
  @ApiProduces('text/csv', 'application/pdf')
  @ApiOkResponse({ description: 'text/csv or application/pdf', schema: { type: 'string', format: 'binary' } })
  async exportAdHoc(@CurrentUser() user: RequestUser, @Body() dto: RunCustomReportDto, @Query() query: ExportCustomReportDto): Promise<StreamableFile> {
    return download(await this.custom.exportAdHoc(user, dto, query.format ?? 'csv'));
  }

  @Get()
  @RequirePermissions('reports:read')
  @ApiPaginatedResponse(CustomReportResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListCustomReportsQueryDto): Promise<PaginatedResponse<CustomReportResponseDto>> {
    return this.custom.list(user, query);
  }

  @Post()
  @RequirePermissions('reports:write')
  @ApiOperation({ summary: 'Save a named custom report definition' })
  @ApiCreatedResponse({ type: CustomReportResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: SaveCustomReportDto): Promise<CustomReportResponseDto> {
    return this.custom.create(user, dto);
  }

  @Get(':id')
  @RequirePermissions('reports:read')
  @ApiOkResponse({ type: CustomReportResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<CustomReportResponseDto> {
    return this.custom.get(user, id);
  }

  @Patch(':id')
  @RequirePermissions('reports:write')
  @ApiOkResponse({ type: CustomReportResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomReportDto): Promise<CustomReportResponseDto> {
    return this.custom.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('reports:delete')
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.custom.remove(user, id);
  }

  @Post(':id/run')
  @HttpCode(200)
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Run a saved custom report' })
  @ApiOkResponse({ type: CustomReportResultDto })
  runSaved(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<CustomReportResultDto> {
    return this.custom.runSaved(user, id);
  }

  @Get(':id/export')
  @RequirePermissions('reports:read')
  @ApiOperation({ summary: 'Run a saved custom report and download it as CSV or PDF (`?format=csv|pdf`)' })
  @ApiProduces('text/csv', 'application/pdf')
  @ApiOkResponse({ description: 'text/csv or application/pdf', schema: { type: 'string', format: 'binary' } })
  async exportSaved(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Query() query: ExportCustomReportDto): Promise<StreamableFile> {
    return download(await this.custom.exportSaved(user, id, query.format ?? 'csv'));
  }
}
