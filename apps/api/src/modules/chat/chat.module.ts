import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FriendshipStatus, NotificationType } from '@prisma/client';
import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { RealtimeGateway, RealtimeModule } from '../realtime/realtime.module';

class CreateConversationDto {
  @IsUUID()
  targetUserId: string;
}

class SendMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  content: string;
}

function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async canUsersChat(userA: string, userB: string): Promise<boolean> {
    if (userA === userB) return false;
    const friend = await this.prisma.friendship.findFirst({
      where: {
        status: FriendshipStatus.ACCEPTED,
        OR: [
          { requesterId: userA, addresseeId: userB },
          { requesterId: userB, addresseeId: userA },
        ],
      },
      select: { id: true },
    });
    if (friend) return true;

    const myWorkspaces = await this.prisma.workspaceMember.findMany({
      where: { userId: userA },
      select: { workspaceId: true },
    });
    if (myWorkspaces.length === 0) return false;

    const shared = await this.prisma.workspaceMember.findFirst({
      where: { userId: userB, workspaceId: { in: myWorkspaces.map((w) => w.workspaceId) } },
      select: { id: true },
    });
    return Boolean(shared);
  }

  async getOrCreateConversation(userId: string, targetUserId: string) {
    if (userId === targetUserId) {
      throw new BadRequestException('Cannot create a conversation with yourself');
    }
    const allowed = await this.canUsersChat(userId, targetUserId);
    if (!allowed) {
      throw new ForbiddenException({
        code: 'CHAT_NOT_AUTHORIZED',
        message: 'You can only chat with accepted friends or teammates in a shared workspace.',
      });
    }

    const [userAId, userBId] = canonicalPair(userId, targetUserId);
    const conv = await this.prisma.directConversation.upsert({
      where: { userAId_userBId: { userAId, userBId } },
      create: { userAId, userBId },
      update: {},
      include: {
        userA: { select: { id: true, displayName: true, email: true, profile: true } },
        userB: { select: { id: true, displayName: true, email: true, profile: true } },
      },
    });

    return {
      ...conv,
      otherUser: conv.userAId === userId ? conv.userB : conv.userA,
    };
  }

  async listConversations(userId: string) {
    const convs = await this.prisma.directConversation.findMany({
      where: { OR: [{ userAId: userId }, { userBId: userId }] },
      include: {
        userA: { select: { id: true, displayName: true, email: true, profile: true } },
        userB: { select: { id: true, displayName: true, email: true, profile: true } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
    });

    const unreadCounts = await this.prisma.directMessage.groupBy({
      by: ['conversationId'],
      where: {
        conversationId: { in: convs.map((c) => c.id) },
        senderId: { not: userId },
        readAt: null,
      },
      _count: { _all: true },
    });
    const unreadMap = new Map(unreadCounts.map((u) => [u.conversationId, u._count._all]));

    const items = convs.map((c) => ({
      id: c.id,
      lastMessageAt: c.lastMessageAt,
      createdAt: c.createdAt,
      otherUser: c.userAId === userId ? c.userB : c.userA,
      lastMessage: c.messages[0] || null,
      unreadCount: unreadMap.get(c.id) || 0,
    }));

    const totalUnread = items.reduce((sum, i) => sum + i.unreadCount, 0);
    return { items, totalUnread };
  }

  async getMessages(userId: string, conversationId: string, limit = 100) {
    const conv = await this.prisma.directConversation.findUnique({ where: { id: conversationId } });
    if (!conv) throw new NotFoundException('Conversation not found');
    if (conv.userAId !== userId && conv.userBId !== userId) {
      throw new ForbiddenException('You are not a participant of this conversation');
    }

    // Mark incoming unread messages as read
    await this.prisma.directMessage.updateMany({
      where: { conversationId, senderId: { not: userId }, readAt: null },
      data: { readAt: new Date() },
    });

    return this.prisma.directMessage.findMany({
      where: { conversationId },
      include: { sender: { select: { id: true, displayName: true, email: true } } },
      orderBy: { createdAt: 'asc' },
      take: Math.min(limit, 200),
    });
  }

  async sendMessage(user: AuthUser, conversationId: string, contentRaw: string) {
    const conv = await this.prisma.directConversation.findUnique({ where: { id: conversationId } });
    if (!conv) throw new NotFoundException('Conversation not found');
    if (conv.userAId !== user.id && conv.userBId !== user.id) {
      throw new ForbiddenException('You are not a participant of this conversation');
    }

    const recipientId = conv.userAId === user.id ? conv.userBId : conv.userAId;
    const stillAllowed = await this.canUsersChat(user.id, recipientId);
    if (!stillAllowed) {
      throw new ForbiddenException({
        code: 'CHAT_NOT_AUTHORIZED',
        message: 'You are no longer connected with this user.',
      });
    }

    const content = contentRaw.replace(/<[^>]*>/g, '').trim();
    if (!content) throw new BadRequestException('Message content cannot be empty');

    const msg = await this.prisma.$transaction(async (tx) => {
      const created = await tx.directMessage.create({
        data: { conversationId, senderId: user.id, content },
        include: { sender: { select: { id: true, displayName: true, email: true } } },
      });
      await tx.directConversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: created.createdAt },
      });
      await tx.notification.create({
        data: {
          recipientId,
          type: NotificationType.COMMENT_CREATED,
          title: `رسالة جديدة من ${user.displayName}`,
          body: content.slice(0, 120),
          entityType: 'CHAT',
          entityId: conversationId,
        },
      });
      return created;
    });

    // Real-time delivery over Socket.IO to both sender & recipient
    this.realtime.emitToUser(recipientId, 'chat.message');
    this.realtime.emitToUser(user.id, 'chat.message');

    return msg;
  }
}

@ApiTags('Direct Chat')
@ApiBearerAuth()
@Controller('chat')
export class ChatController {
  constructor(private readonly service: ChatService) {}

  @Post('conversations')
  open(@CurrentUser() user: AuthUser, @Body() dto: CreateConversationDto) {
    return this.service.getOrCreateConversation(user.id, dto.targetUserId);
  }

  @Get('conversations')
  list(@CurrentUser() user: AuthUser) {
    return this.service.listConversations(user.id);
  }

  @Get('conversations/:conversationId/messages')
  messages(
    @CurrentUser() user: AuthUser,
    @Param('conversationId') conversationId: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.getMessages(user.id, conversationId, limit ? Number(limit) : 100);
  }

  @Post('conversations/:conversationId/messages')
  send(
    @CurrentUser() user: AuthUser,
    @Param('conversationId') conversationId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.service.sendMessage(user, conversationId, dto.content);
  }
}

@Module({
  imports: [RealtimeModule],
  controllers: [ChatController],
  providers: [ChatService],
  exports: [ChatService],
})
export class ChatModule {}
