import { Body, Controller, Get, Injectable, Module, NotFoundException, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FriendshipStatus, ProjectVisibility, StatusCategory } from '@prisma/client';
import { IsArray, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';

class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  bio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  jobTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  department?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  location?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skills?: string[];

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsIn(['en', 'ar'])
  locale?: string;

  @IsOptional()
  @IsIn(['light', 'dark'])
  theme?: string;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private async getFriendshipMap(currentUserId: string, otherUserIds: string[]) {
    if (otherUserIds.length === 0) return new Map<string, { status: string; friendshipId: string }>();
    const records = await this.prisma.friendship.findMany({
      where: {
        OR: [
          { requesterId: currentUserId, addresseeId: { in: otherUserIds } },
          { addresseeId: currentUserId, requesterId: { in: otherUserIds } },
        ],
      },
    });
    const map = new Map<string, { status: string; friendshipId: string }>();
    for (const r of records) {
      const otherId = r.requesterId === currentUserId ? r.addresseeId : r.requesterId;
      let status: string = r.status;
      if (r.status === FriendshipStatus.PENDING) {
        status = r.requesterId === currentUserId ? 'PENDING_SENT' : 'PENDING_RECEIVED';
      }
      map.set(otherId, { status, friendshipId: r.id });
    }
    return map;
  }

  async searchDirectory(
    currentUserId: string,
    query: { q?: string; skill?: string; department?: string; workspaceId?: string; onlyFriends?: string },
  ) {
    const term = (query.q || '').trim();
    const skill = (query.skill || '').trim();
    const department = (query.department || '').trim();

    let friendIds: string[] | null = null;
    if (query.onlyFriends === 'true') {
      const fs = await this.prisma.friendship.findMany({
        where: {
          status: FriendshipStatus.ACCEPTED,
          OR: [{ requesterId: currentUserId }, { addresseeId: currentUserId }],
        },
      });
      friendIds = fs.map((f) => (f.requesterId === currentUserId ? f.addresseeId : f.requesterId));
    }

    const users = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        id: {
          not: currentUserId,
          ...(friendIds !== null ? { in: friendIds } : {}),
        },
        ...(term
          ? {
              OR: [
                { displayName: { contains: term, mode: 'insensitive' } },
                { email: { contains: term, mode: 'insensitive' } },
                { profile: { jobTitle: { contains: term, mode: 'insensitive' } } },
                { profile: { department: { contains: term, mode: 'insensitive' } } },
                { profile: { bio: { contains: term, mode: 'insensitive' } } },
              ],
            }
          : {}),
        ...(department ? { profile: { department: { contains: department, mode: 'insensitive' } } } : {}),
        ...(skill ? { profile: { skills: { has: skill } } } : {}),
        ...(query.workspaceId
          ? { workspaceMemberships: { some: { workspaceId: query.workspaceId } } }
          : {}),
      },
      select: {
        id: true,
        email: true,
        displayName: true,
        createdAt: true,
        profile: true,
        _count: {
          select: {
            projectMemberships: true,
            ownedProjects: true,
          },
        },
      },
      orderBy: { displayName: 'asc' },
      take: 50,
    });

    const fMap = await this.getFriendshipMap(
      currentUserId,
      users.map((u) => u.id),
    );

    const myWorkspaces = await this.prisma.workspaceMember.findMany({
      where: { userId: currentUserId },
      select: { workspaceId: true },
    });
    const myWsIds = myWorkspaces.map((w) => w.workspaceId);
    const sharedMemberships = myWsIds.length
      ? await this.prisma.workspaceMember.findMany({
          where: { workspaceId: { in: myWsIds }, userId: { in: users.map((u) => u.id) } },
          select: { userId: true },
        })
      : [];
    const sharedSet = new Set(sharedMemberships.map((m) => m.userId));

    return users.map((u) => {
      const f = fMap.get(u.id);
      const friendshipStatus = f?.status || 'NONE';
      return {
        ...u,
        friendshipStatus,
        friendshipId: f?.friendshipId || null,
        sharesWorkspace: sharedSet.has(u.id),
        canChat: friendshipStatus === 'ACCEPTED' || sharedSet.has(u.id),
      };
    });
  }

  async getRichProfile(currentUserId: string, targetUserId: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        email: true,
        displayName: true,
        emailVerified: true,
        createdAt: true,
        profile: true,
        workspaceMemberships: {
          select: { workspaceId: true, role: true, workspace: { select: { id: true, name: true } } },
        },
      },
    });
    if (!target) throw new NotFoundException('User not found');

    const myWorkspaces = await this.prisma.workspaceMember.findMany({
      where: { userId: currentUserId },
      select: { workspaceId: true },
    });
    const myWsIds = new Set(myWorkspaces.map((w) => w.workspaceId));
    const sharedWorkspaceIds = target.workspaceMemberships
      .map((w) => w.workspaceId)
      .filter((id) => myWsIds.has(id));

    // Strict invited-only project visibility: when viewing another person's profile (even a friend),
    // show ONLY projects they invited/added you to (explicit ProjectMember, owner, or manager).
    const projects = await this.prisma.project.findMany({
      where:
        currentUserId === targetUserId
          ? {
              OR: [
                { ownerId: targetUserId },
                { managerId: targetUserId },
                { members: { some: { userId: targetUserId } } },
              ],
            }
          : {
              AND: [
                {
                  OR: [
                    { ownerId: targetUserId },
                    { managerId: targetUserId },
                    { members: { some: { userId: targetUserId } } },
                  ],
                },
                {
                  OR: [
                    { ownerId: currentUserId },
                    { managerId: currentUserId },
                    { members: { some: { userId: currentUserId } } },
                  ],
                },
              ],
            },
      select: {
        id: true,
        key: true,
        name: true,
        description: true,
        status: true,
        priority: true,
        visibility: true,
        workspace: { select: { id: true, name: true } },
        _count: { select: { tasks: true, members: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    const [totalProjectsCount, completedTasksCount] = await Promise.all([
      this.prisma.projectMember.count({ where: { userId: targetUserId } }),
      this.prisma.task.count({
        where: {
          assignees: { some: { userId: targetUserId } },
          status: { category: StatusCategory.COMPLETED },
        },
      }),
    ]);

    const fMap = await this.getFriendshipMap(currentUserId, [targetUserId]);
    const f = fMap.get(targetUserId);
    const friendshipStatus = currentUserId === targetUserId ? 'SELF' : f?.status || 'NONE';

    return {
      user: {
        id: target.id,
        email: target.email,
        displayName: target.displayName,
        emailVerified: target.emailVerified,
        createdAt: target.createdAt,
        profile: target.profile,
      },
      stats: {
        totalProjects: totalProjectsCount,
        completedTasks: completedTasksCount,
        sharedWorkspaces: sharedWorkspaceIds.length,
      },
      projects,
      friendshipStatus,
      friendshipId: f?.friendshipId || null,
      sharesWorkspace: sharedWorkspaceIds.length > 0,
      canChat:
        currentUserId !== targetUserId &&
        (friendshipStatus === 'ACCEPTED' || sharedWorkspaceIds.length > 0),
    };
  }
}

@ApiTags('Users & People Directory')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
  ) {}

  @Get('me')
  async getMe(@CurrentUser() user: AuthUser) {
    return this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        displayName: true,
        emailVerified: true,
        status: true,
        createdAt: true,
        profile: true,
        notificationPreferences: true,
      },
    });
  }

  @Patch('me/profile')
  async updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    if (dto.displayName) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { displayName: dto.displayName.trim() },
      });
    }
    const cleanSkills = dto.skills
      ? [...new Set(dto.skills.map((s) => s.trim()).filter(Boolean))].slice(0, 20)
      : undefined;

    const profile = await this.prisma.userProfile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        bio: dto.bio,
        jobTitle: dto.jobTitle,
        department: dto.department,
        location: dto.location,
        skills: cleanSkills || [],
        timezone: dto.timezone || 'UTC',
        locale: dto.locale || 'ar',
        theme: dto.theme || 'light',
      },
      update: {
        ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
        ...(dto.jobTitle !== undefined ? { jobTitle: dto.jobTitle } : {}),
        ...(dto.department !== undefined ? { department: dto.department } : {}),
        ...(dto.location !== undefined ? { location: dto.location } : {}),
        ...(cleanSkills !== undefined ? { skills: cleanSkills } : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
        ...(dto.locale !== undefined ? { locale: dto.locale } : {}),
        ...(dto.theme !== undefined ? { theme: dto.theme } : {}),
      },
    });
    return { profile };
  }

  @Patch('me/preferences')
  async updatePreferences(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.updateProfile(user, dto);
  }

  @Get('directory')
  directory(
    @CurrentUser() user: AuthUser,
    @Query('q') q?: string,
    @Query('skill') skill?: string,
    @Query('department') department?: string,
    @Query('workspaceId') workspaceId?: string,
    @Query('onlyFriends') onlyFriends?: string,
  ) {
    return this.usersService.searchDirectory(user.id, { q, skill, department, workspaceId, onlyFriends });
  }

  @Get(':userId/profile')
  getUserProfile(@CurrentUser() user: AuthUser, @Param('userId') userId: string) {
    return this.usersService.getRichProfile(user.id, userId);
  }
}

@Module({
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
