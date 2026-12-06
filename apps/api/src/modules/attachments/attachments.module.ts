import {
  BadRequestException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { AuthUser, CurrentUser, Public } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { StorageService } from '../../common/storage/storage.module';
import { PermissionsService } from '../permissions/permissions.module';

const MAX_BYTES = Number(process.env.MAX_UPLOAD_BYTES || 10 * 1024 * 1024);
const uploadOptions = {
  storage: memoryStorage(),
  defParamCharset: 'utf8',
  limits: { fileSize: MAX_BYTES, files: 1, fields: 0, parts: 2 },
};

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly storage: StorageService,
  ) {}

  async uploadToTask(userId: string, taskId: string, file: Express.Multer.File) {
    if (!file || !file.buffer) {
      throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'File is required' });
    }
    if (file.size > MAX_BYTES) {
      throw new BadRequestException({ code: 'FILE_TOO_LARGE', message: `Max file size is ${MAX_BYTES} bytes` });
    }

    const { task } = await this.permissions.requireTaskAccess(userId, taskId, 'attachment:upload');
    const verifiedMime = this.storage.detectAndValidateMime(file.buffer, file.originalname);
    const storageKey = `${task.workspaceId}/${task.projectId}/${task.id}/${uuidv4()}`;

    await this.storage.putObject(storageKey, file.buffer, verifiedMime);

    const attachment = await this.prisma.attachment.create({
      data: {
        workspaceId: task.workspaceId,
        projectId: task.projectId,
        taskId: task.id,
        uploaderId: userId,
        originalName: file.originalname.replace(/[\u0000-\u001f\u007f/\\]/g, '_').trim().slice(0, 255) || 'attachment',
        mimeType: verifiedMime,
        sizeBytes: file.size,
        storageKey,
        storageDriver: this.storage.driver,
      },
      include: { uploader: { select: { id: true, displayName: true } } },
    }).catch(async (error: unknown) => {
      await this.storage.deleteObject(storageKey).catch(() => undefined);
      throw error;
    });

    const downloadUrl = await this.storage.getSignedDownloadUrl(storageKey, attachment.id);
    return { ...attachment, downloadUrl };
  }

  async listForTask(userId: string, taskId: string) {
    await this.permissions.requireTaskAccess(userId, taskId, 'project:read');
    const items = await this.prisma.attachment.findMany({
      where: { taskId },
      include: { uploader: { select: { id: true, displayName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(
      items.map(async (item) => ({
        ...item,
        downloadUrl: await this.storage.getSignedDownloadUrl(item.storageKey, item.id),
      })),
    );
  }

  async downloadSigned(attachmentId: string, exp: string, sig: string, res: Response) {
    const att = await this.prisma.attachment.findUnique({ where: { id: attachmentId } });
    if (!att) throw new NotFoundException('Attachment not found');
    if (!this.storage.verifyLocalSignature(att.id, att.storageKey, exp, sig)) {
      throw new ForbiddenException({ code: 'INVALID_DOWNLOAD_SIGNATURE', message: 'Download URL is invalid or expired' });
    }
    const buf = await this.storage.readLocalObject(att.storageKey);
    res.attachment(att.originalName);
    res.setHeader('Content-Type', att.mimeType);
    res.send(buf);
  }

  async remove(userId: string, attachmentId: string) {
    const att = await this.prisma.attachment.findUnique({ where: { id: attachmentId } });
    if (!att) throw new NotFoundException('Attachment not found');
    if (att.taskId) {
      await this.permissions.requireTaskAccess(userId, att.taskId, 'task:update');
    } else {
      await this.permissions.requireWorkspaceAccess(userId, att.workspaceId, 'workspace:update');
    }
    await this.storage.deleteObject(att.storageKey);
    await this.prisma.attachment.delete({ where: { id: attachmentId } });
    return { deleted: true };
  }
}

@ApiTags('Attachments')
@ApiBearerAuth()
@Controller()
export class AttachmentsController {
  constructor(private readonly service: AttachmentsService) {}

  @Post('tasks/:taskId/attachments')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', uploadOptions))
  upload(
    @CurrentUser() user: AuthUser,
    @Param('taskId') taskId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.uploadToTask(user.id, taskId, file);
  }

  @Get('tasks/:taskId/attachments')
  list(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string) {
    return this.service.listForTask(user.id, taskId);
  }

  @Public()
  @Get('attachments/:attachmentId/download')
  download(
    @Param('attachmentId') attachmentId: string,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    return this.service.downloadSigned(attachmentId, exp, sig, res);
  }

  @Delete('attachments/:attachmentId')
  remove(@CurrentUser() user: AuthUser, @Param('attachmentId') attachmentId: string) {
    return this.service.remove(user.id, attachmentId);
  }
}

@Module({
  controllers: [AttachmentsController],
  providers: [AttachmentsService],
  exports: [AttachmentsService],
})
export class AttachmentsModule {}
