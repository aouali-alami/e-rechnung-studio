import { ApolloClient, from, fromPromise, HttpLink, InMemoryCache, split } from '@apollo/client';
import { setContext } from '@apollo/client/link/context';
import { onError } from '@apollo/client/link/error';
import { GraphQLWsLink } from '@apollo/client/link/subscriptions';
import { getMainDefinition } from '@apollo/client/utilities';
import { createClient } from 'graphql-ws';
import i18n from './i18n';
import { getSession, refreshSession } from './session';

const httpLink = new HttpLink({ uri: '/graphql', credentials: 'include' });

const wsUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/graphql`;

/** The JWT travels in connectionParams; the server checks it on connect. */
const wsLink = new GraphQLWsLink(
  createClient({
    url: wsUrl,
    lazy: true,
    retryAttempts: Infinity,
    connectionParams: async () => {
      const session = getSession() ?? (await refreshSession());
      return session ? { authorization: `Bearer ${session.accessToken}` } : {};
    },
  }),
);

const authLink = setContext(async (_operation, { headers }) => {
  let session = getSession();
  if (!session) session = await refreshSession();
  return {
    headers: {
      ...headers,
      'Accept-Language': i18n.language?.startsWith('en') ? 'en' : 'de',
      ...(session ? { Authorization: `Bearer ${session.accessToken}` } : {}),
    },
  };
});

/** An expired access token is renewed once with the refresh cookie, then the request is retried. */
const retryOnExpiry = onError(({ graphQLErrors, operation, forward }) => {
  if (!graphQLErrors?.some((error) => error.extensions?.code === 'UNAUTHENTICATED'))
    return undefined;
  // authLink runs again on the retried request and picks up the renewed token.
  return fromPromise(refreshSession())
    .filter((session) => session !== null)
    .flatMap(() => forward(operation));
});

const link = split(
  ({ query }) => {
    const definition = getMainDefinition(query);
    return definition.kind === 'OperationDefinition' && definition.operation === 'subscription';
  },
  wsLink,
  from([retryOnExpiry, authLink, httpLink]),
);

export const apolloClient = new ApolloClient({
  link,
  cache: new InMemoryCache({
    typePolicies: {
      Query: {
        fields: {
          invoices: { keyArgs: ['filter'] },
          receivedInvoices: { keyArgs: ['status', 'search'] },
          customers: { keyArgs: ['search'] },
          products: { keyArgs: ['search'] },
        },
      },
      Money: { keyFields: false },
      InvoiceTotals: { keyFields: false },
      Organization: { keyFields: ['id'] },
    },
  }),
  defaultOptions: { watchQuery: { fetchPolicy: 'cache-and-network' } },
});
