import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { API_KEY_PATTERN } from '../auth/auth.service';

/** Rate limits per API key (by its public prefix); other callers are limited per IP. */
@Injectable()
export class ApiThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(request: Record<string, unknown>): Promise<string> {
    const headers = request.headers as Record<string, string | undefined> | undefined;
    const bearer = headers?.authorization?.replace(/^Bearer\s+/, '') ?? '';
    const apiKey = API_KEY_PATTERN.exec(bearer);
    if (apiKey) return `key:${apiKey[1]}`;
    return `ip:${String(request.ip ?? 'unknown')}`;
  }
}
