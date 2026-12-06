import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { ContactsService } from './contacts.service';
import { ContactResponseDto, CreateContactDto, ListContactsQueryDto, UpdateContactDto } from './dto/contact.dto';

@ApiTags('contacts')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Contact not found' })
@UseGuards(StaffOnlyGuard)
@Controller('contacts')
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get()
  @RequirePermissions('contacts:read')
  @ApiOperation({ summary: 'List contacts (filter by clientId, companyId, leadId, isPrimary)' })
  @ApiPaginatedResponse(ContactResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListContactsQueryDto): Promise<PaginatedResponse<ContactResponseDto>> {
    return this.contacts.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('contacts:read')
  @ApiOkResponse({ type: ContactResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ContactResponseDto> {
    return this.contacts.get(user, id);
  }

  @Post()
  @RequirePermissions('contacts:write')
  @ApiCreatedResponse({ type: ContactResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateContactDto): Promise<ContactResponseDto> {
    return this.contacts.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('contacts:write')
  @ApiOkResponse({ type: ContactResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateContactDto): Promise<ContactResponseDto> {
    return this.contacts.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('contacts:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.contacts.remove(user, id);
  }
}
