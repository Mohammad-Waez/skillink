import { Module } from '@nestjs/common';
import { AgreementsModule } from '../agreements/agreements.module.js';
import { CompaniesModule } from '../companies/companies.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import { TasksService } from './tasks.service.js';

@Module({
  imports: [RequestsModule, AgreementsModule, CompaniesModule],
  providers: [TasksService],
  exports: [TasksService],
})
export class TasksModule {}