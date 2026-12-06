import { decimalToString, toUserRef } from '../../common/mapping/serialize';
import type { TimeEntryResponseDto } from './dto/time-entry.dto';
import { entryAmount } from './time-entries.calc';
import type { TimeEntryRow } from './time-entries.repository';

export function toTimeEntryDto(row: TimeEntryRow): TimeEntryResponseDto {
  return {
    id: row.id,
    userId: row.userId,
    user: toUserRef(row.user),
    projectId: row.projectId,
    project: row.project,
    taskId: row.taskId,
    task: row.task,
    description: row.description,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
    minutes: row.minutes,
    running: row.endedAt === null,
    billable: row.billable,
    hourlyRate: decimalToString(row.hourlyRate),
    amountInr: decimalToString(entryAmount(row.minutes, row.billable, row.hourlyRate)),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
