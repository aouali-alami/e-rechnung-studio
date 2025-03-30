import type { Actor } from '@erechnung/core';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentActor, Roles, WRITERS } from '../auth/decorators';
import { encodeCursor } from '../common/cursor';
import { toConnection } from '../graphql/connection';
import {
  Customer,
  CustomerConnection,
  CustomerInput,
  Product,
  ProductConnection,
  ProductInput,
} from '../graphql/types';
import { decimalText } from '../invoices/invoice-mapper';
import { CustomersService, ProductsService } from './customers.service';

@Resolver(() => Customer)
export class CustomersResolver {
  constructor(private readonly customerService: CustomersService) {}

  @Query(() => CustomerConnection)
  async customers(
    @CurrentActor() actor: Actor,
    @Args('search', { nullable: true }) search?: string,
    @Args('first', { type: () => Int, nullable: true }) first?: number,
    @Args('after', { nullable: true }) after?: string,
  ) {
    return toConnection(await this.customerService.list(actor, search, first, after), encodeCursor);
  }

  @Query(() => Customer)
  customer(@CurrentActor() actor: Actor, @Args('id', { type: () => ID }) id: string) {
    return this.customerService.get(actor, id);
  }

  @Mutation(() => Customer)
  @Roles(...WRITERS)
  createCustomer(@CurrentActor() actor: Actor, @Args('input') input: CustomerInput) {
    return this.customerService.create(actor, input);
  }

  @Mutation(() => Customer)
  @Roles(...WRITERS)
  updateCustomer(
    @CurrentActor() actor: Actor,
    @Args('id', { type: () => ID }) id: string,
    @Args('input') input: CustomerInput,
  ) {
    return this.customerService.update(actor, id, input);
  }

  @Mutation(() => Customer)
  @Roles(...WRITERS)
  archiveCustomer(@CurrentActor() actor: Actor, @Args('id', { type: () => ID }) id: string) {
    return this.customerService.archive(actor, id);
  }
}

const productOut = <T extends { unitPrice: { toFixed(): string }; vatRate: { toFixed(): string } }>(
  product: T,
) => ({
  ...product,
  unitPrice: decimalText(product.unitPrice.toFixed()),
  vatRate: decimalText(product.vatRate.toFixed()),
});

@Resolver(() => Product)
export class ProductsResolver {
  constructor(private readonly productService: ProductsService) {}

  @Query(() => ProductConnection)
  async products(
    @CurrentActor() actor: Actor,
    @Args('search', { nullable: true }) search?: string,
    @Args('first', { type: () => Int, nullable: true }) first?: number,
    @Args('after', { nullable: true }) after?: string,
  ) {
    const page = await this.productService.list(actor, search, first, after);
    return toConnection({ ...page, nodes: page.nodes.map(productOut) }, encodeCursor);
  }

  @Mutation(() => Product)
  @Roles(...WRITERS)
  async createProduct(@CurrentActor() actor: Actor, @Args('input') input: ProductInput) {
    return productOut(await this.productService.create(actor, input));
  }

  @Mutation(() => Product)
  @Roles(...WRITERS)
  async updateProduct(
    @CurrentActor() actor: Actor,
    @Args('id', { type: () => ID }) id: string,
    @Args('input') input: ProductInput,
  ) {
    return productOut(await this.productService.update(actor, id, input));
  }

  @Mutation(() => Product)
  @Roles(...WRITERS)
  async archiveProduct(@CurrentActor() actor: Actor, @Args('id', { type: () => ID }) id: string) {
    return productOut(await this.productService.archive(actor, id));
  }
}
