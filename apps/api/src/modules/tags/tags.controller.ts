import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateTagDto, ListTagsQueryDto, TagAttachmentResponseDto, TagResponseDto, TagsByEntityQueryDto, TagTargetDto, UpdateTagDto } from './dto/tag.dto';
import { TagsService } from './tags.service';

/** Tags are lightweight annotations: they use the seeded `notes:*` permissions. */
@ApiTags('tags')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Tag not found' })
@Controller('tags')
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  @Get()
  @RequirePermissions('notes:read')
  @ApiPaginatedResponse(TagResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListTagsQueryDto): Promise<PaginatedResponse<TagResponseDto>> {
    return this.tags.list(user, query);
  }

  // Declared before `:id` so "by-entity" is never parsed as a UUID.
  @Get('by-entity')
  @RequirePermissions('notes:read')
  @ApiOperation({ summary: 'Tags attached to one record' })
  @ApiOkResponse({ type: TagResponseDto, isArray: true })
  byEntity(@CurrentUser() user: RequestUser, @Query() query: TagsByEntityQueryDto): Promise<TagResponseDto[]> {
    return this.tags.listForEntity(user, query);
  }

  @Get(':id')
  @RequirePermissions('notes:read')
  @ApiOkResponse({ type: TagResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<TagResponseDto> {
    return this.tags.get(user, id);
  }

  @Post()
  @RequirePermissions('notes:write')
  @ApiCreatedResponse({ type: TagResponseDto })
  @ApiConflictResponse({ description: 'Tag name already exists' })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateTagDto): Promise<TagResponseDto> {
    return this.tags.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('notes:write')
  @ApiOkResponse({ type: TagResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTagDto): Promise<TagResponseDto> {
    return this.tags.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('notes:delete')
  @HttpCode(204)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.tags.remove(user, id);
  }

  @Post(':id/attach')
  @HttpCode(200)
  @RequirePermissions('notes:write')
  @ApiOperation({ summary: 'Attach the tag to a record (idempotent)' })
  @ApiOkResponse({ type: TagAttachmentResponseDto })
  attach(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TagTargetDto): Promise<TagAttachmentResponseDto> {
    return this.tags.attach(user, id, dto);
  }

  @Post(':id/detach')
  @HttpCode(200)
  @RequirePermissions('notes:write')
  @ApiOperation({ summary: 'Detach the tag from a record (idempotent)' })
  @ApiOkResponse({ type: TagAttachmentResponseDto })
  detach(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TagTargetDto): Promise<TagAttachmentResponseDto> {
    return this.tags.detach(user, id, dto);
  }
}
