import { Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { Namespace, Socket } from 'socket.io';
import { RealtimeEventEnvelope } from '@teamforge/shared-types';
import { PermissionsService } from '../permissions/permissions.module';
import { AuthModule } from '../auth/auth.module';
import { AuthService } from '../auth/auth.service';
import { allowedOrigins } from '../../common/config/environment';

interface AuthedSocket extends Socket {
  data: { userId: string; expiresAt: number; expiryTimer?: NodeJS.Timeout };
}

@WebSocketGateway({
  cors: { origin: allowedOrigins(), credentials: true },
  allowRequest: (req, callback) => callback(null, !req.headers.origin || allowedOrigins().includes(req.headers.origin)),
  namespace: '/realtime',
})
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  @WebSocketServer()
  server: Namespace;

  private readonly logger = new Logger(RealtimeGateway.name);
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private eventSubClient: Redis | null = null;

  constructor(
    private readonly auth: AuthService,
    private readonly permissions: PermissionsService,
  ) {}

  afterInit(server: Namespace) {
    server.use(async (client: AuthedSocket, next) => {
      const auth = client.handshake.auth?.token;
      const header = client.handshake.headers.authorization;
      const token = typeof auth === 'string' ? auth : header?.startsWith('Bearer ') ? header.slice(7) : null;
      if (!token) return next(new Error('Authentication required'));
      try {
        const { user, expiresAt } = await this.auth.authenticateAccessToken(token);
        client.data.userId = user.id;
        client.data.expiresAt = expiresAt;
        next();
      } catch {
        next(new Error('Invalid or expired session'));
      }
    });
    if (process.env.NODE_ENV === 'test') return;
    try {
      const redisOpts = {
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: Number(process.env.REDIS_PORT || 6379),
        password: process.env.REDIS_PASSWORD || undefined,
        maxRetriesPerRequest: 2,
      };
      this.pubClient = new Redis(redisOpts);
      this.subClient = this.pubClient.duplicate();
      for (const client of [this.pubClient, this.subClient]) {
        client.on('error', (error) => this.logger.warn(`Redis adapter: ${error.message}`));
      }
      server.server.adapter(createAdapter(this.pubClient, this.subClient));
      this.logger.log('Socket.IO Redis Adapter initialized');
    } catch (err) {
      this.logger.warn(`Redis Adapter unavailable: ${(err as Error).message}`);
    }
  }

  async onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    try {
      this.eventSubClient = new Redis({
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: Number(process.env.REDIS_PORT || 6379),
        password: process.env.REDIS_PASSWORD || undefined,
        maxRetriesPerRequest: 2,
      });
      this.eventSubClient.on('error', (error) => this.logger.warn(`Redis subscriber: ${error.message}`));
      this.eventSubClient.on('message', (_channel, message) => {
        try {
          const evt = JSON.parse(message) as RealtimeEventEnvelope;
          this.broadcastEvent(evt);
        } catch {
          // ignore malformed event
        }
      });
      await this.eventSubClient.subscribe('teamforge:events');
    } catch (err) {
      this.logger.warn(`Redis event subscriber unavailable: ${(err as Error).message}`);
    }
  }

  async handleConnection(client: AuthedSocket) {
    const delay = Math.min(2147483647, Math.max(0, client.data.expiresAt - Date.now()));
    client.data.expiryTimer = setTimeout(() => client.disconnect(true), delay);
    await client.join(`user:${client.data.userId}`);
  }

  handleDisconnect(client: AuthedSocket) {
    clearTimeout(client.data.expiryTimer);
  }

  @SubscribeMessage('room:join')
  async handleJoinRoom(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() body: { roomType: 'workspace' | 'project' | 'task'; id: string },
  ) {
    const userId = client.data.userId;
    if (!userId || typeof body?.id !== 'string' || body.id.length !== 36) {
      return { ok: false, code: 'UNAUTHORIZED' };
    }
    try {
      if (body.roomType === 'workspace') {
        await this.permissions.requireWorkspaceAccess(userId, body.id, 'workspace:read');
      } else if (body.roomType === 'project') {
        await this.permissions.requireProjectAccess(userId, body.id, 'project:read');
      } else if (body.roomType === 'task') {
        await this.permissions.requireTaskAccess(userId, body.id, 'project:read');
      } else {
        return { ok: false, code: 'INVALID_ROOM_TYPE' };
      }
      const roomName = `${body.roomType}:${body.id}`;
      await client.join(roomName);
      return { ok: true, room: roomName };
    } catch {
      return { ok: false, code: 'FORBIDDEN' };
    }
  }

  broadcastEvent(evt: RealtimeEventEnvelope) {
    if (!this.server) return;
    // Every API instance receives the worker event from Redis. Emit only to its local sockets.
    if (evt.workspaceId) this.server.local.to(`workspace:${evt.workspaceId}`).emit('workspace.changed');
    if (evt.projectId) {
      this.server.local.to(`project:${evt.projectId}`).emit('project.changed');
    }
    if (evt.taskId) this.server.local.to(`task:${evt.taskId}`).emit('task.changed');
  }

  emitToUser(userId: string, event: string) {
    if (!this.server) return;
    this.server.to(`user:${userId}`).emit(event);
  }

  onModuleDestroy() {
    this.pubClient?.disconnect();
    this.subClient?.disconnect();
    this.eventSubClient?.disconnect();
  }
}

@Module({
  imports: [AuthModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
