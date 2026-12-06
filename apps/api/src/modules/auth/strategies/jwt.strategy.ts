import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Env } from '../../../config/env.validation';
import type { RequestUser } from '../../../common/types/request-user';
import type { AccessTokenPayload } from '../auth.constants';
import { PrincipalService } from '../principal.service';

/** Access-token strategy used by the global JwtAuthGuard. */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService<Env, true>,
    private readonly principals: PrincipalService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.get('JWT_ACCESS_SECRET', { infer: true }),
      ignoreExpiration: false,
      algorithms: ['HS256'],
    });
  }

  async validate(payload: AccessTokenPayload): Promise<RequestUser> {
    if (payload.typ !== 'access') throw new UnauthorizedException('Invalid token type');
    const [user, sessionOk] = await Promise.all([
      this.principals.load(payload.sub, payload.org),
      payload.sid ? this.principals.touchSession(payload.sid, payload.sub) : Promise.resolve(true),
    ]);
    if (!user) throw new UnauthorizedException('User is inactive or no longer exists');
    if (!sessionOk) throw new UnauthorizedException('Session has been signed out');
    return payload.sid ? { ...user, sessionId: payload.sid } : user;
  }
}
