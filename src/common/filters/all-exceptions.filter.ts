import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../../generated/prisma/client.js';

interface ErrorInfo {
  status: number;
  error: string;
  message: string | string[];
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const info = this.resolve(exception);

    if (info.status >= 500) {
      this.logger.error(
        `${req.method} ${req.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    res.status(info.status).json({
      success: false,
      statusCode: info.status,
      error: info.error,
      message: info.message,
      path: req.url,
      timestamp: new Date().toISOString(),
    });
  }

  private resolve(exception: unknown): ErrorInfo {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        return { status, error: exception.name, message: body };
      }
      const obj = body as Record<string, any>;
      return {
        status,
        error: obj.error ?? exception.name,
        message: obj.message ?? exception.message,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return this.fromPrisma(exception);
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      return {
        status: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: 'Invalid data sent to the database',
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Something went wrong',
    };
  }

  private fromPrisma(e: Prisma.PrismaClientKnownRequestError): ErrorInfo {
    switch (e.code) {
      case 'P2002':
        return {
          status: HttpStatus.CONFLICT,
          error: 'Conflict',
          message: `Already exists: ${this.uniqueFields(e) || 'unique field'}`,
        };
      case 'P2025':
        return {
          status: HttpStatus.NOT_FOUND,
          error: 'Not Found',
          message: 'Record not found',
        };
      case 'P2003':
        return {
          status: HttpStatus.BAD_REQUEST,
          error: 'Bad Request',
          message: 'Related record does not exist or is still in use',
        };
      case 'P2000':
        return {
          status: HttpStatus.BAD_REQUEST,
          error: 'Bad Request',
          message: 'A value is too long',
        };
      case 'P2004':
        return {
          status: HttpStatus.BAD_REQUEST,
          error: 'Bad Request',
          message: 'Operation violates a database rule',
        };
      case 'P2034':
        return {
          status: HttpStatus.CONFLICT,
          error: 'Conflict',
          message: 'Concurrent update detected, please retry',
        };
      default:
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          error: 'Internal Server Error',
          message: 'Database error',
        };
    }
  }

  // في Prisma 7 مع الـ adapter قد يختلف مكان أسماء الحقول في meta
  private uniqueFields(e: Prisma.PrismaClientKnownRequestError): string {
    const meta = (e.meta ?? {}) as Record<string, any>;
    const target = meta.target;
    if (Array.isArray(target)) return target.join(', ');
    if (typeof target === 'string') return target;
    const fields = meta.driverAdapterError?.cause?.constraint?.fields;
    return Array.isArray(fields) ? fields.join(', ') : '';
  }
}