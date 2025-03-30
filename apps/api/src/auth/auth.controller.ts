import { acceptInvitationSchema, loginSchema, signUpSchema } from '@erechnung/shared';
import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { UnauthorizedError } from '../common/errors';
import { parseInput } from '../common/zod';
import { AuthService, REFRESH_TOKEN_TTL_DAYS, type Session } from './auth.service';
import { Public } from './decorators';

const REFRESH_COOKIE = 'ers_refresh';

/**
 * Session endpoints for the web app. The refresh token lives in an httpOnly cookie
 * scoped to /auth; the short-lived access token is kept in memory by the client.
 */
@ApiExcludeController()
@Public()
@Throttle({ default: { limit: 20, ttl: 60_000 } })
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('signup')
  async signUp(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.signUp(parseInput(signUpSchema, body)));
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.login(parseInput(loginSchema, body)));
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Body() body: { organizationId?: string } | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (!token) {
      throw new UnauthorizedError('No session');
    }
    return this.respond(res, await this.auth.refresh(token, body?.organizationId));
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout((req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE]);
    res.clearCookie(REFRESH_COOKIE, { path: '/auth' });
  }

  @Post('invitations/accept')
  @HttpCode(200)
  async acceptInvitation(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.respond(
      res,
      await this.auth.acceptInvitation(parseInput(acceptInvitationSchema, body)),
    );
  }

  private respond(res: Response, session: Session) {
    res.cookie(REFRESH_COOKIE, session.refreshToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/auth',
      maxAge: REFRESH_TOKEN_TTL_DAYS * 24 * 3600 * 1000,
    });
    const { refreshToken: _refreshToken, ...rest } = session;
    return rest;
  }
}
