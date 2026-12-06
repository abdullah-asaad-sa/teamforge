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
import { IsDateString, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { PermissionsService } from '../permissions/permissions.module';

class ManualTimeEntryDto {
  @IsInt()
  @Min(1)
  durationMinutes: number;

  @IsOptional()
  @IsDateString()
  startedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

class StartTimerDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

@Injectable()
export class TimeTrackingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  async startTimer(userId: string, taskId: string, dto: StartTimerDto) {
    await this.permissions.requireTaskAccess(userId, taskId, 'time:log');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
      const active = await tx.taskTimeEntry.findFirst({ where: { userId, isRunning: true } });
      if (active) {
        throw new ConflictException({
          code: 'TIMER_ALREADY_RUNNING',
          message: 'You already have an active timer running. Stop it before starting a new one.',
          details: { activeEntryId: active.id, taskId: active.taskId },
        });
      }
      return tx.taskTimeEntry.create({
        data: {
          taskId,
          userId,
          description: dto.description,
          startedAt: new Date(),
          isRunning: true,
          durationMinutes: 0,
        },
      });
    });
  }

  async stopTimer(userId: string, entryId: string) {
    const entry = await this.prisma.taskTimeEntry.findUnique({ where: { id: entryId } });
    if (!entry) throw new NotFoundException('Time entry not found');
    if (entry.userId !== userId) throw new ForbiddenException('Cannot stop another user timer');
    if (!entry.isRunning) throw new BadRequestException('Timer is not running');

    const endedAt = new Date();
    const durationMinutes = Math.max(1, Math.round((endedAt.getTime() - entry.startedAt.getTime()) / 60000));
    const result = await this.prisma.taskTimeEntry.updateMany({
      where: { id: entryId, isRunning: true },
      data: { endedAt, isRunning: false, durationMinutes },
    });
    if (!result.count) throw new BadRequestException('Timer is not running');
    return { ...entry, endedAt, isRunning: false, durationMinutes };
  }

  async logManual(userId: string, taskId: string, dto: ManualTimeEntryDto) {
    await this.permissions.requireTaskAccess(userId, taskId, 'time:log');
    const startedAt = dto.startedAt ? new Date(dto.startedAt) : new Date(Date.now() - dto.durationMinutes * 60000);
    const endedAt = new Date(startedAt.getTime() + dto.durationMinutes * 60000);
    return this.prisma.taskTimeEntry.create({
      data: {
        taskId,
        userId,
        description: dto.description,
        startedAt,
        endedAt,
        durationMinutes: dto.durationMinutes,
        isRunning: false,
      },
    });
  }

  async listForTask(userId: string, taskId: string) {
    await this.permissions.requireTaskAccess(userId, taskId, 'project:read');
    return this.prisma.taskTimeEntry.findMany({
      where: { taskId },
      include: { user: { select: { id: true, displayName: true } } },
      orderBy: { startedAt: 'desc' },
    });
  }

  async getMySummary(userId: string) {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(startOfDay.getTime() - 6 * 24 * 60 * 60 * 1000);

    const [activeTimer, weekEntries] = await Promise.all([
      this.prisma.taskTimeEntry.findFirst({
        where: { userId, isRunning: true },
        include: { task: { select: { id: true, key: true, title: true } } },
      }),
      this.prisma.taskTimeEntry.findMany({
        where: { userId, startedAt: { gte: startOfWeek } },
        include: { task: { select: { id: true, key: true, title: true, projectId: true } } },
        orderBy: { startedAt: 'desc' },
      }),
    ]);

    const todayMinutes = weekEntries
      .filter((e) => e.startedAt >= startOfDay)
      .reduce((sum, e) => sum + e.durationMinutes, 0);
    const weekMinutes = weekEntries.reduce((sum, e) => sum + e.durationMinutes, 0);

    return { activeTimer, todayMinutes, weekMinutes, entries: weekEntries };
  }

  async remove(userId: string, entryId: string) {
    const entry = await this.prisma.taskTimeEntry.findUnique({ where: { id: entryId } });
    if (!entry) throw new NotFoundException('Time entry not found');
    if (entry.userId !== userId) throw new ForbiddenException('Can only delete your own time entries');
    await this.prisma.taskTimeEntry.delete({ where: { id: entryId } });
    return { deleted: true };
  }
}

@ApiTags('Time Tracking')
@ApiBearerAuth()
@Controller()
export class TimeTrackingController {
  constructor(private readonly service: TimeTrackingService) {}

  @Post('tasks/:taskId/time-entries/start')
  start(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string, @Body() dto: StartTimerDto) {
    return this.service.startTimer(user.id, taskId, dto);
  }

  @Post('time-entries/:entryId/stop')
  stop(@CurrentUser() user: AuthUser, @Param('entryId') entryId: string) {
    return this.service.stopTimer(user.id, entryId);
  }

  @Post('tasks/:taskId/time-entries')
  manual(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string, @Body() dto: ManualTimeEntryDto) {
    return this.service.logManual(user.id, taskId, dto);
  }

  @Get('tasks/:taskId/time-entries')
  list(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string) {
    return this.service.listForTask(user.id, taskId);
  }

  @Get('time-entries/me/summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.service.getMySummary(user.id);
  }

  @Delete('time-entries/:entryId')
  remove(@CurrentUser() user: AuthUser, @Param('entryId') entryId: string) {
    return this.service.remove(user.id, entryId);
  }
}

@Module({
  controllers: [TimeTrackingController],
  providers: [TimeTrackingService],
  exports: [TimeTrackingService],
})
export class TimeTrackingModule {}
