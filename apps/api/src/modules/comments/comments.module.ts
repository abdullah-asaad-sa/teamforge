import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { NotificationType } from '@prisma/client';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import sanitizeHtml from 'sanitize-html';

import { v4 as uuidv4 } from 'uuid';
import { RealtimeEventName } from '@teamforge/shared-types';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { QueueService } from '../../common/queue/queue.module';
import { PermissionsService, taskMembersWithAccess } from '../permissions/permissions.module';

class CreateCommentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  content: string;

  @IsOptional()
  @IsUUID()
  parentCommentId?: string;
}

class UpdateCommentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  content: string;
}

const ALLOWED_TAGS = ['b', 'i', 'em', 'strong', 'code', 'pre', 'p', 'br', 'ul', 'ol', 'li'];

function sanitizeComment(raw: string) {
  const cleanHtml = sanitizeHtml(raw, { allowedTags: ALLOWED_TAGS, allowedAttributes: {} });
  const plainText = cleanHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return { cleanHtml, plainText };
}

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly queueService: QueueService,
  ) {}

  async list(userId: string, taskId: string) {
    await this.permissions.requireTaskAccess(userId, taskId, 'project:read');
    const comments = await this.prisma.taskComment.findMany({
      where: { taskId, deletedAt: null },
      include: {
        author: { select: { id: true, displayName: true, email: true } },
        mentions: { include: { mentionedUser: { select: { id: true, displayName: true, email: true } } } },
        attachments: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    return comments.map((comment) => ({ ...comment, contentHtml: sanitizeComment(comment.contentHtml).cleanHtml }));
  }

  async create(userId: string, taskId: string, dto: CreateCommentDto) {
    const { task, project } = await this.permissions.requireTaskAccess(userId, taskId, 'comment:create');
    const { cleanHtml, plainText } = sanitizeComment(dto.content);
    if (dto.parentCommentId && !await this.prisma.taskComment.findFirst({
      where: { id: dto.parentCommentId, taskId, deletedAt: null }, select: { id: true },
    })) {
      throw new NotFoundException('Parent comment not found for this task');
    }
    const audience = taskMembersWithAccess(project, taskId);

    // Extract @mentions matching workspace members by email or displayName token
    const mentionMatches = [...plainText.matchAll(/@([a-zA-Z0-9._+-]+(?:@[a-zA-Z0-9.-]+)?)/g)].map((m) =>
      m[1].toLowerCase(),
    );
    const workspaceMembers = mentionMatches.length
      ? await this.prisma.workspaceMember.findMany({
          where: audience,
          include: { user: { select: { id: true, email: true, displayName: true } } },
        })
      : [];

    const mentionedUserIds = new Set<string>();
    for (const token of mentionMatches) {
      const match = workspaceMembers.find(
        (m) =>
          m.user.email.toLowerCase() === token ||
          m.user.email.toLowerCase().split('@')[0] === token ||
          m.user.displayName.toLowerCase().replace(/\s+/g, '') === token,
      );
      if (match && match.userId !== userId) {
        mentionedUserIds.add(match.userId);
      }
    }

    const eventId = uuidv4();
    const { comment, outbox } = await this.prisma.$transaction(async (tx) => {
      const created = await tx.taskComment.create({
        data: {
          taskId,
          authorId: userId,
          parentCommentId: dto.parentCommentId ?? null,
          contentHtml: cleanHtml,
          contentText: plainText,
          mentions: mentionedUserIds.size
            ? { create: [...mentionedUserIds].map((mentionedUserId) => ({ mentionedUserId })) }
            : undefined,
        },
        include: {
          author: { select: { id: true, displayName: true, email: true } },
          mentions: { include: { mentionedUser: { select: { id: true, displayName: true, email: true } } } },
        },
      });

      for (const mentionedId of mentionedUserIds) {
        await tx.notification.create({
          data: {
            workspaceId: task.workspaceId,
            recipientId: mentionedId,
            type: NotificationType.USER_MENTIONED,
            title: `Mentioned in ${task.key}`,
            body: `${created.author.displayName} mentioned you: "${plainText.slice(0, 120)}"`,
            entityType: 'TASK',
            entityId: taskId,
          },
        });
      }

      const watchers = await tx.workspaceMember.findMany({
        where: { AND: [audience, { user: { watchedTasks: { some: { taskId } } } }] }, select: { userId: true },
      });
      for (const w of watchers) {
        if (w.userId !== userId && !mentionedUserIds.has(w.userId)) {
          await tx.notification.create({
            data: {
              workspaceId: task.workspaceId,
              recipientId: w.userId,
              type: NotificationType.COMMENT_CREATED,
              title: `New comment on ${task.key}`,
              body: `${created.author.displayName}: "${plainText.slice(0, 120)}"`,
              entityType: 'TASK',
              entityId: taskId,
            },
          });
        }
      }

      const outboxRec = await tx.outboxEvent.create({
        data: {
          eventId,
          workspaceId: task.workspaceId,
          projectId: task.projectId,
          taskId,
          eventType: RealtimeEventName.COMMENT_CREATED,
          payload: { commentId: created.id, taskId, authorId: userId },
        },
      });
      return { comment: created, outbox: outboxRec };
    });

    await this.queueService.enqueueOutboxEvent(outbox.id, outbox.eventId);
    return comment;
  }

  async update(userId: string, commentId: string, dto: UpdateCommentDto) {
    const existing = await this.prisma.taskComment.findUnique({ where: { id: commentId } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Comment not found');
    await this.permissions.requireTaskAccess(userId, existing.taskId, 'comment:create');
    if (existing.authorId !== userId) {
      throw new ForbiddenException('You can only edit your own comments');
    }
    const { cleanHtml, plainText } = sanitizeComment(dto.content);
    return this.prisma.taskComment.update({
      where: { id: commentId },
      data: { contentHtml: cleanHtml, contentText: plainText, editedAt: new Date() },
      include: { author: { select: { id: true, displayName: true, email: true } } },
    });
  }

  async remove(userId: string, commentId: string) {
    const existing = await this.prisma.taskComment.findUnique({ where: { id: commentId } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Comment not found');
    await this.permissions.requireTaskAccess(userId, existing.taskId, 'comment:create');
    if (existing.authorId !== userId) {
      throw new ForbiddenException('You can only delete your own comments');
    }
    await this.prisma.taskComment.update({ where: { id: commentId }, data: { deletedAt: new Date() } });
    return { deleted: true };
  }
}

@ApiTags('Comments')
@ApiBearerAuth()
@Controller()
export class CommentsController {
  constructor(private readonly service: CommentsService) {}

  @Get('tasks/:taskId/comments')
  list(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string) {
    return this.service.list(user.id, taskId);
  }

  @Post('tasks/:taskId/comments')
  create(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string, @Body() dto: CreateCommentDto) {
    return this.service.create(user.id, taskId, dto);
  }

  @Patch('comments/:commentId')
  update(@CurrentUser() user: AuthUser, @Param('commentId') commentId: string, @Body() dto: UpdateCommentDto) {
    return this.service.update(user.id, commentId, dto);
  }

  @Delete('comments/:commentId')
  remove(@CurrentUser() user: AuthUser, @Param('commentId') commentId: string) {
    return this.service.remove(user.id, commentId);
  }
}

@Module({
  controllers: [CommentsController],
  providers: [CommentsService],
  exports: [CommentsService],
})
export class CommentsModule {}
