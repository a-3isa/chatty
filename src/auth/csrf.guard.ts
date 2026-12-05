import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import * as crypto from 'crypto';

export const CSRF_COOKIE = 'csrf_secret';
export const CSRF_HEADER = 'x-csrf-token';

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * Double-submit cookie protection with a signed token.
 *
 * The server sets a random value in an HttpOnly cookie and hands the client a
 * token made of that value plus an HMAC of it. State-changing requests must
 * send the token in the X-CSRF-Token header. The guard checks that the header
 * matches the cookie and that the HMAC is valid, so a cross-site page can
 * neither read the token nor plant a cookie of its own.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') {
      return true;
    }

    const request: Request = context.switchToHttp().getRequest();

    if (SAFE_METHODS.includes(request.method)) {
      return true;
    }

    const cookieValue = CsrfGuard.readCookie(
      request.headers.cookie,
      CSRF_COOKIE,
    );
    const headerToken = request.headers[CSRF_HEADER];

    if (!cookieValue || typeof headerToken !== 'string' || !headerToken) {
      throw new ForbiddenException('CSRF token missing');
    }

    const [headerValue, signature] = headerToken.split('.');
    if (
      !headerValue ||
      !signature ||
      !CsrfGuard.safeEqual(headerValue, cookieValue) ||
      !CsrfGuard.safeEqual(signature, this.sign(cookieValue))
    ) {
      throw new ForbiddenException('CSRF token invalid');
    }

    return true;
  }

  /** Creates a fresh cookie value and the matching token for the client. */
  issue(): { cookieValue: string; token: string } {
    const cookieValue = crypto.randomBytes(32).toString('hex');
    return { cookieValue, token: `${cookieValue}.${this.sign(cookieValue)}` };
  }

  /** Reuses the cookie value the client already has, if it is well formed. */
  tokenFor(cookieValue: string): string {
    return `${cookieValue}.${this.sign(cookieValue)}`;
  }

  static readCookie(header: string | undefined, name: string): string | null {
    if (!header) return null;
    for (const part of header.split(';')) {
      const index = part.indexOf('=');
      if (index === -1) continue;
      if (part.slice(0, index).trim() === name) {
        return decodeURIComponent(part.slice(index + 1).trim());
      }
    }
    return null;
  }

  private sign(value: string): string {
    const secret =
      this.config.get<string>('CSRF_SECRET') ||
      this.config.get<string>('JWT_SECRET');
    if (!secret) {
      throw new Error('CSRF_SECRET or JWT_SECRET must be set');
    }
    return crypto.createHmac('sha256', secret).update(value).digest('hex');
  }

  private static safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    return left.length === right.length && crypto.timingSafeEqual(left, right);
  }
}
