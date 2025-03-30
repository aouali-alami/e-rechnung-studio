import type { ApolloDriverConfig } from '@nestjs/apollo';
import type { Actor } from '@erechnung/core';
import { GraphQLError } from 'graphql';
import depthLimit from 'graphql-depth-limit';
import { fieldExtensionsEstimator, getComplexity, simpleEstimator } from 'graphql-query-complexity';
import { AuthService } from '../auth/auth.service';
import { DomainError } from '../common/errors';
import { type GqlContext, localeOf } from './context';
import { LoadersFactory } from './loaders';
import { CentsScalar, DateScalar, DateTimeScalar, DecimalScalar } from './scalars';
import { JSONScalar } from './json.scalar';

export const MAX_QUERY_DEPTH = 8;
export const MAX_QUERY_COMPLEXITY = 2500;

interface WsContext {
  connectionParams?: Record<string, unknown>;
  extra: { actor?: Actor; userId?: string; request?: { headers?: Record<string, string> } };
}

/** Code-first Apollo configuration with protection against expensive queries. */
export function graphqlConfig(auth: AuthService, loaders: LoadersFactory): ApolloDriverConfig {
  const production = process.env.NODE_ENV === 'production';
  return {
    // schema.graphql in the repository is written by src/graphql/emit-schema.ts.
    autoSchemaFile: true,
    sortSchema: true,
    path: '/graphql',
    introspection: !production,
    playground: false,
    csrfPrevention: true,
    resolvers: {
      Date: DateScalar,
      DateTime: DateTimeScalar,
      Cents: CentsScalar,
      Decimal: DecimalScalar,
      JSON: JSONScalar,
    },
    validationRules: [depthLimit(MAX_QUERY_DEPTH)],
    subscriptions: {
      'graphql-ws': {
        path: '/graphql',
        // The JWT (or API key) travels in connectionParams.authorization.
        onConnect: async (context: unknown) => {
          const ws = context as WsContext;
          const raw = String(
            ws.connectionParams?.authorization ?? ws.connectionParams?.Authorization ?? '',
          );
          const bearer = raw.replace(/^Bearer\s+/, '');
          if (!bearer) return false;
          try {
            const { actor, userId } = await auth.authenticate(bearer);
            ws.extra.actor = actor;
            ws.extra.userId = userId;
            return true;
          } catch {
            return false;
          }
        },
      },
    },
    context: ({
      req,
      extra,
    }: {
      req?: GqlContext['req'];
      extra?: WsContext['extra'];
    }): Partial<GqlContext> & { loadersFactory: LoadersFactory } => {
      if (extra) {
        // WebSocket: the actor was authenticated in onConnect.
        const request = {
          headers: {},
          actor: extra.actor,
          userId: extra.userId,
        } as unknown as GqlContext['req'];
        return {
          req: request,
          locale: 'de',
          loadersFactory: loaders,
          loaders: loaders.create(extra.actor),
        };
      }
      return {
        req: req as GqlContext['req'],
        locale: localeOf(req?.headers['accept-language'] as string | undefined),
        loadersFactory: loaders,
        // The actor is attached by the guard after context creation; loaders resolve it lazily.
        loaders: new Proxy({} as GqlContext['loaders'], {
          get(target, property: string) {
            const store = target as unknown as Record<string, unknown> & {
              __loaders?: GqlContext['loaders'];
            };
            store.__loaders ??= loaders.create(req?.actor);
            return (store.__loaders as unknown as Record<string, unknown>)[property];
          },
        }),
      };
    },
    formatError: (formatted, error) => {
      const original = (error as { originalError?: unknown }).originalError;
      if (original instanceof DomainError) {
        return {
          message: original.message,
          path: formatted.path,
          extensions: { code: original.code, ...(original.details ?? {}) },
        };
      }
      if (production && formatted.extensions?.code === 'INTERNAL_SERVER_ERROR') {
        return {
          message: 'Internal server error',
          path: formatted.path,
          extensions: { code: 'INTERNAL_SERVER_ERROR' },
        };
      }
      return formatted;
    },
    plugins: [
      {
        async requestDidStart() {
          return {
            async didResolveOperation({ request, document, schema }) {
              const complexity = getComplexity({
                schema,
                operationName: request.operationName,
                query: document,
                variables: request.variables,
                estimators: [fieldExtensionsEstimator(), simpleEstimator({ defaultComplexity: 1 })],
              });
              if (complexity > MAX_QUERY_COMPLEXITY) {
                throw new GraphQLError(
                  `Query is too complex (${complexity} > ${MAX_QUERY_COMPLEXITY})`,
                  {
                    extensions: { code: 'QUERY_TOO_COMPLEX' },
                  },
                );
              }
            },
          };
        },
      },
    ],
  };
}
