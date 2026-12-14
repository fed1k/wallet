import { Injectable } from '@nestjs/common';
import DataLoader from 'dataloader';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  BalanceRow,
  balancesSql,
  MonthlyStatRow,
  monthlyStatsSql,
} from './ledger.sql.js';
import { Account, AccountTransaction, MonthlyStat } from './wallet.models.js';

export interface WalletLoaders {
  accountsByUser: DataLoader<number, Account[]>;
  balanceByAccount: DataLoader<number, BalanceRow>;
  transactionsByAccount: DataLoader<number, AccountTransaction[]>;
  monthlyStatsByUser: DataLoader<number, MonthlyStat[]>;
}

/** One set of loaders per request, so batching never leaks data between requests. */
@Injectable()
export class WalletLoadersFactory {
  constructor(private readonly prisma: PrismaService) {}

  create(): WalletLoaders {
    return {
      accountsByUser: new DataLoader((ids) => this.accountsByUser(ids)),
      balanceByAccount: new DataLoader((ids) => this.balances(ids)),
      transactionsByAccount: new DataLoader((ids) => this.transactions(ids)),
      monthlyStatsByUser: new DataLoader((ids) => this.monthlyStats(ids)),
    };
  }

  private async accountsByUser(userIds: readonly number[]) {
    const rows = await this.prisma.account.findMany({
      where: { userId: { in: [...userIds] } },
      orderBy: { id: 'asc' },
    });
    return userIds.map((id) => rows.filter((r) => r.userId === id));
  }

  private async balances(accountIds: readonly number[]) {
    const rows = await this.prisma.$queryRaw<BalanceRow[]>(
      balancesSql([...accountIds]),
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    return accountIds.map(
      (id) => byId.get(id) ?? new Error(`Account ${id} not found`),
    );
  }

  private async transactions(accountIds: readonly number[]) {
    const ids = [...accountIds];
    const rows = await this.prisma.transaction.findMany({
      where: {
        OR: [{ accountFromId: { in: ids } }, { accountToId: { in: ids } }],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const result = new Map<number, AccountTransaction[]>(
      ids.map((id) => [id, []]),
    );
    for (const t of rows) {
      const base = {
        id: t.id,
        status: t.status,
        parentId: t.parentId,
        createdAt: t.createdAt,
      };
      if (t.accountFromId !== null) {
        result.get(t.accountFromId)?.push({
          ...base,
          amount: t.amount.neg().toFixed(2),
          counterpartyAccountId: t.accountToId,
        });
      }
      if (t.accountToId !== null) {
        result.get(t.accountToId)?.push({
          ...base,
          amount: t.amount.toFixed(2),
          counterpartyAccountId: t.accountFromId,
        });
      }
    }
    return ids.map((id) => result.get(id) ?? []);
  }

  private async monthlyStats(userIds: readonly number[]) {
    const rows = await this.prisma.$queryRaw<MonthlyStatRow[]>(
      monthlyStatsSql([...userIds]),
    );
    return userIds.map((id) =>
      rows
        .filter((r) => r.user_id === id)
        .map(({ month, currency, income, expense, count }) => ({
          month,
          currency,
          income,
          expense,
          count,
        })),
    );
  }
}
