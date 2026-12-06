import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { RequestUser } from '../types/request-user';

/**
 * Rejects client-portal users. Staff-facing delivery endpoints (projects, tasks,
 * files, ...) are not scoped to a client, so portal users (who hold e.g.
 * `projects:read`) must only reach their data through the `/portal/*` routes.
 * Unauthenticated (`@Public()`) requests have no user and pass through.
 */
@Injectable()
export class StaffOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest<Request & { user?: RequestUser }>().user;
    if (user?.isPortalUser) throw new ForbiddenException('Client portal users cannot access this resource');
    return true;
  }
}
