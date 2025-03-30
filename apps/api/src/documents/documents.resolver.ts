import { Context, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { ValidationReport } from '../graphql/common.types';
import type { GqlContext } from '../graphql/context';
import { reportOf } from '../graphql/mappers';
import { Document } from '../graphql/types';
import { DocumentsService } from './documents.service';

@Resolver(() => Document)
export class DocumentsResolver {
  constructor(private readonly documents: DocumentsService) {}

  @ResolveField(() => ValidationReport, { nullable: true })
  async validation(@Parent() document: Document, @Context() ctx: GqlContext) {
    return reportOf(await ctx.loaders.reportByDocument.load(document.id), ctx.locale);
  }

  @ResolveField(() => String, {
    nullable: true,
    description: 'Short-lived signed URL to the REST download endpoint; null until the file exists',
  })
  downloadUrl(@Parent() document: Document & { storageKey?: string | null }) {
    if (!document.sha256) return null;
    return this.documents.downloadUrl(document.organizationId, document.id);
  }
}
