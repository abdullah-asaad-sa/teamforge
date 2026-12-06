import dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import { PrismaClient, OutboxStatus, NotificationType, StatusCategory } from '@prisma/client';
import { Worker, Job } from 'bullmq';
import Redis from 'ioredis';
import { createTransport } from 'nodemailer';
import pino from 'pino';
import { QUEUE_NAMES } from '@teamforge/shared-types';

dotenv.config({ path: existsSync('.env') ? '.env' : '../../.env' });
const logger = pino({ level: process.env.LOG_LEVEL || 'info', name: 'teamforge-worker' });
const prisma = new PrismaClient();
const redisConnection = {
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: Number(process.env.REDIS_PORT || 6379),
  password: process.env.REDIS_PASSWORD || undefined,
};
const eventPublisher = new Redis({ ...redisConnection, maxRetriesPerRequest: 1, enableOfflineQueue: false, commandTimeout: 2000 });
eventPublisher.on('error', (err) => logger.warn({ error: err.name }, 'Redis publisher error'));

const smtpTransporter =
  process.env.EMAIL_DRIVER === 'smtp'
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

async function publishOutboxRecord(outboxId: string) {
  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "OutboxEvent" WHERE id = ${outboxId}::uuid AND status <> 'PUBLISHED'
      FOR UPDATE SKIP LOCKED
    `;
    if (!locked.length) return;
    const record = await tx.outboxEvent.findUniqueOrThrow({ where: { id: outboxId } });
    const envelope = {
      eventId: record.eventId,
      version: 1,
      type: record.eventType,
      workspaceId: record.workspaceId,
      projectId: record.projectId ?? undefined,
      taskId: record.taskId ?? undefined,
      occurredAt: record.createdAt.toISOString(),
      payload: record.payload,
    };
    const subscribers = await eventPublisher.publish('teamforge:events', JSON.stringify(envelope));
    if (subscribers === 0) throw new Error('No realtime subscriber is available');
    await tx.outboxEvent.update({
      where: { id: record.id },
      data: { status: OutboxStatus.PUBLISHED, processedAt: new Date(), attempts: { increment: 1 }, lastError: null },
    });
  });
}

const outboxWorker = new Worker(
  QUEUE_NAMES.OUTBOX,
  async (job: Job<{ outboxId: string; eventId: string }>) => {
    await publishOutboxRecord(job.data.outboxId);
  },
  { connection: redisConnection, concurrency: 10 },
);

const emailWorker = new Worker(
  QUEUE_NAMES.EMAIL,
  async (job: Job<{ to: string; subject: string; html: string; text: string; token?: string }>) => {
    if (smtpTransporter) {
      await smtpTransporter.sendMail({
        from: process.env.EMAIL_FROM || 'noreply@teamforge.local',
        to: job.data.to,
        subject: job.data.subject,
        html: job.data.html,
        text: job.data.text,
      });
    } else {
      await prisma.capturedEmail.create({
        data: {
          to: job.data.to.toLowerCase(),
          subject: job.data.subject,
          html: job.data.html,
          text: job.data.text,
          token: job.data.token,
        },
      });
    }
  },
  { connection: redisConnection, concurrency: 5 },
);

outboxWorker.on('error', (err) => logger.warn({ error: err.name }, 'Outbox worker error'));
emailWorker.on('error', (err) => logger.warn({ error: err.name }, 'Email worker error'));

// Retry committed events that never made it onto the queue or were left by an earlier worker.
async function sweepPendingOutbox() {
  const pending = await prisma.outboxEvent.findMany({
    where: { status: { in: [OutboxStatus.PENDING, OutboxStatus.PROCESSING, OutboxStatus.FAILED] } },
    orderBy: { createdAt: 'asc' },
    take: 50,
  });
  for (const evt of pending) {
    await publishOutboxRecord(evt.id);
  }
}

async function checkUpcomingDeadlines() {
  const now = new Date();
  const next24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const dueSoon = await prisma.task.findMany({
    where: {
      archivedAt: null,
      dueDate: { gte: now, lte: next24h },
      status: { category: { notIn: [StatusCategory.COMPLETED, StatusCategory.CANCELLED] } },
    },
    include: { assignees: true },
    take: 100,
  });

  for (const task of dueSoon) {
    for (const assignee of task.assignees) {
      const alreadyNotified = await prisma.notification.findFirst({
        where: {
          recipientId: assignee.userId,
          entityId: task.id,
          type: NotificationType.TASK_DEADLINE_APPROACHING,
          createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
        },
      });
      if (!alreadyNotified) {
        await prisma.notification.create({
          data: {
            workspaceId: task.workspaceId,
            recipientId: assignee.userId,
            type: NotificationType.TASK_DEADLINE_APPROACHING,
            title: `Deadline approaching: ${task.key}`,
            body: `Task "${task.title}" is due within 24 hours.`,
            entityType: 'TASK',
            entityId: task.id,
          },
        });
      }
    }
  }
}

let sweep: Promise<void> | undefined;
const outboxTimer = setInterval(() => {
  sweep ??= sweepPendingOutbox().catch((err) => logger.warn({ error: err.name }, 'Outbox sweep failed'))
    .finally(() => { sweep = undefined; });
}, 5000);

let deadlines: Promise<void> | undefined;
const deadlineTimer = setInterval(() => {
  deadlines ??= checkUpcomingDeadlines().catch((err) => logger.warn({ error: err.name }, 'Deadline check failed'))
    .finally(() => { deadlines = undefined; });
}, 60000);

logger.info('TeamForge Worker started (queues: outbox, email; schedulers: outbox-sweep, deadlines)');

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  logger.info('Shutting down TeamForge Worker gracefully...');
  clearInterval(outboxTimer);
  clearInterval(deadlineTimer);
  await Promise.allSettled([outboxWorker.close(), emailWorker.close(), sweep, deadlines]);
  eventPublisher.disconnect();
  await prisma.$disconnect();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
