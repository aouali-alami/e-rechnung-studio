import { type Actor, AuditService, PrismaService } from '@erechnung/core';
import { customerSchema, productSchema } from '@erechnung/shared';
import { Injectable } from '@nestjs/common';
import type { Customer, Prisma, Product } from '@prisma/client';
import { afterCursor, clampFirst, type Page, toPage } from '../common/cursor';
import { ForbiddenError, NotFoundError } from '../common/errors';
import { parseInput } from '../common/zod';

const assertWriter = (actor: Actor) => {
  if (actor.role === 'VIEWER') throw new ForbiddenError();
};

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(
    actor: Actor,
    search?: string | null,
    first?: number | null,
    after?: string | null,
  ): Promise<Page<Customer>> {
    const take = clampFirst(first);
    const term = search?.trim();
    const where: Prisma.CustomerWhereInput = {
      organizationId: actor.organizationId,
      archived: false,
      ...(term && {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { customerNumber: { contains: term, mode: 'insensitive' } },
          { city: { contains: term, mode: 'insensitive' } },
          { buyerReference: { contains: term, mode: 'insensitive' } },
        ],
      }),
    };
    const db = this.prisma.tenant(actor.organizationId);
    const [rows, total] = await Promise.all([
      db.customer.findMany({
        where: { AND: [where, afterCursor(after)] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
      }),
      db.customer.count({ where }),
    ]);
    return toPage(rows, take, total);
  }

  async get(actor: Actor, id: string): Promise<Customer> {
    const customer = await this.prisma
      .tenant(actor.organizationId)
      .customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundError('Customer', id);
    return customer;
  }

  async create(actor: Actor, raw: unknown): Promise<Customer> {
    assertWriter(actor);
    const data = parseInput(customerSchema, raw);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      const customer = await tx.customer.create({
        data: { ...data, organizationId: actor.organizationId },
      });
      await this.audit.record(
        actor,
        'create',
        'customer',
        customer.id,
        { name: customer.name },
        tx,
      );
      return customer;
    });
  }

  async update(actor: Actor, id: string, raw: unknown): Promise<Customer> {
    assertWriter(actor);
    const data = parseInput(customerSchema, raw);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      if (!(await tx.customer.findUnique({ where: { id }, select: { id: true } })))
        throw new NotFoundError('Customer', id);
      const customer = await tx.customer.update({ where: { id }, data });
      await this.audit.record(actor, 'update', 'customer', id, {}, tx);
      return customer;
    });
  }

  /** Customers with invoices are archived, not deleted, so issued invoices keep their reference. */
  async archive(actor: Actor, id: string): Promise<Customer> {
    assertWriter(actor);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      if (!(await tx.customer.findUnique({ where: { id }, select: { id: true } })))
        throw new NotFoundError('Customer', id);
      const customer = await tx.customer.update({ where: { id }, data: { archived: true } });
      await this.audit.record(actor, 'delete', 'customer', id, {}, tx);
      return customer;
    });
  }
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(
    actor: Actor,
    search?: string | null,
    first?: number | null,
    after?: string | null,
  ): Promise<Page<Product>> {
    const take = clampFirst(first);
    const term = search?.trim();
    const where: Prisma.ProductWhereInput = {
      organizationId: actor.organizationId,
      archived: false,
      ...(term && {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { sku: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
        ],
      }),
    };
    const db = this.prisma.tenant(actor.organizationId);
    const [rows, total] = await Promise.all([
      db.product.findMany({
        where: { AND: [where, afterCursor(after)] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
      }),
      db.product.count({ where }),
    ]);
    return toPage(rows, take, total);
  }

  async create(actor: Actor, raw: unknown): Promise<Product> {
    assertWriter(actor);
    const data = parseInput(productSchema, raw);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      const product = await tx.product.create({
        data: { ...data, organizationId: actor.organizationId },
      });
      await this.audit.record(actor, 'create', 'product', product.id, { name: product.name }, tx);
      return product;
    });
  }

  async update(actor: Actor, id: string, raw: unknown): Promise<Product> {
    assertWriter(actor);
    const data = parseInput(productSchema, raw);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      if (!(await tx.product.findUnique({ where: { id }, select: { id: true } })))
        throw new NotFoundError('Product', id);
      const product = await tx.product.update({ where: { id }, data });
      await this.audit.record(actor, 'update', 'product', id, {}, tx);
      return product;
    });
  }

  async archive(actor: Actor, id: string): Promise<Product> {
    assertWriter(actor);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      if (!(await tx.product.findUnique({ where: { id }, select: { id: true } })))
        throw new NotFoundError('Product', id);
      const product = await tx.product.update({ where: { id }, data: { archived: true } });
      await this.audit.record(actor, 'delete', 'product', id, {}, tx);
      return product;
    });
  }
}
