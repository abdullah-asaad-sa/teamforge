import { BadRequestException, Global, Injectable, Module } from '@nestjs/common';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

const ALLOWED_SIGNATURES: Array<{ mime: string; check: (buf: Buffer) => boolean }> = [
  { mime: 'image/png', check: (b) => b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: 'image/jpeg', check: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/gif', check: (b) => b.length >= 4 && b.subarray(0, 4).toString('ascii') === 'GIF8' },
  { mime: 'application/pdf', check: (b) => b.length >= 4 && b.subarray(0, 4).toString('ascii') === '%PDF' },
  { mime: 'application/zip', check: (b) => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04 },
];

const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.csv', '.json']);

@Injectable()
export class StorageService {
  public readonly driver = process.env.STORAGE_DRIVER || 'local';
  private readonly localDir = path.resolve(process.env.STORAGE_LOCAL_DIR || './uploads');
  private readonly signingSecret = process.env.STORAGE_SIGNING_SECRET || 'dev-storage-signing-secret';
  private readonly bucket = process.env.S3_BUCKET || 'teamforge-attachments';
  private readonly s3: S3Client | null = null;

  constructor() {
    if (this.driver === 's3') {
      this.s3 = new S3Client({
        region: process.env.S3_REGION || 'us-east-1',
        endpoint: process.env.S3_ENDPOINT,
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY || 'minioadmin',
          secretAccessKey: process.env.S3_SECRET_KEY || 'minioadmin',
        },
      });
    } else {
      fs.mkdirSync(this.localDir, { recursive: true });
    }
  }

  detectAndValidateMime(buffer: Buffer, originalName: string): string {
    const ext = path.extname(originalName).toLowerCase();
    for (const sig of ALLOWED_SIGNATURES) {
      if (sig.check(buffer)) {
        if (sig.mime === 'application/zip' && ext === '.docx') {
          return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        }
        if (sig.mime === 'application/zip' && ext === '.xlsx') {
          return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        }
        return sig.mime;
      }
    }
    if (TEXT_EXTENSIONS.has(ext)) {
      const sample = buffer.subarray(0, Math.min(buffer.length, 512));
      const hasNullByte = sample.includes(0x00);
      if (!hasNullByte) {
        return ext === '.json' ? 'application/json' : ext === '.csv' ? 'text/csv' : 'text/plain';
      }
    }
    throw new BadRequestException({
      code: 'INVALID_FILE_TYPE',
      message: 'Unsupported or disallowed file signature',
    });
  }

  async putObject(storageKey: string, buffer: Buffer, mimeType: string): Promise<void> {
    if (this.driver === 's3' && this.s3) {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
          Body: buffer,
          ContentType: mimeType,
        }),
      );
      return;
    }
    const targetPath = path.join(this.localDir, storageKey);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    await fs.promises.writeFile(targetPath, buffer);
  }

  async getSignedDownloadUrl(storageKey: string, attachmentId: string, expiresInSeconds = 300): Promise<string> {
    if (this.driver === 's3' && this.s3) {
      return getSignedUrl(
        this.s3,
        new GetObjectCommand({ Bucket: this.bucket, Key: storageKey, ResponseContentDisposition: 'attachment' }),
        { expiresIn: expiresInSeconds },
      );
    }
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(`${attachmentId}:${storageKey}:${exp}`)
      .digest('hex');
    const apiUrl = process.env.API_URL || 'http://localhost:4000';
    return `${apiUrl}/api/v1/attachments/${attachmentId}/download?exp=${exp}&sig=${sig}`;
  }

  verifyLocalSignature(attachmentId: string, storageKey: string, exp: string, sig: string): boolean {
    const expNum = Number(exp);
    if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) return false;
    const expected = crypto
      .createHmac('sha256', this.signingSecret)
      .update(`${attachmentId}:${storageKey}:${expNum}`)
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(sig || '', 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async readLocalObject(storageKey: string): Promise<Buffer> {
    const targetPath = path.join(this.localDir, storageKey);
    return fs.promises.readFile(targetPath);
  }

  async deleteObject(storageKey: string): Promise<void> {
    if (this.driver === 's3' && this.s3) {
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: storageKey }));
      return;
    }
    const targetPath = path.join(this.localDir, storageKey);
    await fs.promises.unlink(targetPath).catch(() => undefined);
  }
}

@Global()
@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
