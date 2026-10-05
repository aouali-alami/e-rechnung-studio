# eRechnung Studio — E-Invoicing for German Businesses

> Create, receive, validate and archive **XRechnung** and **ZUGFeRD** e-invoices in one clean web app — built for small and mid-sized businesses getting ready for Germany's B2B e-invoicing mandate.

![CI](https://github.com/aouali-alami/erechnung-studio/actions/workflows/ci.yml/badge.svg)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![EN 16931](https://img.shields.io/badge/EN%2016931-XRechnung%203.0-2ea44f)
![XRechnung](https://img.shields.io/badge/XRechnung-UBL%20%7C%20CII-0b5394)
![ZUGFeRD](https://img.shields.io/badge/ZUGFeRD-PDF%2FA--3-0b5394)
![License](https://img.shields.io/badge/license-MIT-blue)

[![eRechnung Studio in 16 seconds: create, validate and receive e-invoices](./docs/promo.gif)](./docs/promo.mp4)

<sub>▶ [Watch in full quality (MP4)](./docs/promo.mp4)</sub>

---

## The problem

Germany is moving B2B invoicing from paper and plain PDFs to **structured e-invoices** based on the European standard **EN 16931**:

- Since **1 January 2025**, every business in Germany must be able to **receive** e-invoices.
- **Issuing** e-invoices becomes mandatory in stages over the following years.

> ⚠️ Transition dates and thresholds are set by law and may change. Check the current rules from the Bundesfinanzministerium before relying on them. This project is a technical implementation, not tax or legal advice.

For many small businesses this raises practical questions: *How do I create a valid XRechnung? What do I do with the XML file a supplier just sent me? Is this invoice even valid? How do I archive it correctly?*

**eRechnung Studio** answers all four in one app.

## Features

### ✍️ Create invoices
- Invoice editor with customers, products, units and tax rates; totals are recalculated while you type and drafts save automatically
- Tax cases: standard (19 %) and reduced (7 %) VAT, **reverse charge**, intra-EU supply, **small business exemption** (§19 UStG), exempt, zero-rated and not subject to VAT. Each exempt case carries an editable exemption text.
- **Gapless invoice numbering** per organization with a configurable format (e.g. `RE-2026-00042`). Numbers are assigned on finalize, so drafts never use one up. Tested with 100 parallel finalize requests.
- Credit notes (type 381) that reference the original invoice
- Live check of everything XRechnung requires, before you finalize

### 📤 Export
| Format | Syntax | Use case |
|--------|--------|----------|
| **XRechnung** | UBL 2.1 or UN/CEFACT CII | Public sector, B2B |
| **ZUGFeRD** | PDF/A-3 with embedded CII XML | B2B — human-readable *and* machine-readable |
| PDF | Visual only | Archive copy / internal |

Every generated file is checked automatically: XML by the KoSIT validator, the ZUGFeRD PDF by KoSIT (embedded XML) and veraPDF (PDF/A-3).

### 📥 Receive and read e-invoices
- Upload XRechnung XML (UBL or CII) or ZUGFeRD PDFs, by drag and drop or through the API
- Automatic format detection
- The XML is rendered as a **readable invoice**, next to the raw XML
- Extracted data for bookkeeping: supplier, number, dates, totals, VAT, IBAN

### ✅ Validate with the official rules
- The official **KoSIT validator** (1.6.3) with the XRechnung 3.0.2 configuration, version pinned with checksums
- Rule ids translated into **plain language** (English and German) with a hint and the affected field:
  `BR-DE-15` → *"The buyer reference (Leitweg-ID for public authorities) is missing. Add it under Customer → Invoicing, or on the invoice."*
- "Check a file" page: validate any XML or ZUGFeRD PDF without storing it

### 🗄️ Archive (GoBD-oriented)
- Finalized invoices are **immutable**, enforced by database triggers; corrections are credit notes
- Every stored document gets a **SHA-256 hash**, chained to the previous entry under a lock, so tampering is detectable; a verify function re-checks the chain and, optionally, every stored file
- **Audit log** of who created, finalized, sent, received and exported what, and when (append-only at the database level)
- ZIP export of a year: all documents, a JSON index and the audit log

### 🏢 Multi-tenant
- Organizations with members and roles (Owner, Accountant, Viewer); invitations by link
- Tenant isolation enforced by **PostgreSQL Row-Level Security**; the application connects as a role that cannot bypass it
- Company master data: VAT ID, tax number, bank details, contact, payment terms, numbering format

### 🔌 API and integrations
- The web app uses **GraphQL** (queries, mutations and live subscriptions for validation results)
- Integrations use a **REST API** (`/v1`) with **OpenAPI/Swagger** docs, API keys per organization, `Idempotency-Key` support, rate limits and RFC 9457 problem responses
- **Webhooks** for `invoice.finalized`, `document.processed`, `validation.failed` and `invoice.received`, signed with HMAC-SHA256 and retried with backoff

### 🌍 English and German
The whole interface is available in English and German, in light and dark mode, from phone to desktop width.

## Architecture

```mermaid
flowchart LR
    UI[React app] -->|GraphQL + subscriptions| API[NestJS API]
    Ext[Shops / ERPs / n8n] -->|REST + API key| API

    API --> DB[(PostgreSQL<br/>RLS per tenant)]
    DB -->|transactional outbox| W[Worker]
    W --> Q[[BullMQ / Redis]]

    Q --> Gen[Generate<br/>UBL, CII, PDF/A-3]
    Q --> Val[Validate]
    Q --> Parse[Parse received<br/>detect, extract]
    Q --> WH[Webhook delivery]

    Val --> KoSIT[KoSIT validator]
    Gen --> ZF[ZUGFeRD + veraPDF<br/>sidecars]
    Gen --> S3[(S3-compatible storage)]
    Parse --> S3
    W -->|events via Redis| API
```

**Why background jobs?** PDF/A-3 generation and Schematron validation take hundreds of milliseconds to seconds. Running them in a queue keeps the API fast, allows retries, and scales independently. Jobs are written to an outbox table in the same transaction as the change that causes them, so a crash can never lose one.

**Why a canonical invoice model?** All formats map to and from one internal `Invoice` model based on the EN 16931 semantic model (Business Terms `BT-*` and Groups `BG-*`), in `packages/einvoice`. Adding an output format means writing one mapper, not touching business logic. [`docs/bt-mapping.md`](docs/bt-mapping.md) lists every mapped business term.

```mermaid
flowchart LR
    Editor[Invoice editor] --> Model[Canonical model<br/>EN 16931 BT/BG]
    UBL[UBL XML] <--> Model
    CII[CII XML] <--> Model
    ZF[ZUGFeRD PDF] --> Model
    Model --> ZF
    Model --> View[Readable view]
```

## Tech stack

| Area | Tools |
|------|-------|
| Backend | NestJS 11, TypeScript (strict), GraphQL (code-first, Apollo Server, DataLoader), Prisma 6, PostgreSQL 16 (Row-Level Security) |
| Jobs | BullMQ, Redis, transactional outbox |
| XML | Own EN 16931 model and serializers; `fast-xml-parser` for reading; XSD + Schematron via the KoSIT validator |
| PDF | PDFKit (PDF/A-3b) with embedded CII via Mustang; checked by veraPDF |
| Storage | Any S3-compatible service (SeaweedFS locally) |
| Frontend | React 19, Vite, TypeScript, Apollo Client + GraphQL Codegen, React Hook Form + Zod, Radix UI, Tailwind CSS, i18next |
| Auth | JWT access tokens + rotating refresh cookie, organization roles, API keys |
| Docs | Swagger / OpenAPI at `/docs` |
| Testing | Jest, Vitest, Playwright, the official XRechnung test suite |
| DevOps | Docker Compose, GitHub Actions |

## Data model (simplified)

```mermaid
erDiagram
    ORGANIZATION ||--o{ MEMBER : has
    ORGANIZATION ||--o{ CUSTOMER : has
    ORGANIZATION ||--o{ PRODUCT : has
    ORGANIZATION ||--o{ INVOICE : issues
    ORGANIZATION ||--o{ RECEIVED_INVOICE : receives
    CUSTOMER ||--o{ INVOICE : billed
    INVOICE ||--|{ INVOICE_LINE : contains
    INVOICE ||--o{ DOCUMENT : "exported as"
    RECEIVED_INVOICE ||--|| DOCUMENT : "stored as"
    DOCUMENT ||--o{ VALIDATION_REPORT : "checked by"
    DOCUMENT ||--o| ARCHIVE_ENTRY : "chained in"
    ORGANIZATION ||--o{ AUDIT_EVENT : logs
```

## Project structure

```
apps/
├── api/            # NestJS: GraphQL, REST /v1, auth, invoices, received, archive, webhooks
├── worker/         # BullMQ processors: documents, received invoices, webhooks, outbox relay
└── web/            # React app (Vite), Playwright tests in e2e/
packages/
├── einvoice/       # EN 16931 model, totals, UBL + CII read/write, detection, error catalog
├── shared/         # Zod schemas and helpers shared by API and web
└── core/           # Prisma schema + migrations (RLS, triggers), storage, queues, archive, PDF
infra/
├── kosit/          # validator + XRechnung configuration (Dockerfile)
├── zugferd/        # Mustang sidecar: embeds CII into PDF/A-3
├── verapdf/        # veraPDF sidecar
├── web/            # nginx config for the web image
└── versions.json   # pinned versions and checksums
scripts/            # local services, database setup, demo seed/reset, screenshots
docs/               # BT mapping, deployment guide, screenshots, promo video
video/              # Remotion project that renders docs/promo.mp4 and docs/promo.gif
```

## Getting started

### Run everything with Docker

Requires Docker with Docker Compose.

```bash
git clone https://github.com/aouali-alami/erechnung-studio.git
cd erechnung-studio
cp .env.example .env
docker compose up --build
```

| Service | URL |
|---------|-----|
| Web app | http://localhost:5173 |
| API + Swagger | http://localhost:3000/docs |
| GraphQL | http://localhost:3000/graphql |
| S3 (SeaweedFS) | http://localhost:9000 |

Load the demo data once the stack is up:

```bash
docker compose exec api node scripts/seed-demo.mjs
```

**Demo login:** `demo@erechnung.dev` / `demo1234`: a fictional company with customers, products, sent invoices, drafts and received e-invoices.

### Local development without Docker

Requires Node.js 22. Java is not needed: the scripts download a portable JRE.

```bash
npm install
cp .env.example .env
npm run tools:fetch -- --jre   # KoSIT validator, XRechnung configuration, test suite, JRE
npm run dev:services           # PostgreSQL 16 (port 5433), Redis, SeaweedFS, KoSIT, sidecars
node --env-file=.env scripts/db-setup.mjs
npm run build
npm run dev:api                # http://localhost:3000
npm run dev:worker
npm run dev:web                # http://localhost:5173
npm run demo:seed
```

`npm run demo:reset` deletes the demo organization and seeds it again.

### Environment variables

`.env.example` lists every variable with a development default. The most important:

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL owner connection, used only for migrations |
| `APP_DATABASE_URL`, `APP_DB_PASSWORD` | The application role, restricted by Row-Level Security |
| `REDIS_URL` | Redis for queues and live events |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Document storage |
| `KOSIT_URL`, `ZUGFERD_URL`, `VERAPDF_URL` | Validator and PDF sidecars |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `DOWNLOAD_TOKEN_SECRET` | Auth and signed download links |
| `ENCRYPTION_KEY` | Encrypts webhook signing secrets at rest |

See [`docs/deployment.md`](docs/deployment.md) for production.

## API example

Create an API key in the app's **Settings**, then create and finalize an invoice and download it as ZUGFeRD:

```bash
# 1. Create a draft (decimals are strings, so nothing is lost to floating point)
curl -X POST http://localhost:3000/v1/invoices \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "customerId": "<customer id>",
    "issueDate": "2025-04-01",
    "buyerReference": "PO-4711",
    "lines": [
      { "name": "Web development", "quantity": "8", "unitCode": "HUR",
        "unitPrice": "95.00", "vatCategory": "S", "vatRate": "19" }
    ]
  }'

# 2. Finalize: assigns the number, locks the invoice, queues generation and validation
curl -X POST http://localhost:3000/v1/invoices/<invoice id>/finalize \
  -H "Authorization: Bearer $API_KEY"

# 3. Download (409 with a problem response while the document is still being generated)
curl -L "http://localhost:3000/v1/invoices/<invoice id>/export?format=zugferd" \
  -H "Authorization: Bearer $API_KEY" -o RE-2026-00042.pdf
```

Amounts in responses are integers in the smallest currency unit, e.g. `{ "amount": 90440, "currency": "EUR" }` for 904.40 €. The response header `X-Validation-Status` of an export tells you whether the validator accepted the file.

### Main endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET, POST | `/v1/invoices` | List invoices, create a draft |
| GET, PUT, DELETE | `/v1/invoices/:id` | Read, update or delete a draft |
| POST | `/v1/invoices/:id/finalize` | Assign number, lock, generate and validate |
| POST | `/v1/invoices/:id/send`, `/v1/invoices/:id/pay` | Mark as sent or paid |
| POST | `/v1/invoices/:id/credit-note` | Create a linked credit note |
| GET | `/v1/invoices/:id/export?format=xrechnung-ubl\|xrechnung-cii\|zugferd\|pdf` | Download |
| GET, POST | `/v1/customers` | List and create customers |
| POST | `/v1/received` | Upload a received e-invoice |
| GET | `/v1/received/:id`, `/v1/received/:id/file` | Parsed data, original file |
| POST | `/v1/validate` | Validate any XML or PDF without storing it |
| GET | `/v1/archive/verify` | Verify the hash chain |
| GET | `/v1/archive/export?year=2026` | ZIP of a year's archive |

Full interactive docs at `/docs`.

## Key engineering decisions

- **Gapless numbering without race conditions.** Numbers are assigned only on finalize, inside a transaction with a row lock on the organization's counter. Drafts never consume numbers, so there are no gaps when drafts get deleted.
- **Money as integers.** All amounts are stored in cents with explicit rounding rules per line and per VAT group, matching the EN 16931 calculation rules (`BR-CO-*`). No floating-point surprises.
- **Validation is the source of truth.** Instead of re-implementing hundreds of Schematron rules, the app runs the official KoSIT validator and maps its rule ids to a human-friendly error catalog (EN/DE). A test fails if the catalog mentions a rule id that the pinned rules do not contain.
- **Immutability by design.** Triggers reject changes to finalized invoices and their lines. Archive entries and audit events are append-only: the application role has no `UPDATE` or `DELETE` on them. Corrections are new records that reference the original.
- **Tenant isolation in the database, not just the code.** PostgreSQL Row-Level Security means a missing `WHERE` clause can't leak another company's invoices.

## Testing

```bash
npm run test           # unit tests: model, mappers, tax calculation, catalog, schemas, web
npm run test:kosit     # einvoice fixtures and the official test suite through KoSIT
npm run test:int       # API and database: RLS, immutability, numbering, roles, N+1 (needs services)
npm run test:services  # ZUGFeRD PDF/A-3 and generated XML through KoSIT and veraPDF
npm run test:e2e       # Playwright: sign up → customer → invoice → finalize → valid → download → upload → view
```

- **Round-trip tests:** each core invoice of the official XRechnung test suite is read into the canonical model, written back out in both syntaxes, and must pass the validator again.
- **Calculation tests:** VAT breakdowns and rounding checked against hand-calculated fixtures.
- **Concurrency test:** 100 parallel finalize requests produce 100 unique, consecutive numbers.
- **Isolation tests:** one organization can't read or change another's data, through the API or directly in the database.
- `packages/einvoice` has 237 unit tests with 98.7 % line coverage.

CI runs lint, formatting, type checks and unit tests, the KoSIT suite, and a job that starts the services with Docker Compose for the integration, services and end-to-end tests.

## Screenshots

| | |
|---|---|
| ![Invoice editor](./docs/screenshots/desktop-light-de-editor.png) | ![Received e-invoice in dark mode](./docs/screenshots/desktop-dark-en-received-detail.png) |
| ![Overview](./docs/screenshots/desktop-light-en-dashboard.png) | ![Check a file](./docs/screenshots/desktop-light-de-validate.png) |

## Roadmap

- [ ] **Peppol** sending and receiving via an access point
- [ ] Receiving e-invoices by email at a per-organization inbox address
- [ ] Validation report as PDF
- [ ] Retention periods per document type
- [ ] Company logo on generated PDFs
- [ ] XRechnung extension instances (see `QUESTIONS.md`)
- [ ] DATEV-compatible export for tax advisors
- [ ] Bank transaction matching (mark invoices as paid)
- [ ] Recurring invoices and payment reminders (Mahnwesen)

## Disclaimer

This project implements published technical standards (EN 16931, XRechnung, ZUGFeRD). It is a portfolio and learning project and does **not** constitute tax or legal advice. Businesses should confirm their obligations with a Steuerberater.

---

## 🇩🇪 Deutsch

**eRechnung Studio** ist eine Web-App für kleine und mittlere Unternehmen, um **E-Rechnungen** im Format **XRechnung** und **ZUGFeRD** zu erstellen, zu empfangen, zu prüfen und GoBD-orientiert zu archivieren.

- Rechnungen erstellen mit lückenloser Nummerierung, Gutschriften und gängigen Steuerfällen (19 %, 7 %, Reverse Charge, innergemeinschaftliche Lieferung, Kleinunternehmerregelung)
- Export als XRechnung (UBL/CII) und ZUGFeRD (PDF/A-3), automatisch geprüft
- Empfangene E-Rechnungen hochladen und als lesbare Rechnung anzeigen
- Prüfung mit dem offiziellen KoSIT-Validator, Fehlermeldungen in verständlicher Sprache
- Unveränderbare Archivierung mit Hash-Kette und Audit-Log
- Mandantenfähig, mit REST-API und Webhooks für Shops, ERP-Systeme und n8n
- Oberfläche auf Deutsch und Englisch, hell und dunkel

Ein Portfolio-Projekt, keine Steuer- oder Rechtsberatung.

---

## License

MIT

Built by [Alami](https://ouali-alami.tech) · [LinkedIn](https://www.linkedin.com/in/abdessamad-ouali-alami-5b30a9382) · [GitHub](https://github.com/alamiouali)
