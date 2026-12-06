import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateNoteDto, ListNotesQueryDto, NoteResponseDto, UpdateNoteDto } from './dto/note.dto';
import { NotesService } from './notes.service';

@ApiTags('notes')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Note not found' })
@Controller('notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get()
  @RequirePermissions('notes:read')
  @ApiOperation({ summary: 'List notes, usually for one record: ?entityType=lead&entityId=...' })
  @ApiPaginatedResponse(NoteResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListNotesQueryDto): Promise<PaginatedResponse<NoteResponseDto>> {
    return this.notes.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('notes:read')
  @ApiOkResponse({ type: NoteResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<NoteResponseDto> {
    return this.notes.get(user, id);
  }

  @Post()
  @RequirePermissions('notes:write')
  @ApiCreatedResponse({ type: NoteResponseDto })
  @ApiBadRequestResponse({ description: 'The referenced record does not exist in this organization' })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateNoteDto): Promise<NoteResponseDto> {
    return this.notes.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('notes:write')
  @ApiOkResponse({ type: NoteResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNoteDto): Promise<NoteResponseDto> {
    return this.notes.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('notes:write')
  @HttpCode(204)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.notes.remove(user, id);
  }
}
