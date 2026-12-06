import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ApiError } from '@logisaar/shared-types';
import type { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';
import { RequestContext } from '../context/request-context';

interface Normalized {
  status: number;
  message: string | string[];
  details?: unknown;
}

/**
 * Turns every thrown error into the SPEC error envelope:
 * `{ statusCode, error, message, details?, path, timestamp, requestId }`.
 *
 * - HttpException (incl. ValidationPipe 400s with `details`) -> as is
 * - Prisma P2002 unique violation -> 409, P2025 not found -> 404,
 *   P2003 FK violation -> 409, P2000/P2006/P2007/P2023 bad input -> 400
 * - anything else -> 500 (logged with stack, message hidden)
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') throw exception;
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    const n = this.normalize(exception);
    if (n.status >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack ?? exception.message : String(exception));
    }

    const body: ApiError = {
      statusCode: n.status,
      error: STATUS_CODES[n.status] ?? 'Error',
      message: n.message,
      ...(n.details !== undefined ? { details: n.details } : {}),
      path: req.originalUrl ?? req.url,
      timestamp: new Date().toISOString(),
      requestId: req.id ?? RequestContext.get()?.requestId ?? '',
    };
    if (!res.headersSent) res.status(n.status).json(body);
  }

  private normalize(exception: unknown): Normalized {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'string') return { status, message: response };
      const r = response as { message?: string | string[]; details?: unknown };
      return { status, message: r.message ?? exception.message, details: r.details };
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) return this.fromPrisma(exception);
    if (exception instanceof Prisma.PrismaClientValidationError) {
      return { status: HttpStatus.BAD_REQUEST, message: 'Invalid query arguments' };
    }
    return { status: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal server error' };
  }

  private fromPrisma(e: Prisma.PrismaClientKnownRequestError): Normalized {
    const meta = (e.meta ?? {}) as Record<string, unknown>;
    switch (e.code) {
      case 'P2002':
        return {
          status: HttpStatus.CONFLICT,
          message: 'A record with these values already exists',
          details: { fields: uniqueFields(meta), model: meta.modelName },
        };
      case 'P2025':
        return { status: HttpStatus.NOT_FOUND, message: 'Record not found', details: { model: meta.modelName } };
      case 'P2003':
        return {
          status: HttpStatus.CONFLICT,
          message: 'Related record constraint failed',
          details: { field: meta.field_name, model: meta.modelName },
        };
      case 'P2000':
      case 'P2006':
      case 'P2007':
      case 'P2023':
        return { status: HttpStatus.BAD_REQUEST, message: 'Invalid value', details: { code: e.code } };
      default:
        return { status: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Database error', details: { code: e.code } };
    }
  }
}

function uniqueFields(meta: Record<string, unknown>): string[] | undefined {
  if (Array.isArray(meta.target)) return meta.target as string[];
  // Driver adapters report the constraint under meta.driverAdapterError.cause.constraint
  const cause = (meta.driverAdapterError as { cause?: { constraint?: { fields?: string[] } } } | undefined)?.cause;
  return cause?.constraint?.fields;
}
