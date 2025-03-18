import { XMLParser } from 'fast-xml-parser';
import { explainIssue } from './catalog';

export type Severity = 'ERROR' | 'WARNING' | 'INFO';

export interface ValidationIssue {
  /** Rule id as reported, e.g. "BR-DE-15" or "cvc-complex-type.2.4.a" for schema errors. */
  ruleId: string;
  severity: Severity;
  /** Canonical model path for highlighting in the UI, when the catalog knows it. */
  field?: string;
  /** Plain-language message in English and German. */
  message: { en: string; de: string };
  /** How to fix it, if the catalog has a hint. */
  hint?: { en: string; de: string };
  /** The original validator text. */
  technicalMessage: string;
  /** XPath of the offending element in the document. */
  location?: string;
}

export interface ValidationResult {
  valid: boolean;
  /** Name of the validator scenario that matched, e.g. "EN16931 XRechnung (UBL Invoice)". */
  scenario?: string;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  infos: ValidationIssue[];
  validatorVersion?: string;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => name === 'message' || name === 'scenario',
});

type Raw = Record<string, unknown>;

const asRecord = (value: unknown): Raw | undefined =>
  typeof value === 'object' && value !== null ? (value as Raw) : undefined;

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  const record = asRecord(value);
  return typeof record?.['#text'] === 'string' ? record['#text'] : '';
}

function severityOf(level: string | undefined): Severity {
  switch ((level ?? '').toLowerCase()) {
    case 'warning':
      return 'WARNING';
    case 'information':
    case 'info':
      return 'INFO';
    default:
      return 'ERROR';
  }
}

/** Removes the "[BR-XX-1]-" prefix that the Schematron texts repeat. */
function stripRulePrefix(message: string, ruleId: string): string {
  return message
    .replace(new RegExp(`^\\[${ruleId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]\\s*-?\\s*`), '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses a KoSIT validator report (VARL format) into issues with plain-language
 * explanations. Acceptance is taken from the report's own accept/reject decision.
 */
export function parseKositReport(reportXml: string): ValidationResult {
  const document = asRecord(asRecord(parser.parse(reportXml))?.report);
  if (!document) {
    throw new Error('Not a KoSIT validation report');
  }
  const assessment = asRecord(document.assessment);
  const valid = assessment?.accept !== undefined;

  const messages: Raw[] = [];
  const collect = (node: unknown): void => {
    const record = asRecord(node);
    if (!record) {
      if (Array.isArray(node)) node.forEach(collect);
      return;
    }
    for (const [key, value] of Object.entries(record)) {
      if (key === 'message') {
        for (const entry of value as unknown[]) {
          const message = asRecord(entry);
          if (message) messages.push(message);
        }
      } else if (key !== 'assessment' && !key.startsWith('@')) {
        collect(value);
      }
    }
  };
  collect(document);

  const issues = messages.map((message): ValidationIssue => {
    const ruleId = String(message['@code'] ?? 'unknown');
    const technicalMessage = stripRulePrefix(text(message), ruleId);
    const explanation = explainIssue(ruleId, technicalMessage);
    const location = message['@xpathLocation'];
    return {
      ruleId,
      severity: severityOf(message['@level'] as string | undefined),
      ...(explanation.field !== undefined && { field: explanation.field }),
      message: explanation.message,
      ...(explanation.hint !== undefined && { hint: explanation.hint }),
      technicalMessage,
      ...(typeof location === 'string' && { location }),
    };
  });

  const matched = asRecord(document.scenarioMatched)?.scenario;
  const scenarios = asRecord(Array.isArray(matched) ? matched[0] : matched);
  const engine = asRecord(document.engine);

  return {
    valid,
    ...(scenarios?.name !== undefined && { scenario: text(scenarios.name) }),
    errors: issues.filter((issue) => issue.severity === 'ERROR'),
    warnings: issues.filter((issue) => issue.severity === 'WARNING'),
    infos: issues.filter((issue) => issue.severity === 'INFO'),
    ...(engine?.name !== undefined && { validatorVersion: text(engine.name) }),
  };
}
