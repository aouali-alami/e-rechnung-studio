import { PrismaService } from '@erechnung/core';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from './app.module';
import { ProblemDetailsFilter } from './common/problem.filter';

/**
 * End-to-end tests of the API against a real PostgreSQL (with RLS) and Redis:
 * gapless numbering under concurrency, the absence of N+1 queries, the invoice
 * lifecycle with credit notes, roles, tenant isolation and the REST API.
 */
let app: INestApplication;
let prisma: PrismaService;
const run = Date.now();

const settings = {
  name: 'Test Werkstatt GmbH',
  street: 'Musterstraße 1',
  postCode: '12345',
  city: 'Musterstadt',
  countryCode: 'DE',
  vatId: 'DE123456789',
  email: 'rechnung@test-werkstatt.example',
  phone: '+49 30 123456',
  contactName: 'Erika Mustermann',
  iban: 'DE75512108001245126199',
  bic: 'SOGEDEFFXXX',
};

async function signUp(label: string) {
  const response = await request(app.getHttpServer())
    .post('/auth/signup')
    .send({
      name: `${label} Owner`,
      email: `${label}-${run}@example.test`,
      password: 'test12345',
      organizationName: `${label} GmbH`,
    })
    .expect(201);
  return response.body as { accessToken: string; organizationId: string };
}

async function gql<T = Record<string, unknown>>(
  token: string,
  query: string,
  variables?: Record<string, unknown>,
) {
  const response = await request(app.getHttpServer())
    .post('/graphql')
    .set('Authorization', `Bearer ${token}`)
    .set('Accept-Language', 'en')
    .send({ query, variables });
  if (response.body.errors) {
    return {
      data: response.body.data as T,
      errors: response.body.errors as Array<{ message: string; extensions?: { code?: string } }>,
    };
  }
  return { data: response.body.data as T, errors: undefined };
}

async function setUpOrganization(label: string) {
  const session = await signUp(label);
  await gql(
    session.accessToken,
    'mutation($i: OrganizationSettingsInput!) { updateOrganizationSettings(input: $i) { id } }',
    {
      i: { ...settings, name: `${label} GmbH` },
    },
  );
  const customer = await gql<{ createCustomer: { id: string } }>(
    session.accessToken,
    'mutation($i: CustomerInput!) { createCustomer(input: $i) { id } }',
    {
      i: {
        name: 'Stadt Beispielstadt',
        street: 'Rathausplatz 1',
        postCode: '54321',
        city: 'Beispielstadt',
        countryCode: 'DE',
        buyerReference: '04011000-12345-06',
      },
    },
  );
  return { ...session, customerId: customer.data.createCustomer.id };
}

const draftInput = (customerId: string, lines = 2) => ({
  customerId,
  issueDate: '2025-04-04',
  deliveryDate: '2025-04-01',
  lines: Array.from({ length: lines }, (_, index) => ({
    name: `Position ${index + 1}`,
    quantity: String(index + 1),
    unitCode: 'HUR',
    unitPrice: '95.00',
    vatCategory: 'S',
    vatRate: index % 2 === 0 ? '19' : '7',
  })),
});

async function createDraft(token: string, customerId: string, lines = 2): Promise<string> {
  const result = await gql<{ createInvoice: { id: string } }>(
    token,
    'mutation($i: InvoiceInput!) { createInvoice(input: $i) { ... on Invoice { id } } }',
    { i: draftInput(customerId, lines) },
  );
  return result.data.createInvoice.id;
}

const FINALIZE = `mutation($id: ID!) { finalizeInvoice(id: $id) {
  __typename
  ... on Invoice { id number status }
  ... on InvoiceValidationFailed { issues { ruleId field } }
  ... on InvoiceNotEditable { status }
} }`;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.use(cookieParser());
  app.useGlobalFilters(new ProblemDetailsFilter());
  await app.init();
  prisma = app.get(PrismaService);
});

