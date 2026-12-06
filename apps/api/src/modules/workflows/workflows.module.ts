import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { StatusCategory } from '@prisma/client';
import { IsArray, IsEnum, IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { PermissionsService } from '../permissions/permissions.module';

class CreateStatusDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsEnum(StatusCategory)
  category: StatusCategory;

  @IsOptional()
  @IsInt()
  @Min(1)
  wipLimit?: number | null;
}

class UpdateStatusDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsEnum(StatusCategory)
  category?: StatusCategory;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  wipLimit?: number | null;
}

class SetTransitionsDto {
  @IsArray()
  transitions: Array<{ fromStatusId: string; toStatusId: string }>;
}

@Injectable()
export class WorkflowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  async getProjectWorkflow(userId: string, projectId: string) {
    const { project } = await this.permissions.requireProjectAccess(userId, projectId, 'project:read');
    return this.prisma.workflow.findUnique({
      where: { id: project.workflowId },
      include: {
        statuses: { orderBy: { position: 'asc' } },
        transitions: true,
      },
    });
  }

  async addStatus(userId: string, projectId: string, dto: CreateStatusDto) {
    const { project } = await this.permissions.requireProjectAccess(userId, projectId, 'project:manage_workflow');
    const existingCount = await this.prisma.workflowStatus.count({ where: { workflowId: project.workflowId } });
    const slug = dto.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

    return this.prisma.$transaction(async (tx) => {
      const status = await tx.workflowStatus.create({
        data: {
          workflowId: project.workflowId,
          name: dto.name.trim(),
          slug: `${slug}_${Date.now().toString(36).slice(-3)}`,
          color: dto.color || '#64748b',
          category: dto.category,
          position: existingCount,
          wipLimit: dto.wipLimit ?? null,
        },
      });
      const others = await tx.workflowStatus.findMany({
        where: { workflowId: project.workflowId, id: { not: status.id } },
      });
      if (others.length > 0) {
        await tx.workflowTransition.createMany({
          data: others.flatMap((o) => [
            { workflowId: project.workflowId, fromStatusId: o.id, toStatusId: status.id },
            { workflowId: project.workflowId, fromStatusId: status.id, toStatusId: o.id },
          ]),
          skipDuplicates: true,
        });
      }
      return status;
    });
  }

  async updateStatus(userId: string, projectId: string, statusId: string, dto: UpdateStatusDto) {
    const { project } = await this.permissions.requireProjectAccess(userId, projectId, 'project:manage_workflow');
    const status = await this.prisma.workflowStatus.findFirst({
      where: { id: statusId, workflowId: project.workflowId },
    });
    if (!status) throw new BadRequestException('Workflow status not found');
    return this.prisma.workflowStatus.update({ where: { id: statusId }, data: dto });
  }

  async setTransitions(userId: string, projectId: string, dto: SetTransitionsDto) {
    const { project } = await this.permissions.requireProjectAccess(userId, projectId, 'project:manage_workflow');
    return this.prisma.$transaction(async (tx) => {
      await tx.workflowTransition.deleteMany({ where: { workflowId: project.workflowId } });
      if (dto.transitions.length > 0) {
        await tx.workflowTransition.createMany({
          data: dto.transitions.map((t) => ({
            workflowId: project.workflowId,
            fromStatusId: t.fromStatusId,
            toStatusId: t.toStatusId,
          })),
          skipDuplicates: true,
        });
      }
      return tx.workflowTransition.findMany({ where: { workflowId: project.workflowId } });
    });
  }

  async deleteStatus(userId: string, projectId: string, statusId: string) {
    const { project } = await this.permissions.requireProjectAccess(userId, projectId, 'project:manage_workflow');
    const taskCount = await this.prisma.task.count({ where: { statusId } });
    if (taskCount > 0) {
      throw new BadRequestException({
        code: 'STATUS_IN_USE',
        message: 'Move tasks out of this status before deleting it',
      });
    }
    await this.prisma.workflowStatus.deleteMany({ where: { id: statusId, workflowId: project.workflowId } });
    return { deleted: true };
  }
}

@ApiTags('Workflows')
@ApiBearerAuth()
@Controller('projects/:projectId/workflow')
export class WorkflowsController {
  constructor(private readonly service: WorkflowsService) {}

  @Get()
  get(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.service.getProjectWorkflow(user.id, projectId);
  }

  @Post('statuses')
  addStatus(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body() dto: CreateStatusDto) {
    return this.service.addStatus(user.id, projectId, dto);
  }

  @Patch('statuses/:statusId')
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Param('statusId') statusId: string,
    @Body() dto: UpdateStatusDto,
  ) {
    return this.service.updateStatus(user.id, projectId, statusId, dto);
  }

  @Delete('statuses/:statusId')
  deleteStatus(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Param('statusId') statusId: string,
  ) {
    return this.service.deleteStatus(user.id, projectId, statusId);
  }

  @Patch('transitions')
  setTransitions(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Body() dto: SetTransitionsDto,
  ) {
    return this.service.setTransitions(user.id, projectId, dto);
  }
}

@Module({
  controllers: [WorkflowsController],
  providers: [WorkflowsService],
  exports: [WorkflowsService],
})
export class WorkflowsModule {}
