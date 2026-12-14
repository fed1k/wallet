import { Injectable } from '@nestjs/common';
import { GraphQLError } from 'graphql';
import {
  Prisma,
  Transaction as TransactionRow,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BalanceRow, balancesSql } from './ledger.sql.js';
import {
  DepositInput,
  Transaction,
  TransferInput,
  WithdrawInput,
} from './wallet.models.js';

interface Movement {
  from: number | null;
  to: number | null;
  amount: Prisma.Decimal;
  idempotencyKey: string;
}

function fail(code: string, message: string): never {
  throw new GraphQLError(message, { extensions: { code } });
}

function toModel(row: TransactionRow): Transaction {
  return {
    id: row.id,
    accountFromId: row.accountFromId,
    accountToId: row.accountToId,
    amount: row.amount.toFixed(2),
    status: row.status,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  deposit(input: DepositInput): Promise<Transaction> {
    return this.move({
      from: null,
      to: input.accountId,
      ...this.common(input),
    });
  }

  withdraw(input: WithdrawInput): Promise<Transaction> {
    return this.move({
      from: input.accountId,
      to: null,
      ...this.common(input),
    });
  }

  transfer(input: TransferInput): Promise<Transaction> {
    if (input.fromAccountId === input.toAccountId) {
      fail('BAD_USER_INPUT', 'Cannot transfer to the same account');
    }
    return this.move({
      from: input.fromAccountId,
      to: input.toAccountId,
      ...this.common(input),
    });
  }

  private common(input: { amount: string; idempotencyKey: string }) {
    const amount = new Prisma.Decimal(input.amount);
    if (amount.lte(0)) fail('BAD_USER_INPUT', 'Amount must be positive');
    const key = input.idempotencyKey.trim();
    if (key.length === 0 || key.length > 128) {
      fail('BAD_USER_INPUT', 'idempotencyKey must be 1-128 characters');
    }
    return { amount, idempotencyKey: key };
  }

  private async move(m: Movement): Promise<Transaction> {
    try {
      return await this.prisma.$transaction(
        async (tx) => toModel(await this.moveLocked(tx, m)),
        { maxWait: 5_000, timeout: 10_000 },
      );
    } catch (error) {
      // Same key raced in on another replica with different accounts, so the
      // row locks did not serialize us; the unique index did.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.transaction.findUnique({
          where: { idempotencyKey: m.idempotencyKey },
        });
        if (existing) return toModel(this.replay(existing, m));
      }
      throw error;
    }
  }

  private async moveLocked(
    tx: Prisma.TransactionClient,
    m: Movement,
  ): Promise<TransactionRow> {
    const ids = [m.from, m.to]
      .filter((id): id is number => id !== null)
      .sort((a, b) => a - b);

    // Lock in ascending id order so two opposite transfers cannot deadlock.
    const accounts = await tx.$queryRaw<{ id: number; currency: string }[]>`
      SELECT id, currency FROM accounts
      WHERE id = ANY(${ids}::int[])
      ORDER BY id
      FOR UPDATE`;
    if (accounts.length !== ids.length) {
      fail('NOT_FOUND', 'Account not found');
    }

    const existing = await tx.transaction.findUnique({
      where: { idempotencyKey: m.idempotencyKey },
    });
    if (existing) return this.replay(existing, m);

    if (m.from !== null && m.to !== null) {
      const [a, b] = accounts;
      if (a.currency !== b.currency) {
        fail('CURRENCY_MISMATCH', 'Accounts have different currencies');
      }
    }

    if (m.from !== null) {
      const [row] = await tx.$queryRaw<BalanceRow[]>(balancesSql([m.from]));
      if (new Prisma.Decimal(row.available).lt(m.amount)) {
        fail('INSUFFICIENT_FUNDS', 'Insufficient available funds');
      }
    }

    return tx.transaction.create({
      data: {
        accountFromId: m.from,
        accountToId: m.to,
        amount: m.amount,
        status: 'COMPLETED',
        idempotencyKey: m.idempotencyKey,
      },
    });
  }

  private replay(existing: TransactionRow, m: Movement): TransactionRow {
    const same =
      existing.accountFromId === m.from &&
      existing.accountToId === m.to &&
      existing.amount.equals(m.amount);
    if (!same) {
      fail(
        'IDEMPOTENCY_CONFLICT',
        'idempotencyKey was already used for a different operation',
      );
    }
    return existing;
  }
}
