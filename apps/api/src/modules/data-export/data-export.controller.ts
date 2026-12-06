import { Controller, Get, Param, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import type { RequestUser } from '../../common/types/request-user';
import { DataExportService, EXPORTABLE_ENTITIES } from './data-export.service';

@ApiTags('data-export')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@Controller('export')
export class DataExportController {
  constructor(private readonly exportSvc: DataExportService) {}

  @Get('all.zip')
  @RequirePermissions('settings:manage')
  @ApiOperation({ summary: `Every entity (${EXPORTABLE_ENTITIES.join(', ')}) as one CSV each, in a single zip` })
  async all(@CurrentUser() user: RequestUser, @Res() res: Response): Promise<void> {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="logisaar-export-${new Date().toISOString().slice(0, 10)}.zip"`);
    const stream = await this.exportSvc.streamAllZip(user);
    stream.pipe(res);
  }

  @Get(':entity')
  @RequirePermissions('settings:manage')
  @ApiParam({ name: 'entity', enum: EXPORTABLE_ENTITIES })
  @ApiOperation({ summary: 'Stream a CSV export of one entity for this organization' })
  async one(@CurrentUser() user: RequestUser, @Param('entity') entity: string, @Res() res: Response): Promise<void> {
    const { csv, fileName } = await this.exportSvc.toCsv(user, entity);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(csv);
  }
}
