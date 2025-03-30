import { Global, Module } from '@nestjs/common';
import { ApiKeysService, WebhooksService } from './api-keys/integrations.service';
import { ArchiveExportService } from './archive/archive-export.service';
import { DashboardService } from './audit/dashboard.service';
import { CustomersService, ProductsService } from './customers/customers.service';
import { DocumentsService } from './documents/documents.service';
import { LoadersFactory } from './graphql/loaders';
import { PubSubProvider } from './graphql/subscriptions.resolver';
import { InvoicesService } from './invoices/invoices.service';
import { OrganizationsService } from './organizations/organizations.service';
import { ReceivedService } from './received/received.service';
import { ValidationService } from './validation/validation.service';

const services = [
  InvoicesService,
  CustomersService,
  ProductsService,
  OrganizationsService,
  DocumentsService,
  ReceivedService,
  ValidationService,
  ArchiveExportService,
  ApiKeysService,
  WebhooksService,
  DashboardService,
  LoadersFactory,
  PubSubProvider,
];

/** All business services; GraphQL resolvers and REST controllers both use them. */
@Global()
@Module({ providers: services, exports: services })
export class DomainModule {}
