import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixtures } from '../../testing/fixtures';
import { KOSIT_URL } from '../../testing/kosit';
import { toUbl } from '../../ubl/write';

/** Regenerates the stored validator reports that report.spec.ts parses offline. */
it('stores sample KoSIT reports', async () => {
  const send = async (xml: string): Promise<string> =>
    (
      await fetch(KOSIT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/xml' },
        body: xml,
      })
    ).text();
  writeFileSync(join(__dirname, 'report-valid.xml'), await send(toUbl(fixtures.standardRate)));
  writeFileSync(
    join(__dirname, 'report-invalid.xml'),
    await send(
      toUbl({
        ...fixtures.reverseCharge,
        buyerReference: undefined,
        buyer: { ...fixtures.reverseCharge.buyer, vatId: undefined },
      }),
    ),
  );
  writeFileSync(
    join(__dirname, 'report-schema.xml'),
    await send(
      toUbl(fixtures.standardRate).replace(
        '<cbc:IssueDate>',
        '<cbc:Unknown>x</cbc:Unknown><cbc:IssueDate>',
      ),
    ),
  );
});
