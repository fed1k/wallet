import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { HealthController } from './health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { WalletLoadersFactory } from './wallet/wallet.loaders.js';
import { WalletModule } from './wallet/wallet.module.js';

@Module({
  imports: [
    PrismaModule,
    WalletModule,
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [WalletModule],
      inject: [WalletLoadersFactory],
      useFactory: (loaders: WalletLoadersFactory) => ({
        autoSchemaFile: true,
        sortSchema: true,
        playground: false,
        plugins: [ApolloServerPluginLandingPageLocalDefault()],
        context: () => ({ loaders: loaders.create() }),
      }),
    }),
  ],
  controllers: [HealthController],
})
export class AppModule {}
