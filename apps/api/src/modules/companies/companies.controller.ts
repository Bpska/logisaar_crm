import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CompaniesService } from './companies.service';
import { CompanyResponseDto, CreateCompanyDto, ListCompaniesQueryDto, UpdateCompanyDto } from './dto/company.dto';

@ApiTags('companies')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Company not found' })
@UseGuards(StaffOnlyGuard)
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  @RequirePermissions('companies:read')
  @ApiOperation({ summary: 'List companies (search, industry filter)' })
  @ApiPaginatedResponse(CompanyResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListCompaniesQueryDto): Promise<PaginatedResponse<CompanyResponseDto>> {
    return this.companies.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('companies:read')
  @ApiOkResponse({ type: CompanyResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<CompanyResponseDto> {
    return this.companies.get(user, id);
  }

  @Post()
  @RequirePermissions('companies:write')
  @ApiCreatedResponse({ type: CompanyResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateCompanyDto): Promise<CompanyResponseDto> {
    return this.companies.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('companies:write')
  @ApiOkResponse({ type: CompanyResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCompanyDto): Promise<CompanyResponseDto> {
    return this.companies.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('companies:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.companies.remove(user, id);
  }
}
