import { Body, Controller, Delete, Get, Injectable, Module, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';

class UpdateNotificationPrefsDto {
  @IsOptional() @IsBoolean() inAppEnabled?: boolean;
  @IsOptional() @IsBoolean() emailEnabled?: boolean;
  @IsOptional() @IsBoolean() taskAssigned?: boolean;
  @IsOptional() @IsBoolean() taskStatusChanged?: boolean;
  @IsOptional() @IsBoolean() mentions?: boolean;
  @IsOptional() @IsBoolean() comments?: boolean;
  @IsOptional() @IsBoolean() deadlines?: boolean;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, unreadOnly = false, limit = 50) {
    const [items, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { recipientId: userId, ...(unreadOnly ? { readAt: null } : {}) },
        orderBy: { createdAt: 'desc' },
        take: Math.min(limit, 100),
      }),
      this.prisma.notification.count({ where: { recipientId: userId, readAt: null } }),
    ]);
    return { items, unreadCount };
  }

  async markRead(userId: string, notificationId: string) {
    await this.prisma.notification.updateMany({
      where: { id: notificationId, recipientId: userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { read: true };
  }

  async markAllRead(userId: string) {
    const res = await this.prisma.notification.updateMany({
      where: { recipientId: userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updatedCount: res.count };
  }

  async dismiss(userId: string, notificationId: string) {
    await this.prisma.notification.deleteMany({
      where: { id: notificationId, recipientId: userId },
    });
    return { deleted: true };
  }

  async getPreferences(userId: string) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
  }

  async updatePreferences(userId: string, dto: UpdateNotificationPrefsDto) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId, ...dto },
      update: dto,
    });
  }
}

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('unreadOnly') unreadOnly?: string, @Query('limit') limit?: string) {
    return this.service.list(user.id, unreadOnly === 'true', limit ? Number(limit) : 50);
  }

  @Patch(':notificationId/read')
  markRead(@CurrentUser() user: AuthUser, @Param('notificationId') notificationId: string) {
    return this.service.markRead(user.id, notificationId);
  }

  @Patch('read-all')
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.service.markAllRead(user.id);
  }

  @Delete(':notificationId')
  dismiss(@CurrentUser() user: AuthUser, @Param('notificationId') notificationId: string) {
    return this.service.dismiss(user.id, notificationId);
  }

  @Get('preferences')
  getPrefs(@CurrentUser() user: AuthUser) {
    return this.service.getPreferences(user.id);
  }

  @Patch('preferences')
  updatePrefs(@CurrentUser() user: AuthUser, @Body() dto: UpdateNotificationPrefsDto) {
    return this.service.updatePreferences(user.id, dto);
  }
}

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
