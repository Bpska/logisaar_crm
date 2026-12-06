import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { ListWebhooksLogQueryDto, WebhookLogResponseDto } from './dto/webhooks-log.dto';
import { WebhooksLogService } from './webhooks-log.service';

@ApiTags('webhooks-log')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@Controller('webhooks-log')
export class WebhooksLogController {
  constructor(private readonly log: WebhooksLogService) {}

  @Get()
  @RequirePermissions('settings:manage')
  @ApiOperation({ summary: 'Recent inbound webhooks (lead capture, WhatsApp, Razorpay) for operational visibility' })
  @ApiPaginatedResponse(WebhookLogResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListWebhooksLogQueryDto): Promise<PaginatedResponse<WebhookLogResponseDto>> {
    return this.log.list(user, query);
  }
}
