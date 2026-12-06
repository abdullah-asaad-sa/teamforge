import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiErrorResponse } from '@teamforge/shared-types';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = `HTTP_${status}`;
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const obj = res as Record<string, unknown>;
        message = Array.isArray(obj.message)
          ? obj.message.join('; ')
          : String(obj.message || exception.message);
        code = String(obj.code || obj.error || `HTTP_${status}`).toUpperCase().replace(/\s+/g, '_');
        details = obj.details ?? (Array.isArray(obj.message) ? obj.message : undefined);
      }
    } else if (exception instanceof Error) {
      this.logger.error(
        { errorType: exception.name, path: request.path, requestId: request.requestId },
        'Unhandled exception',
      );
    }

    const body: ApiErrorResponse = {
      statusCode: status,
      code,
      message,
      details,
      requestId: request.requestId,
      timestamp: new Date().toISOString(),
      path: request.path,
    };

    response.status(status).json(body);
  }
}
