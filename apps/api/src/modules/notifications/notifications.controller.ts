import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { ListNotificationsQueryDto, NotificationResponseDto, UnreadCountDto } from './dto/notification.dto';
import { NotificationPreferencesResponseDto, UpdateNotificationPreferencesDto } from './dto/notification-preference.dto';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationsService } from './notifications.service';

/** Per-user inbox: no permission needed beyond being authenticated. */
@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly preferences: NotificationPreferencesService,
  ) {}

  /** The caller's own delivery preferences (channel defaults filled in). */
  @Get('preferences')
  @ApiOkResponse({ type: NotificationPreferencesResponseDto })
  getPreferences(@CurrentUser() user: RequestUser): Promise<NotificationPreferencesResponseDto> {
    return this.preferences.get(user);
  }

  /** Replaces the caller's preference set; rows left out revert to the channel default. */
  @Put('preferences')
  @ApiOkResponse({ type: NotificationPreferencesResponseDto })
  putPreferences(@CurrentUser() user: RequestUser, @Body() dto: UpdateNotificationPreferencesDto): Promise<NotificationPreferencesResponseDto> {
    return this.preferences.replace(user, dto);
  }

  @Get()
  list(
    @CurrentUser() user: RequestUser,
    @Query() query: ListNotificationsQueryDto,
  ): Promise<PaginatedResponse<NotificationResponseDto>> {
    return this.notifications.list(user, query);
  }

  @Get('unread-count')
  @ApiOkResponse({ type: UnreadCountDto })
  unreadCount(@CurrentUser() user: RequestUser): Promise<UnreadCountDto> {
    return this.notifications.unreadCount(user);
  }

  @Patch(':id/read')
  @ApiOkResponse({ type: NotificationResponseDto })
  markRead(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<NotificationResponseDto> {
    return this.notifications.markRead(user, id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  markAllRead(@CurrentUser() user: RequestUser): Promise<{ updated: number }> {
    return this.notifications.markAllRead(user);
  }
}
