import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CannedResponsesService } from './canned-responses.service';
import { CannedResponseResponseDto, CreateCannedResponseDto, ListCannedResponsesQueryDto, UpdateCannedResponseDto } from './dto/canned-response.dto';

/** Saved reply text, triggered in the inbox composer by typing `/shortcut` ("quick replies"). */
@ApiTags('comms')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Canned response not found' })
@Controller('canned-responses')
export class CannedResponsesController {
  constructor(private readonly cannedResponses: CannedResponsesService) {}

  @Get()
  @RequirePermissions('comms:read')
  @ApiPaginatedResponse(CannedResponseResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListCannedResponsesQueryDto): Promise<PaginatedResponse<CannedResponseResponseDto>> {
    return this.cannedResponses.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('comms:read')
  @ApiOkResponse({ type: CannedResponseResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<CannedResponseResponseDto> {
    return this.cannedResponses.get(user, id);
  }

  @Post()
  @RequirePermissions('comms:write')
  @ApiCreatedResponse({ type: CannedResponseResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateCannedResponseDto): Promise<CannedResponseResponseDto> {
    return this.cannedResponses.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('comms:write')
  @ApiOkResponse({ type: CannedResponseResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCannedResponseDto): Promise<CannedResponseResponseDto> {
    return this.cannedResponses.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('comms:delete')
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.cannedResponses.remove(user, id);
  }
}
