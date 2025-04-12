import type { CodegenConfig } from '@graphql-codegen/cli';

/** Typed documents generated from the API schema (apps/api/schema.graphql). */
const config: CodegenConfig = {
  schema: '../api/schema.graphql',
  documents: ['src/**/*.{ts,tsx}', '!src/gql/**/*'],
  ignoreNoDocuments: true,
  generates: {
    './src/gql/': {
      preset: 'client',
      presetConfig: { fragmentMasking: false },
      config: {
        useTypeImports: true,
        enumsAsTypes: true,
        scalars: {
          Date: 'string',
          DateTime: 'string',
          Cents: 'number',
          Decimal: 'string',
          JSON: 'unknown',
        },
      },
    },
  },
};
export default config;
