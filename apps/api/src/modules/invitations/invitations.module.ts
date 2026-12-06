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
import { InvitationStatus, NotificationType, WorkspaceRole } from '@prisma/client';
import { IsEmail, IsEnum, IsOptional } from 'class-validator';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { RealtimeEventName } from '@teamforge/shared-types';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { EmailService } from '../../common/email/email.module';
import { PrismaService } from '../../common/prisma/prisma.module';
import { QueueService } from '../../common/queue/queue.module';
import { PermissionsService, workspaceAdmin } from '../permissions/permissions.module';

class CreateInvitationDto {
  @IsEmail()
  email: string;

  @IsOptional()
  @IsEnum(WorkspaceRole)
  role?: WorkspaceRole;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly emailService: EmailService,
    private readonly queueService: QueueService,
  ) {}

  async create(userId: string, workspaceId: string, dto: CreateInvitationDto) {
    const member = await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:invite');
    if (dto.role && workspaceAdmin(dto.role) && member.role !== WorkspaceRole.OWNER) {
      throw new ForbiddenException('Only a workspace owner can invite administrators or owners');
    }
    const email = dto.email.trim().toLowerCase();

    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      const alreadyMember = await this.prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: existingUser.id } },
      });
      if (alreadyMember) {
        throw new ConflictException({ code: 'ALREADY_MEMBER', message: 'User is already a member of this workspace' });
      }
    }

    const existingInvite = await this.prisma.workspaceInvitation.findFirst({
      where: { workspaceId, email, status: InvitationStatus.PENDING, expiresAt: { gt: new Date() } },
    });
    if (existingInvite) {
      throw new ConflictException({ code: 'INVITATION_ALREADY_PENDING', message: 'An active invitation already exists for this email' });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const workspace = await this.prisma.workspace.findUnique({ where: { id: workspaceId } });

    const invitation = await this.prisma.workspaceInvitation.create({
      data: {
        workspaceId,
        email,
        role: dto.role || WorkspaceRole.MEMBER,
        tokenHash: hashToken(rawToken),
        invitedById: userId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    if (existingUser) {
      await this.prisma.notification.create({
        data: {
          workspaceId,
          recipientId: existingUser.id,
          type: NotificationType.WORKSPACE_INVITATION,
          title: `Invitation to ${workspace?.name || 'Workspace'}`,
          body: `You have been invited to join ${workspace?.name} as ${invitation.role}.`,
          entityType: 'INVITATION',
          entityId: invitation.id,
        },
      });
    }

    const appUrl = process.env.APP_URL || 'http://localhost:5173';
    await this.emailService.send({
      to: email,
      subject: `You're invited to join ${workspace?.name} on TeamForge`,
      html: `<p>Join <b>${workspace?.name}</b>: <a href="${appUrl}/invitations/accept?token=${rawToken}">Accept Invitation</a></p>`,
      text: `Accept invitation: ${appUrl}/invitations/accept?token=${rawToken}`,
      token: rawToken,
    });

    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
    };
  }

  async list(userId: string, workspaceId: string) {
    await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:invite');
    return this.prisma.workspaceInvitation.findMany({
      where: { workspaceId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        invitedBy: { select: { id: true, displayName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revoke(userId: string, workspaceId: string, invitationId: string) {
    await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:invite');
    const inv = await this.prisma.workspaceInvitation.findFirst({
      where: { id: invitationId, workspaceId },
    });
    if (!inv) throw new NotFoundException('Invitation not found');
    return this.prisma.workspaceInvitation.update({
      where: { id: inv.id },
      data: { status: InvitationStatus.REVOKED },
    });
  }

  async acceptByToken(user: AuthUser, rawToken: string) {
    const tokenHash = hashToken(rawToken);
    const inv = await this.prisma.workspaceInvitation.findUnique({
      where: { tokenHash },
      include: { workspace: true },
    });
    if (!inv) {
      throw new BadRequestException({ code: 'INVALID_INVITATION', message: 'Invalid invitation token' });
    }
    if (inv.status === InvitationStatus.ACCEPTED && inv.acceptedById === user.id) {
      // Idempotent repeat acceptance by the same user
      return { accepted: true, workspaceId: inv.workspaceId, idempotent: true };
    }
    if (inv.status !== InvitationStatus.PENDING) {
      throw new BadRequestException({ code: 'INVITATION_NOT_PENDING', message: `Invitation is already ${inv.status}` });
    }
    if (inv.expiresAt < new Date()) {
      await this.prisma.workspaceInvitation.update({
        where: { id: inv.id },
        data: { status: InvitationStatus.EXPIRED },
      });
      throw new BadRequestException({ code: 'INVITATION_EXPIRED', message: 'Invitation has expired' });
    }
    if (inv.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new ForbiddenException({
        code: 'INVITATION_EMAIL_MISMATCH',
        message: 'This invitation was issued for a different email address',
      });
    }

    const eventId = uuidv4();
    const outbox = await this.prisma.$transaction(async (tx) => {
      // Conditional atomic update prevents double-acceptance race
      const updated = await tx.workspaceInvitation.updateMany({
        where: { id: inv.id, status: InvitationStatus.PENDING, expiresAt: { gt: new Date() } },
        data: { status: InvitationStatus.ACCEPTED, acceptedById: user.id },
      });
      if (updated.count === 0) {
        throw new ConflictException({ code: 'INVITATION_ALREADY_USED', message: 'Invitation already processed' });
      }

      await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: inv.workspaceId, userId: user.id } },
        create: { workspaceId: inv.workspaceId, userId: user.id, role: inv.role },
        update: {},
      });

      await tx.activityLog.create({
        data: {
          workspaceId: inv.workspaceId,
          actorId: user.id,
          entityType: 'WORKSPACE_MEMBER',
          entityId: user.id,
          action: 'member.joined',
          metadata: { role: inv.role, email: user.email },
        },
      });

      return tx.outboxEvent.create({
        data: {
          eventId,
          workspaceId: inv.workspaceId,
          eventType: RealtimeEventName.MEMBER_JOINED,
          payload: { userId: user.id, displayName: user.displayName, role: inv.role },
        },
      });
    });

    await this.queueService.enqueueOutboxEvent(outbox.id, outbox.eventId);
    return { accepted: true, workspaceId: inv.workspaceId, workspaceName: inv.workspace.name };
  }


  async listForUser(user: AuthUser) {
    return this.prisma.workspaceInvitation.findMany({
      where: {
        email: user.email.toLowerCase(),
        status: InvitationStatus.PENDING,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        workspace: { select: { id: true, name: true, slug: true, description: true } },
        invitedBy: { select: { id: true, displayName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async acceptById(user: AuthUser, invitationId: string) {
    const inv = await this.prisma.workspaceInvitation.findUnique({
      where: { id: invitationId },
      include: { workspace: true },
    });
    if (!inv) throw new NotFoundException('Invitation not found');
    if (inv.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new ForbiddenException({
        code: 'INVITATION_EMAIL_MISMATCH',
        message: 'This invitation was issued for a different email address',
      });
    }
    if (inv.status === InvitationStatus.ACCEPTED && inv.acceptedById === user.id) {
      return { accepted: true, workspaceId: inv.workspaceId, idempotent: true };
    }
    if (inv.status !== InvitationStatus.PENDING || inv.expiresAt < new Date()) {
      throw new BadRequestException({ code: 'INVITATION_NOT_PENDING', message: 'Invitation is no longer valid' });
    }
    const eventId = uuidv4();
    const outbox = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.workspaceInvitation.updateMany({
        where: { id: inv.id, status: InvitationStatus.PENDING, expiresAt: { gt: new Date() } },
        data: { status: InvitationStatus.ACCEPTED, acceptedById: user.id },
      });
      if (updated.count === 0) {
        throw new ConflictException({ code: 'INVITATION_ALREADY_USED', message: 'Invitation already processed' });
      }
      await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: inv.workspaceId, userId: user.id } },
        create: { workspaceId: inv.workspaceId, userId: user.id, role: inv.role },
        update: {},
      });
      await tx.notification.create({
        data: {
          workspaceId: inv.workspaceId,
          recipientId: inv.invitedById,
          type: NotificationType.PROJECT_MEMBER_ADDED,
          title: `قبل ${user.displayName} الدعوة`,
          body: `انضم ${user.displayName} إلى مساحة العمل "${inv.workspace.name}". يمكنكم الآن التواصل في المحادثات.`,
          entityType: 'WORKSPACE',
          entityId: inv.workspaceId,
        },
      });
      await tx.activityLog.create({
        data: {
          workspaceId: inv.workspaceId,
          actorId: user.id,
          entityType: 'WORKSPACE_MEMBER',
          entityId: user.id,
          action: 'member.joined',
          metadata: { role: inv.role, email: user.email },
        },
      });
      return tx.outboxEvent.create({
        data: {
          eventId,
          workspaceId: inv.workspaceId,
          eventType: RealtimeEventName.MEMBER_JOINED,
          payload: { userId: user.id, displayName: user.displayName, role: inv.role },
        },
      });
    });
    await this.queueService.enqueueOutboxEvent(outbox.id, outbox.eventId);
    return { accepted: true, workspaceId: inv.workspaceId, workspaceName: inv.workspace.name };
  }

  async rejectById(user: AuthUser, invitationId: string) {
    const inv = await this.prisma.workspaceInvitation.findUnique({ where: { id: invitationId } });
    if (!inv || inv.status !== InvitationStatus.PENDING) {
      throw new BadRequestException('Invitation is not pending');
    }
    if (inv.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new ForbiddenException('Email mismatch');
    }
    await this.prisma.workspaceInvitation.update({
      where: { id: inv.id },
      data: { status: InvitationStatus.REJECTED },
    });
    return { rejected: true };
  }

  async rejectByToken(user: AuthUser, rawToken: string) {
    const inv = await this.prisma.workspaceInvitation.findUnique({ where: { tokenHash: hashToken(rawToken) } });
    if (!inv || inv.status !== InvitationStatus.PENDING) {
      throw new BadRequestException({ code: 'INVALID_INVITATION', message: 'Invitation is not pending' });
    }
    if (inv.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new ForbiddenException('Email mismatch');
    }
    await this.prisma.workspaceInvitation.update({
      where: { id: inv.id },
      data: { status: InvitationStatus.REJECTED },
    });
    return { rejected: true };
  }
}

@ApiTags('Invitations')
@ApiBearerAuth()
@Controller()
export class InvitationsController {
  constructor(private readonly service: InvitationsService) {}

  @Post('workspaces/:workspaceId/invitations')
  create(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId') workspaceId: string,
    @Body() dto: CreateInvitationDto,
  ) {
    return this.service.create(user.id, workspaceId, dto);
  }

  @Get('workspaces/:workspaceId/invitations')
  list(@CurrentUser() user: AuthUser, @Param('workspaceId') workspaceId: string) {
    return this.service.list(user.id, workspaceId);
  }

  @Delete('workspaces/:workspaceId/invitations/:invitationId')
  revoke(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId') workspaceId: string,
    @Param('invitationId') invitationId: string,
  ) {
    return this.service.revoke(user.id, workspaceId, invitationId);
  }


  @Get('invitations/me')
  myInvitations(@CurrentUser() user: AuthUser) {
    return this.service.listForUser(user);
  }

  @Post('invitations/id/:invitationId/accept')
  acceptById(@CurrentUser() user: AuthUser, @Param('invitationId') invitationId: string) {
    return this.service.acceptById(user, invitationId);
  }

  @Post('invitations/id/:invitationId/reject')
  rejectById(@CurrentUser() user: AuthUser, @Param('invitationId') invitationId: string) {
    return this.service.rejectById(user, invitationId);
  }

  @Post('invitations/:token/accept')
  accept(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    return this.service.acceptByToken(user, token);
  }

  @Post('invitations/:token/reject')
  reject(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    return this.service.rejectByToken(user, token);
  }
}

@Module({
  controllers: [InvitationsController],
  providers: [InvitationsService],
  exports: [InvitationsService],
})
export class InvitationsModule {}
