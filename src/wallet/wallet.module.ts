import { Module } from '@nestjs/common';
import { WalletLoadersFactory } from './wallet.loaders.js';
import {
  AccountResolver,
  UserResolver,
  WalletMutationsResolver,
} from './wallet.resolvers.js';
import { WalletService } from './wallet.service.js';

@Module({
  providers: [
    WalletService,
    WalletLoadersFactory,
    UserResolver,
    AccountResolver,
    WalletMutationsResolver,
  ],
  exports: [WalletLoadersFactory],
})
export class WalletModule {}
