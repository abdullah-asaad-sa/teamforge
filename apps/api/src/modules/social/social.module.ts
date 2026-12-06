import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FriendshipStatus, NotificationType } from '@prisma/client';
import { IsUUID } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';

class SendFriendRequestDto {
  @IsUUID()
  addresseeId: string;
}

@Injectable()
export class SocialService {
  constructor(private readonly prisma: PrismaService) {}

  async sendFriendRequest(requester: AuthUser, addresseeId: string) {
    if (requester.id === addresseeId) {
      throw new BadRequestException({ code: 'SELF_FRIEND_REQUEST', message: 'You cannot send a friend request to yourself' });
    }
    const target = await this.prisma.user.findUnique({ where: { id: addresseeId } });
    if (!target) throw new NotFoundException('User not found');

    const existing = await this.prisma.friendship.findFirst({
      where: {
        OR: [
          { requesterId: requester.id, addresseeId },
          { requesterId: addresseeId, addresseeId: requester.id },
        ],
      },
    });

    if (existing) {
      if (existing.status === FriendshipStatus.ACCEPTED) {
        throw new ConflictException({ code: 'ALREADY_FRIENDS', message: 'You are already friends' });
      }
      if (existing.status === FriendshipStatus.PENDING) {
        // If the other person already requested us, auto-accept!
        if (existing.requesterId === addresseeId) {
          return this.acceptRequest(requester, existing.id);
        }
        throw new ConflictException({ code: 'REQUEST_ALREADY_PENDING', message: 'Friend request already pending' });
      }
      // If previously rejected, allow re-requesting
      const updated = await this.prisma.friendship.update({
        where: { id: existing.id },
        data: { requesterId: requester.id, addresseeId, status: FriendshipStatus.PENDING },
      });
      await this.prisma.notification.create({
        data: {
          recipientId: addresseeId,
          type: NotificationType.PROJECT_INVITATION,
          title: `طلب صداقة من ${requester.displayName}`,
          body: `أرسل لك ${requester.displayName} طلب صداقة للتواصل والتعاون.`,
          entityType: 'FRIENDSHIP',
          entityId: updated.id,
        },
      });
      return updated;
    }

    const friendship = await this.prisma.friendship.create({
      data: { requesterId: requester.id, addresseeId, status: FriendshipStatus.PENDING },
    });

    await this.prisma.notification.create({
      data: {
        recipientId: addresseeId,
        type: NotificationType.PROJECT_INVITATION,
        title: `طلب صداقة من ${requester.displayName}`,
        body: `أرسل لك ${requester.displayName} طلب صداقة للتواصل والتعاون.`,
        entityType: 'FRIENDSHIP',
        entityId: friendship.id,
      },
    });

    return friendship;
  }

  async acceptRequest(user: AuthUser, friendshipId: string) {
    const rec = await this.prisma.friendship.findUnique({ where: { id: friendshipId } });
    if (!rec) throw new NotFoundException('Friend request not found');
    if (rec.addresseeId !== user.id) {
      throw new ForbiddenException('Only the recipient can accept this friend request');
    }
    if (rec.status === FriendshipStatus.ACCEPTED) {
      return rec;
    }
    const updated = await this.prisma.friendship.update({
      where: { id: friendshipId },
      data: { status: FriendshipStatus.ACCEPTED },
    });

    await this.prisma.notification.create({
      data: {
        recipientId: rec.requesterId,
        type: NotificationType.PROJECT_MEMBER_ADDED,
        title: `تم قبول طلب الصداقة`,
        body: `وافق ${user.displayName} على طلب الصداقة. يمكنكم الآن بدء محادثة مباشرة.`,
        entityType: 'FRIENDSHIP',
        entityId: updated.id,
      },
    });
    return updated;
  }

  async rejectRequest(user: AuthUser, friendshipId: string) {
    const rec = await this.prisma.friendship.findUnique({ where: { id: friendshipId } });
    if (!rec) throw new NotFoundException('Friend request not found');
    if (rec.addresseeId !== user.id) {
      throw new ForbiddenException('Only the recipient can reject this friend request');
    }
    return this.prisma.friendship.update({
      where: { id: friendshipId },
      data: { status: FriendshipStatus.REJECTED },
    });
  }

  async removeFriendship(userId: string, friendshipId: string) {
    const rec = await this.prisma.friendship.findUnique({ where: { id: friendshipId } });
    if (!rec) throw new NotFoundException('Friendship not found');
    if (rec.requesterId !== userId && rec.addresseeId !== userId) {
      throw new ForbiddenException('Not authorized');
    }
    await this.prisma.friendship.delete({ where: { id: friendshipId } });
    return { removed: true };
  }

  async listFriends(userId: string) {
    const all = await this.prisma.friendship.findMany({
      where: {
        status: { in: [FriendshipStatus.ACCEPTED, FriendshipStatus.PENDING] },
        OR: [{ requesterId: userId }, { addresseeId: userId }],
      },
      include: {
        requester: { select: { id: true, displayName: true, email: true, profile: true } },
        addressee: { select: { id: true, displayName: true, email: true, profile: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const friends = all
      .filter((r) => r.status === FriendshipStatus.ACCEPTED)
      .map((r) => ({
        friendshipId: r.id,
        user: r.requesterId === userId ? r.addressee : r.requester,
        since: r.updatedAt,
      }));

    const incomingRequests = all
      .filter((r) => r.status === FriendshipStatus.PENDING && r.addresseeId === userId)
      .map((r) => ({ friendshipId: r.id, user: r.requester, createdAt: r.createdAt }));

    const outgoingRequests = all
      .filter((r) => r.status === FriendshipStatus.PENDING && r.requesterId === userId)
      .map((r) => ({ friendshipId: r.id, user: r.addressee, createdAt: r.createdAt }));

    return { friends, incomingRequests, outgoingRequests };
  }
}

@ApiTags('Friends & Social')
@ApiBearerAuth()
@Controller('friends')
export class SocialController {
  constructor(private readonly service: SocialService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.service.listFriends(user.id);
  }

  @Post('request')
  send(@CurrentUser() user: AuthUser, @Body() dto: SendFriendRequestDto) {
    return this.service.sendFriendRequest(user, dto.addresseeId);
  }

  @Post(':friendshipId/accept')
  accept(@CurrentUser() user: AuthUser, @Param('friendshipId') friendshipId: string) {
    return this.service.acceptRequest(user, friendshipId);
  }

  @Post(':friendshipId/reject')
  reject(@CurrentUser() user: AuthUser, @Param('friendshipId') friendshipId: string) {
    return this.service.rejectRequest(user, friendshipId);
  }

  @Delete(':friendshipId')
  remove(@CurrentUser() user: AuthUser, @Param('friendshipId') friendshipId: string) {
    return this.service.removeFriendship(user.id, friendshipId);
  }
}

@Module({
  controllers: [SocialController],
  providers: [SocialService],
  exports: [SocialService],
})
export class SocialModule {}
