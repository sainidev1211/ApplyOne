import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { isServerlessRuntime, postgresPoolOptions } from '../config/serverless-runtime.js';

// Legacy feature modules each register PrismaService. Across one warm Vercel
// function instance they must reuse a small external pool, not make twenty
// independent pools. Prisma adapters do not own this pool and cannot close
// it individually when Nest tears down multiple providers.
let sharedPool: Pool | undefined;
let sharedPoolReferences = 0;
function acquirePool(): Pool {
  if (!sharedPool) {
    sharedPool = new Pool({ connectionString: process.env.DATABASE_URL!, ...postgresPoolOptions() });
    // Each registered Prisma adapter attaches its own error listener.
    sharedPool.setMaxListeners(40);
    // Never emit connection string or database credentials in generic pool logs.
    sharedPool.on('error', () => {});
  }
  sharedPoolReferences++;
  return sharedPool;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private serverlessPool?: Pool;

  constructor() {
    const pool = isServerlessRuntime() ? acquirePool() : undefined;
    const adapter = pool ? new PrismaPg(pool) : new PrismaPg({
      connectionString: process.env.DATABASE_URL!,
      ...(process.env.LOCAL_ONLY === 'true' ? { max: 1 } : {}),
    });
    super({ adapter });
    this.serverlessPool = pool;
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    try {
      await this.$disconnect();
    } finally {
      if (this.serverlessPool) {
        this.serverlessPool = undefined;
        if (--sharedPoolReferences === 0 && sharedPool) {
          const pool = sharedPool;
          sharedPool = undefined;
          await pool.end();
        }
      }
    }
  }
}
