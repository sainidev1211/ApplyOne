import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('Request');

  use(request: Request, _response: Response, next: NextFunction): void {
    const { method, path, ip } = request;
    const userAgent = request.get('user-agent') ?? '';
    const correlationId =
      request.get('x-correlation-id') ?? crypto.randomUUID();

    request.headers['x-correlation-id'] = correlationId;

    this.logger.log(
      `→ ${method} ${path} | IP: ${ip} | UA: ${userAgent} | CID: ${correlationId}`,
    );

    next();
  }

}
