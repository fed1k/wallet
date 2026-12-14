import {
  Args,
  Context,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { DecimalScalar } from '../common/decimal.scalar.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { WalletLoaders } from './wallet.loaders.js';
import {
  Account,
  AccountTransaction,
  DepositInput,
  MonthlyStat,
  Transaction,
  TransferInput,
  User,
  WithdrawInput,
} from './wallet.models.js';
import { WalletService } from './wallet.service.js';

@Resolver(() => User)
export class UserResolver {
  constructor(private readonly prisma: PrismaService) {}

  @Query(() => User, { nullable: true })
  user(@Args('name', { type: () => String }) name: string) {
    return this.prisma.user.findUnique({ where: { name } });
  }

  @ResolveField(() => [Account])
  accounts(@Parent() user: User, @Context('loaders') loaders: WalletLoaders) {
    return loaders.accountsByUser.load(user.id);
  }

  @ResolveField(() => [MonthlyStat])
  monthlyStats(
    @Parent() user: User,
    @Context('loaders') loaders: WalletLoaders,
  ) {
    return loaders.monthlyStatsByUser.load(user.id);
  }
}

@Resolver(() => Account)
export class AccountResolver {
  @ResolveField(() => DecimalScalar)
  async balance(
    @Parent() account: Account,
    @Context('loaders') loaders: WalletLoaders,
  ) {
    return (await loaders.balanceByAccount.load(account.id)).balance;
  }

  @ResolveField(() => DecimalScalar, {
    description: 'balance minus outgoing holds that are not settled yet',
  })
  async available(
    @Parent() account: Account,
    @Context('loaders') loaders: WalletLoaders,
  ) {
    return (await loaders.balanceByAccount.load(account.id)).available;
  }

  @ResolveField(() => [AccountTransaction])
  transactions(
    @Parent() account: Account,
    @Context('loaders') loaders: WalletLoaders,
  ) {
    return loaders.transactionsByAccount.load(account.id);
  }
}

@Resolver()
export class WalletMutationsResolver {
  constructor(private readonly wallet: WalletService) {}

  @Mutation(() => Transaction)
  deposit(@Args('input') input: DepositInput) {
    return this.wallet.deposit(input);
  }

  @Mutation(() => Transaction)
  withdraw(@Args('input') input: WithdrawInput) {
    return this.wallet.withdraw(input);
  }

  @Mutation(() => Transaction)
  transfer(@Args('input') input: TransferInput) {
    return this.wallet.transfer(input);
  }
}
