import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreditNotesService } from './credit-notes.service';
import { CreateCreditNoteDto, CreditNoteResponseDto, ListCreditNotesQueryDto } from './dto/credit-note.dto';

@ApiTags('invoices')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@Controller()
export class CreditNotesController {
  constructor(private readonly creditNotes: CreditNotesService) {}

  @Get('credit-notes')
  @RequirePermissions('invoices:read')
  @ApiOperation({ summary: 'List credit notes (optionally by invoiceId)' })
  @ApiPaginatedResponse(CreditNoteResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListCreditNotesQueryDto): Promise<PaginatedResponse<CreditNoteResponseDto>> {
    return this.creditNotes.list(user, query);
  }

  @Post('invoices/:id/credit-notes')
  @RequirePermissions('invoices:write')
  @ApiOperation({ summary: 'Issue a credit note (reduces the invoice balance due like a payment)' })
  @ApiCreatedResponse({ type: CreditNoteResponseDto })
  create(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCreditNoteDto): Promise<CreditNoteResponseDto> {
    return this.creditNotes.create(user, id, dto);
  }
}
