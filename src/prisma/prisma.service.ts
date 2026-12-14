import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg({
        connectionString: process.env.DATABASE_URL,
        // The adapter misreads timestamptz in non-UTC sessions (shifts by the offset).
        options: '-c TimeZone=UTC',
      }),
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