afterAll(async () => {
  await app.close();
});

describe('gapless numbering', () => {
  it('assigns 100 unique consecutive numbers to 100 parallel finalizes', async () => {
    const organization = await setUpOrganization('numbering');
    const drafts = await Promise.all(
      Array.from({ length: 100 }, () =>
        createDraft(organization.accessToken, organization.customerId, 1),
      ),
    );
    const results = await Promise.all(
      drafts.map((id) =>
        gql<{ finalizeInvoice: { __typename: string; number: string } }>(
          organization.accessToken,
          FINALIZE,
          { id },
        ),
      ),
    );
    const numbers = results.map((result) => {
      expect(result.errors).toBeUndefined();
      expect(result.data.finalizeInvoice.__typename).toBe('Invoice');
      return result.data.finalizeInvoice.number;
    });
    const expected = Array.from(
      { length: 100 },
      (_, index) => `RE-2026-${String(index + 1).padStart(5, '0')}`,
    );
    expect([...numbers].sort()).toEqual(expected);
    expect(new Set(numbers).size).toBe(100);
  });

  it('consumes no number when validation fails', async () => {
    const organization = await setUpOrganization('validation');
    const first = await createDraft(organization.accessToken, organization.customerId);
    const incomplete = await gql<{ createInvoice: { id: string } }>(
      organization.accessToken,
      'mutation($i: InvoiceInput!) { createInvoice(input: $i) { ... on Invoice { id } } }',
      { i: { ...draftInput(organization.customerId), buyerReference: null, lines: [] } },
    );
    // The customer has a Leitweg-ID, so remove it from the invoice by using an empty line list
    // (BR-16) to force a validation failure.
    const failed = await gql<{
      finalizeInvoice: { __typename: string; issues: Array<{ ruleId: string; field: string }> };
    }>(organization.accessToken, FINALIZE, { id: incomplete.data.createInvoice.id });
    expect(failed.data.finalizeInvoice.__typename).toBe('InvoiceValidationFailed');
    expect(failed.data.finalizeInvoice.issues).toContainEqual({ ruleId: 'BR-16', field: 'lines' });

    const ok = await gql<{ finalizeInvoice: { number: string } }>(
      organization.accessToken,
      FINALIZE,
      { id: first },
    );
    expect(ok.data.finalizeInvoice.number).toBe('RE-2026-00001');
  });
});

