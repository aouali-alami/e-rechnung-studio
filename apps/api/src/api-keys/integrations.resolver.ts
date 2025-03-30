import type { Actor } from '@erechnung/core';
import { Args, ID, Int, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { CurrentActor, Roles } from '../auth/decorators';
import {
  ApiKey,
  CreatedApiKey,
  CreatedWebhook,
  Webhook,
  WebhookDelivery,
  WebhookInput,
} from '../graphql/types';
import { ApiKeysService, WebhooksService } from './integrations.service';

@Resolver(() => ApiKey)
export class ApiKeysResolver {
  constructor(private readonly apiKeyService: ApiKeysService) {}

  @Query(() => [ApiKey])
  @Roles('OWNER')
  apiKeys(@CurrentActor() actor: Actor) {
    return this.apiKeyService.list(actor);
  }

  @Mutation(() => CreatedApiKey)
  @Roles('OWNER')
  createApiKey(@CurrentActor() actor: Actor, @Args('name') name: string) {
    return this.apiKeyService.create(actor, { name });
  }

  @Mutation(() => ApiKey)
  @Roles('OWNER')
  revokeApiKey(@CurrentActor() actor: Actor, @Args('id', { type: () => ID }) id: string) {
    return this.apiKeyService.revoke(actor, id);
  }
}

@Resolver(() => Webhook)
export class WebhooksResolver {
  constructor(private readonly webhookService: WebhooksService) {}

  @Query(() => [Webhook])
  @Roles('OWNER')
  webhooks(@CurrentActor() actor: Actor) {
    return this.webhookService.list(actor);
  }

  @Mutation(() => CreatedWebhook)
  @Roles('OWNER')
  createWebhook(@CurrentActor() actor: Actor, @Args('input') input: WebhookInput) {
    return this.webhookService.create(actor, input);
  }

  @Mutation(() => ID)
  @Roles('OWNER')
  async deleteWebhook(@CurrentActor() actor: Actor, @Args('id', { type: () => ID }) id: string) {
    await this.webhookService.delete(actor, id);
    return id;
  }

  @ResolveField(() => [WebhookDelivery])
  deliveries(
    @CurrentActor() actor: Actor,
    @Parent() webhook: Webhook,
    @Args('first', { type: () => Int, defaultValue: 25 }) first: number,
  ) {
    return this.webhookService.deliveries(actor, webhook.id, first);
  }
}
