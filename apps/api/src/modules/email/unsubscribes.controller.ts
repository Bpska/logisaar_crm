import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateUnsubscribeDto, ListUnsubscribesQueryDto, UnsubscribeResponseDto } from './dto/unsubscribe.dto';
import { UnsubscribesService } from './unsubscribes.service';

/** The suppression list: addresses no outbound email may be sent to. */
@ApiTags('comms')
@ApiBearerAuth()
@Controller('comms/email/unsubscribes')
export class UnsubscribesController {
  constructor(private readonly unsubscribes: UnsubscribesService) {}

  @Get()
  @RequirePermissions('comms:read')
  @ApiPaginatedResponse(UnsubscribeResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListUnsubscribesQueryDto): Promise<PaginatedResponse<UnsubscribeResponseDto>> {
    return this.unsubscribes.list(user, query);
  }

  @Post()
  @RequirePermissions('comms:write')
  @ApiCreatedResponse({ type: UnsubscribeResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateUnsubscribeDto): Promise<UnsubscribeResponseDto> {
    return this.unsubscribes.create(user, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('comms:delete')
  @ApiOkResponse({ description: 'Re-subscribes the address' })
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.unsubscribes.remove(user, id);
  }
}
