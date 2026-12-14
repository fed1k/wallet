import { GraphQLError, GraphQLScalarType, Kind } from 'graphql';
import { Prisma } from '../generated/prisma/client.js';

const MONEY_INPUT = /^\d{1,16}(\.\d{1,2})?$/;

function parseMoney(value: unknown): string {
  if (typeof value !== 'string' || !MONEY_INPUT.test(value)) {
    throw new GraphQLError(
      'Decimal must be a string with up to 16 integer digits and 2 decimals, e.g. "12.50"',
    );
  }
  return value;
}

export const DecimalScalar = new GraphQLScalarType<string, string>({
  name: 'Decimal',
  description:
    'Exact decimal money amount, serialized as a string with two decimals ("1234.50"). Never a float.',
  serialize(value) {
    if (value instanceof Prisma.Decimal) return value.toFixed(2);
    if (typeof value === 'string') return value;
    throw new GraphQLError('Decimal cannot serialize a non-decimal value');
  },
  parseValue: parseMoney,
  parseLiteral(ast) {
    if (ast.kind !== Kind.STRING) {
      throw new GraphQLError('Decimal literal must be a string, e.g. "12.50"');
    }
    return parseMoney(ast.value);
  },
});
