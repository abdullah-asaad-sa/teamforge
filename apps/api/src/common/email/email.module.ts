import { Global, Injectable, Module } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { PrismaService } from '../prisma/prisma.module';

export interface SendEmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  token?: string;
}

@Injectable()
export class EmailService {
  private readonly driver = process.env.EMAIL_DRIVER || 'local';
  private readonly transporter =
    this.driver === 'smtp'
      ? createTransport({
          host: process.env.SMTP_HOST || '127.0.0.1',
          port: Number(process.env.SMTP_PORT || 1025),
          secure: process.env.SMTP_SECURE === 'true',
          requireTLS: process.env.NODE_ENV === 'production' && process.env.SMTP_SECURE !== 'true',
          connectionTimeout: 10000,
          socketTimeout: 15000,
          auth: process.env.SMTP_USER
            ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
            : undefined,
        })
      : null;

  constructor(private readonly prisma: PrismaService) {}

  get deliveryMode(): 'smtp' | 'captured' {
    return this.transporter ? 'smtp' : 'captured';
  }

  async send(payload: SendEmailPayload): Promise<'smtp' | 'captured'> {
    if (this.transporter) {
      await this.transporter.sendMail({
        from: process.env.EMAIL_FROM || 'noreply@teamforge.local',
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      });
      return 'smtp';
    }

    await this.prisma.capturedEmail.create({
      data: {
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
        token: payload.token,
      },
    });
    return 'captured';
  }
}

@Global()
@Module({
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}
