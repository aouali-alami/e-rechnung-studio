import type { Actor } from '@erechnung/core';
import type { Invoice as CanonicalInvoice } from '@erechnung/einvoice';
import { Args, Context, ID, Int, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { CurrentActor } from '../auth/decorators';
import { encodeCursor } from '../common/cursor';
import { DocumentsService } from '../documents/documents.service';
import { ValidationReport } from '../graphql/common.types';
import type { GqlContext } from '../graphql/context';
import { toConnection } from '../graphql/connection';
import { JSONScalar } from '../graphql/json.scalar';
import { reportOf, totalsOf } from '../graphql/mappers';
import { InvoiceTotals, ReceivedInvoice, ReceivedInvoiceConnection } from '../graphql/types';
import { ReceivedService } from './received.service';

@Resolver(() => ReceivedInvoice)
export class ReceivedResolver {
  constructor(
    private readonly received: ReceivedService,
    private readonly documents: DocumentsService,
  ) {}

  @Query(() => ReceivedInvoiceConnection)
  async receivedInvoices(
    @CurrentActor() actor: Actor,
    @Args('status', { nullable: true }) status?: string,
    @Args('search', { nullable: true }) search?: string,
    @Args('first', { type: () => Int, nullable: true }) first?: number,
    @Args('after', { nullable: true }) after?: string,
  ) {
    return toConnection(
      await this.received.list(actor, { status, search }, first, after),
      encodeCursor,
    );
  }

  @Query(() => ReceivedInvoice)
  receivedInvoice(@CurrentActor() actor: Actor, @Args('id', { type: () => ID }) id: string) {
    return this.received.get(actor, id);
  }

  @ResolveField(() => InvoiceTotals, { nullable: true })
  totals(@Parent() received: ReceivedInvoice) {
    return received.parsed ? totalsOf(received.parsed as CanonicalInvoice) : null;
  }

  @ResolveField(() => JSONScalar, {
    nullable: true,
    description: 'Full canonical data for the readable view',
  })
  parsed(@Parent() received: ReceivedInvoice) {
    return received.parsed ?? null;
  }

  @ResolveField(() => String, {
    nullable: true,
    description: 'Visible to owners and accountants only',
  })
  iban(@Parent() received: ReceivedInvoice, @Context() ctx: GqlContext) {
    return ctx.req.actor?.role === 'VIEWER' ? null : received.iban;
  }

  @ResolveField(() => ValidationReport, { nullable: true })
  async validation(@Parent() received: ReceivedInvoice, @Context() ctx: GqlContext) {
    const [original] = await ctx.loaders.documentsByReceived.load(received.id);
    return original
      ? reportOf(await ctx.loaders.reportByDocument.load(original.id), ctx.locale)
      : null;
  }

  @ResolveField(() => String, {
    nullable: true,
    description: 'Signed URL to download the original file',
  })
  async downloadUrl(@Parent() received: ReceivedInvoice, @Context() ctx: GqlContext) {
    const [original] = await ctx.loaders.documentsByReceived.load(received.id);
    return original ? this.documents.downloadUrl(received.organizationId, original.id) : null;
  }
}