describe('GraphQL invoice list', () => {
  it('needs the same number of SQL queries for 5 and for 20 invoices (no N+1)', async () => {
    const organization = await setUpOrganization('nplusone');
    const ids = await Promise.all(
      Array.from({ length: 20 }, () =>
        createDraft(organization.accessToken, organization.customerId, 3),
      ),
    );
    // Both pages must contain the same mix of drafts and finalized invoices (with documents),
    // so a difference in query count can only come from the number of rows.
    expect(ids).toHaveLength(20);
    const ordered = await gql<{ invoices: { edges: Array<{ node: { id: string } }> } }>(
      organization.accessToken,
      '{ invoices(first: 20) { edges { node { id } } } }',
    );
    const order = ordered.data.invoices.edges.map((edge) => edge.node.id);
    for (const position of [0, 1, 10, 11]) {
      await gql(organization.accessToken, FINALIZE, { id: order[position] });
    }

    const LIST = `query($first: Int!) { invoices(first: $first) { totalCount edges { cursor node {
      id number status grossAmount { amount }
      customer { id name }
      lines { id name quantity netAmount { amount } }
      totals { totalWithVat { amount } vatTotal { amount } }
      vatBreakdown { category rate taxAmount { amount } }
      issues { ruleId }
      documents { format status validation { valid } }
      correctedBy { id }
      originalInvoice { id }
    } } } }`;
    const count = async (first: number) => {
      await gql(organization.accessToken, LIST, { first }); // warm up connections
      const before = prisma.queryCount;
      const result = await gql<{ invoices: { edges: unknown[] } }>(organization.accessToken, LIST, {
        first,
      });
      expect(result.errors).toBeUndefined();
      expect(result.data.invoices.edges).toHaveLength(first);
      return prisma.queryCount - before;
    };
    const small = await count(5);
    const large = await count(20);
    expect(large).toBe(small);
    expect(large).toBeLessThan(60);
  });

  it('paginates with cursors', async () => {
    const organization = await setUpOrganization('cursor');
    await Promise.all(
      Array.from({ length: 5 }, () =>
        createDraft(organization.accessToken, organization.customerId, 1),
      ),
    );
    const PAGE = `query($after: String) { invoices(first: 2, after: $after) { totalCount pageInfo { hasNextPage endCursor } edges { node { id } } } }`;
    const seen: string[] = [];
    let after: string | null = null;
    for (let page = 0; page < 3; page += 1) {
      const result: {
        data: {
          invoices: {
            totalCount: number;
            pageInfo: { hasNextPage: boolean; endCursor: string };
            edges: Array<{ node: { id: string } }>;
          };
        };
      } = await gql(organization.accessToken, PAGE, { after });
      expect(result.data.invoices.totalCount).toBe(5);
      seen.push(...result.data.invoices.edges.map((edge) => edge.node.id));
      after = result.data.invoices.pageInfo.endCursor;
      expect(result.data.invoices.pageInfo.hasNextPage).toBe(page < 2);
    }
    expect(new Set(seen).size).toBe(5);
  });

  it('rejects queries that are too deep', async () => {
    const organization = await setUpOrganization('depth');
    const deep = `{ invoices(first: 1) { edges { node { originalInvoice { originalInvoice { originalInvoice { originalInvoice { originalInvoice { originalInvoice { id } } } } } } } } } }`;
    const result = await gql(organization.accessToken, deep);
    expect(result.errors?.[0]?.message).toMatch(/exceeds maximum operation depth/);
  });
});

describe('invoice lifecycle', () => {
  it('finalizes, sends, credits and cancels', async () => {
    const organization = await setUpOrganization('lifecycle');
    const id = await createDraft(organization.accessToken, organization.customerId);
    await gql(organization.accessToken, FINALIZE, { id });

    const update = await gql<{ updateDraftInvoice: { __typename: string; status: string } }>(
      organization.accessToken,
      'mutation($id: ID!, $i: InvoiceInput!) { updateDraftInvoice(id: $id, input: $i) { __typename ... on InvoiceNotEditable { status } } }',
      { id, i: draftInput(organization.customerId) },
    );
    expect(update.data.updateDraftInvoice).toEqual({
      __typename: 'InvoiceNotEditable',
      status: 'FINALIZED',
    });

    const sent = await gql<{ markInvoiceSent: { status: string } }>(
      organization.accessToken,
      'mutation($id: ID!) { markInvoiceSent(id: $id) { ... on Invoice { status } } }',
      { id },
    );
    expect(sent.data.markInvoiceSent.status).toBe('SENT');

    const creditNote = await gql<{
      createCreditNote: {
        id: string;
        type: string;
        status: string;
        originalInvoice: { id: string };
      };
    }>(
      organization.accessToken,
      'mutation($id: ID!) { createCreditNote(invoiceId: $id) { ... on Invoice { id type status originalInvoice { id } } } }',
      { id },
    );
    expect(creditNote.data.createCreditNote).toMatchObject({
      type: 'CREDIT_NOTE',
      status: 'DRAFT',
      originalInvoice: { id },
    });

    const finalizedCredit = await gql<{ finalizeInvoice: { number: string } }>(
      organization.accessToken,
      FINALIZE,
      { id: creditNote.data.createCreditNote.id },
    );
    expect(finalizedCredit.data.finalizeInvoice.number).toBe('GS-2026-00001');

    const original = await gql<{
      invoice: {
        status: string;
        correctedBy: Array<{ id: string }>;
        auditTrail: Array<{ action: string }>;
      };
    }>(
      organization.accessToken,
      'query($id: ID!) { invoice(id: $id) { status correctedBy { id } auditTrail(last: 10) { action } } }',
      { id },
    );
    expect(original.data.invoice.status).toBe('CANCELLED');
    expect(original.data.invoice.correctedBy).toEqual([
      { id: creditNote.data.createCreditNote.id },
    ]);
    expect(original.data.invoice.auditTrail.map((event) => event.action)).toEqual(
      expect.arrayContaining(['create', 'finalize', 'send', 'cancel']),
    );
  });

  it('deletes drafts but never finalized invoices', async () => {
    const organization = await setUpOrganization('delete');
    const draft = await createDraft(organization.accessToken, organization.customerId);
    const DELETE =
      'mutation($id: ID!) { deleteDraftInvoice(id: $id) { __typename ... on InvoiceNotEditable { status } } }';
    expect(
      (
        await gql<{ deleteDraftInvoice: { __typename: string } }>(
          organization.accessToken,
          DELETE,
          { id: draft },
        )
      ).data.deleteDraftInvoice.__typename,
    ).toBe('DeletedInvoice');
    const final = await createDraft(organization.accessToken, organization.customerId);
    await gql(organization.accessToken, FINALIZE, { id: final });
    expect(
      (await gql<{ deleteDraftInvoice: unknown }>(organization.accessToken, DELETE, { id: final }))
        .data.deleteDraftInvoice,
    ).toEqual({
      __typename: 'InvoiceNotEditable',
      status: 'FINALIZED',
    });
  });
});

