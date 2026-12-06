import type { UserRef } from '@logisaar/shared-types';
import { toUserRef } from '../../common/mapping/serialize';
import type { TeamResponseDto } from './dto/team.dto';
import type { TeamRow } from './teams.repository';

export function toTeamDto(row: TeamRow): TeamResponseDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    lead: toUserRef(row.lead),
    members: row.members.map((m) => toUserRef(m.user)).filter((u): u is UserRef => u !== null),
    createdAt: row.createdAt.toISOString(),
  };
}
