import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { GraphQLSchemaBuilderModule, GraphQLSchemaFactory } from '@nestjs/graphql';
import { lexicographicSortSchema, printSchema } from 'graphql';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ApiKeysResolver, WebhooksResolver } from '../api-keys/integrations.resolver';
import { InsightsResolver } from '../audit/audit.resolver';
import { CustomersResolver, ProductsResolver } from '../customers/customers.resolver';
import { DocumentsResolver } from '../documents/documents.resolver';
import { InvoicesResolver } from '../invoices/invoices.resolver';
import { OrganizationsResolver } from '../organizations/organizations.resolver';
import { ReceivedResolver } from '../received/received.resolver';
import { SubscriptionsResolver } from './subscriptions.resolver';

/**
 * Writes schema.graphql from the code-first resolvers without starting the API
 * (no database needed). Run on build; CI fails when the committed file differs.
 */
async function emit(): Promise<void> {
  const app = await NestFactory.create(GraphQLSchemaBuilderModule, { logger: false });
  await app.init();
  const factory = app.get(GraphQLSchemaFactory);
  const schema = await factory.create([
    InvoicesResolver,
    DocumentsResolver,
    CustomersResolver,
    ProductsResolver,
    ReceivedResolver,
    OrganizationsResolver,
    ApiKeysResolver,
    WebhooksResolver,
    InsightsResolver,
    SubscriptionsResolver,
  ]);
  const header = [
    '# ------------------------------------------------------',
    '# THIS FILE WAS AUTOMATICALLY GENERATED (DO NOT MODIFY)',
    '# ------------------------------------------------------',
    '',
  ].join('\n');
  const target = join(__dirname, '..', '..', 'schema.graphql');
  writeFileSync(target, `${header}\n${printSchema(lexicographicSortSchema(schema))}\n`);
  await app.close();
  console.log(`schema written to ${target}`);
}

void emit();
