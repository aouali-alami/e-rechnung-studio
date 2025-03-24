import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { ENV, type Env } from '../config/env';

export type Tx = Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertOrgId(organizationId: string): void {
  if (!UUID.test(organizationId)) {
    throw new Error('Invalid organization id');
  }
}

/**
 * Database access as the RLS-restricted application role.
 *
 * Every tenant query must run with `app.current_org_id` set in the same transaction.
 * `tenant(orgId)` returns a client that does this for each single operation;
 * `inTenant(orgId, fn)` opens one interactive transaction for several statements.
 * A query issued on the bare client sees no tenant rows at all.
 */
@Injectable()
export class PrismaService
  extends PrismaClient<Prisma.PrismaClientOptions, 'query'>
  implements OnModuleInit, OnModuleDestroy
{
  /** Number of SQL statements sent (tests only; used to prove the absence of N+1 queries). */
  queryCount = 0;

  constructor(@Inject(ENV) env: Env) {
    super({
      datasourceUrl: env.APP_DATABASE_URL,
      log: env.NODE_ENV === 'test' ? [{ emit: 'event', level: 'query' }] : [],
    });
    if (env.NODE_ENV === 'test') {
      this.$on('query', () => {
        this.queryCount += 1;
      });
    }
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** A client whose every operation runs in a short transaction scoped to the organization. */
  tenant(organizationId: string) {
    assertOrgId(organizationId);
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const base = this;
    return this.$extends({
      query: {
        $allModels: {
          async $allOperations({ args, query }) {
            const [, result] = await base.$transaction([
              base.$executeRaw`SELECT set_config('app.current_org_id', ${organizationId}, TRUE)`,
              query(args),
            ]);
            return result;
          },
        },
      },
    });
  }

  /** Runs `fn` in one transaction with the organization set; use for multi-step writes. */
  async inTenant<T>(
    organizationId: string,
    fn: (tx: Tx) => Promise<T>,
    options?: { timeout?: number; isolationLevel?: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    assertOrgId(organizationId);
    return this.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_org_id', ${organizationId}, TRUE)`;
        return fn(tx);
      },
      {
        timeout: options?.timeout ?? 15_000,
        maxWait: 10_000,
        isolationLevel: options?.isolationLevel,
      },
    );
  }
}

export type TenantClient = ReturnType<PrismaService['tenant']>;
