import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CsrfGuard } from './auth/csrf.guard';
import { CsrfController } from './auth/csrf.controller';

const config = {
  get: (key: string) => (key === 'JWT_SECRET' ? 'test-secret' : undefined),
} as unknown as ConfigService;
const guard = new CsrfGuard(config);

function context(method: string, headers: Record<string, string>) {
  return {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ method, headers }) }),
  } as unknown as ExecutionContext;
}

describe('CsrfGuard', () => {
  const { cookieValue, token } = guard.issue();
  const cookie = `csrf_secret=${cookieValue}`;

  it('lets safe methods through without a token', () => {
    expect(guard.canActivate(context('GET', {}))).toBe(true);
  });

  it('rejects a POST with no token', () => {
    expect(() => guard.canActivate(context('POST', { cookie }))).toThrow(
      ForbiddenException,
    );
  });

  it('rejects a POST with a token but no cookie', () => {
    expect(() =>
      guard.canActivate(context('POST', { 'x-csrf-token': token })),
    ).toThrow(ForbiddenException);
  });

  it('rejects a token that does not match the cookie', () => {
    const other = guard.issue();
    expect(() =>
      guard.canActivate(
        context('DELETE', { cookie, 'x-csrf-token': other.token }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects a forged signature', () => {
    expect(() =>
      guard.canActivate(
        context('PUT', { cookie, 'x-csrf-token': `${cookieValue}.deadbeef` }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('accepts a POST with a matching cookie and token', () => {
    expect(
      guard.canActivate(context('POST', { cookie, 'x-csrf-token': token })),
    ).toBe(true);
  });
});

describe('CsrfController', () => {
  it('sets an HttpOnly cookie and returns a token the guard accepts', () => {
    const controller = new CsrfController(guard, config);
    const res = { cookie: jest.fn() };
    const { csrfToken } = controller.getToken(
      { headers: {} } as never,
      res as never,
    );
    const [name, value, options] = res.cookie.mock.calls[0] as [
      string,
      string,
      { httpOnly: boolean },
    ];
    expect(name).toBe('csrf_secret');
    expect(options.httpOnly).toBe(true);
    expect(
      guard.canActivate(
        context('POST', {
          cookie: `${name}=${value}`,
          'x-csrf-token': csrfToken,
        }),
      ),
    ).toBe(true);
  });
});
