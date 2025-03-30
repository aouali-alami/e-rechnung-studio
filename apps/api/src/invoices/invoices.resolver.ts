import type { Actor } from '@erechnung/core';
import type { Invoice as PrismaInvoice } from '@prisma/client';
import {
  Args,
  Context,
  ID,
  Int,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { CurrentActor, Roles, WRITERS } from '../auth/decorators';
import { encodeCursor } from '../common/cursor';
import { ValidationIssue } from '../graphql/common.types';
import type { GqlContext } from '../graphql/context';
import { toConnection } from '../graphql/connection';
import { JSONScalar } from '../graphql/json.scalar';
import {
  localizeIssue,
  money,
  toBusinessError,
  totalsOf,
  vatBreakdownOf,
} from '../graphql/mappers';
import {
  AuditEvent,
  Customer,
  DeleteDraftInvoiceResult,
  Document,
  FinalizeInvoiceResult,
  Invoice,
  InvoiceConnection,
  InvoiceFilterInput,
  InvoiceInput,
  InvoiceLine,
  InvoiceTotals,
  InvoiceTransitionResult,
  SaveDraftInvoiceResult,
  VatBreakdown,
} from '../graphql/types';
import { Money } from '../graphql/common.types';
import { decimalText } from './invoice-mapper';
import { InvoicesService } from './invoices.service';

/** GraphQL parents are the Prisma rows returned by the services. */
const row = (invoice: Invoice) => invoice as unknown as PrismaInvoice;

@Resolver(() => Invoice)
export class InvoicesResolver {
  constructor(private readonly invoiceService: InvoicesService) {}

  @Query(() => InvoiceConnection)
  async invoices(
    @CurrentActor() actor: Actor,
    @Args('filter', { nullable: true }) filter?: InvoiceFilterInput,
    @Args('first', { type: () => Int, nullable: true }) first?: number,
    @Args('after', { nullable: true }) after?: string,
  ) {
    return toConnection(
      await this.invoiceService.list(actor, filter ?? {}, first, after),
      encodeCursor,
    );
  }

  @Query(() => Invoice)
  invoice(@CurrentActor() actor: Actor, @Args('id', { type: () => ID }) id: string) {
    return this.invoiceService.get(actor, id);
  }

  @Mutation(() => SaveDraftInvoiceResult)
  @Roles(...WRITERS)
  async createInvoice(
    @CurrentActor() actor: Actor,
    @Args('input') input: InvoiceInput,
    @Context() ctx: GqlContext,
  ) {
    try {
      return await this.invoiceService.createDraft(actor, input);
    } catch (error) {
      return toBusinessError(error, ctx.locale);
    }
  }

  @Mutation(() => SaveDraftInvoiceResult)
  @Roles(...WRITERS)
  async updateDraftInvoice(
    @CurrentActor() actor: Actor,
    @Args('id', { type: () => ID }) id: string,
    @Args('input') input: InvoiceInput,
    @Context() ctx: GqlContext,
  ) {
    try {
      return await this.invoiceService.updateDraft(actor, id, input);
    } catch (error) {
      return toBusinessError(error, ctx.locale);
    }
  }

  @Mutation(() => DeleteDraftInvoiceResult)
  @Roles(...WRITERS)
  async deleteDraftInvoice(
    @CurrentActor() actor: Actor,
    @Args('id', { type: () => ID }) id: string,
    @Context() ctx: GqlContext,
  ) {
    try {
      await this.invoiceService.deleteDraft(actor, id);
      return { id };
    } catch (error) {
      return toBusinessError(error, ctx.locale);
    }
  }

  @Mutation(() => FinalizeInvoiceResult, {
    description: 'Validate, assign the next gapless number, lock, and queue document generation',
  })
  @Roles(...WRITERS)
  async finalizeInvoice(
    @CurrentActor() actor: Actor,
    @Args('id', { type: () => ID }) id: string,
    @Context() ctx: GqlContext,
  ) {
    try {
      return await this.invoiceService.finalize(actor, id);
    } catch (error) {
      return toBusinessError(error, ctx.locale);
    }
  }

  @Mutation(() => InvoiceTransitionResult)
  @Roles(...WRITERS)
  async markInvoiceSent(
    @CurrentActor() actor: Actor,
    @Args('id', { type: () => ID }) id: string,
    @Context() ctx: GqlContext,
  ) {
    try {
      return await this.invoiceService.markSent(actor, id);
    } catch (error) {
      return toBusinessError(error, ctx.locale);
    }
  }

  @Mutation(() => InvoiceTransitionResult)
  @Roles(...WRITERS)
  async markInvoicePaid(
    @CurrentActor() actor: Actor,
    @Args('id', { type: () => ID }) id: string,
    @Context() ctx: GqlContext,
  ) {
    try {
      return await this.invoiceService.markPaid(actor, id);
    } catch (error) {
      return toBusinessError(error, ctx.locale);
    }
  }

  @Mutation(() => InvoiceTransitionResult, {
    description: 'Creates a draft credit note (type 381) referencing the invoice',
  })
  @Roles(...WRITERS)
  async createCreditNote(
    @CurrentActor() actor: Actor,
    @Args('invoiceId', { type: () => ID }) invoiceId: string,
    @Context() ctx: GqlContext,
  ) {
    try {
      return await this.invoiceService.createCreditNote(actor, invoiceId);
    } catch (error) {
      return toBusinessError(error, ctx.locale);
    }
  }

  @Mutation(() => InvoiceTransitionResult)
  @Roles(...WRITERS)
  async regenerateDocuments(
    @CurrentActor() actor: Actor,
    @Args('id', { type: () => ID }) id: string,
    @Context() ctx: GqlContext,
  ) {
    try {
      return await this.invoiceService.regenerateDocuments(actor, id);
    } catch (error) {
      return toBusinessError(error, ctx.locale);
    }
  }

  @ResolveField(() => Customer)
  customer(@Parent() invoice: Invoice, @Context() ctx: GqlContext) {
    return ctx.loaders.customer.load(invoice.customerId);
  }

  @ResolveField(() => [InvoiceLine])
  async lines(@Parent() invoice: Invoice, @Context() ctx: GqlContext): Promise<InvoiceLine[]> {
    const rows = await ctx.loaders.linesByInvoice.load(invoice.id);
    return rows.map((line) => ({
      id: line.id,
      position: line.position,
      productId: line.productId,
      name: line.name,
      description: line.description,
      quantity: decimalText(line.quantity),
      unitCode: line.unitCode,
      unitPrice: decimalText(line.unitPrice),
      vatCategory: line.vatCategory,
      vatRate: decimalText(line.vatRate),
      netAmount: money(line.netCents, invoice.currency),
    }));
  }

  @ResolveField(() => Money, { description: 'Gross total (cached), for lists' })
  grossAmount(@Parent() invoice: Invoice) {
    return money(invoice.grossCents, invoice.currency);
  }

  @ResolveField(() => Money, { description: 'Amount due (cached), for lists' })
  amountDue(@Parent() invoice: Invoice) {
    return money(invoice.dueCents, invoice.currency);
  }

  @ResolveField(() => InvoiceTotals, {
    nullable: true,
    description: 'Null while the draft has invalid numbers',
  })
  async totals(@Parent() invoice: Invoice, @Context() ctx: GqlContext) {
    const { invoice: canonical } = await ctx.loaders.canonical.load(row(invoice));
    return canonical ? totalsOf(canonical) : null;
  }

  @ResolveField(() => [VatBreakdown])
  async vatBreakdown(@Parent() invoice: Invoice, @Context() ctx: GqlContext) {
    const { invoice: canonical } = await ctx.loaders.canonical.load(row(invoice));
    return canonical ? vatBreakdownOf(canonical) : [];
  }

  @ResolveField(() => [ValidationIssue], {
    description: 'Pre-validation of a draft: what would block finalize',
  })
  async issues(@Parent() invoice: Invoice, @Context() ctx: GqlContext) {
    if (invoice.status !== 'DRAFT') return [];
    const { issues } = await ctx.loaders.canonical.load(row(invoice));
    return issues.map((issue) => localizeIssue(issue, ctx.locale));
  }

  @ResolveField(() => JSONScalar, {
    nullable: true,
    description: 'The canonical EN 16931 invoice (for the preview)',
  })
  async canonical(@Parent() invoice: Invoice, @Context() ctx: GqlContext) {
    return (await ctx.loaders.canonical.load(row(invoice))).invoice;
  }

  @ResolveField(() => [Document])
  documents(@Parent() invoice: Invoice, @Context() ctx: GqlContext) {
    return ctx.loaders.documentsByInvoice.load(invoice.id);
  }

  @ResolveField(() => [Invoice], { description: 'Credit notes that correct this invoice' })
  correctedBy(@Parent() invoice: Invoice, @Context() ctx: GqlContext) {
    return ctx.loaders.creditNotesByInvoice.load(invoice.id);
  }

  @ResolveField(() => Invoice, { nullable: true })
  originalInvoice(@Parent() invoice: Invoice, @Context() ctx: GqlContext) {
    return invoice.originalInvoiceId ? ctx.loaders.invoice.load(invoice.originalInvoiceId) : null;
  }

  @ResolveField(() => [AuditEvent])
  async auditTrail(
    @Parent() invoice: Invoice,
    @Context() ctx: GqlContext,
    @Args('last', { type: () => Int, defaultValue: 10 }) last: number,
  ) {
    return (await ctx.loaders.auditByEntity.load(invoice.id)).slice(0, Math.min(last, 50));
  }
}
