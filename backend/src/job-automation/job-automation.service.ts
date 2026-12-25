import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { JobImportService } from '../job-import/job-import.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { embeddedScheduleEnabled } from '../agent/worker-role.js';

@Injectable()
export class JobAutomationService {
  private readonly logger = new Logger(JobAutomationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly imports: JobImportService,
    @InjectQueue('background-jobs') private readonly backgroundQueue: Queue,
  ) {}

  // Check bounded due sources every minute; each source normally refreshes every six hours.
  @Cron(CronExpression.EVERY_MINUTE)
  async handleDailyJobImports() {
    if (embeddedScheduleEnabled()) await this.imports.runDueSources();
  }

  // Run every hour to archive expired jobs
  @Cron(CronExpression.EVERY_HOUR)
  async handleJobExpiry() {
    this.logger.log('Running scheduled job expiry detection...');
    const now = new Date();

    const result = await this.prisma.job.updateMany({
      where: {
        status: 'ACTIVE',
        // Imported listings are hidden when stale but only a complete successful board refresh can close them.
        OR: [{sourceName:null},{sourceName:{notIn:['GREENHOUSE','LEVER']}}],
        importSourceId: null,
        expiresAt: { lt: now },
      },
      data: { status: 'EXPIRED' },
    });

    if (result.count > 0) {
      this.logger.log(`Archived ${result.count} expired jobs.`);
    }
  }

  // Nightly Cleanup Jobs (ATS, Temporary files, AI logs)
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async handleCleanups() {
    this.logger.debug('Cleanup disabled until retention policies are configured.');
  }
}
