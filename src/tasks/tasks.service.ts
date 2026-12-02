import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AgreementsService } from '../agreements/agreements.service.js';
import { CompaniesService } from '../companies/companies.service.js';
import { RequestsService } from '../requests/requests.service.js';

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);
  private running = false;

  constructor(
    private readonly requests: RequestsService,
    private readonly agreements: AgreementsService,
    private readonly companies: CompaniesService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async scheduled() {
    await this.runAll();
  }

  async runAll() {
    if (this.running) return { skipped: true };
    this.running = true;
    try {
      const expiredRequests = await this.step('expire-requests', () =>
        this.requests.expireDue(),
      );
      const autoConfirmed = await this.step('auto-confirm', () =>
        this.agreements.autoConfirmDue(),
      );
      const companiesGranted = await this.step('monthly-grants', () =>
        this.companies.grantDueMonthlyHours(),
      );
      return { skipped: false, expiredRequests, autoConfirmed, companiesGranted };
    } finally {
      this.running = false;
    }
  }

  // فشل خطوة لا يوقف بقية الخطوات
  private async step(name: string, fn: () => Promise<number>) {
    try {
      return await fn();
    } catch (e) {
      this.logger.error(`Task "${name}" failed`, e as Error);
      return -1;
    }
  }
}