import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import type { RequestUser } from '../../common/types/request-user';
import { GdprDeleteDto, GdprDeleteResponseDto } from './dto/gdpr.dto';
import { GdprService } from './gdpr.service';

@ApiTags('clients')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@Controller('clients/:id')
export class GdprController {
  constructor(private readonly gdpr: GdprService) {}

  @Get('gdpr-export')
  @RequirePermissions('clients:gdpr')
  @ApiOperation({ summary: 'GDPR/DPDP data-subject access request: every record linked to this client, bundled as JSON' })
  export(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<Record<string, unknown>> {
    return this.gdpr.export(user, id);
  }

  @Post('gdpr-delete')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('clients:gdpr')
  @ApiOperation({
    summary: 'GDPR/DPDP data-subject deletion: hard-deletes personal data and anonymizes the client. Invoices/payments are retained (Indian tax law). Irreversible.',
  })
  @ApiOkResponse({ type: GdprDeleteResponseDto })
  delete(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GdprDeleteDto): Promise<GdprDeleteResponseDto> {
    return this.gdpr.delete(user, id, dto);
  }
}
