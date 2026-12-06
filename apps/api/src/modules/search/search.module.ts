import { Controller, Get, Injectable, Module, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { PermissionsService, visibleProjects, visibleWorkspaceTasks } from '../permissions/permissions.module';

@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  async search(userId: string, workspaceId: string, q: string) {
    const member = await this.permissions.requireWorkspaceAccess(userId, workspaceId, 'workspace:read');
    const term = typeof q === 'string' ? q.trim() : '';
    if (!term || term.length > 120) {
      return { projects: [], tasks: [], members: [], comments: [] };
    }
    const taskScope = { workspaceId, ...visibleWorkspaceTasks(userId, member.role) };

    const [projects, tasks, members, comments] = await Promise.all([
      this.prisma.project.findMany({
        where: {
          workspaceId,
          AND: visibleProjects(userId, member.role),
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { key: { contains: term, mode: 'insensitive' } },
            { description: { contains: term, mode: 'insensitive' } },
          ],
        },
        select: { id: true, key: true, name: true, status: true, priority: true },
        take: 15,
      }),
      this.prisma.task.findMany({
        where: {
          AND: taskScope,
          OR: [
            { title: { contains: term, mode: 'insensitive' } },
            { key: { contains: term, mode: 'insensitive' } },
            { description: { contains: term, mode: 'insensitive' } },
          ],
        },
        select: {
          id: true,
          key: true,
          title: true,
          priority: true,
          projectId: true,
          status: { select: { name: true, color: true } },
        },
        take: 25,
      }),
      this.prisma.workspaceMember.findMany({
        where: {
          workspaceId,
          user: {
            OR: [
              { displayName: { contains: term, mode: 'insensitive' } },
              { email: { contains: term, mode: 'insensitive' } },
            ],
          },
        },
        include: { user: { select: { id: true, displayName: true, email: true } } },
        take: 15,
      }),
      this.prisma.taskComment.findMany({
        where: {
          deletedAt: null,
          task: taskScope,
          contentText: { contains: term, mode: 'insensitive' },
        },
        select: {
          id: true,
          taskId: true,
          contentText: true,
          createdAt: true,
          author: { select: { id: true, displayName: true } },
          task: { select: { key: true, title: true } },
        },
        take: 15,
      }),
    ]);

    return { projects, tasks, members, comments };
  }
}

@ApiTags('Search')
@ApiBearerAuth()
@Controller('search')
export class SearchController {
  constructor(private readonly service: SearchService) {}

  @Get()
  search(
    @CurrentUser() user: AuthUser,
    @Query('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query('q') q: string,
  ) {
    return this.service.search(user.id, workspaceId, q);
  }
}

@Module({
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
