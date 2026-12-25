import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { PrismaService } from '../database/prisma.service.js';

@Controller('health')
export class HealthController {
  constructor(@InjectConnection() private readonly mongo: Connection, private readonly prisma: PrismaService) {}

  @Get()
  check() {
    return { status: 'ok' };
  }

  // Readiness reports only availability, never connection strings, account IDs or credentials.
  @Get('ready')
  async ready() {
    const check = async (operation: Promise<unknown>) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([operation, new Promise((_,reject) => {timer=setTimeout(()=>reject(new Error('timeout')), 2500);})]);
        return true;
      } catch { return false; }
      finally { if(timer)clearTimeout(timer); }
    };
    const [mongodb,postgresql] = await Promise.all([
      this.mongo.readyState===1 && this.mongo.db ? check(this.mongo.db.command({ping:1})) : Promise.resolve(false),
      check(this.prisma.$queryRaw`SELECT 1`),
    ]);
    if(!mongodb||!postgresql)throw new ServiceUnavailableException({message:'Database readiness unavailable',status:'unavailable',mongodb,postgresql});
    return {status:'ready',mongodb,postgresql};
  }
}
