import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { LeadImportPreview, LeadImportResult, PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  AssignmentRuleResponseDto,
  CreateAssignmentRuleDto,
  CreateReminderDto,
  ImportLeadsDto,
  LeadScoreResponseDto,
  ListAssignmentRulesQueryDto,
  ListOverdueLeadsQueryDto,
  ListRemindersQueryDto,
  ReminderResponseDto,
  ResolveImportDto,
  UpdateAssignmentRuleDto,
  UpdateReminderDto,
} from './dto/lead-capture.dto';
import { LeadResponseDto } from './dto/lead-response.dto';
import { LeadAssignmentService } from './lead-assignment.service';
import type { UploadedSheet } from './lead-import.service';
import { LeadImportService } from './lead-import.service';
import { LeadRemindersService } from './lead-reminders.service';
import { LeadsService } from './leads.service';

const UPLOAD = FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10 } });
const FILE_BODY = {
  schema: {
    type: 'object',
    required: ['file'],
    properties: {
      file: { type: 'string', format: 'binary' },
      mapping: { type: 'string', description: 'JSON { leadField: "Column" }' },
      source: { type: 'string' },
      ownerId: { type: 'string', format: 'uuid' },
    },
  },
};

/**
 * Lead capture routes under /leads (import, overdue, reminders, scoring). Registered BEFORE
 * LeadsController so static segments (`overdue`, `import`) win over `/:id`.
 */
@ApiTags('leads')
@ApiBearerAuth()
@Controller('leads')
export class LeadCaptureController {
  constructor(
    private readonly leads: LeadsService,
    private readonly imports: LeadImportService,
    private readonly reminders: LeadRemindersService,
  ) {}

  @Get('overdue')
  @RequirePermissions('leads:read')
  @ApiOperation({ summary: 'Open leads whose next follow-up is in the past' })
  @ApiPaginatedResponse(LeadResponseDto)
  overdue(@CurrentUser() user: RequestUser, @Query() query: ListOverdueLeadsQueryDto): Promise<PaginatedResponse<LeadResponseDto>> {
    return this.reminders.overdueLeads(user, query);
  }

  @Post('import/preview')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('leads:import')
  @UseInterceptors(UPLOAD)
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @ApiOperation({ summary: 'Parse a CSV/XLSX and return headers, first rows and the suggested column mapping' })
  preview(@UploadedFile() file: UploadedSheet | undefined): LeadImportPreview {
    return this.imports.preview(file);
  }

  @Post('import')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('leads:import', 'leads:write')
  @UseInterceptors(UPLOAD)
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @ApiOperation({ summary: 'Import leads; duplicates (email / phone / fuzzy name+company) are held for review' })
  import(@CurrentUser() user: RequestUser, @UploadedFile() file: UploadedSheet | undefined, @Body() dto: ImportLeadsDto): Promise<LeadImportResult> {
    return this.imports.import(user, file, dto);
  }

  @Get('import/:batchId')
  @RequirePermissions('leads:import')
  getImport(@CurrentUser() user: RequestUser, @Param('batchId', ParseUUIDPipe) batchId: string): Promise<LeadImportResult> {
    return this.imports.result(user, batchId);
  }

  @Post('import/:batchId/resolve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('leads:import', 'leads:write')
  @ApiOperation({ summary: 'Resolve held duplicates: keep (create), skip, or merge into the matched lead' })
  resolve(@CurrentUser() user: RequestUser, @Param('batchId', ParseUUIDPipe) batchId: string, @Body() dto: ResolveImportDto): Promise<LeadImportResult> {
    return this.imports.resolve(user, batchId, dto);
  }

  @Post(':id/recalculate-score')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('leads:write')
  @ApiOkResponse({ type: LeadScoreResponseDto })
  recalculate(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<LeadScoreResponseDto> {
    return this.leads.recalculateScore(user, id);
  }

  @Get(':id/reminders')
  @RequirePermissions('leads:read')
  @ApiPaginatedResponse(ReminderResponseDto)
  listReminders(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Query() query: ListRemindersQueryDto): Promise<PaginatedResponse<ReminderResponseDto>> {
    return this.reminders.list(user, id, query);
  }

  @Post(':id/reminders')
  @RequirePermissions('leads:write')
  @ApiCreatedResponse({ type: ReminderResponseDto })
  createReminder(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateReminderDto): Promise<ReminderResponseDto> {
    return this.reminders.create(user, id, dto);
  }

  @Patch(':id/reminders/:reminderId')
  @RequirePermissions('leads:write')
  @ApiOkResponse({ type: ReminderResponseDto })
  updateReminder(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('reminderId', ParseUUIDPipe) reminderId: string,
    @Body() dto: UpdateReminderDto,
  ): Promise<ReminderResponseDto> {
    return this.reminders.update(user, id, reminderId, dto);
  }

  @Delete(':id/reminders/:reminderId')
  @RequirePermissions('leads:write')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  removeReminder(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Param('reminderId', ParseUUIDPipe) reminderId: string): Promise<void> {
    return this.reminders.remove(user, id, reminderId);
  }
}

@ApiTags('leads')
@ApiBearerAuth()
@Controller('lead-assignment-rules')
export class LeadAssignmentRulesController {
  constructor(private readonly rules: LeadAssignmentService) {}

  @Get()
  @RequirePermissions('leads:manage')
  @ApiPaginatedResponse(AssignmentRuleResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListAssignmentRulesQueryDto): Promise<PaginatedResponse<AssignmentRuleResponseDto>> {
    return this.rules.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('leads:manage')
  @ApiOkResponse({ type: AssignmentRuleResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<AssignmentRuleResponseDto> {
    return this.rules.get(user, id);
  }

  @Post()
  @RequirePermissions('leads:manage')
  @ApiCreatedResponse({ type: AssignmentRuleResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateAssignmentRuleDto): Promise<AssignmentRuleResponseDto> {
    return this.rules.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('leads:manage')
  @ApiOkResponse({ type: AssignmentRuleResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAssignmentRuleDto): Promise<AssignmentRuleResponseDto> {
    return this.rules.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('leads:manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.rules.remove(user, id);
  }
}
