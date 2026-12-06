import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '@teamforge/shared-types';
import { RedisService } from '../redis/redis.module';

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  public readonly outboxQueue: Queue;
  public readonly emailQueue: Queue;
  public readonly notificationsQueue: Queue;
  public readonly schedulerQueue: Queue;
  public readonly exportsQueue: Queue;

  constructor(private readonly redisService: RedisService) {
    const connection = {
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: Number(process.env.REDIS_PORT || 6379),
      password: process.env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    };
    const defaultJobOptions = {
      attempts: 5,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 500,
      removeOnFail: 1000,
    };

    this.outboxQueue = new Queue(QUEUE_NAMES.OUTBOX, { connection, defaultJobOptions });
    this.emailQueue = new Queue(QUEUE_NAMES.EMAIL, { connection, defaultJobOptions });
    this.notificationsQueue = new Queue(QUEUE_NAMES.NOTIFICATIONS, { connection, defaultJobOptions });
    this.schedulerQueue = new Queue(QUEUE_NAMES.SCHEDULER, { connection, defaultJobOptions });
    this.exportsQueue = new Queue(QUEUE_NAMES.EXPORTS, { connection, defaultJobOptions });

    // Prevent unhandled error event crashes when Redis is offline locally
    for (const q of [this.outboxQueue, this.emailQueue, this.notificationsQueue, this.schedulerQueue, this.exportsQueue]) {
      q.on('error', () => undefined);
    }
  }

  async enqueueOutboxEvent(outboxId: string, eventId: string) {
    if (!this.redisService.isConnected) return;
    try {
      await Promise.race([
        this.outboxQueue.add('publish-outbox', { outboxId, eventId }, { jobId: `outbox-${eventId}` }),
        new Promise((resolve) => setTimeout(resolve, 400)),
      ]);
    } catch (err) {
      this.logger.warn(`Failed to enqueue outbox job ${eventId}: ${(err as Error).message}`);
    }
  }

  async enqueueEmail(payload: { to: string; subject: string; html: string; text: string; token?: string; dedupeKey?: string }) {
    if (!this.redisService.isConnected) return;
    try {
      await Promise.race([
        this.emailQueue.add('send-email', payload, payload.dedupeKey ? { jobId: payload.dedupeKey } : undefined),
        new Promise((resolve) => setTimeout(resolve, 400)),
      ]);
    } catch (err) {
      this.logger.warn(`Failed to enqueue email job: ${(err as Error).message}`);
    }
  }

  async onModuleDestroy() {
    if (!this.redisService.isConnected) return;
    await Promise.race([
      Promise.allSettled([
        this.outboxQueue.close(),
        this.emailQueue.close(),
        this.notificationsQueue.close(),
        this.schedulerQueue.close(),
        this.exportsQueue.close(),
      ]),
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]);
  }
}

@Global()
@Module({
  providers: [QueueService],
  exports: [QueueService],
})
export class QueueModule {}
