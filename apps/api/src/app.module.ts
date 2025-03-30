import { CoreModule } from '@erechnung/core';
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { ThrottlerModule } from '@nestjs/throttler';
import { ApiKeysResolver, WebhooksResolver } from './api-keys/integrations.resolver';
import { InsightsResolver } from './audit/audit.resolver';
import { AuthModule } from './auth/auth.module';
import { AuthService } from './auth/auth.service';
import { CustomersResolver, ProductsResolver } from './customers/customers.resolver';
import { DocumentsResolver } from './documents/documents.resolver';
import { DomainModule } from './domain.module';
import { graphqlConfig } from './graphql/graphql.config';
import { LoadersFactory } from './graphql/loaders';
import { SubscriptionsResolver } from './graphql/subscriptions.resolver';
import { HealthController } from './health/health.controller';
import { InvoicesResolver } from './invoices/invoices.resolver';
import { OrganizationsResolver } from './organizations/organizations.resolver';
import { ReceivedResolver } from './received/received.resolver';
import { V1Controller } from './rest/v1.controller';

@Module({
  imports: [
    CoreModule,
    AuthModule,
    DomainModule,
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 600 }]),
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [DomainModule],
      inject: [AuthService, LoadersFactory],
      useFactory: graphqlConfig,
    }),
  ],
  controllers: [V1Controller, HealthController],
  providers: [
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
  ],
})
export class AppModule {}
