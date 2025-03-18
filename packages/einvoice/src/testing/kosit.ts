/** Test helper: sends XML to a running KoSIT validator daemon. */
export interface KositResult {
  accepted: boolean;
  scenario: string | undefined;
  /** Rule id, level and text of every reported message, e.g. "BR-DE-15 [error]: …". */
  messages: string[];
  report: string;
}

export const KOSIT_URL = process.env.KOSIT_URL ?? 'http://127.0.0.1:8081';

export async function validateWithKosit(xml: string): Promise<KositResult> {
  const response = await fetch(KOSIT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/xml' },
    body: xml,
  });
  const report = await response.text();
  const messages = [...report.matchAll(/<rep:message\b([^>]*)>([\s\S]*?)<\/rep:message>/g)].map(
    (match) => {
      const attributes = match[1] ?? '';
      const code = /code="([^"]*)"/.exec(attributes)?.[1] ?? '?';
      const level = /level="([^"]*)"/.exec(attributes)?.[1] ?? '?';
      const location = /xpathLocation="([^"]*)"/.exec(attributes)?.[1] ?? '';
      return `${code} [${level}]: ${(match[2] ?? '').trim()} ${location}`.trim();
    },
  );
  return {
    accepted: /<rep:accept[\s>]/.test(report),
    scenario: /<s:name>([^<]*)<\/s:name>/.exec(report)?.[1],
    messages,
    report,
  };
}
