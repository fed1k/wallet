import {
  Field,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { DecimalScalar } from '../common/decimal.scalar.js';
import { TransactionStatus } from '../generated/prisma/client.js';

registerEnumType(TransactionStatus, { name: 'TransactionStatus' });

@ObjectType()
export class User {
  @Field(() => Int)
  id!: number;

  @Field(() => String)
  name!: string;
}

@ObjectType()
export class Account {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  userId!: number;

  @Field(() => String, { description: 'ISO 4217 code' })
  currency!: string;
}

@ObjectType({
  description: 'A ledger entry seen from one account: negative = money left it',
})
export class AccountTransaction {
  @Field(() => Int)
  id!: number;

  @Field(() => DecimalScalar)
  amount!: string;

  @Field(() => TransactionStatus)
  status!: TransactionStatus;

  @Field(() => Int, {
    nullable: true,
    description:
      'Other side of the entry; null for external deposits/withdrawals',
  })
  counterpartyAccountId!: number | null;

  @Field(() => Int, {
    nullable: true,
    description: 'Hold this entry settles, or payment it refunds',
  })
  parentId!: number | null;

  @Field(() => Date)
  createdAt!: Date;
}

@ObjectType()
export class MonthlyStat {
  @Field(() => String, { description: 'Calendar month in UTC, YYYY-MM' })
  month!: string;

  @Field(() => String, {
    description: 'Amounts are never summed across currencies',
  })
  currency!: string;

  @Field(() => DecimalScalar)
  income!: string;

  @Field(() => DecimalScalar)
  expense!: string;

  @Field(() => Int)
  count!: number;
}

@ObjectType()
export class Transaction {
  @Field(() => Int)
  id!: number;

  @Field(() => Int, { nullable: true })
  accountFromId!: number | null;

  @Field(() => Int, { nullable: true })
  accountToId!: number | null;

  @Field(() => DecimalScalar)
  amount!: string;

  @Field(() => TransactionStatus)
  status!: TransactionStatus;

  @Field(() => Date)
  createdAt!: Date;
}

@InputType()
export class DepositInput {
  @Field(() => Int)
  accountId!: number;

  @Field(() => DecimalScalar)
  amount!: string;

  @Field(() => String, {
    description: 'Client-generated unique key; retries with it are safe',
  })
  idempotencyKey!: string;
}

@InputType()
export class WithdrawInput extends DepositInput {}

@InputType()
export class TransferInput {
  @Field(() => Int)
  fromAccountId!: number;

  @Field(() => Int)
  toAccountId!: number;

  @Field(() => DecimalScalar)
  amount!: string;

  @Field(() => String)
  idempotencyKey!: string;
}
