# Deployment

eRechnung Studio consists of the following parts. `docker-compose.yml` describes all of them and is the reference for a deployment.

| Part | Image / build | Needs |
|------|---------------|-------|
| `api` | `Dockerfile`, target `api` | PostgreSQL (app role), Redis, S3, KoSIT |
| `worker` | `Dockerfile`, target `worker` | PostgreSQL (app role), Redis, S3, KoSIT, ZUGFeRD and veraPDF sidecars |
| `migrate` | `Dockerfile`, target `migrate` (one-off job) | PostgreSQL (owner) |
| `web` | `Dockerfile`, target `web` (nginx, static files) | proxies `/graphql`, `/auth`, `/v1`, `/docs` to `api` |
| `kosit` | `infra/kosit` (KoSIT validator 1.6.3, XRechnung configuration 2026-08-31) | nothing |
| `zugferd` | `infra/zugferd` (Mustang CLI) | nothing |
| `verapdf` | `infra/verapdf` | nothing |
| PostgreSQL 16, Redis 7, S3-compatible storage | managed services or the compose images | |

The versions and SHA-256 checksums of the validator, its configuration and the official test suite are pinned in `infra/versions.json`. The Dockerfiles check them while building.

## Single host with Docker Compose

```bash
cp .env.example .env
# Change every secret in .env (see below), then:
docker compose up -d --build
docker compose logs -f migrate   # runs the migrations once and exits
```

The web app listens on port 5173 and the API on port 3000. Put a TLS-terminating reverse proxy (Caddy, Traefik, nginx) in front and forward only the web port. The web container already proxies the API paths, so the browser needs only one origin. Set `PUBLIC_WEB_URL` to the public HTTPS address. Compose passes it as `PUBLIC_API_URL` (base of signed download links) and as `WEB_URL` (CORS origin and invitation links).

Optional demo data on a fresh database:

```bash
docker compose exec api node scripts/seed-demo.mjs http://localhost:3000
```

## Secrets and configuration

| Variable | Notes |
|----------|-------|
| `POSTGRES_PASSWORD` | Database owner. Only the `migrate` job uses it. |
| `APP_DB_PASSWORD` | Login of the `erechnung_app` role. `api` and `worker` connect with it, and Row-Level Security applies to this role. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `DOWNLOAD_TOKEN_SECRET` | At least 32 random bytes each. |
| `ENCRYPTION_KEY` | 64 hex characters (32 bytes). It encrypts webhook signing secrets at rest. If you change it, existing webhook secrets can no longer be read. |
| `S3_*` | Any S3-compatible service. The bucket is created on start if it does not exist. |
| `QUEUE_DASHBOARD_USER`, `QUEUE_DASHBOARD_PASSWORD` | Basic auth for the queue dashboard at `/admin/queues`. The dashboard is only mounted when `NODE_ENV` is not `production`. |

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Database

- Migrations run as the owner (`DATABASE_URL`). The application connects as `erechnung_app` (`APP_DATABASE_URL`), which has no `BYPASSRLS` and no `UPDATE` or `DELETE` on archive and audit tables. Do not point `APP_DATABASE_URL` at the owner: tenant isolation and immutability rely on the restricted role.
- Back up with `pg_dump` together with the S3 bucket. The archive hash chain covers the stored files, so restore both from the same point in time. `GET /v1/archive/verify?checkContent=true` checks the chain and re-hashes every file after a restore.

## Scaling and operations

- `api` is stateless and can run as several replicas behind the proxy. GraphQL subscriptions use Redis pub/sub, so they work across replicas.
- `worker` can run as several replicas. Jobs are distributed by BullMQ.
- The KoSIT validator needs memory for the Schematron rules. The development setup runs it with 768 MB of heap (`-Xmx768m`).
- Health: `GET /health` on the API reports the database, Redis and validator status.

## Updating the XRechnung rules

1. Change the versions and checksums in `infra/versions.json` and the `ARG`s in `infra/kosit/Dockerfile`.
2. Run `npm run tools:fetch` and `npm run test:kosit` locally. CI runs the round-trip over the official test suite.
3. Check `packages/einvoice/src/validation/catalog.ts`: a test fails if the catalog mentions rule ids that the new rules no longer contain.
4. Rebuild and redeploy `kosit`, `api` and `worker`.
