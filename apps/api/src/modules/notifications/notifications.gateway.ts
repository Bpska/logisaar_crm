import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { OnGatewayConnection } from '@nestjs/websockets';
import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { WS_EVENTS } from '@logisaar/shared-types';
import type { Server, Socket } from 'socket.io';
import type { Env } from '../../config/env.validation';
import type { AccessTokenPayload } from '../auth/auth.constants';
import { PrincipalService } from '../auth/principal.service';
import type { NotificationResponseDto } from './dto/notification.dto';

export const userRoom = (userId: string) => `user:${userId}`;
export const orgRoom = (orgId: string) => `org:${orgId}`;

function extractToken(socket: Socket): string | undefined {
  const auth = socket.handshake.auth as { token?: unknown } | undefined;
  if (typeof auth?.token === 'string' && auth.token) return auth.token.replace(/^Bearer\s+/i, '');
  const header = socket.handshake.headers.authorization;
  if (typeof header === 'string' && /^Bearer\s+/i.test(header)) return header.replace(/^Bearer\s+/i, '');
  const q = socket.handshake.query.token;
  return typeof q === 'string' && q ? q : undefined;
}

/**
 * Socket.IO namespace `/ws`. Clients authenticate with the access token
 * (`io(url + '/ws', { auth: { token } })`) and are joined to `user:<id>` and
 * `org:<orgId>` rooms. CORS comes from CORS_ORIGINS via SocketIoAdapter.
 */
@WebSocketGateway({ namespace: '/ws' })
export class NotificationsGateway implements OnGatewayConnection {
  private readonly logger = new Logger(NotificationsGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly principals: PrincipalService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async handleConnection(socket: Socket): Promise<void> {
    try {
      const token = extractToken(socket);
      if (!token) throw new Error('missing token');
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
        algorithms: ['HS256'],
      });
      if (payload.typ !== 'access') throw new Error('wrong token type');
      const user = await this.principals.load(payload.sub, payload.org);
      if (!user) throw new Error('inactive user');
      socket.data.user = { id: user.id, organizationId: user.organizationId };
      await socket.join([userRoom(user.id), orgRoom(user.organizationId)]);
    } catch (e) {
      this.logger.debug(`Rejected socket ${socket.id}: ${(e as Error).message}`);
      socket.emit('error', { message: 'Unauthorized' });
      socket.disconnect(true);
    }
  }

  emitToUser(userId: string, notification: NotificationResponseDto): void {
    this.server?.to(userRoom(userId)).emit(WS_EVENTS.notification, notification);
  }

  emitToOrg(orgId: string, event: string, payload: unknown): void {
    this.server?.to(orgRoom(orgId)).emit(event, payload);
  }
}
