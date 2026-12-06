import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateInvoiceDto, CreatePaymentDto, CreatePaymentLinkDto, SendInvoiceDto, UpdateInvoiceDto } from './dto/invoice-input.dto';
import { InvoiceResponseDto, PaymentLinkResponseDto, PaymentResponseDto } from './dto/invoice-response.dto';
import { ListInvoicesQueryDto, ListPaymentsQueryDto } from './dto/list-invoices-query.dto';
import { InvoicesService } from './invoices.service';

@ApiTags('invoices')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@ApiNotFoundResponse({ description: 'Invoice not found (or belongs to another organization)' })
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  @RequirePermissions('invoices:read')
  @ApiOperation({ summary: 'List invoices (status, clientId, issue/due date range, overdue, search, sort)' })
  @ApiPaginatedResponse(InvoiceResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListInvoicesQueryDto): Promise<PaginatedResponse<InvoiceResponseDto>> {
    return this.invoices.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('invoices:read')
  @ApiOkResponse({ type: InvoiceResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<InvoiceResponseDto> {
    return this.invoices.get(user, id);
  }

  @Post()
  @RequirePermissions('invoices:write')
  @ApiOperation({ summary: 'Create a draft invoice; GST (CGST+SGST vs IGST) and the FY number are computed server-side' })
  @ApiCreatedResponse({ type: InvoiceResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateInvoiceDto): Promise<InvoiceResponseDto> {
    return this.invoices.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('invoices:write')
  @ApiOkResponse({ type: InvoiceResponseDto })
  @ApiConflictResponse({ description: 'Non-draft invoices only accept dueDate, notes and terms' })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateInvoiceDto): Promise<InvoiceResponseDto> {
    return this.invoices.update(user, id, dto);
  }

  @Post(':id/send')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('invoices:write')
  @ApiOperation({ summary: 'draft -> sent and email the invoice to the client (queued)' })
  @ApiOkResponse({ type: InvoiceResponseDto })
  send(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendInvoiceDto): Promise<InvoiceResponseDto> {
    return this.invoices.send(user, id, dto);
  }

  @Post(':id/void')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('invoices:write')
  @ApiOkResponse({ type: InvoiceResponseDto })
  @ApiConflictResponse({ description: 'Paid invoices or invoices with payments cannot be voided' })
  void(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<InvoiceResponseDto> {
    return this.invoices.void(user, id);
  }

  @Get(':id/payments')
  @RequirePermissions('payments:read')
  @ApiPaginatedResponse(PaymentResponseDto)
  listPayments(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListPaymentsQueryDto,
  ): Promise<PaginatedResponse<PaymentResponseDto>> {
    return this.invoices.listPayments(user, id, query);
  }

  @Post(':id/payments')
  @RequirePermissions('payments:write')
  @ApiOperation({ summary: 'Record a payment (amount + TDS both settle the invoice; updates amountPaid/balanceDue/status)' })
  @ApiCreatedResponse({ type: PaymentResponseDto })
  recordPayment(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePaymentDto,
  ): Promise<PaymentResponseDto> {
    return this.invoices.recordPayment(user, id, dto);
  }

  @Post(':id/payment-link')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('invoices:write')
  @ApiOperation({ summary: 'Create a Razorpay Payment Link for the current balance due (requires RAZORPAY_KEY_ID/SECRET)' })
  @ApiOkResponse({ type: PaymentLinkResponseDto })
  createPaymentLink(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePaymentLinkDto,
  ): Promise<PaymentLinkResponseDto> {
    return this.invoices.createPaymentLink(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('invoices:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Soft-deleted (draft or void invoices only)' })
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.invoices.remove(user, id);
  }
}
