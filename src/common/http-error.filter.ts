import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    // Parser failures originate in Fastify before a controller runs.
    let status = 500;
    if (error instanceof HttpException) {
      status = error.getStatus();
    } else if (
      error instanceof Error &&
      'code' in error &&
      typeof error.code === 'string' &&
      error.code.startsWith('FST_ERR_') &&
      'statusCode' in error &&
      typeof error.statusCode === 'number' &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    ) {
      status = error.statusCode;
    }
    const code = HttpStatus[status] ?? 'HTTP_ERROR';
    const message =
      status >= 500
        ? 'Service could not complete the request'
        : code.replaceAll('_', ' ').toLowerCase();
    return reply
      .status(status)
      .send({ status, code, message, requestId: request.id });
  }
}
