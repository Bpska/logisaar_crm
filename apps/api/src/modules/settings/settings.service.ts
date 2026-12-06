import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { jsonObject } from '../../common/mapping/serialize';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import type { OrganizationResponseDto, UpdateOrganizationDto } from './dto/organization.dto';
import { toOrganizationDto } from './settings.mapper';
import { OrganizationRepository } from './settings.repository';

@Injectable()
export class SettingsService {
  constructor(
    private readonly orgs: OrganizationRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async getOrganization(user: RequestUser): Promise<OrganizationResponseDto> {
    return toOrganizationDto(await this.orgs.findOrFail(user.organizationId));
  }

  updateOrganization(user: RequestUser, dto: UpdateOrganizationDto): Promise<OrganizationResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.orgs.findOrFail(user.organizationId, db);
      const { settings, ...rest } = dto;
      const data: Prisma.OrganizationUncheckedUpdateInput = { ...rest };
      if (settings) data.settings = { ...jsonObject(before.settings), ...settings } as Prisma.InputJsonObject;
      const after = await this.orgs.update(user.organizationId, data, db);
      await this.audit.record(
        { actor: user, action: 'update', entityType: 'organization', entityId: user.organizationId, before, after },
        db,
      );
      return toOrganizationDto(after);
    });
  }
}
