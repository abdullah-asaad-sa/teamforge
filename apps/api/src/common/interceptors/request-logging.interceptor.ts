import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { v4 as uuidv4 } from 'uuid';
import pino from 'pino';
import { Request, Response } from 'express';
import { httpRequestsCounter } from '../../modules/health/health.module';

export const appLogger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'password', 'token', 'refreshToken'],
    censor: '[REDACTED]',
  },
});

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<Request & { requestId?: string; user?: { id: string } }>();
    const res = context.switchToHttp().getResponse<Response>();
    const suppliedId = req.headers['x-request-id'];
    const requestId = typeof suppliedId === 'string' && /^[\w.-]{1,80}$/.test(suppliedId) ? suppliedId : uuidv4();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    const start = Date.now();

    res.once('finish', () => {
      httpRequestsCounter.inc({ method: req.method, status: String(res.statusCode) });
      if (process.env.NODE_ENV === 'test') return;
      const log = {
        service: 'teamforge-api',
        requestId,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        userId: req.user?.id,
        durationMs: Date.now() - start,
      };
      if (res.statusCode >= 500) appLogger.warn(log);
      else appLogger.info(log);
    });
    return next.handle();
  }
}
