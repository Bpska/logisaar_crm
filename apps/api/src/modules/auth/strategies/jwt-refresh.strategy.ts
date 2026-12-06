import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Env } from '../../../config/env.validation';
import type { RefreshPrincipal, RefreshTokenPayload } from '../auth.constants';

/** Refresh-token strategy (token in body.refreshToken). Rotation/reuse checks live in AuthService. */
@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(Strategy, 'jwt-refresh') {
  constructor(config: ConfigService<Env, true>) {
    super({
      jwtFromRequest: ExtractJwt.fromBodyField('refreshToken'),
      secretOrKey: config.get('JWT_REFRESH_SECRET', { infer: true }),
      ignoreExpiration: false,
      algorithms: ['HS256'],
      passReqToCallback: true,
    });
  }

  validate(req: Request, payload: RefreshTokenPayload): RefreshPrincipal {
    if (payload.typ !== 'refresh') throw new UnauthorizedException('Invalid token type');
    const token = (req.body as { refreshToken?: string } | undefined)?.refreshToken;
    if (!token) throw new UnauthorizedException();
    return { userId: payload.sub, organizationId: payload.org, token, sessionId: payload.sid };
  }
}
