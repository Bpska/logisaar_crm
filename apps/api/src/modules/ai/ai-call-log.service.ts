import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Db } from '../../common/prisma/prisma.types';
import { AiCallLogsRepository } from './ai-call-log.repository';

/**
 * Logs every `AiProvider` call to `ai_call_logs` (prompt, output, model). This table IS the audit trail
 * for AI calls, so AI endpoints do not also write audit_logs. Returns the new log id.
 */
@Injectable()
export class AiCallLogService {
  constructor(private readonly logs: AiCallLogsRepository) {}

  async record(
    input: {
      organizationId: string;
      userId?: string | null;
      provider: string;
      method: string;
      model?: string | null;
      prompt: unknown;
      output: unknown;
    },
    db?: Db,
  ): Promise<string> {
    const row = await this.logs.create(
      input.organizationId,
      {
        userId: input.userId ?? null,
        provider: input.provider,
        method: input.method,
        model: input.model ?? null,
        prompt: toJson(input.prompt),
        output: toJson(input.output),
      },
      db,
    );
    return row.id;
  }
}

function toJson(v: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(v ?? null)) as Prisma.InputJsonValue;
}
