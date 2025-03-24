import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env';

export class SidecarUnavailableError extends Error {
  constructor(service: string, message: string) {
    super(`${service}: ${message}`);
    this.name = 'SidecarUnavailableError';
  }
}

/** Client for the ZUGFeRD sidecar (Mustangproject): combine PDF + XML, extract XML from PDF. */
@Injectable()
export class ZugferdClient {
  private readonly url: string;

  constructor(@Inject(ENV) env: Env) {
    this.url = env.ZUGFERD_URL;
  }

  /** Embeds the CII XML into the PDF as PDF/A-3 with ZUGFeRD 2 metadata (profile XRECHNUNG). */
  async combine(pdf: Buffer, ciiXml: string, profile = 'X'): Promise<Buffer> {
    let response: Response;
    try {
      response = await fetch(new URL('/combine', this.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pdf: pdf.toString('base64'),
          xml: Buffer.from(ciiXml).toString('base64'),
          profile,
        }),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      throw new SidecarUnavailableError('zugferd', (error as Error).message);
    }
    if (!response.ok) {
      throw new SidecarUnavailableError(
        'zugferd',
        `HTTP ${response.status}: ${await response.text()}`,
      );
    }
    return Buffer.from(await response.arrayBuffer());
  }

  /** The embedded invoice XML, or null when the PDF carries none. */
  async extract(pdf: Buffer): Promise<Buffer | null> {
    let response: Response;
    try {
      response = await fetch(new URL('/extract', this.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/pdf' },
        body: pdf,
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      throw new SidecarUnavailableError('zugferd', (error as Error).message);
    }
    if (response.status === 404) return null;
    if (!response.ok) throw new SidecarUnavailableError('zugferd', `HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }
}

export interface PdfAResult {
  compliant: boolean;
  flavour: string;
  failedRules: Array<{ clause: string; test: number; description: string; count: number }>;
  error?: string;
}

/** Client for the veraPDF sidecar (PDF/A conformance). */
@Injectable()
export class VeraPdfClient {
  private readonly url: string;

  constructor(@Inject(ENV) env: Env) {
    this.url = env.VERAPDF_URL;
  }

  async validate(pdf: Buffer, flavour = '3b'): Promise<PdfAResult> {
    let response: Response;
    try {
      response = await fetch(new URL(`/validate?flavour=${flavour}`, this.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/pdf' },
        body: pdf,
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      throw new SidecarUnavailableError('verapdf', (error as Error).message);
    }
    if (!response.ok) throw new SidecarUnavailableError('verapdf', `HTTP ${response.status}`);
    return (await response.json()) as PdfAResult;
  }
}
