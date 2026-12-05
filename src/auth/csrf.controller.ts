import { Controller, Get, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import { CSRF_COOKIE, CsrfGuard } from './csrf.guard';

@Controller('csrf-token')
export class CsrfController {
  constructor(
    private readonly csrf: CsrfGuard,
    private readonly config: ConfigService,
  ) {}

  /**
   * Gives the client a CSRF token and sets the matching HttpOnly cookie.
   * Send the token back in the X-CSRF-Token header on every POST, PUT,
   * PATCH and DELETE, with credentials included so the cookie goes along.
   */
  @Get()
  getToken(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const existing = CsrfGuard.readCookie(req.headers.cookie, CSRF_COOKIE);
    if (existing && /^[0-9a-f]{64}$/.test(existing)) {
      return { csrfToken: this.csrf.tokenFor(existing) };
    }

    const { cookieValue, token } = this.csrf.issue();
    const sameSite = this.config.get<string>('CSRF_COOKIE_SAMESITE') ?? 'lax';
    res.cookie(CSRF_COOKIE, cookieValue, {
      httpOnly: true,
      sameSite: sameSite as 'lax' | 'strict' | 'none',
      secure:
        sameSite === 'none' ||
        this.config.get<string>('NODE_ENV') === 'production',
      path: '/',
    });
    return { csrfToken: token };
  }
}
