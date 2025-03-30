import { GraphQLScalarType, Kind, type ValueNode } from 'graphql';

function literal(ast: ValueNode): unknown {
  switch (ast.kind) {
    case Kind.STRING:
    case Kind.BOOLEAN:
      return ast.value;
    case Kind.INT:
    case Kind.FLOAT:
      return Number(ast.value);
    case Kind.OBJECT:
      return Object.fromEntries(
        ast.fields.map((field) => [field.name.value, literal(field.value)]),
      );
    case Kind.LIST:
      return ast.values.map(literal);
    default:
      return null;
  }
}

/**
 * Arbitrary JSON. Used for the canonical EN 16931 invoice (`CanonicalInvoice` in
 * packages/einvoice), whose full structure the web app imports as a TypeScript type.
 */
export const JSONScalar = new GraphQLScalarType({
  name: 'JSON',
  description: 'JSON value; for invoices it has the shape of the canonical EN 16931 model',
  serialize: (value) => value,
  parseValue: (value) => value,
  parseLiteral: literal,
});
