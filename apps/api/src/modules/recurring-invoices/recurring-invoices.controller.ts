import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { InvoiceResponseDto } from '../invoices/dto/invoice-response.dto';
import { CreateRecurringInvoiceDto, ListRecurringInvoicesQueryDto, RecurringInvoiceResponseDto, UpdateRecurringInvoiceDto } from './dto/recurring-invoice.dto';
import { RecurringInvoicesService } from './recurring-invoices.service';

@ApiTags('recurring-invoices')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@ApiNotFoundResponse({ description: 'Recurring invoice not found' })
@Controller('recurring-invoices')
export class RecurringInvoicesController {
  constructor(private readonly recurring: RecurringInvoicesService) {}

  @Get()
  @RequirePermissions('invoices:read')
  @ApiPaginatedResponse(RecurringInvoiceResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListRecurringInvoicesQueryDto): Promise<PaginatedResponse<RecurringInvoiceResponseDto>> {
    return this.recurring.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('invoices:read')
  @ApiOkResponse({ type: RecurringInvoiceResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<RecurringInvoiceResponseDto> {
    return this.recurring.get(user, id);
  }

  @Post()
  @RequirePermissions('invoices:write')
  @ApiCreatedResponse({ type: RecurringInvoiceResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateRecurringInvoiceDto): Promise<RecurringInvoiceResponseDto> {
    return this.recurring.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('invoices:write')
  @ApiOkResponse({ type: RecurringInvoiceResponseDto })
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRecurringInvoiceDto,
  ): Promise<RecurringInvoiceResponseDto> {
    return this.recurring.update(user, id, dto);
  }

  @Post(':id/run')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('invoices:write')
  @ApiOperation({ summary: 'Generate the next scheduled invoice now and advance nextRunAt' })
  @ApiOkResponse({ type: InvoiceResponseDto })
  run(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<InvoiceResponseDto> {
    return this.recurring.runNow(user, id);
  }

  @Delete(':id')
  @RequirePermissions('invoices:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Soft-deleted' })
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.recurring.remove(user, id);
  }
}
