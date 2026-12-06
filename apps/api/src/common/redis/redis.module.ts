import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private loggedDisconnect = false;
  public isConnected = false;
  public readonly client: Redis;

  constructor() {
    this.client = new Redis({
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: Number(process.env.REDIS_PORT || 6379),
      password: process.env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: false,
      retryStrategy: (times) => Math.min(times * 2000, 30000),
    });
    this.client.on('ready', () => {
      this.isConnected = true;
      this.loggedDisconnect = false;
    });
    this.client.on('close', () => {
      this.isConnected = false;
    });
    this.client.on('error', (err) => {
      this.isConnected = false;
      if (!this.loggedDisconnect) {
        this.loggedDisconnect = true;
        this.logger.warn(`Redis unavailable (${err.message}). Running without cache until Redis connects.`);
      }
    });
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (!this.isConnected) return null;
    try {
      const raw = await this.client.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds = 120): Promise<void> {
    if (!this.isConnected) return;
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // degrade gracefully
    }
  }

  async invalidatePrefix(prefix: string): Promise<void> {
    if (!this.isConnected) return;
    try {
      let cursor = '0';
      do {
        const [next, keys] = await this.client.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
        cursor = next;
        if (keys.length > 0) {
          await this.client.del(...keys);
        }
      } while (cursor !== '0');
    } catch {
      // degrade gracefully
    }
  }

  async ping(): Promise<boolean> {
    if (!this.isConnected) return false;
    try {
      const res = await Promise.race([
        this.client.ping(),
        new Promise<string>((resolve) => setTimeout(() => resolve('TIMEOUT'), 400)),
      ]);
      return res === 'PONG';
    } catch {
      return false;
    }
  }

  async onModuleDestroy() {
    this.client.disconnect();
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
