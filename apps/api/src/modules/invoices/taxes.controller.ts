import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateTaxDto, ListTaxesQueryDto, TaxResponseDto, UpdateTaxDto } from './dto/tax.dto';
import { TaxesService } from './taxes.service';

/** GST tax master (CGST / SGST / IGST / cess rates). Uses the invoices:* permissions. */
@ApiTags('taxes')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@ApiNotFoundResponse({ description: 'Tax not found' })
@Controller('taxes')
export class TaxesController {
  constructor(private readonly taxes: TaxesService) {}

  @Get()
  @RequirePermissions('invoices:read')
  @ApiPaginatedResponse(TaxResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListTaxesQueryDto): Promise<PaginatedResponse<TaxResponseDto>> {
    return this.taxes.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('invoices:read')
  @ApiOkResponse({ type: TaxResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<TaxResponseDto> {
    return this.taxes.get(user, id);
  }

  @Post()
  @RequirePermissions('invoices:write')
  @ApiCreatedResponse({ type: TaxResponseDto })
  @ApiConflictResponse({ description: 'A tax with this name already exists' })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateTaxDto): Promise<TaxResponseDto> {
    return this.taxes.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('invoices:write')
  @ApiOkResponse({ type: TaxResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTaxDto): Promise<TaxResponseDto> {
    return this.taxes.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('invoices:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Soft-deleted' })
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.taxes.remove(user, id);
  }
}
