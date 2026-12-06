import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  CreateEmailSequenceDto,
  EmailSequenceEnrollmentResponseDto,
  EmailSequenceResponseDto,
  EnrollInSequenceDto,
  ListEmailSequencesQueryDto,
  ReplaceSequenceStepsDto,
  UpdateEmailSequenceDto,
} from './dto/email-sequence.dto';
import { EmailSequencesService } from './email-sequences.service';

/** Drip email sequences: ordered templated steps, each enrollment advancing on its own schedule. */
@ApiTags('comms')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Sequence not found' })
@Controller('email-sequences')
export class EmailSequencesController {
  constructor(private readonly sequences: EmailSequencesService) {}

  @Get()
  @RequirePermissions('comms:read')
  @ApiPaginatedResponse(EmailSequenceResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListEmailSequencesQueryDto): Promise<PaginatedResponse<EmailSequenceResponseDto>> {
    return this.sequences.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('comms:read')
  @ApiOkResponse({ type: EmailSequenceResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<EmailSequenceResponseDto> {
    return this.sequences.get(user, id);
  }

  @Post()
  @RequirePermissions('comms:write')
  @ApiCreatedResponse({ type: EmailSequenceResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateEmailSequenceDto): Promise<EmailSequenceResponseDto> {
    return this.sequences.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('comms:write')
  @ApiOkResponse({ type: EmailSequenceResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEmailSequenceDto): Promise<EmailSequenceResponseDto> {
    return this.sequences.update(user, id, dto);
  }

  @Put(':id/steps')
  @RequirePermissions('comms:write')
  @ApiOperation({ summary: 'Replace the sequence\'s steps wholesale (order, delay, template)' })
  @ApiOkResponse({ type: EmailSequenceResponseDto })
  replaceSteps(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplaceSequenceStepsDto): Promise<EmailSequenceResponseDto> {
    return this.sequences.replaceSteps(user, id, dto);
  }

  @Post(':id/enroll')
  @RequirePermissions('comms:write')
  @ApiCreatedResponse({ type: EmailSequenceEnrollmentResponseDto })
  enroll(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EnrollInSequenceDto): Promise<EmailSequenceEnrollmentResponseDto> {
    return this.sequences.enroll(user, id, dto);
  }

  @Get(':id/enrollments')
  @RequirePermissions('comms:read')
  @ApiOkResponse({ type: [EmailSequenceEnrollmentResponseDto] })
  listEnrollments(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<EmailSequenceEnrollmentResponseDto[]> {
    return this.sequences.listEnrollments(user, id);
  }

  @Post('enrollments/:enrollmentId/stop')
  @HttpCode(200)
  @RequirePermissions('comms:write')
  @ApiOkResponse({ type: EmailSequenceEnrollmentResponseDto })
  stopEnrollment(@CurrentUser() user: RequestUser, @Param('enrollmentId', ParseUUIDPipe) enrollmentId: string): Promise<EmailSequenceEnrollmentResponseDto> {
    return this.sequences.stopEnrollment(user, enrollmentId);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('comms:delete')
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.sequences.remove(user, id);
  }
}
