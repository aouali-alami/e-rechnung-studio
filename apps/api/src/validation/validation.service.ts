import { KositClient, VeraPdfClient, ZugferdClient } from '@erechnung/core';
import { detectFormat, type DocumentSyntax, type ValidationResult } from '@erechnung/einvoice';
import { Injectable } from '@nestjs/common';
import { BadInputError } from '../common/errors';
import { MAX_UPLOAD_BYTES } from '../received/received.service';

export interface FileValidation {
  syntax: DocumentSyntax;
  /** Result of the KoSIT validator for the XML (standalone or embedded in the PDF). */
  xml: ValidationResult | null;
  /** PDF/A-3 conformance (veraPDF) for PDF files. */
  pdfA: { compliant: boolean; failedRules: Array<{ clause: string; description: string }> } | null;
  /** True when a PDF carries no embedded invoice XML at all. */
  missingEmbeddedXml: boolean;
  valid: boolean;
}

/** The "validate tool": checks any uploaded file without storing it. */
@Injectable()
export class ValidationService {
  constructor(
    private readonly kosit: KositClient,
    private readonly zugferd: ZugferdClient,
    private readonly verapdf: VeraPdfClient,
  ) {}

  async validateFile(buffer: Buffer): Promise<FileValidation> {
    if (buffer.length === 0) throw new BadInputError('The file is empty');
    if (buffer.length > MAX_UPLOAD_BYTES) throw new BadInputError('The file is larger than 15 MB');
    const syntax = detectFormat(new Uint8Array(buffer));
    if (syntax === 'UNKNOWN') {
      throw new BadInputError('This is neither an XRechnung (UBL/CII) XML file nor a PDF');
    }
    if (syntax !== 'PDF') {
      const xml = await this.kosit.validate(buffer);
      return { syntax, xml: strip(xml), pdfA: null, missingEmbeddedXml: false, valid: xml.valid };
    }
    const [embedded, pdfA] = await Promise.all([
      this.zugferd.extract(buffer),
      this.verapdf.validate(buffer, '3b'),
    ]);
    const xml = embedded ? strip(await this.kosit.validate(embedded)) : null;
    return {
      syntax,
      xml,
      pdfA: {
        compliant: pdfA.compliant,
        failedRules: pdfA.failedRules.map(({ clause, description }) => ({ clause, description })),
      },
      missingEmbeddedXml: embedded === null,
      valid: Boolean(xml?.valid) && pdfA.compliant,
    };
  }
}

function strip(result: ValidationResult & { report?: string }): ValidationResult {
  const { report: _report, ...rest } = result;
  return rest;
}
