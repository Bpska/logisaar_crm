import type { ExecutionContext } from '@nestjs/common';
import { createParamDecorator, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { RequestUser } from '../types/request-user';

/** Injects the authenticated RequestUser (or one of its fields). */
export const CurrentUser = createParamDecorator(
  (field: keyof RequestUser | undefined, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    if (!req.user) throw new UnauthorizedException();
    return field ? req.user[field] : req.user;
  },
);
