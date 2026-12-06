import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

/**
 * Runs a unit of work in one interactive transaction. Pass the `tx` argument
 * as the last (`db`) parameter of repository methods and AuditService.record().
 */
@Injectable()
export class TransactionService {
  constructor(private readonly prisma: PrismaService) {}

  run<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>, options?: { timeout?: number }): Promise<T> {
    return this.prisma.$transaction(fn, { timeout: options?.timeout ?? 15_000, maxWait: 5_000 });
  }
}
