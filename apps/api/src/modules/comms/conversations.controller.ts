import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { ConversationsService } from './conversations.service';
import { AddConversationNoteDto, AssignConversationDto, ConversationResponseDto, CreateConversationDto, ListConversationsQueryDto, MessageResponseDto, UpdateConversationDto } from './dto/conversation.dto';

@ApiTags('conversations')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Conversation not found' })
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  @RequirePermissions('comms:read')
  @ApiOperation({ summary: 'List conversations with nested messages (filter by clientId, leadId, channel, ...)' })
  @ApiPaginatedResponse(ConversationResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListConversationsQueryDto): Promise<PaginatedResponse<ConversationResponseDto>> {
    return this.conversations.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('comms:read')
  @ApiOkResponse({ type: ConversationResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ConversationResponseDto> {
    return this.conversations.get(user, id);
  }

  @Post()
  @RequirePermissions('comms:write')
  @ApiOperation({ summary: 'Open a conversation; with channel `note` and `body` appends an internal note' })
  @ApiCreatedResponse({ type: ConversationResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateConversationDto): Promise<ConversationResponseDto> {
    return this.conversations.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('comms:write')
  @ApiOkResponse({ type: ConversationResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateConversationDto): Promise<ConversationResponseDto> {
    return this.conversations.update(user, id, dto);
  }

  @Post(':id/read')
  @HttpCode(200)
  @RequirePermissions('comms:write')
  @ApiOperation({ summary: 'Mark all messages as read (unreadCount = 0)' })
  @ApiOkResponse({ type: ConversationResponseDto })
  markRead(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ConversationResponseDto> {
    return this.conversations.markRead(user, id);
  }

  @Post(':id/assign')
  @HttpCode(200)
  @RequirePermissions('comms:write')
  @ApiOperation({ summary: 'Assign (or, with no body, unassign) this conversation for the inbox "assign to" dropdown' })
  @ApiOkResponse({ type: ConversationResponseDto })
  assign(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignConversationDto): Promise<ConversationResponseDto> {
    return this.conversations.assign(user, id, dto);
  }

  @Post(':id/notes')
  @RequirePermissions('comms:write')
  @ApiOperation({ summary: 'Post an internal note inline in this conversation\'s thread' })
  @ApiCreatedResponse({ type: MessageResponseDto })
  addNote(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddConversationNoteDto): Promise<MessageResponseDto> {
    return this.conversations.addNote(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('comms:delete')
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.conversations.remove(user, id);
  }
}
