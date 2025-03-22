#!/usr/bin/env node
/**
 * Seeds the demo organization through the public API, so every invoice goes through the
 * real code paths (numbering, document generation, KoSIT validation, archive).
 * All companies and people are fictional.
 *
 *   node scripts/seed-demo.mjs [apiUrl]      (API and worker must be running)
 *
 * Login afterwards: demo@erechnung.dev / demo1234
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = process.argv[2] ?? process.env.API_URL ?? 'http://localhost:3000';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const year = new Date().getFullYear();

async function http(path, { method = 'GET', body, token, form } = {}) {
  const response = await fetch(API + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await response.text();
  const json = text ? JSON.parse(text) : null;
  if (!response.ok)
    throw new Error(`${method} ${path} -> ${response.status}: ${text.slice(0, 300)}`);
  return json;
}

async function gql(token, query, variables) {
  const result = await http('/graphql', { method: 'POST', token, body: { query, variables } });
  if (result.errors) throw new Error(JSON.stringify(result.errors).slice(0, 500));
  return result.data;
}

const date = (month, day) =>
  `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

const customers = [
  {
    key: 'stadt',
    name: 'Stadtverwaltung Beispielhausen',
    street: 'Rathausplatz 1',
    postCode: '34567',
    city: 'Beispielhausen',
    buyerReference: '04011000-12345-06',
    publicSector: true,
    email: 'rechnungseingang@beispielhausen.example',
    contactName: 'Frau Amtmann',
  },
  {
    key: 'baeckerei',
    name: 'Bäckerei Kornfeld GmbH',
    street: 'Mühlenweg 4',
    postCode: '20095',
    city: 'Hamburg',
    buyerReference: 'KORN-2024',
    email: 'buchhaltung@kornfeld.example',
    vatId: 'DE298765432',
    contactName: 'Jan Kornfeld',
  },
  {
    key: 'praxis',
    name: 'Praxis Dr. Lindenbaum',
    street: 'Am Park 12',
    postCode: '80331',
    city: 'München',
    buyerReference: 'PRAXIS-01',
    email: 'verwaltung@praxis-lindenbaum.example',
  },
  {
    key: 'logistik',
    name: 'Nordlicht Logistik AG',
    street: 'Hafenstraße 88',
    postCode: '28195',
    city: 'Bremen',
    buyerReference: 'PO-NL-7781',
    email: 'invoices@nordlicht-logistik.example',
    vatId: 'DE276543210',
    paymentTermsDays: 30,
  },
  {
    key: 'architekten',
    name: 'Bauwerk Architekten PartG',
    street: 'Lindenallee 7',
    postCode: '50667',
    city: 'Köln',
    buyerReference: 'BW-2026',
    email: 'office@bauwerk.example',
  },
  {
    key: 'schule',
    name: 'Gesamtschule Am Wiesengrund',
    street: 'Schulweg 3',
    postCode: '34567',
    city: 'Beispielhausen',
    buyerReference: '04011000-54321-12',
    publicSector: true,
    email: 'sekretariat@gs-wiesengrund.example',
  },
  {
    key: 'nl',
    name: 'Voorbeeld Techniek B.V.',
    street: 'Kanaalweg 21',
    postCode: '3511 AB',
    city: 'Utrecht',
    countryCode: 'NL',
    vatId: 'NL123456789B01',
    buyerReference: 'VT-2026-04',
    email: 'facturen@voorbeeld.example',
  },
  {
    key: 'at',
    name: 'Alpenblick Hotel GmbH',
    street: 'Seepromenade 5',
    postCode: '5020',
    city: 'Salzburg',
    countryCode: 'AT',
    vatId: 'ATU12345678',
    buyerReference: 'ALP-HOTEL',
    email: 'office@alpenblick.example',
  },
  {
    key: 'verein',
    name: 'Sportverein Grün-Weiß e. V.',
    street: 'Sportplatzweg 1',
    postCode: '01067',
    city: 'Dresden',
    buyerReference: 'SV-GW',
    email: 'kasse@sv-gruen-weiss.example',
  },
  {
    key: 'gastro',
    name: 'Café Morgenrot',
    street: 'Marktplatz 9',
    postCode: '04109',
    city: 'Leipzig',
    buyerReference: 'MORGENROT',
    email: 'hallo@cafe-morgenrot.example',
  },
];

const products = [
  {
    key: 'wartung',
    name: 'Wartung Kälteanlage',
    description: 'Inspektion und Funktionsprüfung',
    unitCode: 'HUR',
    unitPrice: '89.00',
    vatCategory: 'S',
    vatRate: '19',
    sku: 'SRV-100',
  },
  {
    key: 'montage',
    name: 'Montage vor Ort',
    unitCode: 'HUR',
    unitPrice: '76.50',
    vatCategory: 'S',
    vatRate: '19',
    sku: 'SRV-110',
  },
  {
    key: 'anfahrt',
    name: 'Anfahrtspauschale',
    unitCode: 'LS',
    unitPrice: '45.00',
    vatCategory: 'S',
    vatRate: '19',
    sku: 'SRV-120',
  },
  {
    key: 'filter',
    name: 'Luftfilter F7',
    unitCode: 'C62',
    unitPrice: '24.90',
    vatCategory: 'S',
    vatRate: '19',
    sku: 'MAT-210',
  },
  {
    key: 'dichtung',
    name: 'Dichtungssatz',
    unitCode: 'SET',
    unitPrice: '12.35',
    vatCategory: 'S',
    vatRate: '19',
    sku: 'MAT-220',
  },
  {
    key: 'handbuch',
    name: 'Fachbuch Kältetechnik',
    unitCode: 'C62',
    unitPrice: '39.90',
    vatCategory: 'S',
    vatRate: '7',
    sku: 'BUCH-01',
  },
  {
    key: 'schulung',
    name: 'Schulung Betriebssicherheit',
    unitCode: 'DAY',
    unitPrice: '640.00',
    vatCategory: 'S',
    vatRate: '19',
    sku: 'SRV-300',
  },
  {
    key: 'kaeltemittel',
    name: 'Kältemittel R290',
    unitCode: 'KGM',
    unitPrice: '18.75',
    vatCategory: 'S',
    vatRate: '19',
    sku: 'MAT-400',
  },
];

const line = (product, quantity, overrides = {}) => ({
  name: product.name,
  description: product.description ?? null,
  quantity,
  unitCode: product.unitCode,
  unitPrice: product.unitPrice,
  vatCategory: product.vatCategory,
  vatRate: product.vatRate,
  ...overrides,
});

async function main() {
  console.log(`seeding demo data via ${API}`);
  let session;
  try {
    session = await http('/auth/signup', {
      method: 'POST',
      body: {
        name: 'Erika Mustermann',
        email: 'demo@erechnung.dev',
        password: 'demo1234',
        organizationName: 'Muster Werkstatt GmbH',
        locale: 'de',
      },
    });
  } catch (error) {
    if (!String(error.message).includes('409')) throw error;
    console.log('demo account exists already; run scripts/demo-reset.mjs for a fresh start');
    return;
  }
  const token = session.accessToken;

  await gql(
    token,
    'mutation($i: OrganizationSettingsInput!) { updateOrganizationSettings(input: $i) { id } }',
    {
      i: {
        name: 'Muster Werkstatt GmbH',
        street: 'Musterstraße 12',
        postCode: '10115',
        city: 'Berlin',
        countryCode: 'DE',
        vatId: 'DE123456789',
        taxNumber: '27/123/45678',
        registrationId: 'HRB 123456 B',
        legalInfo: 'Amtsgericht Berlin-Charlottenburg, Geschäftsführerin: Erika Mustermann',
        email: 'rechnung@muster-werkstatt.example',
        phone: '+49 30 1234567',
        contactName: 'Erika Mustermann',
        iban: 'DE75512108001245126199',
        bic: 'SOGEDEFFXXX',
        bankName: 'Musterbank Berlin',
        invoiceNumberFormat: 'RE-{YYYY}-{SEQ:5}',
        creditNoteNumberFormat: 'GS-{YYYY}-{SEQ:5}',
        numberingResetsYearly: true,
        paymentTermsDays: 14,
        smallBusiness: false,
      },
    },
  );

  const customerIds = {};
  for (const { key, ...input } of customers) {
    const data = await gql(
      token,
      'mutation($i: CustomerInput!) { createCustomer(input: $i) { id } }',
      { i: { countryCode: 'DE', ...input } },
    );
    customerIds[key] = data.createCustomer.id;
  }
  const product = {};
  for (const { key, ...input } of products) {
    await gql(token, 'mutation($i: ProductInput!) { createProduct(input: $i) { id } }', {
      i: input,
    });
    product[key] = input;
  }

  // [customer, month, day, lines, final status]; created in date order so numbers follow dates.
  const plan = [
    ['stadt', 1, 15, [line(product.wartung, '6'), line(product.anfahrt, '1')], 'PAID'],
    ['baeckerei', 1, 22, [line(product.montage, '3.5'), line(product.filter, '4')], 'PAID'],
    ['logistik', 2, 3, [line(product.schulung, '2'), line(product.handbuch, '6')], 'PAID'],
    ['praxis', 2, 14, [line(product.wartung, '2'), line(product.dichtung, '3')], 'PAID'],
    [
      'nl',
      2,
      25,
      [
        line(product.kaeltemittel, '40', { vatCategory: 'K', vatRate: '0' }),
        line(product.filter, '20', { vatCategory: 'K', vatRate: '0' }),
      ],
      'PAID',
    ],
    ['architekten', 3, 6, [line(product.montage, '12'), line(product.anfahrt, '2')], 'PAID'],
    [
      'at',
      3,
      18,
      [
        line(product.wartung, '8', { vatCategory: 'AE', vatRate: '0' }),
        line(product.anfahrt, '1', { vatCategory: 'AE', vatRate: '0' }),
      ],
      'PAID',
    ],
    ['schule', 4, 2, [line(product.schulung, '1'), line(product.handbuch, '25')], 'PAID'],
    ['verein', 4, 20, [line(product.wartung, '1.5'), line(product.dichtung, '1')], 'PAID'],
    ['gastro', 5, 8, [line(product.montage, '2'), line(product.filter, '2')], 'PAID'],
    ['stadt', 5, 27, [line(product.wartung, '10'), line(product.kaeltemittel, '6.5')], 'PAID'],
    ['logistik', 6, 10, [line(product.montage, '16'), line(product.anfahrt, '4')], 'PAID'],
    ['baeckerei', 6, 24, [line(product.wartung, '3'), line(product.filter, '6')], 'CREDIT'],
    ['praxis', 7, 9, [line(product.wartung, '2')], 'PAID'],
    ['nl', 7, 21, [line(product.filter, '50', { vatCategory: 'K', vatRate: '0' })], 'SENT_OVERDUE'],
    [
      'architekten',
      8,
      4,
      [line(product.schulung, '1'), line(product.handbuch, '4')],
      'SENT_OVERDUE',
    ],
    ['stadt', 8, 19, [line(product.montage, '7.25'), line(product.dichtung, '5')], 'SENT_OVERDUE'],
    ['gastro', 9, 2, [line(product.wartung, '1'), line(product.anfahrt, '1')], 'SENT'],
    ['at', 9, 12, [line(product.schulung, '2', { vatCategory: 'AE', vatRate: '0' })], 'SENT'],
    ['schule', 9, 23, [line(product.wartung, '4'), line(product.handbuch, '10')], 'SENT'],
    ['verein', 9, 30, [line(product.kaeltemittel, '3'), line(product.montage, '1.5')], 'FINALIZED'],
    [
      'logistik',
      10,
      1,
      [line(product.wartung, '12'), line(product.filter, '12'), line(product.anfahrt, '3')],
      'FINALIZED',
    ],
    ['baeckerei', 10, 2, [line(product.montage, '4')], 'FINALIZED'],
    ['praxis', 10, 3, [line(product.wartung, '2.5'), line(product.dichtung, '2')], 'DRAFT'],
    ['stadt', 10, 3, [line(product.schulung, '1')], 'DRAFT'],
    ['gastro', 10, 4, [line(product.filter, '3'), line(product.handbuch, '1')], 'DRAFT'],
    ['architekten', 10, 4, [line(product.montage, '6')], 'DRAFT'],
  ];

  const today = new Date().toISOString().slice(0, 10);
  let created = 0;
  for (const [customer, month, day, lines, target] of plan) {
    const issueDate = date(month, day);
    if (issueDate > today) continue;
    const draft = await http('/v1/invoices', {
      method: 'POST',
      token,
      body: {
        customerId: customerIds[customer],
        issueDate,
        deliveryDate: issueDate,
        lines,
        ...(target === 'SENT_OVERDUE' && { dueDate: date(month, Math.min(day + 14, 28)) }),
      },
    });
    created += 1;
    if (target === 'DRAFT') continue;
    await http(`/v1/invoices/${draft.id}/finalize`, { method: 'POST', token });
    if (['SENT', 'SENT_OVERDUE', 'PAID', 'CREDIT'].includes(target))
      await http(`/v1/invoices/${draft.id}/send`, { method: 'POST', token });
    if (target === 'PAID') await http(`/v1/invoices/${draft.id}/pay`, { method: 'POST', token });
    if (target === 'CREDIT') {
      const credit = await http(`/v1/invoices/${draft.id}/credit-note`, { method: 'POST', token });
      await http(`/v1/invoices/${credit.id}/finalize`, { method: 'POST', token });
      created += 1;
    }
  }
  console.log(`${created} invoices and credit notes created`);

  const suite = join(root, '.tools', 'xrechnung-testsuite', 'instances', 'standard');
  const receivedFiles = [
    '01.01a-INVOICE_ubl.xml',
    '01.05a-INVOICE_ubl.xml',
    '02.01a-INVOICE_uncefact.xml',
    '03.01a-INVOICE_ubl.xml',
    '01.15a-INVOICE_uncefact.xml',
  ];
  let received = 0;
  for (const name of receivedFiles) {
    const path = join(suite, name);
    if (!existsSync(path)) continue;
    const form = new FormData();
    form.append('file', new Blob([readFileSync(path)], { type: 'application/xml' }), name);
    await http('/v1/received', { method: 'POST', token, form });
    received += 1;
  }
  console.log(`${received} received invoices uploaded from the official XRechnung test suite`);
  console.log('done: log in as demo@erechnung.dev / demo1234');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
