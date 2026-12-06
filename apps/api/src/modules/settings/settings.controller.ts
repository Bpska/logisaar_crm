import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import type { RequestUser } from '../../common/types/request-user';
import { OrganizationResponseDto, UpdateOrganizationDto } from './dto/organization.dto';
import { SettingsService } from './settings.service';

@ApiTags('settings')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('organization')
  @RequirePermissions('settings:read')
  @ApiOperation({ summary: 'Organization profile (shown on invoices and client emails)' })
  @ApiOkResponse({ type: OrganizationResponseDto })
  get(@CurrentUser() user: RequestUser): Promise<OrganizationResponseDto> {
    return this.settings.getOrganization(user);
  }

  @Patch('organization')
  @RequirePermissions('settings:write')
  @ApiOkResponse({ type: OrganizationResponseDto })
  update(@CurrentUser() user: RequestUser, @Body() dto: UpdateOrganizationDto): Promise<OrganizationResponseDto> {
    return this.settings.updateOrganization(user, dto);
  }
}
