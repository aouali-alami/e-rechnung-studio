import { parseKositReport, type ValidationResult } from '@erechnung/einvoice';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env';

export class ValidatorUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidatorUnavailableError';
  }
}

/**
 * Client for the KoSIT validator daemon (official XRechnung configuration).
 * A network problem is a `ValidatorUnavailableError` (retryable), never an
 * "invalid invoice" verdict.
 */
@Injectable()
export class KositClient {
  private readonly url: string;

  constructor(@Inject(ENV) env: Env) {
    this.url = env.KOSIT_URL;
  }

  async validate(xml: string | Buffer): Promise<ValidationResult & { report: string }> {
    let response: Response;
    try {
      response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/xml' },
        body: xml,
        signal: AbortSignal.timeout(60_000),
      });
    } catch (error) {
      throw new ValidatorUnavailableError(
        `KoSIT validator not reachable: ${(error as Error).message}`,
      );
    }
    const report = await response.text();
    // The daemon answers 406 for documents it rejects; the report is still in the body.
    if (!report.includes('<rep:report') && !report.includes(':report')) {
      throw new ValidatorUnavailableError(`KoSIT validator returned HTTP ${response.status}`);
    }
    return { ...parseKositReport(report), report };
  }

  async health(): Promise<boolean> {
    try {
      const response = await fetch(new URL('/server/health', this.url), {
        signal: AbortSignal.timeout(3000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}
