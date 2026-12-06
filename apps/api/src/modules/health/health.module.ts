import { Controller, Get, Header, Module, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import * as promClient from 'prom-client';
import { Public } from '../../common/decorators/auth.decorator';
import { PrismaService } from '../../common/prisma/prisma.module';
import { RedisService } from '../../common/redis/redis.module';

const registry = new promClient.Registry();
promClient.collectDefaultMetrics({ register: registry });

export const httpRequestsCounter = new promClient.Counter({
  name: 'teamforge_http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'status'],
  registers: [registry],
});

@ApiTags('Health & Observability')
@SkipThrottle()
@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get('health/live')
  liveness() {
    return { status: 'ok', service: 'teamforge-api', timestamp: new Date().toISOString() };
  }

  @Public()
  @Get('health/ready')
  async readiness() {
    let db = false;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      db = true;
    } catch {
      db = false;
    }
    const redis = await this.redis.ping();
    const dependencies = { database: db ? 'up' : 'down', redis: redis ? 'up' : 'down' };
    if (!db || !redis) {
      throw new ServiceUnavailableException({ code: 'NOT_READY', message: 'Service is not ready', details: dependencies });
    }
    return {
      status: 'ready',
      dependencies,
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('metrics')
  @Header('Content-Type', registry.contentType)
  async metrics() {
    return registry.metrics();
  }
}

@Module({
  controllers: [HealthController],
})
export class HealthModule {}