describe('authorization and tenant isolation', () => {
  it('does not show another organization its invoices', async () => {
    const a = await setUpOrganization('tenant-a');
    const b = await setUpOrganization('tenant-b');
    const invoiceOfA = await createDraft(a.accessToken, a.customerId);
    const result = await gql(b.accessToken, 'query($id: ID!) { invoice(id: $id) { id } }', {
      id: invoiceOfA,
    });
    expect(result.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
    const list = await gql<{ invoices: { totalCount: number } }>(
      b.accessToken,
      '{ invoices { totalCount } }',
    );
    expect(list.data.invoices.totalCount).toBe(0);
    await request(app.getHttpServer())
      .get(`/v1/invoices/${invoiceOfA}`)
      .set('Authorization', `Bearer ${b.accessToken}`)
      .expect(404)
      .expect('Content-Type', /problem\+json/);
  });

  it('lets viewers read but not change, and hides bank details from them', async () => {
    const owner = await setUpOrganization('roles');
    const invitation = await gql<{ inviteMember: { acceptUrl: string } }>(
      owner.accessToken,
      'mutation { inviteMember(email: "viewer-' +
        run +
        '@example.test", role: VIEWER) { acceptUrl } }',
    );
    const token = new URL(invitation.data.inviteMember.acceptUrl).searchParams.get('token');
    const accepted = await request(app.getHttpServer())
      .post('/auth/invitations/accept')
      .send({ token, name: 'Vera Viewer', password: 'viewer12345' })
      .expect(200);
    const viewer = accepted.body.accessToken as string;

    const organization = await gql<{ organization: { iban: string | null; name: string } }>(
      viewer,
      '{ organization { name iban } }',
    );
    expect(organization.data.organization).toEqual({ name: 'roles GmbH', iban: null });
    const ownerView = await gql<{ organization: { iban: string } }>(
      owner.accessToken,
      '{ organization { iban } }',
    );
    expect(ownerView.data.organization.iban).toBe(settings.iban);

    const attempt = await gql(
      viewer,
      'mutation($i: InvoiceInput!) { createInvoice(input: $i) { __typename } }',
      { i: draftInput(owner.customerId) },
    );
    expect(attempt.errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
  });

  it('requires authentication', async () => {
    const result = await request(app.getHttpServer())
      .post('/graphql')
      .send({ query: '{ invoices { totalCount } }' });
    expect(result.body.errors[0].extensions.code).toBe('UNAUTHENTICATED');
    await request(app.getHttpServer()).get('/v1/invoices').expect(401);
  });
});

describe('REST API with API keys', () => {
  it('creates, finalizes and replays idempotent requests', async () => {
    const organization = await setUpOrganization('rest');
    const key = await gql<{ createApiKey: { secret: string } }>(
      organization.accessToken,
      'mutation { createApiKey(name: "Shop") { secret } }',
    );
    const apiKey = key.data.createApiKey.secret;
    expect(apiKey).toMatch(/^ers_live_[a-z0-9]{10}_/);

    const body = {
      customerId: organization.customerId,
      issueDate: '2025-04-04',
      deliveryDate: '2025-04-01',
      lines: [{ name: 'Artikel', quantity: '3', unitPrice: '19.99', vatRate: '19' }],
    };
    const created = await request(app.getHttpServer())
      .post('/v1/invoices')
      .set('Authorization', `Bearer ${apiKey}`)
      .set('Idempotency-Key', `order-${run}`)
      .send(body)
      .expect(201);
    expect(created.body).toMatchObject({
      status: 'DRAFT',
      totalWithVat: { amount: 7136, currency: 'EUR' },
      issues: [],
    });

    const replay = await request(app.getHttpServer())
      .post('/v1/invoices')
      .set('Authorization', `Bearer ${apiKey}`)
      .set('Idempotency-Key', `order-${run}`)
      .send(body)
      .expect(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body.id).toBe(created.body.id);

    await request(app.getHttpServer())
      .post('/v1/invoices')
      .set('Authorization', `Bearer ${apiKey}`)
      .set('Idempotency-Key', `order-${run}`)
      .send({ ...body, issueDate: '2025-04-05' })
      .expect(422);

    const finalized = await request(app.getHttpServer())
      .post(`/v1/invoices/${created.body.id}/finalize`)
      .set('Authorization', `Bearer ${apiKey}`)
      .expect(200);
    expect(finalized.body.number).toBe('RE-2026-00001');
    expect(
      finalized.body.documents.map((document: { format: string }) => document.format).sort(),
    ).toEqual(['PDF', 'XRECHNUNG_CII', 'XRECHNUNG_UBL', 'ZUGFERD']);

    const keys = await gql<{ apiKeys: Array<{ id: string }> }>(
      organization.accessToken,
      '{ apiKeys { id } }',
    );
    await gql(
      organization.accessToken,
      'mutation($id: ID!) { revokeApiKey(id: $id) { revokedAt } }',
      { id: keys.data.apiKeys[0]?.id },
    );
    await request(app.getHttpServer())
      .get('/v1/invoices')
      .set('Authorization', `Bearer ${apiKey}`)
      .expect(401);
  });

  it('answers invalid input with RFC 9457 problem details and field errors', async () => {
    const organization = await setUpOrganization('problem');
    const response = await request(app.getHttpServer())
      .post('/v1/invoices')
      .set('Authorization', `Bearer ${organization.accessToken}`)
      .send({
        customerId: 'not-a-uuid',
        issueDate: '04.10.2026',
        lines: [{ name: 'x', quantity: '1,5', unitPrice: '1' }],
      })
      .expect(400)
      .expect('Content-Type', /application\/problem\+json/);
    expect(response.body).toMatchObject({
      status: 400,
      code: 'BAD_USER_INPUT',
      instance: '/v1/invoices',
    });
    expect(response.body.errors.map((error: { path: string }) => error.path)).toEqual(
      expect.arrayContaining(['customerId', 'issueDate', 'lines.0.quantity']),
    );
  });
});
