import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ApiKeyAuthService } from '../../modules/api-keys/api-key-auth.service';

/**
 * Global guard: every route needs a valid access token unless marked `@Public()`.
 * Additive alternative: a bearer token shaped like an API key (`lsk_...`) is authenticated
 * against `api_keys` instead of being handed to the JWT passport strategy, so normal
 * user JWTs are completely unaffected.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly apiKeys: ApiKeyAuthService,
  ) {
    super();
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ')) {
      const token = auth.slice('Bearer '.length);
      if (this.apiKeys.isApiKey(token)) {
        const user = await this.apiKeys.authenticate(token);
        if (!user) throw new UnauthorizedException('Invalid or revoked API key');
        (req as Request & { user?: unknown }).user = user;
        return true;
      }
    }
    return super.canActivate(context) as Promise<boolean>;
  }
}
